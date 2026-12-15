// DOM smoke test — runs the REAL static/app.js in a stubbed browser
// (node:vm) against a local HTTP server serving static/ on
// 127.0.0.1:8931, plus the real playlist origins for feed fetches.
// Usage: (cd static && python3 -m http.server 8931 &) then
//   node static/tests/dom-smoke.mjs
// Asserts: init loads the fas feed end-to-end (real fetch + parse),
// chips/list render, favorites toggle persists to localStorage, and
// the client-side search finds a channel across feeds.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const STATIC = join(ROOT, 'static');
const BASE = 'http://127.0.0.1:8931/';

let passed = 0;
let failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log('ok   ' + name); }
  else { failed++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

// --- minimal DOM stubs ---
function makeEl(tag = 'div') {
  const el = {
    tagName: tag.toUpperCase(),
    children: [],
    style: {},
    dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    _text: '',
    value: '',
    hidden: false,
    src: '',
    alt: '',
    loading: '',
    _innerHTML: '',
    appendChild(c) { this.children.push(c); return c; },
    replaceWith(c) { /* logo fallback: no-op in stub */ },
    _listeners: {},
    addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); },
    removeEventListener(type, fn) {
      if (this._listeners[type]) this._listeners[type] = this._listeners[type].filter((f) => f !== fn);
    },
    _attrs: {},
    setAttribute(k, v) { this._attrs[k] = String(v); },
    getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; },
    removeAttribute() {},
    load() {},
    pause() {},
    play() { return Promise.resolve(); },
    scrollIntoView() {},
    querySelector(sel) {
      if (sel === '.btn-label') {
        if (!this._label) this._label = makeEl('span');
        return this._label;
      }
      if (sel === '.btn-badge') {
        if (!this._badge) { this._badge = makeEl('span'); this._badge.hidden = true; }
        return this._badge;
      }
      return null;
    },
    querySelectorAll(sel) {
      if (sel === '[data-sub-size]') {
        if (!this._sizeBtns) {
          this._sizeBtns = ['small', 'medium', 'large'].map((v) => {
            const b = makeEl('button'); b.dataset.subSize = v; return b;
          });
        }
        return this._sizeBtns;
      }
      return [];
    },
    // Native-HLS capable (Android Chrome / recent desktop Chrome /
    // iOS): no-CORS rows are VISIBLE and attempted natively, so the
    // fas count is the full 524. Sections below flip this per case.
    canPlayType(t) { return String(t).includes('mpegurl') ? 'maybe' : ''; },
    requestFullscreen() { return Promise.resolve(); },
  };
  Object.defineProperty(el, 'textContent', {
    get() { return el._text + (el._label ? el._label.textContent : ''); },
    set(v) { el._text = String(v); },
  });
  Object.defineProperty(el, 'innerHTML', {
    get() { return el._innerHTML; },
    set(v) { el._innerHTML = v; el.children = []; },
  });
  return el;
}

const els = new Map();
function getEl(id) {
  if (!els.has(id)) els.set(id, makeEl());
  return els.get(id);
}

const store = new Map();
const sandbox = {
  console,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  btoa,
  atob,
  AbortController,
  URL,
  navigator: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', language: 'fa-IR' },
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
  },
  document: {
    title: '',
    documentElement: makeEl('html'),
    getElementById: (id) => getEl(id),
    querySelector: (sel) => getEl(sel === '.video-wrap' ? 'videoWrap' : sel),
    createElement: (tag) => makeEl(tag),
    addEventListener() {},
  },
  window: null,
  fetch: (url, opts) => {
    // Pages-hosted M3Us (darknama*.m3u) resolve to the LOCAL static/
    // files, so the test verifies the new files before they are
    // synced to Pages; every other origin fetches for real.
    const PAGES = 'https://mahvareh-online.github.io/app/';
    let abs = String(url);
    if (abs.startsWith(PAGES)) abs = BASE + abs.slice(PAGES.length);
    else if (!abs.startsWith('http')) abs = BASE + abs;
    return fetch(abs, opts);
  },
};
sandbox.window = {
  addEventListener() {},
  innerHeight: 800,
  scrollY: 0,
  open() {},
  Hls: undefined,
  Telegram: undefined,
};
sandbox.window.window = sandbox.window;
sandbox.self = sandbox.window;
vm.createContext(sandbox);

// Load data.js then app.js (same order as index.html).
for (const f of ['data.js', 'app.js']) {
  vm.runInContext(readFileSync(join(STATIC, f), 'utf-8'), sandbox, { filename: f });
}

// Wait for init() to finish loading the fas feed (real network).
async function waitFor(cond, timeoutMs, label) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (cond()) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  console.log('TIMEOUT waiting for: ' + label);
  return false;
}

const listEl = getEl('list');
const chipsEl = getEl('chips');
const statusEl = getEl('status');
const countEl = getEl('count');
const emptyEl = getEl('empty');

// Initial load (2026-12-12): while the first feed fetch is in
// flight the list shows skeleton placeholder rows — NOT the
// «چیزی پیدا نشد» empty text (Reza's screenshot). init() renders
// synchronously up to its first await, so this is observable now.
check('initial load shows skeleton rows', listEl.children.length === 6
  && listEl.children.every((c) => String(c.className).includes('skel-row')),
  'got ' + listEl.children.length + ' children');
check('initial load hides the empty text', emptyEl.hidden === true);

await waitFor(() => listEl.children.length === 100, 30000, 'fas feed list to render');
check('fas feed rendered (first page, 100 rows)', listEl.children.length === 100, 'got ' + listEl.children.length);
check('skeleton gone after load', !listEl.children.some((c) => String(c.className).includes('skel-row')));
check('empty text stays hidden with rows present', emptyEl.hidden === true);
check('count text shows 524 (fa digits)', String(countEl.textContent).includes('۵۲۴'), JSON.stringify(countEl.textContent));
check('status cleared after load', statusEl.textContent === '', JSON.stringify(statusEl.textContent));
check('chips rendered: advanced filter + fav + 194 feeds', chipsEl.children.length === 196, 'got ' + chipsEl.children.length);
{
  const order = [...chipsEl.children].slice(0, 6).map((b) => b.textContent.trim());
  check('chip order: filter, fav, Iran, movies, entertainment, news', chipsEl.children[0].getAttribute('aria-label') === 'فیلتر پیشرفته' && order[1].includes('علاقه') && order[2].includes('ایران') && order[3] === 'فیلم' && order[4] === 'سرگرمی' && order[5] === 'خبری', JSON.stringify(order));
}

