// Unit tests for the Capacitor Android / Android TV native Media3 bridge,
// stream unlocking (NO_CORS_HOSTS, http://, DASH .mpd), MediaStore chunked
// writes, remote key mapping, and android-app/ v2 native integration integrity.
// Run: node --test static/tests/native-bridge.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const STATIC = join(ROOT, 'static');
const ANDROID_APP = join(ROOT, 'android-app');

const dataSrc = readFileSync(join(STATIC, 'data.js'), 'utf-8');
const bridgeSrc = readFileSync(join(STATIC, 'native-bridge.js'), 'utf-8');

function createBridgeContext({ mockPlugin = null, pathname = '/', search = '' } = {}) {
  const classes = new Set();
  const cssVars = new Map();
  const attrs = new Map();
  const ctx = {
    console,
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    URL,
    URLSearchParams,
    devicePixelRatio: 2,
    location: { pathname, search },
    document: {
      documentElement: {
        classList: {
          add: (c) => classes.add(c),
          remove: (c) => classes.delete(c),
          contains: (c) => classes.has(c),
        },
        style: {
          setProperty: (k, v) => cssVars.set(k, v),
        },
        setAttribute: (k, v) => attrs.set(k, String(v)),
      },
    },
    __NATIVE_MEDIA_MOCK__: mockPlugin,
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(dataSrc, ctx);
  vm.runInContext(bridgeSrc, ctx);
  return { ctx, classes, cssVars, attrs };
}

test('web browser mode: NativeTv is inactive and .mpd remains blocked', () => {
  const { ctx } = createBridgeContext();
  assert.equal(ctx.NativeTv.isNative(), false);
  assert.equal(ctx.NativeTv.supportsDash(), false);
  assert.equal(ctx.NativeTv.supportsHttp(), false);
  assert.equal(ctx.NativeTv.supportsNoCors(), false);
  assert.equal(ctx.NativeTv.supportsMediaStore(), false);
  assert.equal(ctx.isUnplayableUrl('https://stream.example.com/live.mpd'), true);
  assert.equal(ctx.isNoCorsUrl('https://live-aburayhan1108.telewebion.ir/ek/karoon/live/576p/index.m3u8'), true);
});

test('Capacitor Android native mode unlocks DASH .mpd, http://, and NO_CORS_HOSTS', async () => {
  const listeners = new Map();
  const mockPlugin = {
    addListener: (ev, fn) => { listeners.set(ev, fn); },
    getEnvironment: async () => ({
      isNative: true,
      isTv: false,
      sdkInt: 34,
      supportsDash: true,
      supportsHttp: true,
      supportsNoCors: true,
      supportsMediaStore: true,
      supportsPip: true,
    }),
  };
  const { ctx, classes } = createBridgeContext({ mockPlugin });
  await ctx.NativeTv.init();

  assert.equal(ctx.NativeTv.isNative(), true);
  assert.equal(ctx.NativeTv.isTv(), false);
  assert.equal(ctx.NativeTv.supportsDash(), true);
  assert.equal(ctx.NativeTv.supportsHttp(), true);
  assert.equal(ctx.NativeTv.supportsNoCors(), true);
  assert.equal(ctx.NativeTv.supportsPip(), true);
  assert.equal(classes.has('native-android'), true);
  assert.equal(classes.has('native-android-tv'), false);

  assert.equal(ctx.isUnplayableUrl('https://stream.example.com/live.mpd'), false);
  assert.equal(ctx.isUnplayableUrl('https://ca-rt.onetv.app/hls/x.m3u8'), true);

  const sampleM3u = [
    '#EXTM3U',
    '#EXTINF:-1 group-title="خبر",IRIB HTTP',
    'http://example.com/live/irib1.m3u8',
    '#EXTINF:-1 group-title="ورزش",DASH Live',
    'https://example.com/live/sport.mpd',
    '#EXTINF:-1 group-title="عمومی",Telewebion Alt',
    'https://live-aburayhan1108.telewebion.ir/ek/karoon/live/576p/index.m3u8',
    '#EXTINF:-1 group-title="رادیو",IRIB Radio',
    'https://ncdn.telewebion.ir/radio/javan/playlist.m3u8',
  ].join('\n');

  const rows = ctx.buildFeedRows('us', { us: sampleM3u });
  assert.equal(rows.length, 4);
  assert.equal(rows.some((r) => r.tier === 'http'), true);
  assert.equal(rows.some((r) => r.url.endsWith('.mpd')), true);
  assert.equal(rows.some((r) => r.url.includes('live-aburayhan1108.telewebion.ir')), true);
  assert.equal(rows.some((r) => r.url.includes('ncdn.telewebion.ir/radio')), true);
});

test('saveBlobToMediaStore streams large payloads in 512 KB chunks without data loss', async () => {
  const chunks = [];
  let finished = null;
  const mockPlugin = {
    beginMediaWrite: async ({ filename, mimeType }) => {
      assert.equal(filename, 'IRIB1-part1.mp4');
      assert.equal(mimeType, 'video/mp4');
      return { sessionId: 'sess-42' };
    },
    appendMediaChunk: async ({ sessionId, data }) => {
      assert.equal(sessionId, 'sess-42');
      chunks.push(Buffer.from(data, 'base64'));
      return { bytesWritten: chunks.reduce((s, b) => s + b.length, 0) };
    },
    finishMediaWrite: async ({ sessionId }) => {
      assert.equal(sessionId, 'sess-42');
      finished = Buffer.concat(chunks);
      return { uri: 'content://media/external/video/media/99', displayName: 'IRIB1-part1.mp4', bytesWritten: finished.length };
    },
  };
  const { ctx } = createBridgeContext({ mockPlugin });

  const payload = new Uint8Array(1100 * 1024);
  for (let i = 0; i < payload.length; i++) payload[i] = i & 0xff;

  const res = await ctx.NativeTv.saveBlobToMediaStore(payload, 'IRIB1-part1.mp4', 'video/mp4');
  assert.equal(res.ok, true);
  assert.equal(chunks.length, 3);
  assert.equal(res.bytesWritten, payload.length);
  assert.equal(Buffer.compare(finished, Buffer.from(payload)), 0);
});

test('saveBlobToMediaStore aborts cleanly on chunk write failure', async () => {
  let abortedSession = null;
  const mockPlugin = {
    beginMediaWrite: async () => ({ sessionId: 'sess-err' }),
    appendMediaChunk: async () => { throw new Error('disk full'); },
    abortMediaWrite: async ({ sessionId }) => { abortedSession = sessionId; },
  };
  const { ctx } = createBridgeContext({ mockPlugin });

  const res = await ctx.NativeTv.saveBlobToMediaStore(new Uint8Array([1, 2, 3, 4]), 'test.mp4', 'video/mp4');
  assert.equal(res.ok, false);
  assert.equal(abortedSession, 'sess-err');
});

test('Android TV remote key mapping and event forwarding work end-to-end', async () => {
  const pluginListeners = new Map();
  const mockPlugin = {
    addListener: (ev, fn) => { pluginListeners.set(ev, fn); },
    getEnvironment: async () => ({
      isNative: true,
      isTv: true,
      sdkInt: 34,
      supportsDash: true,
      supportsHttp: true,
      supportsNoCors: true,
      supportsMediaStore: true,
      supportsPip: false,
    }),
  };
  const { ctx, classes } = createBridgeContext({ mockPlugin, pathname: '/tv/index.html' });
  await ctx.NativeTv.init();

  assert.equal(ctx.NativeTv.isTv(), true);
  assert.equal(ctx.NativeTv.supportsPip(), false);
  assert.equal(classes.has('native-android-tv'), true);

  assert.equal(ctx.NativeTv.mapRemoteKeyToDomKey('CHANNEL_UP'), 'ChannelUp');
  assert.equal(ctx.NativeTv.mapRemoteKeyToDomKey('CHANNEL_DOWN'), 'ChannelDown');
  assert.equal(ctx.NativeTv.mapRemoteKeyToDomKey('MEDIA_PLAY_PAUSE'), 'MediaPlayPause');

  const received = [];
  ctx.NativeTv.on('remoteKey', (e) => received.push(e.key));
  pluginListeners.get('remoteKey')({ key: 'CHANNEL_UP' });
  assert.deepEqual(received, ['CHANNEL_UP']);
});

test('measureElementBounds converts CSS pixels to physical pixels using devicePixelRatio', () => {
  const { ctx } = createBridgeContext();
  const bounds = ctx.NativeTv.measureElementBounds({
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 320, height: 180 }),
  });
  assert.deepEqual({ ...bounds }, { x: 20, y: 40, width: 640, height: 360, dpr: 2 });
});

