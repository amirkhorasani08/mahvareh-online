// native-bridge.js — Lightweight Capacitor bridge to the Kotlin Android /
// Android TV native layer (Media3 ExoPlayer + MediaStore + TV remote keys).
//
// Plain browser script (no imports), loaded after data.js and before app.js.
// In regular browsers and Telegram Mini App it is a silent no-op (isNative()
// returns false) so the web and Telegram builds stay 100% unchanged.
// Inside Capacitor on Android / Android TV it unlocks:
//   - Native AndroidX Media3 (ExoPlayer) playback (HLS, DASH .mpd, http://,
//     NO_CORS_HOSTS, custom Referer headers, hardware decoding, PiP, background
//     MediaSession audio for radio/audio-only).
//   - Chunked MediaStore writes so rec-mp4.js MP4 recordings appear directly
//     in the Android gallery (Movies/MahvarehOnline/) without blob downloads.
//   - Native HLS segment recording for streams played through ExoPlayer
//     (including NO_CORS_HOSTS and http:// streams).
//   - Android TV D-pad / Back / Channel / Media key forwarding from MainActivity.
(function (global) {
  'use strict';

  const CHUNK_SIZE = 512 * 1024; // 512 KB per JS->Kotlin bridge call

  const listeners = new Map();
  let envCache = null;
  let initialized = false;
  let pluginListenersAttached = false;
  let boundsRaf = 0;

  function getPlugin() {
    try {
      if (global.__NATIVE_MEDIA_MOCK__) return global.__NATIVE_MEDIA_MOCK__;
      const cap = global.Capacitor;
      if (!cap) return null;
      if (typeof cap.isNativePlatform === 'function' && !cap.isNativePlatform()) return null;
      if (cap.Plugins && cap.Plugins.NativeMedia) return cap.Plugins.NativeMedia;
      if (typeof cap.registerPlugin === 'function') {
        return cap.registerPlugin('NativeMedia');
      }
    } catch (e) { /* plain browser */ }
    return null;
  }

  function isNative() {
    return !!getPlugin();
  }

  function isTv() {
    if (envCache && typeof envCache.isTv === 'boolean') return envCache.isTv;
    try {
      const loc = global.location;
      if (loc && (String(loc.pathname || '').includes('/tv/') || new URLSearchParams(loc.search || '').get('tv') === '1')) {
        return true;
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  function supportsNoCors() {
    if (!isNative()) return false;
    return envCache ? envCache.supportsNoCors !== false : true;
  }

  function supportsHttp() {
    if (!isNative()) return false;
    return envCache ? envCache.supportsHttp !== false : true;
  }

  function supportsDash() {
    if (!isNative()) return false;
    return envCache ? envCache.supportsDash !== false : true;
  }

  function supportsMediaStore() {
    if (!isNative()) return false;
    return envCache ? envCache.supportsMediaStore !== false : true;
  }

  function supportsPip() {
    if (!isNative()) return false;
    return envCache ? envCache.supportsPip !== false : !isTv();
  }

  function emit(eventName, payload) {
    const set = listeners.get(eventName);
    if (!set) return;
    for (const fn of Array.from(set)) {
      try { fn(payload); } catch (e) { /* listener error must not break bridge */ }
    }
  }

  function on(eventName, fn) {
    if (typeof fn !== 'function') return () => {};
    if (!listeners.has(eventName)) listeners.set(eventName, new Set());
    listeners.get(eventName).add(fn);
    return () => off(eventName, fn);
  }

  function off(eventName, fn) {
    const set = listeners.get(eventName);
    if (set) set.delete(fn);
  }

  function uint8ToBase64(bytes) {
    // Convert in 32 KB slices to avoid RangeError: Maximum call stack size exceeded
    const SLICE = 0x8000;
    const parts = [];
    for (let i = 0; i < bytes.length; i += SLICE) {
      const sub = bytes.subarray(i, Math.min(i + SLICE, bytes.length));
      parts.push(String.fromCharCode.apply(null, sub));
    }
    return global.btoa(parts.join(''));
  }

  function mapRemoteKeyToDomKey(nativeKey) {
    const k = String(nativeKey || '');
    switch (k) {
      case 'DPAD_UP':
      case 'ArrowUp':
        return 'ArrowUp';
      case 'DPAD_DOWN':
      case 'ArrowDown':
        return 'ArrowDown';
      case 'DPAD_LEFT':
      case 'ArrowLeft':
        return 'ArrowLeft';
      case 'DPAD_RIGHT':
      case 'ArrowRight':
        return 'ArrowRight';
      case 'DPAD_CENTER':
      case 'ENTER':
      case 'NUMPAD_ENTER':
      case 'Enter':
        return 'Enter';
      case 'BACK':
      case 'ESCAPE':
      case 'Escape':
        return 'Escape';
      case 'CHANNEL_UP':
      case 'ChannelUp':
        return 'ChannelUp';
      case 'CHANNEL_DOWN':
      case 'ChannelDown':
        return 'ChannelDown';
      case 'MEDIA_PLAY_PAUSE':
      case 'MediaPlayPause':
        return 'MediaPlayPause';
      case 'MEDIA_PLAY':
        return 'MediaPlay';
      case 'MEDIA_PAUSE':
        return 'MediaPause';
      case 'MEDIA_STOP':
        return 'MediaStop';
      default:
        return /^[0-9]$/.test(k) ? k : '';
    }
  }

  let currentInsets = { top: 0, bottom: 0, left: 0, right: 0, navMode: 'none', isFullscreen: false };

  function clampInset(v) {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  }

  function normalizeInsets(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const mode = src.navMode === 'gesture' || src.navMode === 'three-button' || src.navMode === 'none'
      ? src.navMode
      : 'none';
    return {
      top: clampInset(src.top),
      bottom: clampInset(src.bottom),
      left: clampInset(src.left),
      right: clampInset(src.right),
      navMode: mode,
      isFullscreen: !!src.isFullscreen,
    };
  }

  function applySafeAreaInsets(raw, rootEl) {
    const norm = normalizeInsets(raw);
    currentInsets = norm;
    try {
      const root = rootEl || (global.document && global.document.documentElement);
      if (root && root.style && typeof root.style.setProperty === 'function') {
        root.style.setProperty('--safe-top', norm.top + 'px');
        root.style.setProperty('--safe-bottom', norm.bottom + 'px');
        root.style.setProperty('--safe-left', norm.left + 'px');
        root.style.setProperty('--safe-right', norm.right + 'px');
      }
      if (root && typeof root.setAttribute === 'function') {
        root.setAttribute('data-nav-mode', norm.navMode);
      }
    } catch (e) { /* non-DOM test env */ }
    return norm;
  }

  function getSafeInsets() {
    return Object.assign({}, currentInsets);
  }

  function attachPluginListeners(plugin) {
    if (pluginListenersAttached || !plugin || typeof plugin.addListener !== 'function') return;
    pluginListenersAttached = true;
    const events = [
      'stateChange',
      'firstFrame',
      'tracks',
      'error',
      'remoteKey',
      'pipChange',
      'fullscreenChange',
      'insetsChange',
      'recordingProgress',
      'recordingFinished',
      'recordingError',
    ];
    for (const ev of events) {
      try {
        plugin.addListener(ev, (data) => {
          const payload = data || {};
          if (ev === 'insetsChange') {
            emit(ev, applySafeAreaInsets(payload));
          } else {
            emit(ev, payload);
          }
        });
      } catch (e) { /* optional event */ }
    }
  }

  async function init() {
    const plugin = getPlugin();
    if (!plugin) return { isNative: false, isTv: isTv() };
    attachPluginListeners(plugin);
    if (!initialized) {
      initialized = true;
      try {
        if (typeof plugin.getEnvironment === 'function') {
          envCache = await plugin.getEnvironment();
        } else {
          envCache = {
            isNative: true,
            isTv: isTv(),
            supportsDash: true,
            supportsHttp: true,
            supportsNoCors: true,
            supportsMediaStore: true,
            supportsPip: !isTv(),
          };
        }
      } catch (e) {
        envCache = {
          isNative: true,
          isTv: isTv(),
          supportsDash: true,
          supportsHttp: true,
          supportsNoCors: true,
          supportsMediaStore: true,
          supportsPip: !isTv(),
        };
      }
      try {
        if (global.document && global.document.documentElement) {
          global.document.documentElement.classList.add('native-android');
          if (isTv()) global.document.documentElement.classList.add('native-android-tv');
        }
      } catch (e) { /* non-DOM test env */ }
      if (envCache && envCache.insets) {
        applySafeAreaInsets(envCache.insets);
      } else if (typeof plugin.getSafeInsets === 'function') {
        try {
          applySafeAreaInsets(await plugin.getSafeInsets());
        } catch (e) { /* optional */ }
      }
    }
    return envCache;
  }

  async function play(opts) {
    const plugin = getPlugin();
    if (!plugin || typeof plugin.play !== 'function') return { ok: false, reason: 'unavailable' };
    attachPluginListeners(plugin);
    return await plugin.play({
      url: String((opts && opts.url) || ''),
      title: String((opts && opts.title) || ''),
      subtitle: String((opts && opts.subtitle) || ''),
      logo: String((opts && opts.logo) || ''),
      audioOnly: !!(opts && opts.audioOnly),
      isTv: opts && typeof opts.isTv === 'boolean' ? opts.isTv : isTv(),
      headers: (opts && opts.headers) || {},
      bounds: (opts && opts.bounds) || null,
    });
  }

  async function stop() {
    const plugin = getPlugin();
    if (!plugin || typeof plugin.stop !== 'function') return;
    try { await plugin.stop(); } catch (e) { /* already stopped */ }
  }

  async function pause() {
    const plugin = getPlugin();
    if (!plugin || typeof plugin.pause !== 'function') return;
    try { await plugin.pause(); } catch (e) { /* ignore */ }
  }

  async function resume() {
    const plugin = getPlugin();
    if (!plugin || typeof plugin.resume !== 'function') return;
    try { await plugin.resume(); } catch (e) { /* ignore */ }
  }

  async function togglePlayPause() {
    const plugin = getPlugin();
    if (!plugin || typeof plugin.togglePlayPause !== 'function') return;
    try { await plugin.togglePlayPause(); } catch (e) { /* ignore */ }
  }

  async function setQuality(height) {
    const plugin = getPlugin();
    if (!plugin || typeof plugin.setQuality !== 'function') return;
    return await plugin.setQuality({ height: Number(height) || 0 });
  }

  async function setAudioOnly(onFlag) {
    const plugin = getPlugin();
    if (!plugin || typeof plugin.setAudioOnly !== 'function') return;
    return await plugin.setAudioOnly({ audioOnly: !!onFlag });
  }

  async function setFullscreen(onFlag) {
    const plugin = getPlugin();
    if (!plugin || typeof plugin.setFullscreen !== 'function') return { fullscreen: false };
    return await plugin.setFullscreen({ fullscreen: !!onFlag });
  }

  async function setResizeMode(mode) {
    const m = mode === 'zoom' || mode === 'fill' ? mode : 'fit';
    const plugin = getPlugin();
    if (!plugin || typeof plugin.setResizeMode !== 'function') return { ok: false, mode: m };
    try {
      return await plugin.setResizeMode({ mode: m });
    } catch (e) {
      return { ok: false, mode: m };
    }
  }

  async function setMuted(muted) {
    const flag = !!muted;
    const plugin = getPlugin();
    if (!plugin || typeof plugin.setMuted !== 'function') return { ok: false, muted: flag };
    try {
      return await plugin.setMuted({ muted: flag });
    } catch (e) {
      return { ok: false, muted: flag };
    }
  }

  async function enterPip() {
    const plugin = getPlugin();
    if (!plugin || typeof plugin.enterPip !== 'function') return { ok: false };
    return await plugin.enterPip();
  }

  async function setBounds(bounds) {
    const plugin = getPlugin();
    if (!plugin || typeof plugin.setBounds !== 'function') return;
    try {
      await plugin.setBounds(bounds);
    } catch (e) { /* ignore layout sync errors */ }
  }

  function measureElementBounds(el) {
    if (!el || typeof el.getBoundingClientRect !== 'function') return null;
    const r = el.getBoundingClientRect();
    const dpr = (typeof global.devicePixelRatio === 'number' && global.devicePixelRatio > 0)
      ? global.devicePixelRatio
      : 1;
    return {
      x: Math.round(r.left * dpr),
      y: Math.round(r.top * dpr),
      width: Math.round(r.width * dpr),
      height: Math.round(r.height * dpr),
      dpr,
    };
  }

  function syncVideoBounds(el, extra) {
    if (!isNative() || !el) return;
    const run = () => {
      boundsRaf = 0;
      const rect = measureElementBounds(el);
      if (!rect) return;
      setBounds(Object.assign(rect, extra || {}));
    };
    if (typeof global.requestAnimationFrame === 'function') {
      if (boundsRaf) global.cancelAnimationFrame(boundsRaf);
      boundsRaf = global.requestAnimationFrame(run);
    } else {
      run();
    }
  }

  async function saveBlobToMediaStore(blobOrBytes, filename, mimeType) {
    const plugin = getPlugin();
    if (!plugin || typeof plugin.beginMediaWrite !== 'function') {
      return { ok: false, reason: 'unavailable' };
    }
    let bytes;
    if (blobOrBytes && typeof blobOrBytes.arrayBuffer === 'function') {
      bytes = new Uint8Array(await blobOrBytes.arrayBuffer());
    } else if (ArrayBuffer.isView(blobOrBytes)) {
      bytes = new Uint8Array(blobOrBytes.buffer, blobOrBytes.byteOffset || 0, blobOrBytes.byteLength);
    } else if (blobOrBytes && typeof blobOrBytes.byteLength === 'number' && blobOrBytes.buffer) {
      bytes = new Uint8Array(blobOrBytes.buffer, blobOrBytes.byteOffset || 0, blobOrBytes.byteLength);
    } else if (blobOrBytes && typeof blobOrBytes.byteLength === 'number') {
      bytes = new Uint8Array(blobOrBytes);
    } else {
      return { ok: false, reason: 'invalid_payload' };
    }
    const safeName = String(filename || ('recording-' + Date.now() + '.mp4'));
    const safeMime = String(mimeType || (safeName.endsWith('.ts') ? 'video/mp2t' : safeName.endsWith('.webm') ? 'video/webm' : 'video/mp4'));
    const started = await plugin.beginMediaWrite({ filename: safeName, mimeType: safeMime });
    const sessionId = started && started.sessionId;
    if (!sessionId) return { ok: false, reason: 'begin_failed' };
    try {
      for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
        const chunk = bytes.subarray(offset, Math.min(offset + CHUNK_SIZE, bytes.length));
        await plugin.appendMediaChunk({
          sessionId,
          data: uint8ToBase64(chunk),
        });
      }
      const res = await plugin.finishMediaWrite({ sessionId });
      return Object.assign({ ok: true }, res || {});
    } catch (e) {
      try {
        if (typeof plugin.abortMediaWrite === 'function') {
          await plugin.abortMediaWrite({ sessionId });
        }
      } catch (e2) { /* best effort cleanup */ }
      return { ok: false, reason: (e && e.message) || 'write_failed' };
    }
  }

  async function startNativeRecording(opts) {
    const plugin = getPlugin();
    if (!plugin || typeof plugin.startNativeRecording !== 'function') {
      return { ok: false, reason: 'unavailable' };
    }
    attachPluginListeners(plugin);
    return await plugin.startNativeRecording({
      url: String((opts && opts.url) || ''),
      filename: String((opts && opts.filename) || ('mahvareh-' + Date.now() + '.ts')),
      channelName: String((opts && opts.channelName) || ''),
    });
  }

  async function stopNativeRecording() {
    const plugin = getPlugin();
    if (!plugin || typeof plugin.stopNativeRecording !== 'function') {
      return { ok: false, reason: 'unavailable' };
    }
    return await plugin.stopNativeRecording();
  }

  async function fetchText(url, headers) {
    const plugin = getPlugin();
    if (!plugin || typeof plugin.fetchText !== 'function') {
      const res = await global.fetch(url);
      if (!res || !res.ok) throw new Error('fetch failed: ' + (res && res.status));
      return await res.text();
    }
    const res = await plugin.fetchText({ url: String(url || ''), headers: headers || {} });
    if (!res || typeof res.text !== 'string') throw new Error('native fetch failed');
    return res.text;
  }

  function _resetForTests() {
    envCache = null;
    initialized = false;
    pluginListenersAttached = false;
    currentInsets = { top: 0, bottom: 0, left: 0, right: 0, navMode: 'none', isFullscreen: false };
    listeners.clear();
  }

  global.NativeTv = {
    CHUNK_SIZE,
    isNative,
    isTv,
    supportsNoCors,
    supportsHttp,
    supportsDash,
    supportsMediaStore,
    supportsPip,
    init,
    play,
    stop,
    pause,
    resume,
    togglePlayPause,
    setQuality,
    setAudioOnly,
    setFullscreen,
    setResizeMode,
    setMuted,
    enterPip,
    setBounds,
    measureElementBounds,
    syncVideoBounds,
    saveBlobToMediaStore,
    startNativeRecording,
    stopNativeRecording,
    fetchText,
    applySafeAreaInsets,
    normalizeInsets,
    getSafeInsets,
    on,
    off,
    mapRemoteKeyToDomKey,
    uint8ToBase64,
    _resetForTests,
  };
})(typeof window !== 'undefined' ? window : globalThis);