// Favorites toggle (localStorage backend in a plain browser).
// NOTE: feedCache/favorites are top-level const/let in app.js — they
// are NOT properties of the global object, so read them via runInContext.
const ev = (code) => vm.runInContext(code, sandbox);
const firstRow = ev('feedCache.get("fas").rows.find(r => r.name === "جم اسپورت")');
check('seed: جم اسپورت in fas rows', !!firstRow);
sandbox.__row = firstRow;
ev('toggleFav(__row)');
check('favorite saved to localStorage', (store.get('msat_favs_v1') || '').includes('جم اسپورت'));
check('favorite in memory', ev('favorites.has(__row.id)'));
ev('toggleFav(__row)');
check('favorite removed', !ev('favorites.has(__row.id)') && !(store.get('msat_favs_v1') || '').includes('جم اسپورت'));

// Client-side search across feeds (fetches the rest in background).
const results = await ev('searchAllClient("جم")');
check('search "جم" finds جم اسپورت', results.some((r) => r.name === 'جم اسپورت'));
check('search "جم" returns >1 result', results.length > 1, 'got ' + results.length);
check('search results deduped by url', results.length === new Set(results.map((r) => r.url)).size);
check('search fetched extra feeds into cache', ev('feedCache.size') > 1, 'cache feeds: ' + ev('feedCache.size'));

// «منبع دیگه» (regression 2026-12-01, Reza's report: tapping it left
// the status stuck on «در حال جستجو»): feedCache values are
// {rows, fetchedAt} objects, and the fast path must read entry.rows —
// passing the value itself to visibleRows threw (objects have no
// .filter), so the alternate was never found and the status never
// cleared. Here the fas feed holds both «شبکه 1» (ncdn) and its sdm
// alternate «شبکه 1 (جایگزین)» — tryAlternate must switch to an
// alternate. Since 2026-12-11 there is also the Telewebion Aburayhan
// «شبکه 1 (جایگزین ۲)» row (darknama-alt source, merged before
// EXTRA_FAS), so pick() lands on that one first; either is correct.
const base1 = ev('feedCache.get("fas").rows.find(r => r.name === "شبکه 1")');
const sdm1 = ev('feedCache.get("fas").rows.find(r => r.name === "شبکه 1 (جایگزین)")');
check('seed: شبکه 1 and its sdm alternate in fas rows', !!base1 && !!sdm1);
sandbox.__base = base1;
ev('currentChannel = __base');
ev('triedUrls = new Set([__base.url])');
await ev('tryAlternate()');
check('tryAlternate switches to a شبکه 1 alternate',
  ['شبکه 1 (جایگزین)', 'شبکه 1 (جایگزین ۲)'].includes(ev('currentChannel && currentChannel.name')));
check('tryAlternate clears the searching status', statusEl.textContent !== '' && !String(statusEl.textContent).includes('جستجو'), JSON.stringify(statusEl.textContent));

// --- Playback quality selector (variant URLs — all players) ---
// Fake hls.js class, assigned into the sandbox so the app's
// `new window.Hls()` picks it up. It records instances and the URL
// each one was asked to load, and lets the test fire MANIFEST_PARSED.
class FakeHls {
  static isSupported() { return true; }
  static Events = { MANIFEST_PARSED: 'MANIFEST_PARSED', ERROR: 'ERROR' };
  constructor() {
    this.levels = [];
    this.currentLevel = -1;
    this.loadedUrl = null;
    this._handlers = {};
    FakeHls.instances.push(this);
  }
  loadSource(url) { this.loadedUrl = url; }
  attachMedia() {}
  on(ev, fn) { (this._handlers[ev] = this._handlers[ev] || []).push(fn); }
  destroy() {}
  emit(ev) { (this._handlers[ev] || []).forEach((fn) => fn()); }
}
FakeHls.instances = [];
sandbox.window.Hls = FakeHls;

// Stub fetch for the quality tests: the channel's master playlist
// answers with a fake 3-variant master (relative URIs, like Iran
// International's real akamaized master: 1080/720/576). Feed fetches
// are done by now, so stubbing fetch here is safe. masterText is
// swapped per case; qualityFetchCalls counts master fetches so the
// test can wait for the async fetch to settle (microtasks finish
// before the next 200ms waitFor poll).
const MASTER_3 = `#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080
1080p.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1280x720
720p.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=1500000,RESOLUTION=854x480
480p.m3u8
`;
const MASTER_DUP = `#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080
1080p.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1280x720
720p-a.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720
720p-b.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=1500000,RESOLUTION=854x480
480p.m3u8
`;
const MASTER_1 = `#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1280x720
720p.m3u8
`;
let masterText = MASTER_3;
let qualityFetchCalls = 0;
let fetchShouldFail = false;
const realFetch = sandbox.fetch;
sandbox.fetch = async (url, opts) => {
  if (String(url).toLowerCase().includes('.m3u8')) {
    qualityFetchCalls++;
    if (fetchShouldFail) throw new Error('CORS blocked');
    return { ok: true, text: async () => masterText };
  }
  return realFetch(url, opts);
};
const waitQualityFetch = async (before, label) => {
  await waitFor(() => qualityFetchCalls > before, 5000, label);
  // The fetch resolving schedules more microtasks (res.text(),
  // parse, updateQualityBtn) BEHIND this wait's own continuation —
  // let one macrotask pass so they all drain before asserting.
  await new Promise((r) => setTimeout(r, 100));
};

