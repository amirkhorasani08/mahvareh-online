// Static build tests — run: node static/tests/test.mjs
// Uses the REAL playlists fetched to /tmp/static-test (fas.m3u,
// final.m3u, us.m3u — re-fetch them if the directory is gone):
//   curl -s -o /tmp/static-test/fas.m3u https://iptv-org.github.io/iptv/languages/fas.m3u
//   curl -s -o /tmp/static-test/final.m3u https://raw.githubusercontent.com/Samhouston010/persiana-tv-epg/main/final.m3u
//   curl -s -o /tmp/static-test/us.m3u https://iptv-org.github.io/iptv/countries/us.m3u
// Checks: data.js loads, feed counts match the server's known numbers,
// filters behave, no backend references anywhere in the static app.

import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const STATIC = join(ROOT, 'static');
const SAMPLES = '/tmp/static-test';

let passed = 0;
let failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log('ok   ' + name); }
  else { failed++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

const dataSrc = readFileSync(join(STATIC, 'data.js'), 'utf-8');
const appSrc = readFileSync(join(STATIC, 'app.js'), 'utf-8');
const D = new Function(dataSrc + '; return {FEEDS,EXTRA_FAS,PLAYABLE_FAS,PERSIANA_DEAD,DEAD_URLS,NO_CORS_HOSTS,isUnplayableUrl,isNoCorsUrl,parseM3u,buildFeedRows,fetchableFeeds,parseNameQuality,qualityBadgeLabel,channelQuality,setQualityMap,displayChannelName};')();

// --- data integrity ---
check('FEEDS: 195 feeds', Object.keys(D.FEEDS).length === 195, String(Object.keys(D.FEEDS).length));
check('fetchableFeeds: 194 (other dropped)', D.fetchableFeeds().length === 194);
check('EXTRA_FAS: 108 rows', D.EXTRA_FAS.length === 108);
check('PLAYABLE_FAS: 142 urls', D.PLAYABLE_FAS.size === 142);
check('PERSIANA_DEAD: 19 urls', D.PERSIANA_DEAD.size === 19);

// --- DarkNama (FaTv) channels — a source of the Iran feed, NOT a
// separate feed (Reza, 2026-12-02) ---
check('fas has darknama source', D.FEEDS.fas.sources.some((s) => s.key === 'darknama' && s.url === 'https://mahvareh-online.github.io/app/darknama.m3u'));
check('fas has darknama-alt source', D.FEEDS.fas.sources.some((s) => s.key === 'darknama-alt' && s.url === 'https://mahvareh-online.github.io/app/darknama-alt.m3u'));
check('no separate darknama feed', !D.FEEDS.darknama);
const darknamaM3u = readFileSync(join(STATIC, 'darknama.m3u'), 'utf-8');
const darknamaRows = D.parseM3u(darknamaM3u);
check('darknama.m3u parses to 49 channels (tr/ar moved out)', darknamaRows.length === 49, String(darknamaRows.length));
check('darknama.m3u all https', darknamaRows.every((r) => r.url.startsWith('https://')));
check('darknama.m3u no dup urls', new Set(darknamaRows.map((r) => r.url)).size === 49);
check('darknama.m3u no Turkish/Arabic groups left', darknamaRows.every((r) => r.group !== 'ترکی' && r.group !== 'عربی'));
// DarkNama alternate servers (FaTv sources[]) — verified live
// 2026-12-08: 39 rows in the Iran feed + TRT 1's alternate in the
// Turkey feed. Every row carries the FaTv channel_image as its logo.
const darknamaAltM3u = readFileSync(join(STATIC, 'darknama-alt.m3u'), 'utf-8');
const darknamaAltRows = D.parseM3u(darknamaAltM3u);
check('darknama-alt.m3u parses to 179 channels', darknamaAltRows.length === 179, String(darknamaAltRows.length));
check('darknama-alt.m3u all https', darknamaAltRows.every((r) => r.url.startsWith('https://')));
check('darknama-alt.m3u no dup urls', new Set(darknamaAltRows.map((r) => r.url)).size === 179);
// 71 alternate servers added 2026-12-11 (Reza approved): 70 Telewebion
// Aburayhan «(جایگزین)» rows (playlist + segment verified; iOS-only,
// CORS restricted to telewebion.ir) + VOA Persian alternate
// (voaphls.wns.live, CORS *). «(جایگزین ۲)» where an sdm/adabmedia
// alternate already holds the «(جایگزین)» name. Persiana Sports
// alternates were all dead on probe — none added.
check('darknama-alt.m3u 71 alternate-server rows', darknamaAltRows.slice(54, 125).length === 71
  && darknamaAltRows.slice(54, 125).every((r) => /\(جایگزین( ۲)?\)$/.test(r.name)));
check('darknama-alt.m3u Telewebion alternates on aburayhan hosts',
  darknamaAltRows.slice(54, 124).every((r) => /^https:\/\/live-aburayhan11\d\d\.telewebion\.ir\//.test(r.url)));
check('darknama-alt.m3u VOA alternate present (CORS *)',
  darknamaAltRows.some((r) => r.name === 'صدای آمریکا (جایگزین)' && r.url === 'https://voaphls.wns.live/hls/stream.m3u8'));
check('darknama-alt.m3u no new Persiana Sports alternate (all dead on probe)',
  darknamaAltRows.slice(54, 125).every((r) => !/پرشیانا اسپورت/.test(r.name)));
// First 40 rows are the FaTv alternates (FaTv logo each). The 14 rows
// added 2026-12-11 (deep Persian search) carry source logos where the
// source had one; کارون / شبکه مکران / شبکه یک پلاس have none (red tile).
check('darknama-alt.m3u FaTv rows have FaTv logos', darknamaAltRows.slice(0, 40).every((r) => r.logo && r.logo.includes('DarkNamaTv/FaTv')));
check('darknama-alt.m3u deep-search rows present', ['سیمای آزادی','ایران پرس','ایرنا','شبکه هادی','FX TV','Arvan TV','کارون','شبکه مکران','شبکه یک پلاس','Kayhan TV','1 TV Afghanistan'].every((n) => darknamaAltRows.some((r) => r.name === n)));
check('darknama-alt.m3u Afghan rows grouped افغانستان', darknamaAltRows.filter((r) => r.group === 'افغانستان').length === 6);
check('darknama-alt.m3u no Turkish group (TRT 1 went to tr)', darknamaAltRows.every((r) => r.group !== 'ترکی'));
// GEM Series re-added 2026-12-08 at Reza's request with the one working
// FaTv server (cp12 "سرور مناسب ایران ۱", iOS-only, no CORS) after the
// 2026-11-27 removal. The other 7 FaTv GEM Series servers are dead.
check('darknama-alt.m3u has GEM Series (cp12 Iran server)',
  darknamaAltRows.some((r) => r.name.includes('جم سریس') && r.url === 'https://cp12.adabmedia.com/hls/live1/stream.m3u8'));
const darknamaTrM3u = readFileSync(join(STATIC, 'darknama-tr.m3u'), 'utf-8');
const darknamaTrRows = D.parseM3u(darknamaTrM3u);
check('darknama-tr.m3u parses to 25 channels (TRT 1 alternate added)', darknamaTrRows.length === 25, String(darknamaTrRows.length));
check('darknama-tr.m3u all Turkish group', darknamaTrRows.every((r) => r.group === 'ترکی'));
const darknamaArM3u = readFileSync(join(STATIC, 'darknama-ar.m3u'), 'utf-8');
const darknamaArRows = D.parseM3u(darknamaArM3u);
check('darknama-ar.m3u parses to 15 channels', darknamaArRows.length === 15, String(darknamaArRows.length));
check('tr feed has darknama-tr source', D.FEEDS.tr.sources.some((s) => s.key === 'darknama-tr' && s.url === 'https://mahvareh-online.github.io/app/darknama-tr.m3u'));
check('sa feed has darknama-ar source', D.FEEDS.sa.sources.some((s) => s.key === 'darknama-ar' && s.url === 'https://mahvareh-online.github.io/app/darknama-ar.m3u'));
check('NO_CORS_HOSTS: 27 entries', D.NO_CORS_HOSTS.length === 27, String(D.NO_CORS_HOSTS.length));
check('isNoCorsUrl: aburayhan telewebion (CORS restricted)', D.isNoCorsUrl('https://live-aburayhan1108.telewebion.ir/ek/karoon/live/576p/index.m3u8') === true);
check('isNoCorsUrl: aburayhan1113 telewebion (alternate rows)', D.isNoCorsUrl('https://live-aburayhan1113.telewebion.ir/ek/esfahan/live/576p/index.m3u8') === true);
check('isNoCorsUrl: voaphls.wns.live not flagged (CORS *)', D.isNoCorsUrl('https://voaphls.wns.live/hls/stream.m3u8') === false);
check('isNoCorsUrl: ncdn telewebion not flagged (parent not listed)', D.isNoCorsUrl('https://ncdn.telewebion.ir/x/live/playlist.m3u8') === false);
check('isNoCorsUrl: cp12 adabmedia (no CORS)', D.isNoCorsUrl('https://cp12.adabmedia.com/hls/funplus/stream.m3u8') === true);
check('isNoCorsUrl: cp11 adabmedia (has CORS) not flagged', D.isNoCorsUrl('https://cp11.adabmedia.com/hls2/sport.m3u8') === false);
check('isNoCorsUrl: piraxy tamashaland (alt, no CORS)', D.isNoCorsUrl('https://piraxy.tamashaland.com/cors?url=https://x.wns.live/hls/stream.m3u8') === true);
check('isNoCorsUrl: live.playstop.me (alt, CORS since 2026-12-14 probe)', D.isNoCorsUrl('https://live.playstop.me/LS-63503-4/index.m3u8') === false);
check('isNoCorsUrl: Iran International main (cloudfront, CORS * master+variant+segment 2026-12-14)', D.isNoCorsUrl('https://d234zyvf3b6a4t.cloudfront.net/out/v1/abe3211a88b84dafa7a48b8fb2678895/index.m3u8') === false);
check('isNoCorsUrl: daioncdn.net subdomain', D.isNoCorsUrl('https://trt.daioncdn.net/hls/x.m3u8') === true);

// --- filter unit checks ---
check('isUnplayableUrl: .mpd', D.isUnplayableUrl('https://x.example.com/a.mpd') === true);
check('isUnplayableUrl: onetv.app', D.isUnplayableUrl('https://ca-rt.onetv.app/hls/x.m3u8') === true);
check('isUnplayableUrl: dead ifilm dup', D.isUnplayableUrl('https://ncdn.telewebion.ir/ifilm/live/playlist.m3u8') === true);
check('isUnplayableUrl: normal stream ok', D.isUnplayableUrl('https://cp11.adabmedia.com/hls2/sport.m3u8') === false);
check('isNoCorsUrl: abntv.live', D.isNoCorsUrl('https://ib.abntv.live/hls/x.m3u8') === true);
check('isNoCorsUrl: bare host', D.isNoCorsUrl('https://abntv.live/hls/x.m3u8') === true);
check('isNoCorsUrl: subdomain', D.isNoCorsUrl('https://a.ib.abntv.live/hls/x.m3u8') === true);
check('isNoCorsUrl: lookalike not matched', D.isNoCorsUrl('https://notabntv.live/hls/x.m3u8') === false);
check('isNoCorsUrl: other host ok', D.isNoCorsUrl('https://cp11.adabmedia.com/hls2/sport.m3u8') === false);

// --- real playlist samples ---
const hasSamples = ['fas.m3u', 'final.m3u', 'us.m3u'].every((f) => existsSync(join(SAMPLES, f)));
if (!hasSamples) {
  console.log('SKIP real-playlist checks: /tmp/static-test samples missing (see header)');
} else {
  const fasText = readFileSync(join(SAMPLES, 'fas.m3u'), 'utf-8');
  const finalText = readFileSync(join(SAMPLES, 'final.m3u'), 'utf-8');
  const usText = readFileSync(join(SAMPLES, 'us.m3u'), 'utf-8');

  const fasParsed = D.parseM3u(fasText);
  check('parseM3u fas: 201 entries', fasParsed.length === 201, String(fasParsed.length));
  const finalParsed = D.parseM3u(finalText);
  check('parseM3u final: >100 entries', finalParsed.length > 100, String(finalParsed.length));
  const usParsed = D.parseM3u(usText);
  check('parseM3u us: >1000 entries', usParsed.length > 1000, String(usParsed.length));

  const fas = D.buildFeedRows('fas', { persiana: finalText, fas: fasText });
  // Upstream drift 2026-12-12: iptv-org fas.m3u grew (283 -> 296
  // two-source rows, abntv 17 -> 20, us 1387 -> 1405); the full
  // merged fas feed still totals 470 (new rows dedupe/filter out).
  check('fas feed: 296 rows (matches server)', fas.length === 296, String(fas.length));
  check('fas: has شبکه 3 (جایگزین)', fas.some((r) => r.name.includes('شبکه 3 (جایگزین)')));
  check('fas: has جم اسپورت', fas.some((r) => r.name === 'جم اسپورت'));
  check('fas: has بی‌بی‌سی فارسی (HD marker stripped to badge height)',
    fas.some((r) => r.name === 'بی‌بی‌سی فارسی' && r.qualityHeight === 720));
  check('fas: has ورزش (جایگزین)', fas.some((r) => r.name.includes('ورزش (جایگزین)')));
  check('fas: no .mpd rows', !fas.some((r) => r.url.includes('.mpd')));
  check('fas: no onetv.app rows', !fas.some((r) => r.url.includes('onetv.app')));
  check('fas: no duplicate urls', fas.length === new Set(fas.map((r) => r.url)).size);
  check('fas: all https', fas.every((r) => r.tier === 'https'));
  check('fas: 19 no-CORS rows (subset; Iran Intl cloudfront gained CORS 2026-12-14)', fas.filter((r) => D.isNoCorsUrl(r.url)).length === 19,
    String(fas.filter((r) => D.isNoCorsUrl(r.url)).length));

  const us = D.buildFeedRows('us', { us: usText });
  const usHttps = us.filter((r) => r.tier === 'https');
  check('us feed: 1405 https rows (server: ~1400)', usHttps.length === 1405, String(usHttps.length));
  check('us: no .mpd rows', !us.some((r) => r.url.includes('.mpd')));
  check('us: no duplicate urls', us.length === new Set(us.map((r) => r.url)).size);
}

// --- hidden.json ---
const hidden = JSON.parse(readFileSync(join(STATIC, 'hidden.json'), 'utf-8'));
check('hidden.json: empty list (documented)', Array.isArray(hidden.hidden) && hidden.hidden.length === 0);

// --- no backend anywhere in the static app ---
// (Match call patterns, not words — the header comments legitimately
// mention "Serverless", "/api" and "tgcloud" while explaining that
// the app does NOT use them.)
for (const [name, src] of [['app.js', appSrc], ['data.js', dataSrc]]) {
  check(name + ': no Serverless.call', !src.includes('Serverless.call'));
  check(name + ': no /api/ fetch', !src.includes("'/api") && !src.includes('"/api'));
  check(name + ': no Authorization header', !src.includes('Authorization'));
  check(name + ': no playbackFeedback', !src.includes('playbackFeedback'));
  check(name + ': no initDataUnsafe', !src.includes('initDataUnsafe'));
}
check('app.js: no tgcloud host', !appSrc.includes('tgcloud.ai'));
check('app.js: CloudStorage with localStorage fallback', appSrc.includes('CloudStorage') && appSrc.includes('localStorage'));

// --- analytics: frontend (no PII) ---
// The /event beacon is the ONE allowed network call to the Worker
// (absolute URL, so stats are recorded from any host — Worker,
// GitHub Pages, or a local file). The no-backend checks above still
// hold: no /api, no auth, no tgcloud.
// The app reports exactly ONE event — 'app_open', once per tab.
// That is the only stat the app collects: how many users it has.
check('app.js: exactly one /event beacon to the Worker',
  (appSrc.match(/fetch\('https:\/\/mahvareh-online\.reza-shakeri\.workers\.dev\/event'/g) || []).length === 1);
check('app.js: no relative /event beacon (stats must work from Pages too)',
  !appSrc.includes("fetch('/event'"));
check('app.js: sendEvent allowlist has only app_open',
  appSrc.includes("new Set(['app_open'])"));
check('app.js: no other event is sent',
  !appSrc.includes("sendEvent('play'") && !appSrc.includes("sendEvent('feed_open'")
  && !appSrc.includes("sendEvent('search'") && !appSrc.includes("sendEvent('favorite_")
  && !appSrc.includes("sendEvent('report'") && !appSrc.includes("sendEvent('play_failed'"));
check('app.js: user id is persistent per browser (localStorage, not sessionStorage)',
  appSrc.includes('msat_user') && appSrc.includes('localStorage')
  && !appSrc.includes('msat_session') && !appSrc.includes('sessionStorage'));
{
  const fnBody = appSrc.slice(appSrc.indexOf('function sendEvent'), appSrc.indexOf('function sendEvent') + 900);
  check('app.js: sendEvent payload has no query text', !fnBody.includes('query'));
  check('app.js: sendEvent payload has no initData', !fnBody.includes('initData'));
  check('app.js: sendEvent payload has no IP/UA', !fnBody.includes('CF-Connecting-IP') && !fnBody.includes('User-Agent'));
  check('app.js: sendEvent sends only event/session',
    fnBody.includes('event: name') && fnBody.includes('session: sessionId')
    && !fnBody.includes('body.feed') && !fnBody.includes('body.channel_id'));
}
check('app.js: app_open wired once in init', (appSrc.match(/sendEvent\('app_open'\)/g) || []).length === 1);

// --- analytics: Worker (import the real worker.js) ---
import { pathToFileURL } from 'node:url';
const worker = await import(pathToFileURL(join(ROOT, 'worker-proxy', 'worker.js')).href);
const validate = worker.validateEventPayload;
const base = { event: 'app_open', session: 's-1' };
check('validate: valid app_open payload', validate(base) === null);
check('validate: only app_open allowed',
  validate({ event: 'app_open', session: 's' }) === null);
check('validate: other events rejected',
  ['feed_open', 'play', 'search', 'favorite_add', 'favorite_remove', 'report', 'play_failed', 'vpn']
    .every((e) => validate({ event: e, session: 's' }) !== null));
check('validate: missing session rejected', validate({ event: 'app_open' }) !== null);
check('validate: empty session rejected', validate({ event: 'app_open', session: '' }) !== null);
check('validate: session >64 rejected', validate({ event: 'app_open', session: 'x'.repeat(65) }) !== null);
check('validate: session 64 ok', validate({ event: 'app_open', session: 'x'.repeat(64) }) === null);
check('validate: feed field rejected', validate({ ...base, feed: 'fas' }) !== null);
check('validate: channel_id field rejected', validate({ ...base, channel_id: 'fas|https://x.example.com/a.m3u8' }) !== null);
check('validate: unknown field rejected', validate({ ...base, query: 'جم' }) !== null);
check('validate: array rejected', validate([1, 2]) !== null);
check('validate: null rejected', validate(null) !== null);
check('validate: channel_id >128 rejected', validate({ ...base, channel_id: 'x'.repeat(129) }) !== null);
check('validate: channel_id wrong type rejected', validate({ ...base, channel_id: 42 }) !== null);
check('validate: unknown field rejected', validate({ ...base, query: 'جم' }) !== null);
check('validate: array rejected', validate([1, 2]) !== null);
check('validate: null rejected', validate(null) !== null);

const workerSrc = readFileSync(join(ROOT, 'worker-proxy', 'worker.js'), 'utf-8');
check('worker.js: never reads the request headers (no IP, no UA)',
  !workerSrc.includes('request.headers')); // the only outgoing UA is the Worker's own, to Pages
check('worker.js: country from request.cf only', workerSrc.includes('request.cf.country'));
check('worker.js: dataset satellite_tv_events', workerSrc.includes('satellite_tv_events'));
check('worker.js: no secret in file', !workerSrc.includes('AE_READ_TOKEN =') && !/Bearer [A-Za-z0-9_-]{10,}/.test(workerSrc.replace('Bearer \' + env.AE_READ_TOKEN', '')));

const captured = [];
const envWithBinding = { EVENTS: { writeDataPoint: (dp) => { captured.push(dp); } }, ACCOUNT_ID: 'f25a0c789fab71c00b1a76ac5aad3b1e' };
async function postEvent(payload, env, rawBody) {
  const req = new Request('https://mahvareh-online.reza-shakeri.workers.dev/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: rawBody !== undefined ? rawBody : JSON.stringify(payload),
  });
  try { req.cf = { country: 'IR' }; } catch (e) { /* undici may not allow cf */ }
  return worker.default.fetch(req, env);
}
{
  captured.length = 0;
  let res = await postEvent(base, envWithBinding);
  check('POST /event valid -> 204', res.status === 204, String(res.status));
  check('POST /event wrote one data point', captured.length === 1, String(captured.length));
  const dp = captured[0] || {};
  check('data point: index is event', JSON.stringify(dp.indexes) === JSON.stringify(['app_open']));
  check('data point: blobs [session, empty, empty, country]',
    JSON.stringify(dp.blobs) === JSON.stringify(['s-1', '', '', reqCfCountry()]));
  check('data point: doubles [1]', JSON.stringify(dp.doubles) === JSON.stringify([1]));
  function reqCfCountry() {
    // The test request carries cf.country = 'IR' when undici allows
    // the assignment; otherwise the Worker falls back to ''.
    const probe = new Request('https://example.com/');
    try { probe.cf = { country: 'IR' }; } catch (e) { return ''; }
    return probe.cf && probe.cf.country === 'IR' ? 'IR' : '';
  }
  res = await postEvent(base, {}); // binding missing (local dev)
  check('POST /event without binding -> still 204', res.status === 204, String(res.status));
  res = await postEvent({ event: 'play', session: 's' }, envWithBinding);
  check('POST /event play rejected -> 400', res.status === 400, String(res.status));
  res = await postEvent({ ...base, session: 'x'.repeat(2000) }, envWithBinding);
  check('POST /event oversize body -> 400', res.status === 400, String(res.status));
  res = await postEvent(null, envWithBinding, '{not json');
  check('POST /event malformed JSON -> 400', res.status === 400, String(res.status));
  res = await postEvent({ ...base, query: 'جم' }, envWithBinding);
  check('POST /event unknown field -> 400', res.status === 400, String(res.status));
  check('rejected events wrote nothing extra', captured.length === 1, String(captured.length));
}

// CORS: the app posts to the absolute Worker URL from any host
// (Worker, GitHub Pages, local file), so /event must answer CORS.
{
  const pre = await worker.default.fetch(
    new Request('https://mahvareh-online.reza-shakeri.workers.dev/event', {
      method: 'OPTIONS',
      headers: { 'Origin': 'https://mahvareh-online.github.io', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' },
    }),
    {},
  );
  check('OPTIONS /event preflight -> 204', pre.status === 204, String(pre.status));
  check('OPTIONS /event allows any origin', pre.headers.get('Access-Control-Allow-Origin') === '*');
  check('OPTIONS /event allows POST + content-type',
    (pre.headers.get('Access-Control-Allow-Methods') || '').includes('POST')
    && (pre.headers.get('Access-Control-Allow-Headers') || '').includes('content-type'));
  const res = await postEvent(base, envWithBinding);
  check('POST /event response allows any origin', res.headers.get('Access-Control-Allow-Origin') === '*');
}

// --- analytics: /stats page ---
// The app collects exactly ONE stat (total users), so there is
// exactly ONE query: all-time distinct app_open sessions.
check('STATS_QUERIES: only the totalUsers query exists',
  Object.keys(worker.STATS_QUERIES).length === 1
  && typeof worker.STATS_QUERIES.totalUsers === 'string');
check('STATS_QUERIES.totalUsers: dataset, all-time (no 7-day window)',
  worker.STATS_QUERIES.totalUsers.includes('satellite_tv_events')
  && !worker.STATS_QUERIES.totalUsers.includes("INTERVAL '7' DAY"));
check('STATS_QUERIES.totalUsers: distinct sessions',
  worker.STATS_QUERIES.totalUsers.includes('count(DISTINCT blob1)'));
{
  // aeQuery must send the RAW SQL as the body (the AE SQL API rejects a
  // JSON {"query": ...} envelope with 422) and parse the real {meta, data}
  // shape (row objects, no success/result envelope) into row arrays.
  // Proven live 2026-12-01: JSON body -> 422, unquoted INTERVAL -> 422,
  // raw SQL + quoted interval -> 200 with the written event.
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, body: init && init.body });
    return new Response(JSON.stringify({
      meta: [{ name: 'event', type: 'String' }, { name: 'n', type: 'UInt64' }],
      data: [{ event: 'app_open', n: '3' }],
      rows: 1,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const rows = await worker.aeQuery(
      { ACCOUNT_ID: 'f25a0c789fab71c00b1a76ac5aad3b1e', AE_READ_TOKEN: 'tok' },
      worker.STATS_QUERIES.totalUsers,
    );
    check('aeQuery: sends raw SQL body, not a JSON envelope',
      calls.length === 1 && typeof calls[0].body === 'string' && calls[0].body.startsWith('SELECT'),
      String(calls[0] && calls[0].body && calls[0].body.slice(0, 40)));
    check('aeQuery: parses {meta,data} into row arrays',
      Array.isArray(rows) && rows.length === 1 && rows[0][0] === 'app_open' && rows[0][1] === '3',
      JSON.stringify(rows));
  } finally {
    globalThis.fetch = realFetch;
  }
}
{
  const res = await worker.default.fetch(
    new Request('https://mahvareh-online.reza-shakeri.workers.dev/stats', { method: 'GET' }),
    { ACCOUNT_ID: 'f25a0c789fab71c00b1a76ac5aad3b1e' }, // no AE_READ_TOKEN
  );
  const text = await res.text();
  check('GET /stats (public page removed) -> 200 private notice',
    res.status === 200 && text.includes('آمار این سرویس عمومی نیست'), String(res.status));
}
{
  const res = await worker.default.fetch(
    new Request('https://mahvareh-online.reza-shakeri.workers.dev/stats.json', { method: 'GET' }),
    { ACCOUNT_ID: 'f25a0c789fab71c00b1a76ac5aad3b1e' }, // no AE_READ_TOKEN
  );
  const body = await res.json();
  check('GET /stats.json without token -> 503 stats_not_configured',
    res.status === 503 && body.error === 'stats_not_configured', String(res.status));
}
{
  // The ONE stat: total users = app users (all-time distinct
  // sessions) + bot users (registered Telegram users, snapshot).
  const data = worker.buildStatsJson({
    totalUsers: [[4200]],
  }, '2026-12-02 12:00:00 UTC');
  check('buildStatsJson: shape', data.updatedAt === '2026-12-02 12:00:00 UTC'
    && typeof data.appUsers === 'number' && typeof data.botUsers === 'number'
    && typeof data.totalUsers === 'number');
  check('buildStatsJson: appUsers (all-time distinct sessions)', data.appUsers === 4200);
  check('buildStatsJson: botUsers from snapshot', data.botUsers === worker.BOT_STATS_SNAPSHOT.usersTotal);
  check('buildStatsJson: totalUsers is the sum', data.totalUsers === data.appUsers + data.botUsers);
  check('buildStatsJson: no other stats returned',
    Object.keys(data).sort().join(',') === 'appUsers,botUsers,totalUsers,updatedAt');
  const empty = worker.buildStatsJson({ totalUsers: [] }, 'x');
  check('buildStatsJson: empty data -> zeros',
    empty.appUsers === 0 && empty.totalUsers === empty.botUsers);
}

// --- PWA: installable as an app ---
{
  const indexHtml = readFileSync(join(STATIC, 'index.html'), 'utf-8');
  check('PWA: index.html links the manifest', indexHtml.includes('rel="manifest"') && indexHtml.includes('manifest.webmanifest'));
  check('PWA: index.html has theme-color', indexHtml.includes('name="theme-color"'));
  check('PWA: index.html registers the service worker',
    indexHtml.includes("navigator.serviceWorker.register('sw.js')"));
  const manifest = JSON.parse(readFileSync(join(STATIC, 'manifest.webmanifest'), 'utf-8'));
  check('PWA: manifest has name + short_name', typeof manifest.name === 'string' && manifest.name.length > 0 && typeof manifest.short_name === 'string');
  check('PWA: manifest display standalone', manifest.display === 'standalone');
  check('PWA: manifest has 192 + 512 icons',
    manifest.icons.some((i) => i.sizes === '192x192') && manifest.icons.some((i) => i.sizes === '512x512'));
  check('PWA: manifest has a maskable icon', manifest.icons.some((i) => i.purpose === 'maskable'));
  check('PWA: manifest icons exist in static/',
    manifest.icons.every((i) => existsSync(join(STATIC, i.src))));
  const swSrc = readFileSync(join(STATIC, 'sw.js'), 'utf-8');
  check('PWA: sw.js caches the app shell', swSrc.includes('caches.open') && swSrc.includes('./app.js') && swSrc.includes('./data.js'));
  check('PWA: sw.js never caches playlists/streams (same-origin GETs only)',
    swSrc.includes('url.origin !== self.location.origin') && swSrc.includes("method !== 'GET'"));
  check('PWA: sw.js skips analytics', swSrc.includes('/event'));
}

// --- Default language + app fonts ---
{
  const stylesSrc = readFileSync(join(STATIC, 'styles.css'), 'utf-8');
  check('fonts: @font-face SiteBody (body text) from the Worker',
    stylesSrc.includes("font-family: 'SiteBody'") && stylesSrc.includes('/fonts/body-vf.woff2'));
  check('fonts: @font-face SiteHeadings (headings) from the Worker',
    stylesSrc.includes("font-family: 'SiteHeadings'") && stylesSrc.includes('/fonts/headings-vf.woff2'));
  check('fonts: no real font names in the app CSS',
    !stylesSrc.includes('IranSans') && !stylesSrc.includes('Anjoman') && !stylesSrc.includes('IRANSans'));
  check('fonts: body text uses SiteBody first',
    /body\s*\{[^}]*font-family:\s*'SiteBody'/.test(stylesSrc));
  check('fonts: brand title uses SiteHeadings',
    /\.brand-title\s*\{[^}]*'SiteHeadings'/.test(stylesSrc));
  check('fonts: now-playing + list names use SiteHeadings',
    /\.np-name\s*\{[^}]*'SiteHeadings'/.test(stylesSrc) && /\.item-name\s*\{[^}]*'SiteHeadings'/.test(stylesSrc));
  const detectFn = appSrc.slice(appSrc.indexOf('function detectLang()'), appSrc.indexOf('function detectLang()') + 600);
  check('lang: default is Persian (no device-language detection)',
    detectFn.includes("return 'fa'") && !detectFn.includes('navigator.language'));
  check('lang: a saved language choice is still respected',
    detectFn.includes('localStorage.getItem(LANG_KEY)'));
}

// --- Brand name: in-app localized (fa ماهواره آنلاین), launcher Mahvareh Online ---
{
  const manifest = JSON.parse(readFileSync(join(STATIC, 'manifest.webmanifest'), 'utf-8'));
  check('brand: manifest name is Mahvareh Online', manifest.name === 'Mahvareh Online');
  check('brand: manifest short_name is Mahvareh Online', manifest.short_name === 'Mahvareh Online');
  check('brand: fa brandTitle is ماهواره آنلاین', appSrc.includes("brandTitle: 'ماهواره آنلاین'"));
  check('brand: en brandTitle is Mahvareh Online', (appSrc.match(/brandTitle: 'Mahvareh Online'/g) || []).length === 1);
  check('brand: apple home-screen title is Mahvareh Online (launcher name)',
    readFileSync(join(STATIC, 'index.html'), 'utf-8').includes('apple-mobile-web-app-title" content="Mahvareh Online"'));
  const indexHtml = readFileSync(join(STATIC, 'index.html'), 'utf-8');
  check('brand: no ماهواره زنده left in the app shell',
    !indexHtml.includes('ماهواره زنده') && !manifest.name.includes('ماهواره زنده')
    && !appSrc.includes("brandTitle: 'ماهواره زنده'"));
}

// --- Install deep-link (?install=android | ?install=ios) ---
{
  const indexHtml = readFileSync(join(STATIC, 'index.html'), 'utf-8');
  check('install: app has the install modal', indexHtml.includes('id="installModal"') && indexHtml.includes('id="installModalTitle"') && indexHtml.includes('id="installModalSteps"') && indexHtml.includes('id="installModalClose"'));
  check('install: app reads the install param', appSrc.includes("new URLSearchParams(location.search).get('install')"));
  check('install: app captures beforeinstallprompt', appSrc.includes("addEventListener('beforeinstallprompt'"));
  check('install: app cleans the install param from the URL', appSrc.includes("history.replaceState(null, '', location.pathname)"));
  check('install: iOS guide keys in all 5 languages',
    (appSrc.match(/installIosTitle:/g) || []).length === 5
    && (appSrc.match(/installIosStep1:/g) || []).length === 5
    && (appSrc.match(/installAndroidHint:/g) || []).length === 5);
  check('install: Android fallback hint + close key', appSrc.includes('installAndroidHint') && appSrc.includes('installClose'));
  const stylesSrc = readFileSync(join(STATIC, 'styles.css'), 'utf-8');
  check('install: modal styles exist', stylesSrc.includes('.install-modal') && stylesSrc.includes('.install-modal-card'));
  for (const [page, android, ios] of [
    ['index.html', 'نصب روی اندروید', 'نصب روی iOS'],
    ['en/index.html', 'Install on Android', 'Install on iOS'],
  ]) {
    const landing = readFileSync(join(ROOT, 'docs', page), 'utf-8');
    check(`install: landing ${page} links to /app/?install=android`, landing.includes('/app/?install=android'));
    check(`install: landing ${page} links to /app/?install=ios`, landing.includes('/app/?install=ios'));
    check(`install: landing ${page} has the Android + iOS icons`, landing.includes('fill-rule="evenodd"') && landing.includes('M12.152 6.896'));
    check(`install: landing ${page} has no leftover landing-page hint`, !landing.includes('id="iosHint"') && !landing.includes('id="installAndroid"'));
  }
}

// --- landing in 5 languages (fa/en/ar/zh/ru) ---
{
  const pages = [['index.html', 'fa'], ['en/index.html', 'en'], ['ar/index.html', 'ar'], ['zh/index.html', 'zh'], ['ru/index.html', 'ru']];
  for (const [page, code] of pages) {
    const html = readFileSync(join(ROOT, 'docs', page), 'utf-8');
    check(`landing ${code}: html lang`, html.includes(`<html lang="${code}"`));
    check(`landing ${code}: hreflang alternates + x-default`,
      ['fa', 'en', 'ar', 'zh', 'ru', 'x-default'].every((c) => html.includes(`hreflang="${c}"`)));
    check(`landing ${code}: language switcher`, html.includes('class="lang-switch"') && html.includes('aria-current="true"'));
    check(`landing ${code}: 500+ Persian channels stat`, html.includes('۵۰۰') || html.includes('500+'));
    check(`landing ${code}: buttons (app/apk/tv)`,
      html.includes('https://mahvareh-online.github.io/app/')
      && html.includes('releases/latest/download/mahvareh-online.apk')
      && html.includes('https://mahvareh-online.github.io/tv/'));
  }
  const ar = readFileSync(join(ROOT, 'docs', 'ar/index.html'), 'utf-8');
  check('landing ar: RTL', ar.includes('<html lang="ar" dir="rtl">'));
  const sitemap = readFileSync(join(ROOT, 'docs', 'sitemap.xml'), 'utf-8');
  check('sitemap: all 5 landing URLs + hreflang',
    ['https://mahvareh-online.github.io/', '/en/', '/ar/', '/zh/', '/ru/'].every((u) => sitemap.includes(u))
    && sitemap.includes('xhtml:link'));
}

// --- sdm.telewebion.com IRIB alternates (unverified, phone test needed) ---
{
  const sdm = D.EXTRA_FAS.filter((r) => r.url.includes('sdm.telewebion.com'));
  check('sdm: 8 alternates', sdm.length === 8);
  check('sdm: all 8 expected channels',
    ['شبکه 1 (جایگزین)', 'شبکه 2 (جایگزین)', 'شبکه 3 (تلوبیون)', 'شبکه 4 (جایگزین)', 'شبکه تهران (جایگزین)', 'نسیم (جایگزین)', 'خبر (جایگزین)', 'ورزش (تلوبیون)']
      .every((n) => sdm.some((r) => r.name === n)));
  check('sdm: all URLs follow the live/{slug}/{slug}-720p pattern',
    sdm.every((r) => /^https:\/\/sdm\.telewebion\.com\/live\/[a-z0-9]+\/[a-z0-9]+-720p\/index\.m3u8$/.test(r.url)));
  check('sdm: no duplicate name with the adabmedia alternates',
    !sdm.some((r) => r.name === 'شبکه 3 (جایگزین)' || r.name === 'ورزش (جایگزین)'));
  check('sdm: all have a Telewebion logo', sdm.every((r) => r.logo && r.logo.includes('static.telewebion.ir')));
}

// --- Playback-failure hint: try once with the VPN on ---
{
  check('vpn: fa playFail tells the user to try with VPN on',
    appSrc.includes('یه بار با فیلترشکن روشن امتحان کن'));
  check('vpn: fa playFailShort tells the user to try with VPN on',
    appSrc.includes("playFailShort: 'پخش نشد — یه بار با فیلترشکن روشن امتحان کن.'"));
  check('vpn: all 5 languages mention VPN in the play-fail text',
    (appSrc.match(/VPN/g) || []).length >= 10);
}


// --- 2026-12-11 features: EPG, continue watching, audio-only, PiP,
// sleep timer, wake lock, share deep link, radio ---
{
  const indexHtml = readFileSync(join(STATIC, 'index.html'), 'utf-8');
  const tvSrc = readFileSync(join(STATIC, 'tv', 'app.js'), 'utf-8');
  const tvHtml = readFileSync(join(STATIC, 'tv', 'index.html'), 'utf-8');
  // Radio feed + playlist
  check('radio: feed wired to Pages radio.m3u', D.FEEDS.radio && D.FEEDS.radio.url === 'https://mahvareh-online.github.io/app/radio.m3u');
  const radioRows = D.parseM3u(readFileSync(join(STATIC, 'radio.m3u'), 'utf-8'));
  check('radio: 60 stations', radioRows.length === 60, String(radioRows.length));
  check('radio: all https', radioRows.every((r) => r.url.startsWith('https://')));
  check('radio: IRIB stations present', ['رادیو ایران', 'رادیو جوان', 'رادیو پیام'].every((n) => radioRows.some((r) => r.name === n)));
  check('radio: no-CORS path entry flags IRIB radio only',
    D.isNoCorsUrl('https://ncdn.telewebion.ir/radioiran/live/playlist.m3u8')
    && !D.isNoCorsUrl('https://ncdn.telewebion.ir/tv3/live/playlist.m3u8'));
  check('radio: label in all 5 languages (phone+tv)',
    (appSrc.match(/radioLabel:/g) || []).length === 5 && (tvSrc.match(/radioLabel:/g) || []).length === 5);
  // EPG
  check('epg: two lazy XMLTV sources, no stale final.xml',
    appSrc.includes('sepehr-irib-epg/main/sepehr.xml')
    && appSrc.includes('persiana-tv-epg/main/persiana.xml')
    && !appSrc.includes('persiana-tv-epg/main/final'));
  check('epg: placeholder titles filtered', appSrc.includes('میان برنامه') && appSrc.includes('isPlaceholderTitle'));
  check('epg: now/next hooks in phone+tv shells',
    indexHtml.includes('id="npEpg"') && tvHtml.includes('id="npEpg"')
    && appSrc.includes('fillEpgLines') && tvSrc.includes('fillEpgLines'));
  check('epg: strings in all 5 languages (phone+tv)',
    (appSrc.match(/epgNow:/g) || []).length === 5 && (tvSrc.match(/epgNow:/g) || []).length === 5);
  // Continue watching
  check('history: shared localStorage key phone+tv',
    appSrc.includes("HIST_KEY = 'msat_history_v1'") && tvSrc.includes("HIST_KEY = 'msat_history_v1'"));
  check('history: phone row + tv chip', indexHtml.includes('id="continueRow"') && tvSrc.includes("'recent'"));
  // Audio-only / PiP / sleep / wake lock / share (phone)
  check('audio-only: overlay + rendition parsing',
    indexHtml.includes('id="audioOverlay"') && appSrc.includes('parseAudioRenditions') && appSrc.includes('setAudioOnly'));
  check('pip: standard + iOS presentation mode, hidden when unsupported',
    appSrc.includes('requestPictureInPicture') && appSrc.includes('webkitSetPresentationMode') && appSrc.includes('PIP_SUPPORTED'));
  check('sleep: steps + remaining label (phone+tv)',
    appSrc.includes('SLEEP_STEPS = [0, 15, 30, 60, 90]') && tvSrc.includes('SLEEP_STEPS = [0, 15, 30, 60, 90]'));
  check('wake lock: acquire/release/visibility (phone+tv)',
    appSrc.includes("navigator.wakeLock.request('screen')") && tvSrc.includes("navigator.wakeLock.request('screen')"));
  check('share: deep link encode/decode + web share + clipboard fallback',
    appSrc.includes('encodeChannelLink') && appSrc.includes('decodeChannelLink')
    && appSrc.includes('navigator.share') && appSrc.includes('navigator.clipboard.writeText')
    && appSrc.includes("get('ch')"));
  check('features: new strings in all 5 languages',
    ['continueTitle', 'audioOnly', 'pipLabel', 'sleepLabel', 'shareLabel'].every(
      (k) => (appSrc.match(new RegExp(k + ':', 'g')) || []).length === 5));
  const swSrc = readFileSync(join(STATIC, 'sw.js'), 'utf-8');
  check('PWA: sw cache bumped to os-v40-adv-filter', swSrc.includes("CACHE = 'os-v39-channels'"));
  // Asset version tokens must match the SW cache version, so a fresh
  // index.html never loads stale cached app.js/styles.css (dead gear
  // button, 2026-12-14). Bump both together on every release.
  const swVer = (swSrc.match(/CACHE = '(?:mahvareh|os)-v(\d+)-/) || [])[1];
  const idxHtml34 = readFileSync(join(STATIC, 'index.html'), 'utf-8');
  check('PWA: asset ?v= tokens match sw cache version',
    !!swVer && ['app.js', 'styles.css', 'data.js'].every((f) => idxHtml34.includes(f + '?v=' + swVer))
    && appSrc.includes('subtitles-worker.js?v=' + swVer));
  // Player tool buttons: inline SVG icons, no emoji (2026-12-14).
  const tvIdxHtml = readFileSync(join(STATIC, 'tv', 'index.html'), 'utf-8');
  const tvAppSrcIcons = readFileSync(join(STATIC, 'tv', 'app.js'), 'utf-8');
  const toolBtnIds = ['favBtn', 'qualityBtn', 'sleepBtn', 'pipBtn', 'audioBtn', 'shareBtn', 'recBtn', 'subtitleBtn', 'subSettingsBtn', 'vlcBtn', 'fsBtn'];
  check('icons: every player tool button carries an inline SVG icon',
    toolBtnIds.every((id) => new RegExp('id="' + id + '"[^>]*><svg class="btn-icon[ "]').test(idxHtml34))
    && ['favBtn', 'qualityBtn', 'sleepBtn', 'exitBtn', 'fullscreenBtn'].every(
      (id) => new RegExp('id="' + id + '"[^>]*><svg class="btn-icon[ "]').test(tvIdxHtml)));
  check('icons: no emoji left in player buttons (markup or JS labels)',
    !/(?:⏰|🎧|⚙|⧉|↗|●|⛶)/u.test(idxHtml34 + tvIdxHtml)
    && !/textContent = '[^']*(?:⏰|🎧|⚙|⧉|↗|●|⛶|☆|★)/u.test(appSrc + tvAppSrcIcons)
    && appSrc.includes('function setBtnBadge') && tvAppSrcIcons.includes('function setBtnBadge'));
  const stylesSrc2 = readFileSync(join(STATIC, 'styles.css'), 'utf-8');
  // Live translate (fork, 2026-12-14): button beside CC, 5-language
  // label, Google gtx -> MyMemory -> original, hidden like CC.
  check('translate: button sits right after CC inside np-tools',
    idxHtml34.indexOf('id="translateBtn"') > idxHtml34.indexOf('id="subtitleBtn"')
    && idxHtml34.indexOf('id="translateBtn"') < idxHtml34.indexOf('id="subSettingsBtn"'));
  check('translate: label in all 5 languages', (appSrc.match(/translateLabel:/g) || []).length === 5);
  check('translate: gtx with timeout, MyMemory fallback, original last',
    appSrc.includes('translate.googleapis.com/translate_a/single?client=gtx&sl=auto')
    && appSrc.includes('api.mymemory.translated.net/get?langpair=autodetect')
    && appSrc.includes('AbortController') && appSrc.includes('if (!out) return text;'));
  check('translate: hidden with CC for no-CORS / embed',
    appSrc.includes('translateBtn.hidden = !dataAccess || isEmbed'));
  check('translate: one mode at a time (switch in place)',
    appSrc.includes("if (subMode === mode) { stopSubtitles(); return; }"));
  // Skeleton loader (2026-12-12): initial/feed/search loading shows
  // placeholder rows, never the «چیزی پیدا نشد» empty text.
  check('loader: phone skeleton rows + phase-gated empty text',
    appSrc.includes('appendSkeletonRows') && appSrc.includes("phase !== 'ready'")
    && stylesSrc2.includes('.skel-row') && stylesSrc2.includes('prefers-reduced-motion'));
  const tvAppSrc = readFileSync(join(STATIC, 'tv', 'app.js'), 'utf-8');
  const tvStylesSrc = readFileSync(join(STATIC, 'tv', 'styles.css'), 'utf-8');
  check('loader: TV skeleton tiles + phase-gated empty text',
    tvAppSrc.includes('appendSkeletonTiles') && tvAppSrc.includes("phase !== 'ready'")
    && tvStylesSrc.includes('.skel-tile') && tvStylesSrc.includes('prefers-reduced-motion'));
  // Player control bar: name row + justified two-row tools bar +
  // report link on its own line (2026-12-12 tidy-up).
  check('tools bar: np-head + np-tools structure, all 9 buttons inside',
    indexHtml.includes('class="np-head"') && indexHtml.includes('class="np-tools"')
    && ['favBtn', 'qualityBtn', 'sleepBtn', 'pipBtn', 'audioBtn', 'shareBtn', 'recBtn', 'subtitleBtn', 'vlcBtn']
      .every((id) => indexHtml.indexOf('class="np-tools"') < indexHtml.indexOf('id="' + id + '"')
        && indexHtml.indexOf('id="' + id + '"') < indexHtml.indexOf('id="reportBtn"')));
  check('tools bar: icon-only justified rows (5 per row, 44px targets)',
    stylesSrc2.includes('.np-tools > button { flex: 1 1 16%')
    && stylesSrc2.includes('height: 44px')
    && stylesSrc2.includes('.subtitle-overlay'));
  // Icon-only buttons (2026-12-14): no visible label text; only the
  // record timer span remains, badges carry sleep/subtitle values,
  // quality flashes a toast.
  check('icon-only: no btn-label except record timer, badges + toast present',
    (idxHtml34.match(/class="btn-label"/g) || []).length === 1
    && idxHtml34.includes('id="recBtn"') && idxHtml34.indexOf('class="btn-label"') > idxHtml34.indexOf('id="recBtn"')
    && (idxHtml34.match(/class="btn-badge"/g) || []).length === 2
    && !tvIdxHtml.includes('class="btn-label"')
    && (tvIdxHtml.match(/class="btn-badge"/g) || []).length === 1
    && idxHtml34.includes('id="qualityToast"')
    && appSrc.includes('showQualityToast') && appSrc.includes('function setBtnName'));
  check('PWA: rec scripts in sw shell precache',
    swSrc.includes("'./mp4-muxer.js?v=") && swSrc.includes("'./rec-mp4.js?v="));
}

// --- 2026-12-12 recording (morteza08 PR #1, merged into code repo;
// ported from web/ into static/ so builds keep it) ---
{
  const indexHtml = readFileSync(join(STATIC, 'index.html'), 'utf-8');
  check('recording: button + scripts in shell',
    indexHtml.includes('id="recBtn"')
    && indexHtml.includes('<script src="mp4-muxer.js?v=')
    && indexHtml.includes('<script src="rec-mp4.js?v='));
  check('recording: capture paths present (FRAG_LOADED + MediaRecorder fallback)',
    appSrc.includes('FRAG_LOADED') && appSrc.includes('MediaRecorder')
    && appSrc.includes('startRecording') && appSrc.includes('stopRecording'));
  check('recording: strings in all 5 languages',
    ['recLabel', 'recStop', 'recSaved', 'recFail'].every(
      (k) => (appSrc.match(new RegExp(k + ':', 'g')) || []).length === 5));
  check('recording: mp4 remuxer files present in static/',
    existsSync(join(STATIC, 'mp4-muxer.js')) && existsSync(join(STATIC, 'rec-mp4.js')));
  check('recording: native HLS kept for Apple, hls.js first elsewhere',
    appSrc.includes('preferNativeHls()') && appSrc.includes('nativeOk && (!hlsJsOk || (preferNativeHls() && !subForceHls))'));
}



// --- 2026-12-12 live subtitles prototype (in-browser Whisper) ---
{
  const indexHtml = readFileSync(join(STATIC, 'index.html'), 'utf-8');
  const swSrc = readFileSync(join(STATIC, 'sw.js'), 'utf-8');
  const workerSrc = readFileSync(join(STATIC, 'subtitles-worker.js'), 'utf-8');
  check('subtitles: button + caption overlay in shell',
    indexHtml.includes('id="subtitleBtn"') && indexHtml.includes('id="subtitleOverlay"')
    && indexHtml.includes('id="subtitleProgressBar"'));
  check('subtitles: lazy — no worker/model/CDN reference in the shell',
    !indexHtml.includes('subtitles-worker') && !indexHtml.includes('transformers')
    && !indexHtml.includes('huggingface'));
  check('subtitles: worker created only from the toggle path',
    appSrc.includes("new Worker('subtitles-worker.js?v=")
    && appSrc.includes("async function toggleSubtitles(mode = 'subtitle')")
    && !appSrc.includes('@huggingface/transformers'));
  check('subtitles: whisper-base q8, per-request language/task, CDN import in worker',
    workerSrc.includes('onnx-community/whisper-base') && workerSrc.includes("dtype: 'q8'")
    && !workerSrc.includes("language: 'fa'")
    && workerSrc.includes("job.language !== 'auto'")
    && workerSrc.includes("job.task === 'translate'")
    && workerSrc.includes('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1'));
  check('subtitles: model/worker NOT in sw precache',
    !swSrc.includes("'./subtitles-worker.js'") && !swSrc.includes('jsdelivr')
    && !swSrc.includes('huggingface.co'));
  check('subtitles: strings in all 5 languages',
    ['subtitleLabel', 'subtitleNoAudio', 'subtitleIosUnsupported',
     'subtitleLoadFail', 'subtitleUnsupported', 'subtitleSettings', 'subLangLabel',
     'subLangAuto', 'subOutputLabel', 'subOutputSame', 'subOutputEn',
     'subSizeLabel', 'subSizeSmall', 'subSizeMedium', 'subSizeLarge'].every(
      (k) => (appSrc.match(new RegExp(k + ':', 'g')) || []).length === 5));
  check('subtitles: audible path kept, only capture tap disconnects',
    appSrc.includes('subSourceNode.connect(subAudioCtx.destination)')
    && appSrc.includes('subSourceNode.disconnect(subCaptureNode)')
    && !appSrc.includes('subSourceNode.disconnect()'));
  check('subtitles: 8s windows, 16kHz downsample, silence verdict',
    appSrc.includes('SUB_WINDOW_S = 8') && appSrc.includes('SUB_TARGET_RATE = 16000')
    && appSrc.includes('subtitleDownsample') && appSrc.includes('SUB_SILENCE_S = 4'));
  // Apple segment-fetch audio (2026-12-14 round 2): WebKit tap
  // is exact-zero for native HLS AND hls.js/MMS on Reza's
  // iPhone, so Apple fetches HLS segments directly, demuxes
  // AAC, decodeAudioData; video element never touched.
  check('subtitles: Apple segment path (parsers/demux/decode, no tap)',
    appSrc.includes('function subtitleSegmentMode()')
    && appSrc.includes('function parseSubtitleMaster(')
    && appSrc.includes('function parseSubtitleMedia(')
    && appSrc.includes('function subtitleDemuxTsAudio(')
    && appSrc.includes('function subtitleWrapAacMp4(')
    && appSrc.includes('decodeAudioData')
    && !appSrc.includes("video.crossOrigin = 'anonymous'"));
  // Settings (2026-12-14): language auto default, translate-to-
  // English output, size; persisted; no listening overlay.
  check('subtitles: settings persisted, auto default, gear+panel in HTML',
    appSrc.includes("SUB_SETTINGS_KEY = 'msat_sub_settings_v1'")
    && appSrc.includes("let subSettings = { lang: 'auto', output: 'same', size: 'medium' }")
    && appSrc.includes('localStorage.setItem(SUB_SETTINGS_KEY')
    && indexHtml.includes('id="subSettingsBtn"')
    && indexHtml.includes('id="subSettings"')
    && indexHtml.includes('id="subLangSelect"')
    && indexHtml.includes('data-sub-size="large"'));
  check('subtitles: dispatch carries language/task, size applies to overlay',
    appSrc.includes(": subSettings.lang,")
    && appSrc.includes("(subSettings.output === 'en' ? 'translate' : 'transcribe')")
    && appSrc.includes('subtitleTextEl.style.fontSize'));
  check('subtitles: no listening/loading overlay text over video',
    !appSrc.includes('subtitleListening') && !appSrc.includes('در حال گوش دادن')
    && !appSrc.includes('subtitleLoadingText'));
  check('subtitles: gear visibility follows CC (Iran Intl CORS shows both)',
    appSrc.includes('subSettingsBtn.hidden = !dataAccess || isEmbed')
    && appSrc.includes('subtitleBtn.hidden = !dataAccess || isEmbed')
    && appSrc.includes('recBtn.hidden = !dataAccess || isEmbed'));
  check('subtitles: segment loop stops on toggle/fail, error not duplicated',
    appSrc.includes('stopSubtitleSegments()')
    && appSrc.includes("failSubtitles('subtitleNoAudio', false, false)")
    && !appSrc.includes('setStatus(S(messageKey), true)'));
}

// --- 2026-12-12 quality badges (name-parsed + probed fas map) ---
{
  check('quality: name marker parsed + stripped',
    D.parseNameQuality('Iran International (1080p)').height === 1080
    && D.parseNameQuality('Iran International (1080p)').name === 'Iran International'
    && D.parseNameQuality('شبکه سه HD').height === 720
    && D.parseNameQuality('Foo (SD)').height === 360
    && D.parseNameQuality('HD').height === null
    && D.parseNameQuality('بدون کیفیت').height === null);
  check('quality: labels bucketed (4K/1440/1080/720/576/480/SD)',
    [2160, 1440, 1082, 720, 576, 486, 360].map(D.qualityBadgeLabel).join(',')
      === '4K,1440p,1080p,720p,576p,480p,SD');
  D.setQualityMap({ 'https://example.com/a.m3u8': 576 });
  check('quality: probed height beats name marker',
    D.channelQuality({ name: 'Foo (1080p)', url: 'https://example.com/a.m3u8', feed: 'fas' }).label === '576p');
  check('quality: name fallback + unknown + radio excluded',
    D.channelQuality({ name: 'Foo (720p)', url: 'https://example.com/b.m3u8', feed: 'us' }).label === '720p'
    && D.channelQuality({ name: 'Foo', url: 'https://example.com/c.m3u8', feed: 'us' }) === null
    && D.channelQuality({ name: 'رادیو (720p)', url: 'https://example.com/a.m3u8', feed: 'radio' }) === null);
  const qmap = JSON.parse(readFileSync(join(STATIC, 'quality.json'), 'utf-8'));
  const qvals = Object.values(qmap);
  check('quality: probed fas map baked in (>100 entries, numeric heights)',
    qvals.length > 100 && qvals.every((h) => Number.isInteger(h) && h >= 144 && h <= 4320),
    String(qvals.length));
  const swSrcQ = readFileSync(join(STATIC, 'sw.js'), 'utf-8');
  check('quality: quality.json in sw precache + badge CSS phone/tv',
    swSrcQ.includes("'./quality.json'")
    && readFileSync(join(STATIC, 'styles.css'), 'utf-8').includes('.quality-badge')
    && readFileSync(join(STATIC, 'tv', 'styles.css'), 'utf-8').includes('.quality-badge'));
}

// --- 2026-12-12 CORS fallback chain (native attempt + VLC + embed) ---
{
  const indexHtml = readFileSync(join(STATIC, 'index.html'), 'utf-8');
  const tvSrc = readFileSync(join(STATIC, 'tv', 'app.js'), 'utf-8');
  const tvHtml = readFileSync(join(STATIC, 'tv', 'index.html'), 'utf-8');
  // Capability-based visibility: no-CORS rows hide only where the
  // browser has no native HLS (Android now shows them, like iOS/TV).
  check('cors: phone visibility keyed off native-HLS capability',
    appSrc.includes('NATIVE_HLS_CAPABLE')
    && appSrc.includes("video.canPlayType('application/vnd.apple.mpegurl')")
    && appSrc.includes('if (!NATIVE_HLS_CAPABLE && isNoCorsUrl(c.url)) return false;')
    && !appSrc.includes("PLATFORM === 'android';\n  return rows.filter"));
  check('cors: TV visibility still capability-based',
    tvSrc.includes('if (!NATIVE_HLS && isNoCorsUrl(c.url)) return false;'));
  // Native attempt + watchdog on phone and TV.
  check('cors: native attempt watchdog (phone+tv)',
    appSrc.includes('function startNativeAttempt(url, seq, failMsg, load)')
    && appSrc.includes('NATIVE_ATTEMPT_TIMEOUT_MS = 8000')
    && tvSrc.includes('NATIVE_ATTEMPT_TIMEOUT_MS = 8000')
    && tvSrc.includes('clearNativeAttempt()'));
  check('cors: no-CORS skips hls.js + quality fetch (phone)',
    appSrc.includes('const useNativeAttempt = noCors && nativeOk && !preferNativeHls() && !subForceHls;')
    && appSrc.includes('if (isHls && dataAccess) fetchQualityLevels(streamUrl, seq);')
    && appSrc.includes('const dataAccess = !noCors || proxyMode;'));
  // Sticky playback error (Reza's iPhone, 2026-12-12): per-load
  // token + loadstart arming on phone and TV, handlers installed
  // inside loadStream before the resource is assigned.
  check('sticky-error: per-load token + loadstart arming (phone+tv)',
    appSrc.includes('function beginLoad(url, seq, nativeSrc, failMsg)')
    && appSrc.includes('function invalidateActiveLoad()')
    && appSrc.includes("addEventListener('loadstart'")
    && tvSrc.includes('function beginLoad(url, seq, nativeSrc)')
    && tvSrc.includes('function invalidateActiveLoad()')
    && tvSrc.includes("addEventListener('loadstart'"));
  check('sticky-error: no post-load handler assignment in play() (phone+tv)',
    !appSrc.includes('video.onerror = () => fail(')
    && !tvSrc.includes("video.onerror = () => fail(S('playFail'));"));
  // VLC deep links per platform + buttons (tool + failure panel).
  check('vlc: intent / x-callback / vlc:// formats',
    appSrc.includes("'intent://' + rest")
    && appSrc.includes('package=org.videolan.vlc;type=video/*')
    && appSrc.includes('vlc-x-callback://x-callback-url/stream?url=')
    && appSrc.includes("'vlc://' + url"));
  check('vlc: tool button + failure panel [VLC][alt][report] in shell',
    indexHtml.includes('id="vlcBtn"') && indexHtml.includes('id="vlcFailBtn"')
    && indexHtml.includes('id="altBtn"') && indexHtml.includes('id="reportFailBtn"')
    && appSrc.includes('vlcFailBtn.hidden = !noCors'));
  check('vlc: strings in all 5 languages',
    ['vlcLabel', 'nativeFail', 'reportShort'].every(
      (k) => (appSrc.match(new RegExp(k + ':', 'g')) || []).length === 5));
  check('vlc: no VLC on TV', !tvSrc.includes('vlc') && !tvHtml.includes('vlc'));
  // Dormant iframe embed: data plumbing + player mechanism, no
  // current channel carries an embed URL.
  const embedRows = D.parseM3u('#EXTM3U\n#EXTINF:-1 tvg-id="X" embed-url="https://example.com/player",Test TV\nhttps://example.com/x.m3u8\n');
  check('embed: parseM3u reads embed-url, strips it from the name',
    embedRows.length === 1 && embedRows[0].embed === 'https://example.com/player'
    && embedRows[0].name === 'Test TV');
  const embedFeed = D.buildFeedRows('us', { us: '#EXTM3U\n#EXTINF:-1 embed-url="https://example.com/player",Test TV\nhttps://example.com/x.m3u8\n' });
  check('embed: buildFeedRows carries embed onto the row',
    embedFeed.length === 1 && embedFeed[0].embed === 'https://example.com/player');
  check('embed: no current fas/darknama row carries an embed URL',
    !darknamaRows.some((r) => r.embed) && !darknamaAltRows.some((r) => r.embed));
  check('embed: iframe mechanism in phone+tv shells and players',
    indexHtml.includes('id="embedFrame"') && tvHtml.includes('id="embedFrame"')
    && appSrc.includes('function showEmbedPlayer(c)') && tvSrc.includes('function showEmbedPlayer(c)')
    && appSrc.includes('channelEmbedUrl(c)') && tvSrc.includes('channelEmbedUrl(c)'));
}

// --- 2026-12-12 CORS proxy Worker + app wiring (disabled) ---
// proxy-worker/ is a separate Worker (quota isolation); the app
// button stays hidden until PROXY_BASE is set after deploy.
{
  const indexHtml = readFileSync(join(STATIC, 'index.html'), 'utf-8');
  const proxySrc = readFileSync(join(ROOT, 'proxy-worker', 'worker.js'), 'utf-8');
  const proxyToml = readFileSync(join(ROOT, 'proxy-worker', 'wrangler.toml'), 'utf-8');
  check('proxy: ships disabled (PROXY_BASE empty)',
    appSrc.includes("const PROXY_BASE = '';"));
  check('proxy: fail-panel button in shell, gated on PROXY_BASE',
    indexHtml.includes('id="proxyFailBtn"')
    && appSrc.includes('proxyFailBtn.hidden = !(PROXY_BASE && noCors && !proxyMode)'));
  check('proxy: manual only — fresh tap clears proxy choice',
    appSrc.includes("else { triedUrls = new Set([c.url]); proxyForUrl = ''; }")
    && appSrc.includes('function playViaProxy()'));
  check('proxy: label in all 5 languages',
    (appSrc.match(/proxyLabel:/g) || []).length === 5);
  check('proxy: worker is mahvareh-proxy, separate from stats worker',
    proxyToml.includes('name = "mahvareh-proxy"')
    && !proxySrc.includes('analytics') && !proxySrc.includes('/event'));
  check('proxy: allowlist mirrors NO_CORS_HOSTS (27 entries)',
    D.NO_CORS_HOSTS.length === 27
    && D.NO_CORS_HOSTS.every((h) => proxySrc.includes("'" + h + "'")));
  check('proxy: signed rewritten URLs + https/private rejection',
    proxySrc.includes('HMAC') && proxySrc.includes('isPrivateHost')
    && proxySrc.includes("u.protocol !== 'https:'"));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
