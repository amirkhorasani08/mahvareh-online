// Live subtitles, streaming engine (fork, 2026-12-15, Amir): tinyasr
// (https://github.com/dkaraush/tinyasr, GPL-3.0-or-later) compiled to
// WebAssembly. Same-language captions only — it transcribes, it never
// translates (translation stays on the server / Whisper path).
//
// The wasm builds (tinyasr.wasm / tinyasr-relaxed.wasm, single thread:
// GitHub Pages cannot be cross-origin isolated) are self-hosted next to
// this file under tinyasr/. The models (~30-36 MB, gzip) come from the
// upstream GitHub Pages copy and are kept in the Cache API, so they are
// downloaded once per device. Created only after the user taps «زیرنویس
// زنده»; nothing here loads before that.
//
// Protocol (main <-> worker):
//   {type:'start', file, langs}  -> progress* -> {type:'ready', key}
//   {type:'push', id, pcm}       -> {type:'events', id, n, ev:[...]}   (16 kHz mono Float32)
//   {type:'reset'}                  new session, same model (channel change)
//   {type:'stop'}                   session ends, model stays loaded
// Errors: {type:'error', stage:'load'|'push', message}
'use strict';

const MODEL_BASE = 'https://dkaraush.github.io/tinyasr/models/';
const CACHE_NAME = 'tinyasr-models-v1';
const BEAM = 1; // greedy full-context pass: fastest in wasm

let x = null; // wasm exports
let vadBytes = null;
let modelFile = '';
let M = 0; // tinyasr_models*
let S = 0; // tinyasr_session*
let langs = '';

const mem = () => new Uint8Array(x.memory.buffer);
function put(b) { const p = x.tinyasr_alloc(b.length); mem().set(b, p); return [p, b.length]; }
function cstr(s) { return put(new TextEncoder().encode(s + '\0')); }
function free(a) { x.tinyasr_dealloc(a[0], a[1]); }
function str(p) {
  if (!p) return null;
  const m = mem();
  let e = p;
  while (m[e]) e++;
  return new TextDecoder().decode(m.slice(p, e));
}

async function gunzip(buf) {
  const b = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf;
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

// Cached download with byte progress (progress only on a real download).
async function getBytes(url, onProgress) {
  let cache = null;
  try { cache = await caches.open(CACHE_NAME); } catch (e) { /* no Cache API: plain fetch */ }
  if (cache) {
    const hit = await cache.match(url);
    if (hit) return hit.arrayBuffer();
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ': HTTP ' + r.status);
  const total = Number(r.headers.get('content-length')) || 0;
  let buf;
  if (r.body && r.body.getReader && onProgress) {
    const reader = r.body.getReader();
    const parts = [];
    let loaded = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      loaded += value.length;
      onProgress(loaded, total);
    }
    const out = new Uint8Array(loaded);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    buf = out.buffer;
  } else {
    buf = await r.arrayBuffer();
  }
  if (cache) {
    try {
      await cache.put(url, new Response(buf.slice(0), { headers: { 'content-type': 'application/octet-stream' } }));
    } catch (e) { /* quota: works this time, downloads again next time */ }
  }
  return buf;
}

async function initWasm() {
  if (x) return;
  const now = () => performance.now() / 1000;
  let mod = null;
  try {
    const b = await getBytes(new URL('tinyasr/tinyasr-relaxed.wasm', self.location.href).href);
    if (WebAssembly.validate(b)) mod = await WebAssembly.compile(b);
  } catch (e) { /* relaxed SIMD unsupported: plain build */ }
  if (!mod) mod = await WebAssembly.compile(await getBytes(new URL('tinyasr/tinyasr.wasm', self.location.href).href));
  const inst = await WebAssembly.instantiate(mod, { env: { now } });
  x = inst.exports;
}

function endSession() {
  if (S) { try { x.tinyasr_session_free(S); } catch (e) { /* gone */ } S = 0; }
}

function newSession() {
  endSession();
  const l = cstr(langs);
  const s0 = cstr(langs.split(',')[0]);
  S = x.tinyasr_session_new(M, l[0], s0[0], x.tinyasr_clock(), BEAM, 0);
  free(l); free(s0);
  if (!S) throw new Error('session failed');
}

async function start(file, wantLangs) {
  await initWasm();
  // Two files download: the VAD (1.9 MB) and the model; progress is
  // reported for both together.
  const seen = { vad: [0, 1936861], model: [0, 0] };
  const report = () => {
    const loaded = seen.vad[0] + seen.model[0];
    const total = seen.vad[1] + (seen.model[1] || 33000000);
    self.postMessage({ type: 'progress', loaded, total });
  };
  if (!vadBytes) {
    vadBytes = new Uint8Array(await gunzip(await getBytes(MODEL_BASE + 'silero_vad.onnx.gz', (l, t) => { seen.vad = [l, t || seen.vad[1]]; report(); })));
  }
  if (modelFile !== file) {
    endSession();
    if (M) { x.tinyasr_free(M); M = 0; modelFile = ''; }
    const buf = await gunzip(await getBytes(MODEL_BASE + file + '.gz', (l, t) => { seen.model = [l, t]; report(); }));
    const a = put(new Uint8Array(buf));
    const v = put(vadBytes);
    const err = x.tinyasr_alloc(256);
    M = x.tinyasr_load(a[0], a[1], v[0], v[1], err, 256);
    free(a); free(v);
    const e = str(err);
    x.tinyasr_dealloc(err, 256);
    if (!M) throw new Error(e || ('could not load ' + file));
    modelFile = file;
  }
  langs = wantLangs || '';
  newSession();
}

self.onmessage = async (event) => {
  const m = event.data || {};
  if (m.type === 'start') {
    try {
      await start(m.file, m.langs);
      self.postMessage({ type: 'ready', key: m.file + '|' + m.langs });
    } catch (e) {
      self.postMessage({ type: 'error', stage: 'load', message: String((e && e.message) || e) });
    }
  } else if (m.type === 'push') {
    if (!S || !m.pcm || !m.pcm.length) { self.postMessage({ type: 'events', id: m.id, n: (m.pcm && m.pcm.length) || 0, ev: [] }); return; }
    try {
      const n = m.pcm.length;
      const p = x.tinyasr_alloc(n * 4);
      new Float32Array(x.memory.buffer, p, n).set(m.pcm);
      let out;
      try { out = str(x.tinyasr_session_push(S, p, n)); } finally { x.tinyasr_dealloc(p, n * 4); }
      self.postMessage({ type: 'events', id: m.id, n, ev: out ? JSON.parse(out) : [] });
    } catch (e) {
      self.postMessage({ type: 'error', stage: 'push', message: String((e && e.message) || e) });
    }
  } else if (m.type === 'reset') {
    if (M) { try { newSession(); } catch (e) { /* next start retries */ } }
  } else if (m.type === 'stop') {
    if (x) endSession();
  }
};