const qualityBtn = getEl('qualityBtn');
const videoEl = getEl('video');
// CORS channel only: a no-CORS row would take the native-attempt
// path and never create an hls.js instance or fetch quality levels.
const qch = ev('feedCache.get("fas").rows.find(r => r.url.includes(".m3u8") && !isNoCorsUrl(r.url))');
check('seed: a CORS HLS channel exists for the quality test', !!qch);
sandbox.__qch = qch;
const variantUrl = (rel) => new URL(rel, qch.url).href;
const lastHls = () => FakeHls.instances[FakeHls.instances.length - 1];

// hls.js path: play creates an instance; the button appears once the
// master playlist (stubbed) answers with 3 variants.
masterText = MASTER_3;
FakeHls.instances = [];
let calls = qualityFetchCalls;
ev('play(__qch)');
check('play creates an hls.js instance', FakeHls.instances.length === 1, 'got ' + FakeHls.instances.length);
check('quality button hidden before the master playlist answers', qualityBtn.hidden === true);
await waitQualityFetch(calls, 'quality button appears for a 3-level stream');
check('quality button appears for a 3-level stream', qualityBtn.hidden === false);
check('quality starts at Auto', qualityBtn.getAttribute('aria-label') === 'خودکار' && qualityBtn.textContent === '', JSON.stringify(qualityBtn.getAttribute('aria-label')));
// Cycling reloads the player with the variant URL (not a level switch).
ev('cycleQuality()');
check('cycle 1 → 1080p (variant URL loaded)', qualityBtn.getAttribute('aria-label') === '1080p' && lastHls().loadedUrl === variantUrl('1080p.m3u8'), 'label=' + qualityBtn.getAttribute('aria-label') + ' url=' + lastHls().loadedUrl);
ev('cycleQuality()');
check('quality value flashes as toast, button stays icon-only', getEl('qualityToast').hidden === false && getEl('qualityToast').textContent === '720p');
check('cycle 2 → 720p (variant URL loaded)', qualityBtn.getAttribute('aria-label') === '720p' && lastHls().loadedUrl === variantUrl('720p.m3u8'), 'label=' + qualityBtn.getAttribute('aria-label') + ' url=' + lastHls().loadedUrl);
ev('cycleQuality()');
check('cycle 3 → 480p (variant URL loaded)', qualityBtn.getAttribute('aria-label') === '480p' && lastHls().loadedUrl === variantUrl('480p.m3u8'), 'label=' + qualityBtn.getAttribute('aria-label') + ' url=' + lastHls().loadedUrl);
ev('cycleQuality()');
check('cycle 4 → back to Auto (master URL loaded)', qualityBtn.getAttribute('aria-label') === 'خودکار' && qualityBtn.textContent === '' && lastHls().loadedUrl === qch.url, 'label=' + qualityBtn.getAttribute('aria-label') + ' url=' + lastHls().loadedUrl);
// Duplicate heights collapse to one option (two 720p renditions).
masterText = MASTER_DUP;
FakeHls.instances = [];
calls = qualityFetchCalls;
ev('play(__qch)');
await waitQualityFetch(calls, 'quality button appears for duplicate-height master');
ev('cycleQuality()');
check('duplicate heights deduped (1080p first)', qualityBtn.getAttribute('aria-label') === '1080p' && lastHls().loadedUrl === variantUrl('1080p.m3u8'));
ev('cycleQuality()');
check('duplicate heights deduped (720p uses first 720p variant)', qualityBtn.getAttribute('aria-label') === '720p' && lastHls().loadedUrl === variantUrl('720p-a.m3u8'));
// Single-variant: button hides.
masterText = MASTER_1;
FakeHls.instances = [];
calls = qualityFetchCalls;
ev('play(__qch)');
await waitQualityFetch(calls, 'single-variant master fetch settles');
check('quality button hidden for a single-variant stream', qualityBtn.hidden === true);
// Native HLS (iOS): the video element claims native support, so the
// app takes the native branch and never creates an hls.js instance —
// but the button MUST still appear, because quality now comes from
// the master playlist, not from an hls.js level API (this is the
// 2026-12-04 fix for Reza's report: no button on his iPhone).
// Since the 2026-12-12 recording merge, native-first also requires
// an Apple UA (preferNativeHls) — desktop/Android Chrome answer
// canPlayType 'maybe' too but must get hls.js so recording can anchor
// on fragments. Simulate the iPhone UA for this section.
masterText = MASTER_3;
getEl('video').canPlayType = () => 'maybe';
sandbox.navigator.userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
FakeHls.instances = [];
calls = qualityFetchCalls;
ev('play(__qch)');
check('native HLS creates no hls.js instance', FakeHls.instances.length === 0);
await waitQualityFetch(calls, 'quality button appears with native HLS');
check('quality button APPEARS with native HLS (variant URLs)', qualityBtn.hidden === false, 'hidden=' + qualityBtn.hidden);
check('native HLS quality starts at Auto', qualityBtn.getAttribute('aria-label') === 'خودکار' && qualityBtn.textContent === '', JSON.stringify(qualityBtn.getAttribute('aria-label')));
ev('cycleQuality()');
check('native HLS cycle 1 → 1080p reloads video.src', qualityBtn.getAttribute('aria-label') === '1080p' && videoEl.src === variantUrl('1080p.m3u8'), 'label=' + qualityBtn.getAttribute('aria-label') + ' src=' + videoEl.src);
ev('cycleQuality()');
check('native HLS cycle 2 → 720p reloads video.src', qualityBtn.getAttribute('aria-label') === '720p' && videoEl.src === variantUrl('720p.m3u8'), 'label=' + qualityBtn.getAttribute('aria-label') + ' src=' + videoEl.src);
ev('cycleQuality()');
check('native HLS cycle 3 → 480p reloads video.src', qualityBtn.getAttribute('aria-label') === '480p' && videoEl.src === variantUrl('480p.m3u8'), 'label=' + qualityBtn.getAttribute('aria-label') + ' src=' + videoEl.src);
ev('cycleQuality()');
check('native HLS cycle 4 → Auto reloads master URL', qualityBtn.getAttribute('aria-label') === 'خودکار' && qualityBtn.textContent === '' && videoEl.src === qch.url, 'label=' + qualityBtn.getAttribute('aria-label') + ' src=' + videoEl.src);
getEl('video').canPlayType = () => '';
sandbox.navigator.userAgent = 'Mozilla/5.0 (X11; Linux x86_64)';
// Fetch failure (CORS blocked): the button stays hidden and
// playback is unaffected — play() still loads the master URL.
fetchShouldFail = true;
FakeHls.instances = [];
calls = qualityFetchCalls;
ev('play(__qch)');
await waitQualityFetch(calls, 'failed master fetch settles');
check('quality button hidden when the master fetch fails', qualityBtn.hidden === true);
check('playback unaffected by failed master fetch (master URL loaded)', FakeHls.instances.length === 1 && lastHls().loadedUrl === qch.url, 'instances=' + FakeHls.instances.length + ' url=' + (lastHls() && lastHls().loadedUrl));
fetchShouldFail = false;
sandbox.fetch = realFetch;


