// os-stt: server-side speech recognition for Online Satellite live
// subtitles / live translate. POST /stt?target=fa&mode=subtitle|translate
// &lang=xx optional source-language hint
// body: 16 kHz mono 16-bit PCM WAV (≤ 15 s). Returns
// {text, translated, lang, ms, model}.
const ORIGINS = new Set(['https://amirkhorasani08.github.io']);
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const TARGETS = { fa: 'persian', en: 'english', zh: 'chinese', ar: 'arabic', ru: 'russian' };
const MAX_BYTES = 512 * 1024;
const RATE_WINDOW_MS = 60000;
const RATE_MAX = 40; // ~one 3 s chunk every 1.5 s
const hits = new Map(); // per-isolate, best effort

function cors(origin) {
  const ok = origin && (ORIGINS.has(origin) || LOCAL.test(origin));
  return ok ? {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  } : { 'Vary': 'Origin' };
}
function json(obj, status, origin) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors(origin) } });
}
function limited(ip) {
  const now = Date.now();
  let h = hits.get(ip);
  if (!h || now - h.t > RATE_WINDOW_MS) { h = { t: now, n: 0 }; hits.set(ip, h); }
  h.n++;
  if (hits.size > 5000) hits.clear();
  return h.n > RATE_MAX;
}
function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const origin = req.headers.get('Origin') || '';
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (url.pathname === '/' || url.pathname === '/health') return json({ ok: true }, 200, origin);
    if (url.pathname !== '/stt') return json({ error: 'not found' }, 404, origin);
    if (req.method !== 'POST') return json({ error: 'POST only' }, 405, origin);
    if (origin && !(ORIGINS.has(origin) || LOCAL.test(origin))) return json({ error: 'origin not allowed' }, 403, origin);
    const ip = req.headers.get('CF-Connecting-IP') || 'x';
    if (limited(ip)) return json({ error: 'rate limited' }, 429, origin);
    const len = parseInt(req.headers.get('Content-Length') || '0', 10);
    if (len > MAX_BYTES) return json({ error: 'too large' }, 413, origin);
    const buf = new Uint8Array(await req.arrayBuffer());
    if (!buf.length || buf.length > MAX_BYTES) return json({ error: buf.length ? 'too large' : 'empty' }, buf.length ? 413 : 400, origin);
    const target = TARGETS[url.searchParams.get('target')] ? url.searchParams.get('target') : 'fa';
    const mode = url.searchParams.get('mode') === 'translate' ? 'translate' : 'subtitle';
    const hint = url.searchParams.get('lang');
    const t0 = Date.now();
    let text = '', lang = '', model = '@cf/openai/whisper-large-v3-turbo';
    try {
      const input = { audio: b64(buf), task: 'transcribe', vad_filter: true };
      if (hint && /^[a-z]{2}$/.test(hint)) input.language = hint;
      const r = await env.AI.run(model, input);
      text = (r && r.text || '').trim();
      lang = (r && r.transcription_info && r.transcription_info.language) || '';
    } catch (e) {
      try {
        model = '@cf/openai/whisper';
        const r = await env.AI.run(model, { audio: [...buf] });
        text = (r && r.text || '').trim();
      } catch (e2) {
        return json({ error: 'stt failed', detail: String(e2 && e2.message || e2).slice(0, 200) }, 502, origin);
      }
    }
    const sttMs = Date.now() - t0;
    let translated = '', trModel = '';
    if (mode === 'translate' && text && lang !== target) {
      try {
        const r = await env.AI.run('@cf/meta/m2m100-1.2b', { text, target_lang: target, ...(lang ? { source_lang: lang } : {}) });
        translated = (r && r.translated_text || '').trim();
        trModel = '@cf/meta/m2m100-1.2b';
      } catch (e) { translated = ''; }
    } else if (mode === 'translate') translated = text;
    return json({ text, translated, lang, ms: Date.now() - t0, stt_ms: sttMs, model, tr_model: trModel }, 200, origin);
  },
};
