// TV smoke test — runs the REAL static/tv/app.js in a stubbed browser
// (node:vm) against a local HTTP server serving static/ on
// 127.0.0.1:8932, plus the real playlist origins for feed fetches.
// Usage: node static/tests/tv-smoke.mjs
// Asserts: init loads the fas feed end-to-end (real fetch + parse),
// the grid renders, D-pad keys move focus (ArrowRight/Down/Left/Up,
// Up from the first row reaches the chips, Up again reaches the
// language button), Enter plays a channel (player overlay opens),
// Back/Escape returns to the grid, number keys jump to a feed chip,
// and «منبع دیگه» switches to the sdm alternate for شبکه 1.

import { readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const STATIC = join(ROOT, 'static');
const TV = join(STATIC, 'tv');
const PORT = 8932;
const BASE = 'http://127.0.0.1:' + PORT + '/';

let passed = 0;
let failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log('ok   ' + name); }
  else { failed++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

// --- tiny static file server for static/ ---
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.m3u': 'audio/x-mpegurl', '.png': 'image/png' };
const server = createServer((req, res) => {
  try {
    const p = decodeURIComponent(new URL(req.url, BASE).pathname).replace(/^\/+/, '');
    const file = join(STATIC, p);
    if (!existsSync(file) || !file.startsWith(STATIC)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(readFileSync(file));
  } catch (e) { res.writeHead(500); res.end(); }
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

// --- minimal DOM stubs (same shape as dom-smoke, plus a recorded
// keydown listener so the test can dispatch real D-pad keys) ---
function makeEl(tag = 'div') {
  const el = {
    tagName: tag.toUpperCase(),
    children: [],
    style: {},
    dataset: {},
    _classes: new Set(),
    classList: {
      add(c) { el._classes.add(c); },
      remove(c) { el._classes.delete(c); },
      toggle(c, force) { if (force === undefined) { if (el._classes.has(c)) el._classes.delete(c); else el._classes.add(c); } else if (force) el._classes.add(c); else el._classes.delete(c); },
      contains(c) { return el._classes.has(c); },
    },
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
    focus() {},
    canPlayType() { return ''; },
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

const listeners = {};
const store = new Map();
const sandbox = {
  console,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  AbortController,
  URL,
  navigator: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) SmartTV', language: 'fa-IR' },
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
  },
  document: {
    title: '',
    documentElement: makeEl('html'),
    getElementById: (id) => getEl(id),
    createElement: (tag) => makeEl(tag),
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
  },
  window: null,
  fetch: (url, opts) => {
    // Pages-hosted M3Us (darknama*.m3u) resolve to the LOCAL static/
    // files, so the test verifies the new files before they are
    // synced to Pages; every other origin fetches for real.
    const PAGES = 'https://mahvareh-online.github.io/app/';
    let abs = String(url);
    if (abs.startsWith(PAGES)) abs = BASE + abs.slice(PAGES.length);
    else if (!abs.startsWith('http')) abs = BASE + abs.replace(/^\.\.\//, '');
    return fetch(abs, opts);
  },
};
sandbox.window = {
  addEventListener() {},
  innerWidth: 1920,
  innerHeight: 1080,
  open() {},
  Hls: undefined,
  scrollY: 0,
  __scrollToCalls: [],
  scrollTo(x, y) { this.__scrollToCalls.push([x, y]); this.scrollY = y; },
};
sandbox.window.window = sandbox.window;
sandbox.self = sandbox.window;
vm.createContext(sandbox);

// Dispatch a synthetic keydown through the app's real document handler.
function key(k) {
  (listeners.keydown || []).forEach((fn) => fn({ key: k, preventDefault() {} }));
}
function keyCodeOnly23() {
  (listeners.keydown || []).forEach((fn) => fn({ keyCode: 23, preventDefault() {} }));
}

// Load data.js then tv/app.js (same order as tv/index.html).
for (const f of ['data.js', 'tv/app.js']) {
  vm.runInContext(readFileSync(join(STATIC, f), 'utf-8'), sandbox, { filename: f });
}

async function waitFor(cond, timeoutMs, label) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (cond()) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  console.log('TIMEOUT waiting for: ' + label);
  return false;
}

const ev = (code) => vm.runInContext(code, sandbox);
const gridEl = getEl('grid');
const chipsEl = getEl('chips');
const statusEl = getEl('status');
const countEl = getEl('count');
const overlayEl = getEl('playerOverlay');
const emptyEl = getEl('empty');

// Initial load (2026-12-12): skeleton placeholder tiles while the
// first feed fetch is in flight — NOT the «چیزی پیدا نشد» empty
// text. init() renders synchronously up to its first await.
check('initial load shows skeleton tiles', gridEl.children.length === 12
  && gridEl.children.every((c) => String(c.children[0].className).includes('skel-tile')),
  'got ' + gridEl.children.length + ' children');
check('initial load hides the empty text', emptyEl.hidden === true);

await waitFor(() => gridEl.children.length === 60, 30000, 'fas feed grid to render');
check('fas feed rendered (first page, 60 tiles)', gridEl.children.length === 60, 'got ' + gridEl.children.length);
check('skeleton gone after load', !gridEl.children.some((c) => String(c.children[0].className).includes('skel-tile')));
check('empty text stays hidden with tiles present', emptyEl.hidden === true);
// The TV sandbox has no native HLS (canPlayType ''), so the no-CORS
// filter applies — 166 no-CORS rows are hidden (abntv GEM family,
// cp12.adabmedia.com, piraxy.tamashaland.com, Iran International
// alternates, Telewebion Aburayhan alternates added 2026-12-11; the
// VOA alternate has CORS * so it stays visible): 524 - 166 = 358 (2026-12-14 deep search +54 rows, 34 native-only).
// A TV browser WITH native HLS shows all 524 and attempts them
// natively (watchdog below); Android phones do the same since
// 2026-12-12.
check('count text shows 358 (524 minus 166 no-CORS rows)', String(countEl.textContent).includes('۳۵۸'), JSON.stringify(countEl.textContent));
check('status cleared after load', statusEl.textContent === '', JSON.stringify(statusEl.textContent));
check('chips rendered: advanced filter + fav + 194 feeds', chipsEl.children.length === 196, 'got ' + chipsEl.children.length);
check('cols is 6 at 1920px wide', ev('cols') === 6, 'got ' + ev('cols'));
check('chip order: filter, fav, Iran, movies, entertainment, news', ev("chipEls.slice(0,6).map(c=>c._feedKey).join(',')") === 'adv,fav,fas,movies,entertainment,news', ev("chipEls.slice(0,6).map(c=>c._feedKey).join(',')"));
ev('openAdvMenu()');
check('adv menu opens with 5 rows (3 axes + show + clear)', ev('advMenuOpen') === true && ev('advMenuEls.length') === 5 && ev('focusZone') === 'advMenu');
key('ArrowRight');
check('adv menu: arrow cycles the country value', ev('advDraft.country') !== '');
key('Escape');
check('adv menu: Back closes without applying', ev('advMenuOpen') === false && ev('advSel.country') === '' && ev('focusZone') === 'chips');
ev("setFocus('grid', 0)");
check('initial focus: grid, first tile', ev('focusZone') === 'grid' && ev('focusIndex') === 0);
check('focused tile has the focus ring', gridEl.children[0].children[0].classList.contains('focused'));

// D-pad across the grid. Language is fa (RTL): index 0 is the
// RIGHTMOST tile, so ArrowLeft (visually left) is index+1 and
// ArrowRight is index-1. (Reza's TV 2026-12-13: arrows were
// reversed — left went right.)
key('ArrowLeft');
check('RTL ArrowLeft moves focus visually left to tile 1', ev('focusIndex') === 1);
key('ArrowDown');
check('ArrowDown moves one row (tile 7)', ev('focusIndex') === 7, 'got ' + ev('focusIndex'));
key('ArrowRight');
check('RTL ArrowRight moves focus visually right to tile 6', ev('focusIndex') === 6);
key('ArrowUp');
check('ArrowUp moves back to tile 0', ev('focusIndex') === 0);
key('ArrowRight');
check('RTL ArrowRight clamps at the rightmost tile (focus never lost)', ev('focusZone') === 'grid' && ev('focusIndex') === 0);
// LTR is the mirror image: ArrowRight is index+1, ArrowLeft index-1.
ev("applyLang('en')");
key('ArrowRight');
check('LTR ArrowRight moves focus to tile 1', ev('focusIndex') === 1);
key('ArrowLeft');
check('LTR ArrowLeft moves focus back to tile 0', ev('focusIndex') === 0);
ev("applyLang('fa')");

// Up from the first row reaches the chips, then the language button.
key('ArrowUp');
check('ArrowUp from first row moves to search', ev('focusZone') === 'search' && ev('focusIndex') === 0);
key('ArrowUp');
check('ArrowUp from search moves to chips', ev('focusZone') === 'chips');
key('ArrowUp');
check('ArrowUp from chips moves to language button', ev('focusZone') === 'lang');
key('ArrowDown');
check('ArrowDown from language button returns to chips', ev('focusZone') === 'chips');
key('ArrowDown');
check('ArrowDown from chips moves to search', ev('focusZone') === 'search');
key('ArrowDown');
check('ArrowDown from search returns to grid', ev('focusZone') === 'grid' && ev('focusIndex') === 0);

// Language menu (Reza's TV 2026-12-13: the native <select> never
// opened for D-pad Enter, button looked dead). Enter on the
// language button opens the custom menu on the current language;
// up/down walk it, Enter applies + persists, Back closes unchanged,
// focus returns to the language button every time.
{
  const langMenuEl = getEl('langMenu');
  ev("setFocus('lang', 0)");
  key('Enter');
  check('lang menu: Enter opens menu with 5 options', ev('langMenuOpen') === true
    && langMenuEl.hidden === false && ev('langMenuEls.length') === 5);
  check('lang menu: focus starts on current language (fa)', ev('focusZone') === 'langMenu'
    && ev('focusIndex') === 0 && ev('langMenuEls[0].classList.contains("current")')
    && ev('langMenuEls[0].classList.contains("focused")'));
  key('ArrowDown');
  check('lang menu: ArrowDown moves to English', ev('focusIndex') === 1
    && ev('langMenuEls[1].classList.contains("focused")'));
  key('Enter');
  check('lang menu: Enter applies English and closes', ev('lang') === 'en'
    && ev('langMenuOpen') === false && langMenuEl.hidden === true);
  check('lang menu: focus returns to language button, label updated',
    ev('focusZone') === 'lang' && getEl('langBtnLabel').textContent.includes('English')
    && store.get('msat_lang') === 'en' && sandbox.document.documentElement.dir === 'ltr');
  key('Enter');
  check('lang menu: reopening highlights English', ev('focusIndex') === 1
    && ev('langMenuEls[1].classList.contains("current")'));
  key('ArrowUp');
  key('Enter');
  check('lang menu: back to Persian', ev('lang') === 'fa' && ev('langMenuOpen') === false
    && getEl('langBtnLabel').textContent.includes('فارسی') && store.get('msat_lang') === 'fa');
  // Back/Escape closes without changing the language.
  key('Enter');
  key('ArrowDown');
  key('Escape');
  check('lang menu: Escape closes unchanged, focus on button', ev('lang') === 'fa'
    && ev('langMenuOpen') === false && ev('focusZone') === 'lang');
  // Android hardware Back routes through __mahvarehHandleBack.
  key('Enter');
  check('lang menu: Android Back closes menu, consumed',
    sandbox.window.__mahvarehHandleBack() === true && ev('langMenuOpen') === false
    && ev('focusZone') === 'lang');
  // Mouse / air-mouse: button click toggles, option click applies.
  getEl('langBtn')._listeners.click[0]();
  check('lang menu: button click opens menu', ev('langMenuOpen') === true);
  ev('langMenuEls[1]._listeners.click[0]()');
  check('lang menu: option click applies English', ev('lang') === 'en' && ev('langMenuOpen') === false);
  getEl('langBtn')._listeners.click[0]();
  ev('langMenuEls[0]._listeners.click[0]()');
  check('lang menu: option click back to Persian', ev('lang') === 'fa' && ev('focusZone') === 'lang');
  ev("setFocus('grid', 0)");
}

// Round 5 scroll-to-top (Reza's TV 2026-12-13: go down in the
// grid, come back up, header title/subtitle stay cropped at the
// top edge). Deep focus, then up into the top zones / first row,
// must pin the page to scrollY 0.
ev("setFocus('grid', 59)");
sandbox.window.scrollY = 2400;
sandbox.window.__scrollToCalls.length = 0;
ev("setFocus('chips', 0)");
check('round5: focus into chips pins page to top', sandbox.window.scrollY === 0
  && sandbox.window.__scrollToCalls.some(([x, y]) => x === 0 && y === 0),
  'scrollY=' + sandbox.window.scrollY);
sandbox.window.scrollY = 2400;
ev("setFocus('grid', 3)"); // first row
check('round5: first grid row pins page to top', sandbox.window.scrollY === 0,
  'scrollY=' + sandbox.window.scrollY);
sandbox.window.scrollY = 2400;
sandbox.window.__scrollToCalls.length = 0;
ev("setFocus('grid', 30)"); // deep row: no forced top
check('round5: deep grid row does not force page top',
  !sandbox.window.__scrollToCalls.some(([x, y]) => x === 0 && y === 0));
ev("setFocus('grid', 0)");

// Search: typing in the field searches ALL feeds; clearing it
// restores the current feed. (The input listener is a no-op in the
// sandbox DOM, so the test calls runSearch directly — the same
// function the debounced input handler calls.)
const searchInputEl = getEl('searchInput');
const searchClearEl = getEl('searchClear');
check('search field exists with Persian placeholder', !!searchInputEl && (searchInputEl.placeholder || '').includes('جستجو'));
check('search clear button starts hidden', searchClearEl.hidden === true);
await ev('runSearch("شبکه 1")');
await waitFor(() => ev('channels.length') > 0, 30000, 'search results for شبکه 1');
check('search shows only matching channels', ev('channels.length') > 0 && ev('channels.every(c => c.name.includes("شبکه 1"))'));
check('search clear button appears once there is a query', searchClearEl.hidden === false);
// Clear the search: the Iran feed comes back.
ev('clearSearch()');
await waitFor(() => ev('searchQuery') === '' && ev('channels.length') > 100, 30000, 'feed restored after clear');
check('clear restores the feed', ev('searchQuery') === '' && ev('channels.length') > 100);
check('search clear button hides again', searchClearEl.hidden === true);

// Number key jumps to a feed chip.
const thirdChipKey = ev('chipEls[3]._feedKey'); // chip 0 is the advanced filter
key('3');
check('number key 3 selects the 3rd feed chip', ev('currentFeed') === thirdChipKey, 'got ' + ev('currentFeed') + ', want ' + thirdChipKey);
await waitFor(() => ev('feedPhase') === 'ready' && ev('channels.length') > 0 && ev('currentFeed') === thirdChipKey, 30000, 'third feed to load');
// Back to the Iran feed for the play test.
key('2');
await waitFor(() => ev('feedPhase') === 'ready' && ev('channels.length') > 100 && ev('currentFeed') === 'fas', 30000, 'fas feed to reload');

// Enter plays the focused channel; Back returns to the grid.
key('Enter');
check('Enter plays the focused channel (player opens)', ev('playerOpen') === true && overlayEl.hidden === false);
check('currentChannel is set', !!(ev('currentChannel') && ev('currentChannel').name));
check('player focus defaults to Back', ev('focusZone') === 'player' && ev('focusedElement()') === getEl('backBtn'));
key('Escape');
check('Back/Escape closes the player', ev('playerOpen') === false && overlayEl.hidden === true);
check('Back returns focus to the played tile', ev('focusZone') === 'grid' && ev('focusIndex') === 0);

// Exit button: a floating ✕ in the top corner of the player, always
// visible even when the TV crops the bottom bar (overscan). It is
// part of the player D-pad zone (after Back) and exits on Enter.
const exitBtnEl = getEl('exitBtn');
check('exit button exists in the player', !!exitBtnEl);
key('Enter');
check('player re-opens for the exit test', ev('playerOpen') === true);
check('player focus still defaults to Back', ev('focusZone') === 'player' && ev('focusedElement()') === getEl('backBtn'));
key('ArrowLeft');
check('RTL ArrowLeft from Back reaches the sleep button (visually left)', ev('focusedElement()') === getEl('sleepBtn'));
key('Enter');
check('sleep timer arms from the player bar', ev('sleepEndsAt') > Date.now());
ev('clearSleep()');
key('ArrowLeft');
check('RTL ArrowLeft from sleep reaches the exit button', ev('focusedElement()') === exitBtnEl);
key('Enter');
check('Enter on the exit button closes the player', ev('playerOpen') === false && overlayEl.hidden === true);

// Fullscreen button: top-right mirror of the exit ✕, first in the
// RTL player zone (visually rightmost), Enter toggles fullscreen on
// the player overlay, Back exits fullscreen before closing player.
const fsBtnEl = getEl('fullscreenBtn');
check('fullscreen button exists in the player', !!fsBtnEl);
key('Enter');
check('player re-opens for the fullscreen test', ev('playerOpen') === true);
check('RTL player zone starts with fullscreen (top-right)', ev('playerBtns()[0]') === fsBtnEl);
check('RTL player zone ends with exit (top-left)', ev('playerBtns()[playerBtns().length - 1]') === exitBtnEl);
sandbox.__fsReq = 0;
overlayEl.requestFullscreen = () => { sandbox.__fsReq++; return Promise.resolve(); };
// Fork: the play/pause button leads the bar, one more step.
key('ArrowRight'); key('ArrowRight'); if (getEl('playBtn')) key('ArrowRight');
check('RTL ArrowRight twice from Back reaches fullscreen', ev('focusedElement()') === fsBtnEl);
key('Enter');
check('Enter on fullscreen requests fullscreen on the overlay', sandbox.__fsReq === 1);
sandbox.document.fullscreenElement = overlayEl;
(listeners.fullscreenchange || []).forEach((fn) => fn());
check('fullscreenchange marks the button active', fsBtnEl._classes.has('is-fullscreen'));
sandbox.document.exitFullscreen = () => { sandbox.document.fullscreenElement = null; return Promise.resolve(); };
check('back in fullscreen exits fullscreen, player stays open',
  sandbox.window.__mahvarehHandleBack() === true && ev('playerOpen') === true && !sandbox.document.fullscreenElement);
key('Escape');
check('Escape then closes the player', ev('playerOpen') === false && overlayEl.hidden === true);

// Pseudo-fullscreen fallback (Reza's Android TV, 2026-12-13: ⛶ did
// nothing — Capacitor's default WebChromeClient cancels element
// fullscreen instantly). When real fullscreen rejects on both the
// overlay and the video, pseudo-fullscreen must engage instead:
// bar + corner buttons auto-hide after 3s, any D-pad key shows
// them (first press only shows), Back exits pseudo before player.
key('Enter');
check('player re-opens for the pseudo-fullscreen test', ev('playerOpen') === true);
key('ArrowRight'); key('ArrowRight'); if (getEl('playBtn')) key('ArrowRight');
check('focus on fullscreen for pseudo test', ev('focusedElement()') === fsBtnEl);
overlayEl.requestFullscreen = () => Promise.reject(new Error('denied'));
getEl('video').requestFullscreen = () => Promise.reject(new Error('denied'));
key('Enter');
await new Promise((r) => setTimeout(r, 100));
check('rejected real fullscreen falls back to pseudo-fullscreen',
  ev('pseudoFullscreen') === true && overlayEl._classes.has('pseudo-fullscreen'));
check('pseudo-fullscreen marks the button active', fsBtnEl._classes.has('is-fullscreen'));
check('controls visible right after entering pseudo-fullscreen',
  !overlayEl._classes.has('controls-hidden') && ev('controlsHidden') === false);
await new Promise((r) => setTimeout(r, 3300));
check('controls auto-hide after 3s idle in pseudo-fullscreen',
  overlayEl._classes.has('controls-hidden') && ev('controlsHidden') === true);
// D-pad player fix (2026-12-14): entering fullscreen focuses the
// video surface; an arrow while hidden shows the bar AND moves focus
// onto play/pause in one press.
check('entering pseudo-fullscreen focuses the video surface', ev('focusZone') === 'video');
key('ArrowLeft');
check('first D-pad key from the video shows controls and lands on play/pause',
  !overlayEl._classes.has('controls-hidden') && ev('focusedElement()') === getEl('playBtn'));
await new Promise((r) => setTimeout(r, 3300));
check('controls do not auto-hide while a control has focus',
  !overlayEl._classes.has('controls-hidden') && ev('controlsHidden') === false);
key('ArrowUp');
check('Up from the bar focuses the video surface', ev('focusZone') === 'video' && ev('focusedElement()') === getEl('videoWrap'));
{
  const v = getEl('video'); let plays = 0, pauses = 0;
  const op = v.play, opa = v.pause;
  v.play = () => { plays++; v.paused = false; return Promise.resolve(); };
  v.pause = () => { pauses++; v.paused = true; };
  v.paused = false;
  key('Enter');
  check('OK on the focused video pauses', pauses === 1 && v.paused === true);
  keyCodeOnly23();
  check('DPAD_CENTER (keyCode 23) on the video resumes', plays === 1 && v.paused === false);
  await new Promise((r) => setTimeout(r, 3300));
  check('controls auto-hide when focus is on the video', overlayEl._classes.has('controls-hidden'));
  key('Enter');
  check('OK while hidden on the video toggles play/pause and shows the bar',
    pauses === 2 && !overlayEl._classes.has('controls-hidden'));
  key('ArrowDown');
  check('Down from the video lands on play/pause', ev('focusedElement()') === getEl('playBtn'));
  key('Enter');
  check('OK on play/pause toggles video.paused', plays === 2 && v.paused === false);
  key('ArrowUp'); key('ArrowDown');
  check('Down from the bar snaps to play/pause', ev('focusedElement()') === getEl('playBtn'));
  v.play = op; v.pause = opa;
}
key('ArrowRight'); key('ArrowRight'); key('ArrowRight'); key('ArrowRight'); key('ArrowRight'); key('ArrowRight'); key('ArrowRight');
check('back exits pseudo-fullscreen, player stays open',
  sandbox.window.__mahvarehHandleBack() === true && ev('playerOpen') === true
  && ev('pseudoFullscreen') === false && !overlayEl._classes.has('pseudo-fullscreen'));
key('Escape');
check('Escape then closes the player after pseudo', ev('playerOpen') === false);

// Silent no-op fullscreen (request resolves but never enters —
// some WebViews) must also land in pseudo via the watchdog.
key('Enter');
key('ArrowRight'); key('ArrowRight'); if (getEl('playBtn')) key('ArrowRight');
overlayEl.requestFullscreen = () => Promise.resolve();
getEl('video').requestFullscreen = () => Promise.resolve();
delete sandbox.document.fullscreenElement;
key('Enter');
await new Promise((r) => setTimeout(r, 2000));
check('silent no-op fullscreen falls back to pseudo via watchdog',
  ev('pseudoFullscreen') === true && ev('playerOpen') === true);
key('Escape');
check('Escape exits pseudo-fullscreen only, player stays open',
  ev('pseudoFullscreen') === false && ev('playerOpen') === true);
key('Escape');
check('second Escape closes the player', ev('playerOpen') === false && overlayEl.hidden === true);

// TV remote compatibility (Reza's Panasonic, 2026-12-03): some TV
// browsers do not set e.key — they only set e.keyCode — and some
// fire keypress instead of keydown for the OK button. The player
// must open from a bare keyCode 13, and a keypress Enter must not
// double-activate.
function keyCodeOnly(kc) {
  (listeners.keydown || []).forEach((fn) => fn({ keyCode: kc, preventDefault() {} }));
}
keyCodeOnly(13);
check('keyCode-only Enter (no e.key) plays the focused channel', ev('playerOpen') === true && overlayEl.hidden === false);
key('Escape');
check('Escape closes the player again', ev('playerOpen') === false);
// keypress Enter right after a keydown Enter must not play twice:
// one keydown Enter opens the player; the duplicate keypress is ignored.
key('Enter');
const firstChannel = ev('currentChannel && currentChannel.name');
(listeners.keypress || []).forEach((fn) => fn({ key: 'Enter', type: 'keypress', preventDefault() {} }));
check('keypress Enter duplicate does not re-play', ev('playerOpen') === true && ev('currentChannel && currentChannel.name') === firstChannel);
key('Escape');

// Player overlay positioning: old TV browsers do not support the
// `inset` shorthand, so the overlay must use explicit edges.
const tvCss = readFileSync(join(TV, 'styles.css'), 'utf-8');
check('player overlay uses explicit edges (no inset shorthand)',
  tvCss.includes('.player-overlay') && !/\.player-overlay\s*\{[^}]*inset:/s.test(tvCss)
  && tvCss.includes('top: 0') && tvCss.includes('bottom: 0'));
// Spacing is margins, NOT `gap`: old TV browsers ignore `gap` in
// flexbox and grid, which left every button and tile touching no
// matter how large the gap was set (Reza, 2026-12-03).
check('TV styles use no CSS gap property (margins instead)',
  !/^\s*gap:/m.test(tvCss));
// Tile layout: the flex row lives in a <div class="tile-inner">
// inside the <button>, NOT on the button itself — old TV browsers
// do not lay out flexbox correctly inside a <button>, so the logo
// and the text collapsed together (Reza, 2026-12-03).
check('tile button is not a flex container',
  !/\.tile\s*\{[^}]*display:\s*flex/s.test(tvCss));
check('tile inner div is the flex row',
  tvCss.includes('.tile-inner { display: flex;'));
check('tile logo gap is a physical margin (not logical)',
  tvCss.includes('[dir="rtl"] .tile-logo') && tvCss.includes('margin-left: 32px;'));
check('TV grid has roomy margin spacing (18px tiles)',
  tvCss.includes('.grid > li { margin: 18px; }') && tvCss.includes('margin: -18px;'));
check('TV tiles keep text 32px from the logo',
  tvCss.includes('margin-inline-end: 32px;'));

// «منبع دیگه»: same regression as the phone app (2026-12-01) — the
// fas feed holds both «شبکه 1» (ncdn) and its sdm alternate.
const base1 = ev('feedCache.get("fas").rows.find(r => r.name === "شبکه 1")');
check('seed: شبکه 1 in fas rows', !!base1);
sandbox.__base = base1;
ev('currentChannel = __base');
ev('triedUrls = new Set([__base.url])');
await ev('tryAlternate()');
check('tryAlternate switches to شبکه 1 (جایگزین)', ev('currentChannel && currentChannel.name') === 'شبکه 1 (جایگزین)');

// --- Playback quality selector (variant URLs — all players, D-pad) ---
// Fake hls.js class, assigned into the sandbox so the TV app's
// `new window.Hls()` picks it up. Records the URL each instance
// was asked to load.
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
// International's real akamaized master). Feed fetches are done by
// now, so stubbing fetch here is safe.
const MASTER_3 = `#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080
1080p.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1280x720
720p.m3u8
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

const qBtn = getEl('qualityBtn');
const videoEl = getEl('video');
// CORS channel only: a no-CORS row skips the quality fetch entirely.
const qch = ev('feedCache.get("fas").rows.find(r => r.url.includes(".m3u8") && !isNoCorsUrl(r.url))');
check('seed: a CORS HLS channel exists for the TV quality test', !!qch);
sandbox.__qch = qch;
const variantUrl = (rel) => new URL(rel, qch.url).href;
const lastHls = () => FakeHls.instances[FakeHls.instances.length - 1];
if (ev('playerOpen')) key('Escape');

// hls.js path: play creates an instance; the button appears once the
// master playlist (stubbed) answers with 3 variants.
masterText = MASTER_3;
FakeHls.instances = [];
let calls = qualityFetchCalls;
ev('play(__qch)');
check('TV play creates an hls.js instance', FakeHls.instances.length === 1, 'got ' + FakeHls.instances.length);
check('TV quality button hidden before the master playlist answers', qBtn.hidden === true);
check('TV player focus defaults to Back', ev('focusedElement()') === getEl('backBtn'));
await waitQualityFetch(calls, 'TV quality button appears for a 3-level stream');
check('TV quality button appears for a 3-level stream', qBtn.hidden === false);
check('TV quality starts at Auto', qBtn.getAttribute('aria-label') === 'خودکار' && qBtn.textContent === '', JSON.stringify(qBtn.getAttribute('aria-label')));
check('TV focus stays on Back when the quality button appears', ev('focusedElement()') === getEl('backBtn'));
key('ArrowRight');
check('TV RTL ArrowRight from Back reaches the quality button (visually right)', ev('focusedElement()') === qBtn);
key('Enter');
check('TV Enter cycles to 1080p (variant URL loaded)', qBtn.getAttribute('aria-label') === '1080p' && lastHls().loadedUrl === variantUrl('1080p.m3u8'), 'label=' + qBtn.getAttribute('aria-label') + ' url=' + lastHls().loadedUrl);
key('Enter');
check('TV Enter cycles to 720p (variant URL loaded)', qBtn.getAttribute('aria-label') === '720p' && lastHls().loadedUrl === variantUrl('720p.m3u8'), 'label=' + qBtn.getAttribute('aria-label') + ' url=' + lastHls().loadedUrl);
key('Enter');
check('TV Enter cycles to 480p (variant URL loaded)', qBtn.getAttribute('aria-label') === '480p' && lastHls().loadedUrl === variantUrl('480p.m3u8'), 'label=' + qBtn.getAttribute('aria-label') + ' url=' + lastHls().loadedUrl);
key('Enter');
check('TV Enter cycles back to Auto (master URL loaded)', qBtn.getAttribute('aria-label') === 'خودکار' && qBtn.textContent === '' && lastHls().loadedUrl === qch.url, 'label=' + qBtn.getAttribute('aria-label') + ' url=' + lastHls().loadedUrl);
// Single-variant: button hides and focus falls back to Back.
masterText = MASTER_1;
FakeHls.instances = [];
calls = qualityFetchCalls;
ev('play(__qch)');
await waitQualityFetch(calls, 'TV single-variant master fetch settles');
check('TV quality button hidden for a single-variant stream', qBtn.hidden === true);
check('TV focus is on Back after the quality button hides', ev('focusedElement()') === getEl('backBtn'));
// Native HLS: the TV reports native support, so no hls.js instance —
// but the button MUST still appear, because quality now comes from
// the master playlist, not from an hls.js level API.
masterText = MASTER_3;
ev('NATIVE_HLS = true');
FakeHls.instances = [];
calls = qualityFetchCalls;
ev('play(__qch)');
check('TV native HLS creates no hls.js instance', FakeHls.instances.length === 0);
await waitQualityFetch(calls, 'TV quality button appears with native HLS');
check('TV quality button APPEARS with native HLS (variant URLs)', qBtn.hidden === false, 'hidden=' + qBtn.hidden);
check('TV focus stays on Back when the button appears (native)', ev('focusedElement()') === getEl('backBtn'));
key('ArrowRight');
check('TV RTL ArrowRight from Back reaches the quality button (native)', ev('focusedElement()') === qBtn);
key('Enter');
check('TV native Enter cycles to 1080p (video.src reloaded)', qBtn.getAttribute('aria-label') === '1080p' && videoEl.src === variantUrl('1080p.m3u8'), 'label=' + qBtn.getAttribute('aria-label') + ' src=' + videoEl.src);
key('Enter');
check('TV native Enter cycles to 720p (video.src reloaded)', qBtn.getAttribute('aria-label') === '720p' && videoEl.src === variantUrl('720p.m3u8'), 'label=' + qBtn.getAttribute('aria-label') + ' src=' + videoEl.src);
key('Enter');
check('TV native Enter cycles to 480p (video.src reloaded)', qBtn.getAttribute('aria-label') === '480p' && videoEl.src === variantUrl('480p.m3u8'), 'label=' + qBtn.getAttribute('aria-label') + ' src=' + videoEl.src);
key('Enter');
check('TV native Enter cycles back to Auto (master URL)', qBtn.getAttribute('aria-label') === 'خودکار' && qBtn.textContent === '' && videoEl.src === qch.url, 'label=' + qBtn.getAttribute('aria-label') + ' src=' + videoEl.src);
ev('NATIVE_HLS = false');
// Fetch failure (CORS blocked): the button stays hidden, focus
// stays on Back, and playback is unaffected — play() still loads
// the master URL.
fetchShouldFail = true;
FakeHls.instances = [];
calls = qualityFetchCalls;
ev('play(__qch)');
await waitQualityFetch(calls, 'TV failed master fetch settles');
check('TV quality button hidden when the master fetch fails', qBtn.hidden === true);
check('TV focus is on Back when the master fetch fails', ev('focusedElement()') === getEl('backBtn'));
check('TV playback unaffected by failed master fetch (master URL loaded)', FakeHls.instances.length === 1 && lastHls().loadedUrl === qch.url, 'instances=' + FakeHls.instances.length + ' url=' + (lastHls() && lastHls().loadedUrl));
fetchShouldFail = false;
sandbox.fetch = realFetch;
if (ev('playerOpen')) key('Escape');

// The TV app reports exactly ONE analytics event: app_open.
const tvSrc = readFileSync(join(TV, 'app.js'), 'utf-8');
check('tv app sends only the app_open event',
  (tvSrc.match(/sendEvent\('/g) || []).length === 1 && tvSrc.includes("sendEvent('app_open')"));
check('tv app has no Telegram dependency (no WebApp/CloudStorage/initData/tgcloud)',
  !tvSrc.includes('Telegram.WebApp') && !tvSrc.includes('CloudStorage')
  && !tvSrc.includes('initData') && !tvSrc.includes('tgcloud'));
check('tv app loads the shared data.js (no duplicated channel data)',
  !tvSrc.includes('const FEEDS =') && !tvSrc.includes('function parseM3u'));


check('TV quality badge: rendered in grid tiles', (() => {
  const found = [];
  const walk = (el) => { if (!el || typeof el !== 'object') return;
    if (String(el.className || '').includes('quality-badge')) found.push(el.textContent);
    (el.children || []).forEach(walk); };
  walk(gridEl);
  return found.length > 0;
})());
// Reza 2026-12-13: badge small UNDER the category line, never
// beside the name (it ate width, names broke mid-word).
check('TV quality badge: under group in tile DOM, not in name row', (() => {
  let ok = false;
  const walk = (el) => { if (!el || typeof el !== 'object' || ok) return;
    if (String(el.className || '').includes('tile-body')) {
      const kids = (el.children || []).map((k) => String(k.className || ''));
      const gi = kids.findIndex((k) => k.includes('tile-group'));
      const bi = kids.findIndex((k) => k.includes('tile-badge-row'));
      const ni = kids.findIndex((k) => k.includes('tile-name'));
      if (bi > -1 && gi > -1 && ni > -1 && ni < gi && gi < bi
        && !kids.some((k) => k.includes('tile-name-row'))) ok = true;
    }
    (el.children || []).forEach(walk); };
  walk(gridEl);
  return ok;
})());

// --- 2026-12-12 CORS fallback chain on TV (native watchdog + embed;
// no VLC on TV). Simulate a native-HLS TV browser, play a no-CORS
// channel with a shrunk watchdog and no buffered data: the fail
// state must show «منبع دیگه» focused, not hang on «در حال پخش…».
{
  const gemSeries = ev('feedCache.get("fas").rows.find(r => r.name.includes("جم سریس"))');
  check('seed: جم سریس (cp12, no-CORS) in TV fas rows', !!gemSeries);
  sandbox.__gem = gemSeries;
  ev('NATIVE_HLS = true');
  ev('NATIVE_ATTEMPT_TIMEOUT_MS = 30');
  videoEl.readyState = 0;
  FakeHls.instances = [];
  ev('play(__gem)');
  check('TV cors: native attempt sets video.src, no hls.js instance',
    videoEl.src === gemSeries.url && FakeHls.instances.length === 0,
    'src=' + videoEl.src + ' hls=' + FakeHls.instances.length);
  await new Promise((r) => setTimeout(r, 250));
  check('TV cors: watchdog failure shows منبع دیگه focused',
    getEl('altBtn').hidden === false && ev('focusedElement()') === getEl('altBtn'),
    'altBtn.hidden=' + getEl('altBtn').hidden);
  ev('NATIVE_ATTEMPT_TIMEOUT_MS = 8000');
  // Dormant iframe embed: renders iframe, hides video; exiting the
  // player tears it down and restores the video element.
  sandbox.__embedCh = { id: 'fas|https://example.com/x.m3u8', feed: 'fas', name: 'Embed TV', url: 'https://example.com/x.m3u8', logo: '', group: '', tvgId: null, embed: 'https://example.com/player' };
  ev('play(__embedCh)');
  check('TV embed: iframe shown with embed url, video hidden',
    getEl('embedFrame').hidden === false && getEl('embedFrame').src === 'https://example.com/player'
    && videoEl.hidden === true);
  key('Escape');
  check('TV embed: exit tears iframe down, video restored',
    getEl('embedFrame').hidden === true && videoEl.hidden === false
    && ev('playerOpen') === false);
  ev('NATIVE_HLS = false');
}

// --- 2026-12-12 sticky playback-error regression (same as phone) ---
// A stale error queued by a failed/reset load must not fail the
// next channel selected on the TV either.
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
  ev('NATIVE_HLS = true');
  videoEl.play = () => Promise.resolve();
  const playerStatusEl = getEl('playerStatus');

  sandbox.__tvFailA = mkCh('کانال خراب الف', 'tv-fail-a');
  ev('play(__tvFailA)');
  videoEl.currentSrc = sandbox.__tvFailA.url;
  videoEl.error = null;
  videoEl.networkState = 2;
  fireVideo('loadstart');
  videoEl.error = { code: 4 };
  videoEl.networkState = 3;
  fireVideo('error');
  check('TV sticky-error: channel A failure shows منبع دیگه',
    getEl('altBtn').hidden === false && String(playerStatusEl.textContent).includes('پخش نشد'),
    JSON.stringify(playerStatusEl.textContent));

  sandbox.__tvWorkB = mkCh('کانال سالم ب', 'tv-work-b');
  ev('play(__tvWorkB)');
  videoEl.currentSrc = sandbox.__tvWorkB.url;
  videoEl.error = null;
  videoEl.networkState = 2;
  fireVideo('error'); // stale, queued by A's failed/reset load
  check('TV sticky-error: stale error does not fail working channel B',
    getEl('altBtn').hidden === true && !String(playerStatusEl.textContent).includes('پخش نشد'),
    JSON.stringify(playerStatusEl.textContent));
  fireVideo('loadstart');
  videoEl.paused = false;
  videoEl.readyState = 4;
  fireVideo('playing');
  check('TV sticky-error: B plays immediately after A failed',
    getEl('altBtn').hidden === true
    && String(playerStatusEl.textContent).includes('کانال سالم ب'),
    JSON.stringify(playerStatusEl.textContent));

  sandbox.__tvFailC = mkCh('کانال خراب ج', 'tv-fail-c');
  ev('play(__tvFailC)');
  videoEl.currentSrc = sandbox.__tvFailC.url;
  videoEl.error = null;
  videoEl.networkState = 2;
  fireVideo('error'); // stale again: ignored
  check('TV sticky-error: stale error ignored before C loadstart',
    getEl('altBtn').hidden === true);
  fireVideo('loadstart');
  videoEl.error = { code: 4 };
  videoEl.networkState = 3;
  fireVideo('error');
  check('TV sticky-error: C shows its own failure',
    getEl('altBtn').hidden === false && String(playerStatusEl.textContent).includes('پخش نشد'),
    JSON.stringify(playerStatusEl.textContent));

  // Stale play() rejection from the previous channel.
  let rejectPrev = null;
  videoEl.play = () => new Promise((_, rej) => { rejectPrev = rej; });
  sandbox.__tvPrevD = mkCh('کانال قبلی د', 'tv-prev-d');
  ev('play(__tvPrevD)');
  videoEl.play = () => Promise.resolve();
  sandbox.__tvWorkE = mkCh('کانال سالم ه', 'tv-work-e');
  ev('play(__tvWorkE)');
  videoEl.currentSrc = sandbox.__tvWorkE.url;
  videoEl.error = null;
  videoEl.networkState = 2;
  rejectPrev(new Error('AbortError: interrupted by a new load request'));
  await new Promise((r) => setTimeout(r, 50));
  check('TV sticky-error: stale play() rejection does not fail new channel',
    getEl('altBtn').hidden === true && !String(playerStatusEl.textContent).includes('پخش نشد'),
    JSON.stringify(playerStatusEl.textContent));

  sandbox.fetch = realFetch;
  ev('NATIVE_HLS = false');
  videoEl.error = null;
  videoEl.networkState = 0;
}


// --- TV round 2 (Reza's Android TV, 2026-12-13) ---
// Focus restore: play a channel beyond the first rendered page
// (index 150 > PAGE_SIZE 60); play() re-renders page 1, so exit must
// expand pagination and land focus back on tile 150, not clamp to 59.
{
  if (ev('playerOpen')) key('Escape');
  check('round2 seed: fas list longer than 150', ev('channels.length') > 150, 'got ' + ev('channels.length'));
  ev('play(channels[150])');
  check('round2: player opens for tile 150', ev('playerOpen') === true && ev('lastGridIndex') === 150);
  key('Escape');
  check('round2: exit restores focus to tile 150', ev('focusZone') === 'grid' && ev('focusIndex') === 150,
    'zone=' + ev('focusZone') + ' index=' + ev('focusIndex'));
  check('round2: pagination expanded to include tile 150', ev('renderedCount') > 150 && ev('tileEls.length') > 150);
  // Alternate source must not steal the return position.
  ev('play(channels[150])');
  sandbox.__altCh = { id: 'x|alt', feed: 'fas', name: 'Alt', url: 'https://example.com/alt.m3u8', logo: '', group: '', tvgId: null };
  ev('play(__altCh, true)');
  check('round2: alternate keeps return index 150', ev('lastGridIndex') === 150);
  key('Escape');
  check('round2: exit after alternate returns to tile 150', ev('focusIndex') === 150);
  // Android Back handler: player -> grid (true), search -> feed
  // (true), root -> false (Android exits).
  check('round2: back handler installed', typeof sandbox.window.__mahvarehHandleBack === 'function');
  ev('play(channels[3])');
  check('round2: back in player closes player, consumed', sandbox.window.__mahvarehHandleBack() === true && ev('playerOpen') === false);
  check('round2: back at root not consumed (app may exit)', sandbox.window.__mahvarehHandleBack() === false);
  ev('searchQuery = "شبکه"');
  check('round2: back in search clears search, consumed', sandbox.window.__mahvarehHandleBack() === true && ev('searchQuery') === '');
  await waitFor(() => ev('channels.length') > 100, 30000, 'feed restored after back-clear search');
  // Player bar layout guards (half-cut buttons): video must not be
  // height:100% of the wrap, native controls hidden, bar padded.
  check('round2: video is flex-sized, not height:100%',
    tvCss.includes('.video-wrap video { flex: 1; min-height: 0;'));
  check('round2: native video controls hidden in CSS',
    tvCss.includes('video::-webkit-media-controls'));
  check('round2: player bar overscan padding',
    tvCss.includes('padding: 24px 56px 48px;'));
  const tvHtml = readFileSync(join(TV, 'index.html'), 'utf-8');
  check('round2: TV video has no controls attribute', !/<video[^>]*\scontrols[\s>]/.test(tvHtml));
  check('round2: TV Vazirmatn bundled locally, no Google Fonts',
    tvCss.includes("url('../fonts/vazirmatn-regular.woff2')") && !tvHtml.includes('fonts.googleapis.com'));
  // Static-weight Vazirmatn for old TV WebViews that reject the
  // variable font (Reza's Panoramic TV showed a generic font).
  check('font: TV static Regular+Bold woff2 with ttf fallback',
    tvCss.includes("url('../fonts/vazirmatn-regular.woff2') format('woff2')") &&
    tvCss.includes("url('../fonts/vazirmatn-regular.ttf') format('truetype')") &&
    tvCss.includes("url('../fonts/vazirmatn-bold.woff2') format('woff2')") &&
    tvCss.includes("url('../fonts/vazirmatn-bold.ttf') format('truetype')") &&
    tvCss.includes('font-weight: 400;') && tvCss.includes('font-weight: 700;'));
  check('font: no variable Vazirmatn face shadowing static faces',
    !tvCss.includes('vazirmatn-vf.woff2') && !tvCss.includes('@supports (font-variation-settings'));
  check('font: header weight 800/900 mapped to Bold static face',
    (tvCss.match(/vazirmatn-bold\.woff2/g) || []).length >= 3
    && tvCss.includes('font-weight: 800;') && tvCss.includes('font-weight: 900;'));
  // Round 3: Vazirmatn FIRST in every TV stack (header still was
  // not Vazir on Reza's TV after two fallback fixes).
  check('font: TV brand-title stack starts with Vazirmatn at weight 800',
    /\.brand-title \{ font-family: Vazirmatn, 'SiteHeadings', 'SiteBody', sans-serif;[^}]*font-weight: 800/.test(tvCss));
  check('font: Vazirmatn first in every TV stack (or inherits)',
    tvCss.split('\n').filter((l) => l.includes('font-family:'))
      .every((l) => /font-family: (Vazirmatn|inherit)/.test(l)
        || /font-family: '(SiteBody|SiteHeadings|Vazirmatn)';/.test(l)));
  // Round 4: title smaller again (22px) + badge under category —
  // at 26px with badge beside name, «ایران اینترنشنال» broke
  // mid-word on Reza's TV (2026-12-13).
  check('round4: tile title 22px, 2-line clamp, no nowrap',
    /\.tile-name \{[^}]*font-size: 22px;[^}]*-webkit-line-clamp: 2;[^}]*max-height: 2\.6em;/.test(tvCss)
    && !/\.tile-name \{[^}]*white-space: nowrap/.test(tvCss));
  check('round4: badge small under category, no name-row',
    /\.tile-badge-row \{ margin-top: 8px; \}/.test(tvCss)
    && /\.quality-badge \{[^}]*font-size: 16px;[^}]*padding: 4px 10px;/.test(tvCss)
    && !tvCss.includes('.tile-name-row'));
  check('round4: tile min-height fits 2-line title + group + badge',
    tvCss.includes('min-height: 192px;'));
  check('font: every TV font stack includes Vazirmatn (or inherits)',
    tvCss.split('\n').filter((l) => l.includes('font-family:'))
      .every((l) => l.includes('Vazirmatn') || l.includes('inherit')
        || /font-family: '(SiteBody|SiteHeadings)';/.test(l)));
  const phoneCss = readFileSync(join(STATIC, 'styles.css'), 'utf-8');
  check('font: phone static Regular+Bold woff2 with ttf fallback',
    phoneCss.includes("url('fonts/vazirmatn-regular.woff2') format('woff2')") &&
    phoneCss.includes("url('fonts/vazirmatn-bold.ttf') format('truetype')"));
  check('font: phone no variable Vazirmatn shadow, 800 face present',
    !phoneCss.includes('vazirmatn-vf.woff2') && phoneCss.includes('font-weight: 800;'));
  check('font: every phone font stack includes Vazirmatn (or inherits)',
    phoneCss.split('\n').filter((l) => l.includes('font-family:'))
      .every((l) => l.includes('Vazirmatn') || l.includes('inherit')
        || /font-family: '(SiteBody|SiteHeadings)';/.test(l)));
  for (const f of ['vazirmatn-regular.woff2', 'vazirmatn-bold.woff2', 'vazirmatn-regular.ttf', 'vazirmatn-bold.ttf', 'vazirmatn-vf.woff2']) {
    check('font: static/fonts/' + f + ' exists', existsSync(join(STATIC, 'fonts', f)));
  }
  check('fullscreen: button in TV HTML, top-right overscan-safe CSS',
    tvHtml.includes('id="fullscreenBtn"') && tvCss.includes('.player-fullscreen { left: auto; right: 48px; }'));
  check('fullscreen: controls-hidden CSS hides bar + corner buttons',
    tvCss.includes('.player-overlay.controls-hidden .player-bar { display: none; }')
    && tvCss.includes('.player-overlay.controls-hidden .player-exit'));
  // Native layer: Capacitor's BridgeWebChromeClient cancels HTML5
  // fullscreen instantly; patch-android must subclass it and show
  // the custom view, with Back exiting it first.
  const patchSrc = readFileSync(join(ROOT, 'android-app', 'scripts', 'patch-android.mjs'), 'utf-8');
  check('fullscreen: patch-android subclasses BridgeWebChromeClient',
    patchSrc.includes('new BridgeWebChromeClient(getBridge())')
    && patchSrc.includes('public void onShowCustomView(View view, CustomViewCallback callback)')
    && patchSrc.includes('public void onHideCustomView()'));
  check('fullscreen: native Back exits custom view before page routing',
    patchSrc.indexOf('if (customView != null)') < patchSrc.indexOf('__mahvarehHandleBack')
    && patchSrc.includes('SYSTEM_UI_FLAG_IMMERSIVE_STICKY'));
  // Round 3: no splash at all — plain dark drawables (no logo
  // composite), launch theme without @drawable/splash, Android
  // 12+ system splash with a transparent icon.
  check('round3: no splash logo composited into drawables',
    !patchSrc.includes('composite([{ input: artBuf, gravity: \'center\' }]).png().toBuffer()')
    && patchSrc.includes('plain #0d0d0f canvas'));
  check('round3: launch themes have no splash drawable, plain dark',
    !patchSrc.includes('@drawable/splash</item>')
    && (patchSrc.match(/android:windowBackground">#0d0d0f/g) || []).length >= 2);
  check('round3: Android 12+ splash icon transparent, bg dark',
    patchSrc.includes('windowSplashScreenAnimatedIcon">@drawable/splash_icon_transparent')
    && patchSrc.includes('windowSplashScreenBackground">#0d0d0f')
    && patchSrc.includes("splash_icon_transparent.xml"));
  // Round 5: full-bleed TV banner (gradient expanded to the
  // edges, no dark side bars) + scroll-padding so focus
  // scrolling never crops the header.
  check('round5: banner is full-bleed gradient, no dark canvas',
    patchSrc.includes('makeBanner(320, 180')
    && patchSrc.includes('stop-color="#f2403c"')
    && patchSrc.includes('stop-color="#a51036"')
    && patchSrc.includes("blend: 'dest-in'")
    && !patchSrc.includes('bannerArt'));
  check('round5: banner density variants generated',
    patchSrc.includes("['xhdpi', 320, 180]") && patchSrc.includes("['xxxhdpi', 640, 360]"));
  check('round5: TV CSS scroll-padding-top guards the header',
    tvCss.includes('html { scroll-padding-top: 48px; }'));
  // Round 6: custom language menu — no native <select> left in the
  // TV shell (its dropdown never opens for D-pad Enter in the
  // Android TV WebView), menu overlay + option styles present.
  check('round6: TV shell has custom language menu, no native select',
    !tvHtml.includes('<select') && tvHtml.includes('id="langBtn"')
    && tvHtml.includes('id="langMenu"') && tvHtml.includes('id="langMenuList"'));
  check('round6: language menu CSS (backdrop, panel, current, focus ring)',
    tvCss.includes('.lang-menu-backdrop') && tvCss.includes('.lang-option.current')
    && tvCss.includes('.lang-option.focused'));
}

server.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