// --- 2026-12-11 features (behavior) ---
check('history: play recorded to localStorage', (store.get('msat_history_v1') || '').includes('جم') || (store.get('msat_history_v1') || '').length > 10);
check('history: continue row rendered', getEl('continueSection').hidden === false && getEl('continueRow').children.length > 0);
check('sleep: cycle arms 15 min', (ev('cycleSleep()'), ev('sleepEndsAt') > Date.now()));
check('sleep: countdown badge shows remaining', /^\d+:\d{2}$/.test(getEl('sleepBtn').querySelector('.btn-badge').textContent) && getEl('sleepBtn').querySelector('.btn-badge').hidden === false, getEl('sleepBtn').querySelector('.btn-badge').textContent);
ev('clearSleep()');
check('sleep: cleared back to off', ev('sleepEndsAt') === 0);
check('share: deep link round-trips', (() => {
  const c = { feed: 'fas', name: 'شبکه ۳', url: 'https://example.com/x.m3u8', logo: '', group: 'g', tvgId: 'IRIB3.ir@SD' };
  sandbox.__c = c;
  const enc = ev('encodeChannelLink(__c)');
  sandbox.__enc = enc;
  const dec = ev('decodeChannelLink(__enc)');
  return dec && dec.name === c.name && dec.url === c.url && dec.feed === 'fas';
})());
check('epg: normalize strips شبکه + digits', ev('normalizeEpgName("شبکه ۳ (جایگزین)")') === '3');
check('epg: placeholder filter', ev('isPlaceholderTitle("میان برنامه")') && ev('isPlaceholderTitle("18:00 - 20:00")') && !ev('isPlaceholderTitle("پانتولیگ")'));
check('audio-only: renditions parsed', ev('parseAudioRenditions("#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID=\\"a\\",URI=\\"audio.m3u8\\"", "https://example.com/master.m3u8")')[0] === 'https://example.com/audio.m3u8');
check('radio: feed rows load locally', await (async () => {
  const rows = await ev('getFeedRows("radio")');
  return rows.length === 60 && rows.some((r) => r.name === 'رادیو ایران');
})());

// --- 2026-12-12 recording (morteza08 PR #1) ---
check('recording: icon-only idle, name in aria-label', (() => {
  ev('updateRecBtn()');
  return getEl('recBtn').textContent === '' && getEl('recBtn').getAttribute('aria-label') === 'ضبط';
})(), getEl('recBtn').textContent + '/' + getEl('recBtn').getAttribute('aria-label'));
check('recording: inactive before start', ev('recIsActive()') === false);
check('recording: time/size formatters', ev('recFmtTime(65000)') === '1:05' && ev('recFmtSize(1500000)') === '1.4 MB');


// --- 2026-12-12 quality badges (behavior) ---
check('quality badge: rendered in fas list rows', (() => {
  const found = [];
  const walk = (el) => { if (!el || typeof el !== 'object') return;
    if (String(el.className || '').includes('quality-badge')) found.push(el.textContent);
    (el.children || []).forEach(walk); };
  walk(listEl);
  return found.length > 0 && found.every((t) => /^(4K|1440p|1080p|720p|576p|480p|SD)$/.test(t));
})());
check('quality badge: probed map merged (setQualityMap)', (() => {
  ev('setQualityMap({"https://example.com/q.m3u8": 1080})');
  return ev('channelQuality({name:"Foo",url:"https://example.com/q.m3u8",feed:"fas"}).label') === '1080p';
})());


// --- Live subtitles (behavior) ---
// Apple: segment-fetch audio (tap proven silent on Reza's
// iPhone twice). Android/desktop: Web Audio tap. Fake Worker +
// fake fetch (master/media/TS segment) + fake decodeAudioData.
class FakeAudioNode {
  constructor(name) { this.name = name; this.connections = []; this.disconnects = []; }
  connect(n) { this.connections.push(n); return n; }
  disconnect(n) {
    this.disconnects.push(n || null);
    this.connections = n ? this.connections.filter((x) => x !== n) : [];
  }
}
class FakeAudioContext {
  static instances = [];
  constructor() {
    this.sampleRate = 48000;
    this.state = 'running';
    this.destination = new FakeAudioNode('destination');
    this.audioWorklet = { addModule: async () => {} };
    this.source = null;
    this.sourceCount = 0;
    this.decoded = [];
    FakeAudioContext.instances.push(this);
  }
  createMediaElementSource() {
    this.sourceCount++;
    this.source = new FakeAudioNode('source');
    return this.source;
  }
  createGain() { const n = new FakeAudioNode('gain'); n.gain = { value: 1 }; return n; }
  createScriptProcessor() { return new FakeAudioNode('script'); }
  async resume() { this.state = 'running'; }
  async decodeAudioData(buf) {
    this.decoded.push(new Uint8Array(buf));
    const data = new Float32Array(4 * 48000);
    for (let i = 0; i < data.length; i++) data[i] = 0.2 * Math.sin(i / 20);
    return { numberOfChannels: 1, length: data.length, sampleRate: 48000, getChannelData: () => data };
  }
}
class FakeAudioWorkletNode extends FakeAudioNode {
  static instances = [];
  constructor() {
    super('worklet');
    this.port = { onmessage: null };
    FakeAudioWorkletNode.instances.push(this);
  }
}
class FakeSubtitleWorker {
  static instances = [];
  constructor(url, opts) {
    this.url = url; this.opts = opts; this.messages = []; this.terminated = false;
    FakeSubtitleWorker.instances.push(this);
  }
  postMessage(msg) { this.messages.push(msg); }
  terminate() { this.terminated = true; }
}
sandbox.Worker = FakeSubtitleWorker;
sandbox.AudioWorkletNode = FakeAudioWorkletNode;
sandbox.Blob = Blob;
sandbox.window.AudioContext = FakeAudioContext;
check('subtitles: lazy — no worker/audio graph before tap',
  FakeSubtitleWorker.instances.length === 0 && FakeAudioContext.instances.length === 0
  && ev('subState') === 'off');