test('android-app v2 Media3 integration preserves v1 package ID, signing, and TV UI', () => {
  const requiredFiles = [
    'android-app/capacitor.config.ts',
    'android-app/package.json',
    'android-app/release.p12.enc',
    'android-app/scripts/sync-www.mjs',
    'android-app/scripts/patch-android.mjs',
    'android-app/native/java/com/mahvareh/watchtv/MainActivity.kt',
    'android-app/native/java/com/mahvareh/watchtv/NativeMediaPlugin.kt',
    'android-app/native/java/com/mahvareh/watchtv/PlaybackService.kt',
    'android-app/native/java/com/mahvareh/watchtv/MediaStoreWriter.kt',
    'android-app/native/java/com/mahvareh/watchtv/NativeHlsRecorder.kt',
    'android-app/native/res/layout/native_player_view.xml',
    'android-app/native/res/xml/network_security_config.xml',
    '.github/workflows/android.yml',
  ];
  for (const rel of requiredFiles) {
    assert.equal(existsSync(join(ROOT, rel)), true, `Missing required file: ${rel}`);
  }

  const capConfig = readFileSync(join(ANDROID_APP, 'capacitor.config.ts'), 'utf-8');
  assert.match(capConfig, /appId:\s*'com\.mahvareh\.watchtv'/);

  const patchScript = readFileSync(join(ANDROID_APP, 'scripts/patch-android.mjs'), 'utf-8');
  assert.match(patchScript, /mahvareh-release-signing/);
  assert.match(patchScript, /mahvareh-media3-deps/);
  assert.match(patchScript, /media3-exoplayer-hls/);
  assert.match(patchScript, /media3-exoplayer-dash/);
  assert.match(patchScript, /media3-session/);
  assert.match(patchScript, /media3-datasource-okhttp/);
  assert.match(patchScript, /org\.jetbrains\.kotlin\.android/);
  assert.match(patchScript, /android:name="\.PlaybackService"/);
  assert.match(patchScript, /android:supportsPictureInPicture="true"/);
  assert.match(patchScript, /android:usesCleartextTraffic="true"/);

  const mainKt = readFileSync(join(ANDROID_APP, 'native/java/com/mahvareh/watchtv/MainActivity.kt'), 'utf-8');
  assert.match(mainKt, /package com\.mahvareh\.watchtv/);
  assert.match(mainKt, /registerPlugin\(NativeMediaPlugin::class\.java\)/);
  assert.match(mainKt, /FEATURE_LEANBACK/);
  assert.match(mainKt, /__mahvarehHandleBack/);
  assert.match(mainKt, /installFullscreenChromeClient/);
  assert.match(mainKt, /R\.layout\.native_player_view/);
  assert.doesNotMatch(mainKt, /VANILLA_ICE_CREAM/);

  const pluginKt = readFileSync(join(ANDROID_APP, 'native/java/com/mahvareh/watchtv/NativeMediaPlugin.kt'), 'utf-8');
  assert.match(pluginKt, /package com\.mahvareh\.watchtv/);
  assert.match(pluginKt, /fun onRenderedFirstFrame\(/);
  assert.match(pluginKt, /notifyListeners\("firstFrame"/);
  assert.match(pluginKt, /PlaybackService\.activePlayer/);

  const phoneHtml = readFileSync(join(STATIC, 'index.html'), 'utf-8');
  const tvHtml = readFileSync(join(STATIC, 'tv/index.html'), 'utf-8');
  const phoneJs = readFileSync(join(STATIC, 'app.js'), 'utf-8');
  const tvJs = readFileSync(join(STATIC, 'tv/app.js'), 'utf-8');
  assert.match(phoneHtml, /native-bridge\.js/);
  assert.match(tvHtml, /\.\.\/native-bridge\.js/);
  assert.match(phoneJs, /window\.NativeTv\.startNativeRecording/);
  assert.match(phoneJs, /window\.NativeTv\.saveBlobToMediaStore/);
  assert.match(phoneJs, /window\.NativeTv\.enterPip/);
  assert.match(tvJs, /window\.NativeTv\.play\(/);
  assert.match(tvJs, /window\.NativeTv\.setQuality\(/);
  assert.match(tvJs, /window\.__mahvarehHandleBack/);
});
