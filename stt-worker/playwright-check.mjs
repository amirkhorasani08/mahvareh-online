import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const ROOT = process.argv[2];
const srv = spawn('python3', ['-m', 'http.server', '8931', '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
let pass = 0, fail = 0;
const check = (n, c, d = '') => { (c ? pass++ : fail++); console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  ' + d)); };
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
const errors = []; const workerLoads = [];
page.on('request', (r) => { if (r.url().includes('subtitles-worker.js')) workerLoads.push(r.url()); });
page.on('pageerror', (e) => errors.push(String(e)));
let mode = 'ok'; const reqs = [];
await page.route('https://os-stt.5s45ut8udt.workers.dev/**', async (route) => {
  const u = new URL(route.request().url());
  const body = route.request().postDataBuffer();
  const n = reqs.length; reqs.push({ q: u.search, len: body ? body.length : 0, riff: body ? body.subarray(0, 4).toString() : '' });
  if (mode === 'fail') return route.fulfill({ status: 502, body: '{"error":"x"}', headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });
  // out of order: earlier chunks answer later
  await new Promise((r) => setTimeout(r, [600, 150, 300, 50, 100, 80][n % 6]));
  const words = ['one two', 'two three', 'three four', 'four five', 'five six', 'six seven'][n % 6];
  route.fulfill({ status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
    body: JSON.stringify({ text: words, translated: u.searchParams.get('mode') === 'translate' ? 'TR:' + words : '', lang: 'en', ms: 1 }) });
});
await page.route(/translate\.googleapis|mymemory|jsdelivr|huggingface/, (r) => r.abort());
await page.goto('http://127.0.0.1:8931/index.html', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1500);
const ev = (s) => page.evaluate(s);
check('engine default = server', await ev('sttEngine()') === 'server');
check('WAV encoder: RIFF, 44+2n bytes, 16 kHz', await ev(`(() => { const w = subtitleEncodeWav(new Float32Array(48000).fill(0.5), 16000); const v = new DataView(w.buffer); return w.length === 44 + 96000 && String.fromCharCode(w[0],w[1],w[2],w[3]) === 'RIFF' && v.getUint32(24, true) === 16000 && v.getInt16(44, true) === 16383; })()`));
check('dedupe trims overlap words', await ev(`srvDedupe('the weather today is', 'today is sunny') === 'sunny' && srvDedupe('a b', 'c d') === 'c d'`));
// Full toggle: fake a playing CORS channel.
await ev(`currentChannel = { name: 'Test', url: 'https://example.com/live.m3u8' };
  Object.defineProperty(video, 'paused', { configurable: true, get: () => false });`);
await ev(`toggleSubtitles('subtitle')`);
await page.waitForTimeout(300);
check('server mode: on immediately, no Whisper worker/model load', await ev(`subState === 'on' && !subWorker && subCaptureConnected`), await ev('subState + " " + !!subWorker'));
await ev('stopSubtitleCapture()'); // test feeds PCM itself (tap would add silent samples)
check('CC pressed, translate not (exclusive)', await ev(`subtitleBtn.getAttribute('aria-pressed') === 'true' && translateBtn.getAttribute('aria-pressed') === 'false'`));
// Feed 12 s of "speech" (tone) at 48 kHz in 0.25 s pieces, as the tap would.
const shown = [];
await page.exposeFunction('__cap', (t) => shown.push(t));
await ev(`new MutationObserver(() => { const t = subtitleTextEl.textContent; if (t) window.__cap(t); }).observe(subtitleTextEl, { childList: true, characterData: true, subtree: true })`);
await ev(`(() => { for (let k = 0; k < 48; k++) { const a = new Float32Array(12000); for (let i = 0; i < a.length; i++) a[i] = 0.3 * Math.sin((k * 12000 + i) / 8); handleSubtitlePcm(a, 48000, true); } })()`);
check('several requests in flight at once (no drop while busy)', await ev('srvInflight') >= 2, String(await ev('srvInflight')));
await page.waitForTimeout(6000);
check('4 windows of 3 s / 0.5 s overlap sent for 12 s', reqs.length === 4, String(reqs.length));
check('chunks are 3 s 16 kHz WAV', reqs.every((r) => r.riff === 'RIFF' && r.len === 44 + 96000), JSON.stringify(reqs[0]));
check('subtitle request params', reqs[0].q.includes('mode=subtitle'), reqs[0].q);
check('captions in send order, overlap trimmed, each on screen', JSON.stringify(shown) === JSON.stringify(['one two', 'three', 'four', 'five']), JSON.stringify(shown));
// Switch to translate in place.
await ev(`toggleSubtitles('translate')`);
check('switch to translate keeps pipeline, buttons exclusive', await ev(`subState === 'on' && subMode === 'translate' && translateBtn.getAttribute('aria-pressed') === 'true' && subtitleBtn.getAttribute('aria-pressed') === 'false'`));
shown.length = 0; const before = reqs.length;
await ev(`(() => { for (let k = 0; k < 12; k++) { const a = new Float32Array(12000); for (let i = 0; i < a.length; i++) a[i] = 0.3 * Math.sin(i / 8); handleSubtitlePcm(a, 48000, true); } })()`);
await page.waitForTimeout(2500);
check('translate: target = UI language, server translation shown', reqs[before] && reqs[before].q.includes('mode=translate') && reqs[before].q.includes('target=fa') && shown.some((t) => t.startsWith('TR:')), JSON.stringify([reqs[before], shown]));
// Fallback.
mode = 'fail';
await ev(`toggleSubtitles('translate')`); // off
await ev(`toggleSubtitles('subtitle')`);  // fresh start: server again
await page.waitForTimeout(200);
check('fresh start retries server', await ev(`subState === 'on' && !srvFallback`));
await ev('stopSubtitleCapture()');
await ev(`(() => { for (let k = 0; k < 24; k++) { const a = new Float32Array(12000); for (let i = 0; i < a.length; i++) a[i] = 0.3 * Math.sin(i / 8); handleSubtitlePcm(a, 48000, true); } })()`);
await page.waitForTimeout(800);
check('worker error -> automatic fallback to on-device Whisper (subtitles-worker.js?v=37 loaded)', await ev('srvFallback') === true && workerLoads.some((u) => u.includes('subtitles-worker.js?v=37')), JSON.stringify(workerLoads));
await ev('stopSubtitles()');
check('toggle off cleans up', await ev(`subState === 'off' && srvQueue.length === 0 && srvInflight === 0`));
check('device engine via ?stt=device', await (async () => { const p2 = await browser.newPage(); await p2.route(/jsdelivr|huggingface|os-stt/, (r) => r.abort()); await p2.goto('http://127.0.0.1:8931/index.html?stt=device', { waitUntil: 'domcontentloaded' }); await p2.waitForTimeout(800); const v = await p2.evaluate('sttEngine()'); await p2.evaluate(`localStorage.removeItem('msat_stt_engine')`); return v === 'device'; })());
check('no page errors', errors.length === 0, errors.join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close(); srv.kill();
process.exit(fail ? 1 : 0);