check('subtitles: icon-only, name in aria-label', getEl('subtitleBtn').textContent === '' && getEl('subtitleBtn').getAttribute('aria-label') === 'زیرنویس زنده',
  getEl('subtitleBtn').textContent + '/' + getEl('subtitleBtn').getAttribute('aria-label'));

// TS fixture: PAT + PMT (AAC 0x0f pid 0x101) + one audio PES
// carrying two ADTS frames.
function tsPacket(pid, pusi, payload) {
  const pkt = new Uint8Array(188).fill(0xff);
  pkt[0] = 0x47;
  pkt[1] = (pusi ? 0x40 : 0) | ((pid >> 8) & 0x1f);
  pkt[2] = pid & 0xff;
  pkt[3] = 0x10;
  pkt.set(payload.subarray(0, 184), 4);
  return pkt;
}
function makeTsSegment() {
  const pat = tsPacket(0, true, new Uint8Array([0, 0, 0xb0, 0x0d, 0, 1, 0xc1, 0, 0, 0, 1, 0xe1, 0x00, 0, 0, 0, 0]));
  // PMT pid 0x100: one stream, type 0x0f, pid 0x101
  const pmt = tsPacket(0x100, true, new Uint8Array([
    0, 0x02, 0xb0, 0x12, 0, 1, 0xc1, 0, 0, 0xe1, 0x01, 0xf0, 0x00,
    0x0f, 0xe1, 0x01, 0xf0, 0x00, 0, 0, 0, 0,
  ]));
  const adtsFrame = (fill) => {
    const f = new Uint8Array(20).fill(fill);
    f[0] = 0xff; f[1] = 0xf1; f[2] = 0x50; // LC, 48kHz idx 4? (0x50>>2)&f=4
    f[3] = 0x80; // ch=2 -> (1<<6)
    f[4] = 0; f[5] = (20 << 5) & 0xff; f[3] |= (20 >> 11) & 3; f[4] = (20 >> 3) & 0xff;
    f[6] = 0xfc;
    return f;
  };
  const pesHeader = new Uint8Array([0, 0, 1, 0xc0, 0, 0, 0x80, 0x80, 5, 0x21, 0, 1, 0, 1]);
  const pes = new Uint8Array(pesHeader.length + 40);
  pes.set(pesHeader, 0);
  pes.set(adtsFrame(0x11), pesHeader.length);
  pes.set(adtsFrame(0x22), pesHeader.length + 20);
  const audio = tsPacket(0x101, true, pes);
  const out = new Uint8Array(188 * 3);
  out.set(pat, 0); out.set(pmt, 188); out.set(audio, 376);
  return out;
}
sandbox.__tsSeg = makeTsSegment();
check('subtitles: TS demux extracts ADTS audio',
  (() => {
    const d = ev('subtitleDemuxTsAudio(__tsSeg)');
    return !!d && d.audioType === 0x0f && d.bytes.length >= 40
      && d.bytes[0] === 0xff && d.bytes[20] === 0xff;
  })());
check('subtitles: master parser picks lowest variant',
  ev(`parseSubtitleMaster('#EXTM3U\\n#EXT-X-STREAM-INF:BANDWIDTH=2000000\\nhi.m3u8\\n#EXT-X-STREAM-INF:BANDWIDTH=400000\\nlo.m3u8\\n', 'https://example.com/live.m3u8')`)
    === 'https://example.com/lo.m3u8');
check('subtitles: media parser seq/target/map',
  (() => {
    const m = ev(`parseSubtitleMedia('#EXTM3U\\n#EXT-X-TARGETDURATION:6\\n#EXT-X-MEDIA-SEQUENCE:100\\n#EXTINF:6,\\na.ts\\n#EXTINF:6,\\nb.ts\\n', 'https://example.com/lo.m3u8')`);
    return m.target === 6 && m.segments.length === 2
      && m.segments[0].seq === 100 && m.segments[1].url === 'https://example.com/b.ts';
  })());

sandbox.__subch = { id: 'fas|https://example.com/live.m3u8', feed: 'fas', name: 'شبکه تست', url: 'https://example.com/live.m3u8', logo: '', group: '', tvgId: null };
ev('currentChannel = __subch');
sandbox.navigator.userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
FakeHls.instances = [];
videoEl.canPlayType = (t) => (String(t).includes('mpegurl') ? 'maybe' : '');
ev('hls = null; currentStreamUrl = __subch.url');
videoEl.src = sandbox.__subch.url;
videoEl.crossOrigin = null;
videoEl.paused = false;
videoEl.ended = false;
videoEl.readyState = 4;
videoEl.currentTime = 0;
const __subRealFetch = sandbox.fetch;
const __fetched = [];
sandbox.fetch = async (url) => {
  __fetched.push(String(url));
  if (String(url).endsWith('/live.m3u8')) {
    return { ok: true, text: async () => '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000000\nhi.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=400000\nlo.m3u8\n' };
  }
  if (String(url).endsWith('/lo.m3u8')) {
    return { ok: true, text: async () => '#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXT-X-MEDIA-SEQUENCE:10\n#EXTINF:4,\ns10.ts\n#EXTINF:4,\ns11.ts\n#EXTINF:4,\ns12.ts\n' };
  }
  if (String(url).endsWith('.ts')) {
    return { ok: true, arrayBuffer: async () => sandbox.__tsSeg.buffer.slice(0) };
  }
  return __subRealFetch(url);
};
await ev('toggleSubtitles()');
const subWorker = FakeSubtitleWorker.instances[0];
const subCtx = FakeAudioContext.instances[0];
check('subtitles: tap creates module worker + load message',
  !!subWorker && subWorker.url.startsWith('subtitles-worker.js?v=') && subWorker.opts.type === 'module'
  && subWorker.messages.some((m) => m.type === 'load') && ev('subState') === 'loading');
check('subtitles: Apple segment mode — video untouched, no tap/hls force',
  ev('subtitleSegmentMode()') === true && ev('subForceHls') === false
  && FakeHls.instances.length === 0 && videoEl.src === sandbox.__subch.url
  && !!subCtx && subCtx.sourceCount === 0 && ev('subCaptureConnected') === false);
subWorker.onmessage({ data: { type: 'progress', file: 'onnx/encoder_model_quantized.onnx', loaded: 50, total: 100 } });
check('subtitles: download progress on button only, nothing over video',
  ev('subProgressPct') === 50 && getEl('subtitleOverlay').hidden === true
  && getEl('subtitleText').textContent === ''
  && getEl('subtitleBtn').querySelector('.btn-badge').textContent.includes('۵۰'),
  getEl('subtitleText').textContent + ' / ' + getEl('subtitleBtn').querySelector('.btn-badge').textContent);
subWorker.onmessage({ data: { type: 'ready' } });
for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
check('subtitles: ready starts segment fetch (lowest variant, live edge)',
  ev('subState') === 'on' && __fetched.some((u) => u.endsWith('/lo.m3u8'))
  && __fetched.some((u) => u.endsWith('/s11.ts'))
  && __fetched.some((u) => u.endsWith('/s12.ts'))
  && !__fetched.some((u) => u.endsWith('/s10.ts'))
  && getEl('subtitleOverlay').hidden === true
  && !getEl('subtitleText').textContent.includes('گوش دادن'),
  __fetched.join(','));
const transcribeMsg = subWorker.messages.find((m) => m.type === 'transcribe');
check('subtitles: segment PCM window downsampled to 16kHz for worker',
  !!transcribeMsg && transcribeMsg.audio.length === 128000 && ev('subBusy') === true
  && transcribeMsg.language === 'auto' && transcribeMsg.task === 'transcribe'
  && subCtx.decoded.length === 2 && subCtx.decoded[0][0] === 0xff);
// Settings (2026-12-14): persist + apply; Iran Intl CORS channel
// shows record/CC/gear.
ev("subSettings.lang = 'en'; subSettings.output = 'en'; subSettings.size = 'large'; saveSubtitleSettings(); renderSubtitleSettings();");
check('subtitles: settings persisted to localStorage + size applied',
  JSON.parse(store.get('msat_sub_settings_v1')).lang === 'en'
  && JSON.parse(store.get('msat_sub_settings_v1')).output === 'en'
  && getEl('subtitleText').style.fontSize === '22px'
  && getEl('subtitleOverlay').dir === 'ltr');
ev("subSettings.lang = 'auto'; subSettings.output = 'same'; subSettings.size = 'medium'; saveSubtitleSettings(); renderSubtitleSettings();");
check('subtitles: downsample unit (48k -> 16k)',
  ev('subtitleDownsample(new Float32Array(48000).fill(0.1), 48000).length') === 16000);
subWorker.onmessage({ data: { type: 'result', id: transcribeMsg.id, text: 'این یک زیرنویس آزمایشی است', ms: 10 } });
check('subtitles: caption rendered in overlay',
  getEl('subtitleOverlay').hidden === false
  && getEl('subtitleText').textContent === 'این یک زیرنویس آزمایشی است'
  && ev('subBusy') === false);
await ev('toggleSubtitles()');
check('subtitles: toggle off stops segments, video untouched',
  ev('subState') === 'off' && ev('subSegTimer') === null
  && videoEl.src === sandbox.__subch.url
  && subWorker.terminated === false && getEl('subtitleOverlay').hidden === true);
sandbox.__iranIntl = { id: 'fas|https://d234zyvf3b6a4t.cloudfront.net/out/v1/abe3211a88b84dafa7a48b8fb2678895/index.m3u8', feed: 'fas', name: 'ایران اینترنشنال', url: 'https://d234zyvf3b6a4t.cloudfront.net/out/v1/abe3211a88b84dafa7a48b8fb2678895/index.m3u8', logo: '', group: 'اخبار', tvgId: null };
ev('play(__iranIntl)');
check('subtitles: Iran International shows record + CC + gear buttons',
  getEl('recBtn').hidden === false && getEl('subtitleBtn').hidden === false
  && getEl('subSettingsBtn').hidden === false && getEl('vlcBtn').hidden === true);
// Gear tap toggles the settings panel; selects update settings.
getEl('subSettings').hidden = true;
(getEl('subSettingsBtn')._listeners.click || []).forEach((fn) => fn());
check('subtitles: gear tap opens settings panel', getEl('subSettings').hidden === false);
getEl('subLangSelect').value = 'en';
(getEl('subLangSelect')._listeners.change || []).forEach((fn) => fn());
check('subtitles: language select applies + persists',
  ev('subSettings.lang') === 'en'
  && JSON.parse(store.get('msat_sub_settings_v1')).lang === 'en');
ev("subSettings.lang = 'auto'; saveSubtitleSettings(); renderSubtitleSettings();");
(getEl('subSettingsBtn')._listeners.click || []).forEach((fn) => fn());
check('subtitles: gear tap again closes settings panel', getEl('subSettings').hidden === true);
// Known no-CORS channel: immediate honest message, no fetch.
sandbox.__nocorsCh = { id: 'fas|https://cp12.adabmedia.com/hls/live1/stream.m3u8', feed: 'fas', name: 'جم سریس (سرور ایران)', url: 'https://cp12.adabmedia.com/hls/live1/stream.m3u8', logo: '', group: '', tvgId: null };
ev('currentChannel = __nocorsCh; currentStreamUrl = __nocorsCh.url');
videoEl.src = sandbox.__nocorsCh.url;
videoEl.paused = false;
await ev('toggleSubtitles()');
check('subtitles: no-CORS channel fails immediately, playback untouched',
  ev('subState') === 'error' && videoEl.src === sandbox.__nocorsCh.url
  && getEl('subtitleText').textContent.includes('در دسترس نیست'));
sandbox.fetch = __subRealFetch;
// Android/desktop tap path: hls.js playing, capture tap, silence verdict.
sandbox.navigator.userAgent = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';
ev('currentChannel = __subch; currentStreamUrl = __subch.url; hls = {};');
videoEl.src = sandbox.__subch.url;
videoEl.paused = false;
await ev('toggleSubtitles()');
const tapCtx = FakeAudioContext.instances[FakeAudioContext.instances.length - 1];
check('subtitles: Android tap path connects capture, audible path kept',
  ev('subState') === 'on' && ev('subtitleSegmentMode()') === false
  && ev('subCaptureConnected') === true
  && tapCtx.source.connections.includes(tapCtx.destination));
sandbox.__silence = new Float32Array(4 * 48000);
videoEl.currentTime = 20;
ev('handleSubtitlePcm(__silence)');
check('subtitles: silent tap verdict (honest message, capture stopped)',
  ev('subState') === 'error' && ev('subCaptureConnected') === false
  && getEl('subtitleText').textContent.includes('در دسترس نیست')
  && tapCtx.source.connections.length === 1
  && tapCtx.source.connections[0] === tapCtx.destination
  && !String(statusEl.textContent).includes('در دسترس نیست'));
await ev('toggleSubtitles()');
check('subtitles: retry after silence restarts tap', ev('subState') === 'on'
  && ev('subCaptureConnected') === true);
await ev('toggleSubtitles()');
ev('hls = null');
check('subtitles: final toggle off clean', ev('subState') === 'off');
sandbox.navigator.userAgent = 'Mozilla/5.0 (X11; Linux x86_64)';

// --- 2026-12-12 CORS fallback chain (behavior) ---
// No-CORS channels are visible where native HLS is capable (this
// sandbox), play via direct video.src (no hls.js, no quality
// fetch), hide record/subtitles, show the VLC tool, and land on
// the [VLC][منبع دیگه][گزارش] panel when the native attempt fails.
getEl('video').canPlayType = (t) => (String(t).includes('mpegurl') ? 'maybe' : '');
check('cors: capability detected (native HLS)', ev('NATIVE_HLS_CAPABLE') === true);
const gemSeries = ev('feedCache.get("fas").rows.find(r => r.name.includes("جم سریس"))');
check('seed: جم سریس (cp12, no-CORS) in fas rows', !!gemSeries);
sandbox.__gem = gemSeries;
check('cors: جم سریس visible with native-HLS capability',
  ev('visibleRows(feedCache.get("fas").rows).some(r => r.url === __gem.url)'));
check('cors: جم سریس is a known no-CORS url', ev('isNoCorsUrl(__gem.url)') === true);
FakeHls.instances = [];
videoEl.readyState = 4; // buffered: watchdog must not fail it
ev('play(__gem)');
check('cors: native attempt sets video.src, no hls.js instance',
  videoEl.src === gemSeries.url && FakeHls.instances.length === 0,
  'src=' + videoEl.src + ' hls=' + FakeHls.instances.length);
check('cors: VLC tool shown, record/subtitles/quality hidden',
  getEl('vlcBtn').hidden === false && getEl('recBtn').hidden === true
  && getEl('subtitleBtn').hidden === true && getEl('qualityBtn').hidden === true);
await new Promise((r) => setTimeout(r, 150));
check('cors: buffered native attempt does not fail', getEl('failActions').hidden === true);
// Watchdog failure: shrink the window, no buffered data -> panel.
ev('NATIVE_ATTEMPT_TIMEOUT_MS = 30');
videoEl.readyState = 0;
ev('play(__gem)');
await new Promise((r) => setTimeout(r, 250));
check('cors: watchdog failure shows [VLC][alt][report] panel',
  getEl('failActions').hidden === false && getEl('vlcFailBtn').hidden === false
  && getEl('altBtn').hidden === false && getEl('reportFailBtn').hidden === false,
  'failActions.hidden=' + getEl('failActions').hidden);
check('cors: failure status mentions VLC', String(statusEl.textContent).includes('VLC'),
  JSON.stringify(statusEl.textContent));
// Proxy wiring ships disabled: no button in the panel, playViaProxy
// is a no-op, zero behavior change until PROXY_BASE is set.
check('proxy: disabled by default (PROXY_BASE empty, button hidden)',
  ev('PROXY_BASE') === '' && getEl('proxyFailBtn').hidden === true);
ev('playViaProxy()');
check('proxy: playViaProxy inert while disabled', ev('proxyMode') === false);
ev('NATIVE_ATTEMPT_TIMEOUT_MS = 8000');
// VLC deep-link formats per platform (pure function).
check('vlc: android intent url',
  ev('vlcUrlFor("https://cp12.adabmedia.com/hls/live1/stream.m3u8", "android")')
    .startsWith('intent://cp12.adabmedia.com/hls/live1/stream.m3u8#Intent;scheme=https;package=org.videolan.vlc;type=video/*;'));
check('vlc: ios x-callback url',
  ev('vlcUrlFor("https://cp12.adabmedia.com/hls/live1/stream.m3u8", "ios")')
    === 'vlc-x-callback://x-callback-url/stream?url=https%3A%2F%2Fcp12.adabmedia.com%2Fhls%2Flive1%2Fstream.m3u8');
check('vlc: desktop vlc:// url',
  ev('vlcUrlFor("https://cp12.adabmedia.com/hls/live1/stream.m3u8", "other")')
    === 'vlc://https://cp12.adabmedia.com/hls/live1/stream.m3u8');
// Dormant iframe embed: renders iframe, hides video + data tools;
// switching back to a stream channel tears it down and restores.
sandbox.__embedCh = { id: 'fas|https://example.com/x.m3u8', feed: 'fas', name: 'Embed TV', url: 'https://example.com/x.m3u8', logo: '', group: '', tvgId: null, embed: 'https://example.com/player' };
ev('play(__embedCh)');
check('embed: iframe shown with embed url, video hidden',
  getEl('embedFrame').hidden === false && getEl('embedFrame').src === 'https://example.com/player'
  && videoEl.hidden === true);
check('embed: vlc/record/subtitles hidden',
  getEl('vlcBtn').hidden === true && getEl('recBtn').hidden === true
  && getEl('subtitleBtn').hidden === true);
ev('play(__qch)');
check('embed: stream channel tears iframe down, tools restored',
  getEl('embedFrame').hidden === true && videoEl.hidden === false
  && getEl('recBtn').hidden === false && getEl('subtitleBtn').hidden === false
  && getEl('vlcBtn').hidden === true);

// --- 2026-12-12 sticky playback-error regression (Reza's iPhone) ---
// One dead channel used to poison every later selection: the error
// queued by the failed/reset load dispatched after the NEXT channel
// installed its onerror handler, so even working channels showed
// the same failure panel until the native big-play button was
// tapped. Simulate that exact event order on the iOS native path.
{
  const fireVideo = (type) => {
    [...(videoEl._listeners[type] || [])].forEach((fn) => fn({ type }));
    const prop = videoEl['on' + type];
    if (typeof prop === 'function') prop({ type });
  };
  const mkCh = (name, slug) => ({
    id: 'fas|https://example.com/' + slug + '.m3u8', feed: 'fas', name,
    url: 'https://example.com/' + slug + '.m3u8', logo: '', group: '', tvgId: null,
  });
  sandbox.fetch = async (url, opts) => {
    if (String(url).toLowerCase().includes('.m3u8')) {
      return { ok: true, text: async () => MASTER_1 };
    }
    return realFetch(url, opts);
  };
  sandbox.navigator.userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
  videoEl.canPlayType = (t) => (String(t).includes('mpegurl') ? 'maybe' : '');
  videoEl.play = () => Promise.resolve();

  // Channel A genuinely fails after its own loadstart.
  sandbox.__failA = mkCh('کانال خراب الف', 'fail-a');
  ev('play(__failA)');
  videoEl.currentSrc = sandbox.__failA.url;
  videoEl.error = null;
  videoEl.networkState = 2;
  fireVideo('loadstart');
  videoEl.error = { code: 4 };
  videoEl.networkState = 3;
  fireVideo('error');
  check('sticky-error: channel A failure shows the panel',
    getEl('failActions').hidden === false && String(statusEl.textContent).includes('پخش نشد'),
    JSON.stringify(statusEl.textContent));

  // Working channel B: a stale error from A/reset dispatching
  // before B's loadstart must be ignored — no big-play tap needed.
  sandbox.__workB = mkCh('کانال سالم ب', 'work-b');
  ev('play(__workB)');
  check('sticky-error: selecting B clears the failure panel',
    getEl('failActions').hidden === true && getEl('idleOverlay').hidden === true);
  videoEl.currentSrc = sandbox.__workB.url;
  videoEl.error = null;
  videoEl.networkState = 2;
  fireVideo('error'); // stale, queued by A's failed/reset load
  check('sticky-error: stale error does not fail working channel B',
    getEl('failActions').hidden === true && !String(statusEl.textContent).includes('پخش نشد'),
    JSON.stringify(statusEl.textContent));
  fireVideo('loadstart');
  videoEl.paused = false;
  videoEl.readyState = 4;
  fireVideo('playing');
  check('sticky-error: B plays immediately after A failed',
    getEl('failActions').hidden === true
    && String(statusEl.textContent).includes('کانال سالم ب'),
    JSON.stringify(statusEl.textContent));

  // Failing channel C still fails on its own merits, once.
  sandbox.__failC = mkCh('کانال خراب ج', 'fail-c');
  ev('play(__failC)');
  videoEl.currentSrc = sandbox.__failC.url;
  videoEl.error = null;
  videoEl.networkState = 2;
  fireVideo('error'); // stale again: ignored
  check('sticky-error: stale error ignored before C loadstart',
    getEl('failActions').hidden === true);
  fireVideo('loadstart');
  videoEl.error = { code: 4 };
  videoEl.networkState = 3;
  fireVideo('error');
  const failStatusC = String(statusEl.textContent);
  fireVideo('error'); // duplicate from the same dead stream
  check('sticky-error: C shows its own failure once',
    getEl('failActions').hidden === false && failStatusC.includes('پخش نشد')
    && String(statusEl.textContent) === failStatusC,
    JSON.stringify(statusEl.textContent));

  // A play() promise from the previous channel rejecting AFTER the
  // next channel was selected (AbortError from the reset) must not
  // fail the new channel either.
  let rejectPrev = null;
  videoEl.play = () => new Promise((_, rej) => { rejectPrev = rej; });
  sandbox.__prevD = mkCh('کانال قبلی د', 'prev-d');
  ev('play(__prevD)');
  videoEl.play = () => Promise.resolve();
  sandbox.__workE = mkCh('کانال سالم ه', 'work-e');
  ev('play(__workE)');
  videoEl.currentSrc = sandbox.__workE.url;
  videoEl.error = null;
  videoEl.networkState = 2;
  rejectPrev(new Error('AbortError: interrupted by a new load request'));
  await new Promise((r) => setTimeout(r, 50));
  check('sticky-error: stale play() rejection does not fail new channel',
    getEl('failActions').hidden === true && !String(statusEl.textContent).includes('پخش نشد'),
    JSON.stringify(statusEl.textContent));
  fireVideo('loadstart');
  videoEl.paused = false;
  videoEl.readyState = 4;
  fireVideo('playing');
  check('sticky-error: new channel plays after stale rejection',
    String(statusEl.textContent).includes('کانال سالم ه'),
    JSON.stringify(statusEl.textContent));

  sandbox.fetch = realFetch;
  sandbox.navigator.userAgent = 'Mozilla/5.0 (X11; Linux x86_64)';
  videoEl.error = null;
  videoEl.networkState = 0;
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
