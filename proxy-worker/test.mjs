// Unit tests for the CORS proxy Worker — mocked fetch, no network.
// Run: node proxy-worker/test.mjs

import {
  ALLOW_HOSTS, isPrivateHost, isAllowedUpstream,
  signUrl, verifyToken, rewritePlaylist, handleRequest,
} from './worker.js';

let passed = 0;
let failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log('ok   ' + name); }
  else { failed++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

const SECRET = 'test-secret-not-real';
const GEM = 'https://cp12.adabmedia.com/hls/live1/stream.m3u8';

// --- allowlist ---
check('allowlist: 35 entries mirrored from NO_CORS_HOSTS', ALLOW_HOSTS.length === 35,
  String(ALLOW_HOSTS.length));
check('allowlist: cp12 (GEM Series) allowed', isAllowedUpstream(GEM));
check('allowlist: subdomain of abntv.live allowed',
  isAllowedUpstream('https://ib.abntv.live/hls/x.m3u8'));
check('allowlist: lookalike host rejected',
  !isAllowedUpstream('https://notabntv.live/hls/x.m3u8'));
check('allowlist: cp11 (has CORS, not listed) rejected',
  !isAllowedUpstream('https://cp11.adabmedia.com/hls2/tv3test.m3u8'));
check('allowlist: telewebion radio path-prefix allowed',
  isAllowedUpstream('https://ncdn.telewebion.ir/radio/iran/playlist.m3u8'));
check('allowlist: telewebion TV path on same host rejected',
  !isAllowedUpstream('https://ncdn.telewebion.ir/tv3/live/playlist.m3u8'));
check('allowlist: http rejected',
  !isAllowedUpstream('http://cp12.adabmedia.com/hls/live1/stream.m3u8'));
check('allowlist: credentials rejected',
  !isAllowedUpstream('https://user:pass@cp12.adabmedia.com/x.m3u8'));
check('allowlist: garbage rejected', !isAllowedUpstream('not a url'));

// --- private hosts ---
for (const h of ['localhost', 'foo.local', '127.0.0.1', '10.0.0.5',
  '172.16.1.1', '172.31.255.1', '192.168.1.1', '169.254.1.1',
  '100.64.0.1', '224.0.0.1', '::1', 'fe80::1', 'fd00::1']) {
  check('private: ' + h, isPrivateHost(h));
}
for (const h of ['cp12.adabmedia.com', '8.8.8.8', '172.32.0.1', 'example.com']) {
  check('public: ' + h, !isPrivateHost(h));
}

// --- tokens ---
const segUrl = 'https://segments.example-cdn.net/live1/seg42.ts';
const token = await signUrl(segUrl, SECRET);
check('token: minted, base64url', /^[A-Za-z0-9_-]+$/.test(token) && token.length === 24, token);
check('token: verifies for its URL', await verifyToken(segUrl, token, SECRET));
check('token: rejected for another URL',
  !(await verifyToken(segUrl.replace('42', '43'), token, SECRET)));
check('token: rejected with wrong secret',
  !(await verifyToken(segUrl, token, 'other-secret')));
check('token: empty without secret', (await signUrl(segUrl, '')) === '');
check('token: no verify without secret', !(await verifyToken(segUrl, token, '')));

// --- playlist rewriting ---
const master = [
  '#EXTM3U',
  '#EXT-X-VERSION:6',
  '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="fa",URI="audio/fa.m3u8"',
  '#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720',
  '720p/index.m3u8',
  '#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360',
  'https://other-cdn.example.net/360/index.m3u8?tok=abc',
  '',
].join('\n');
const rewrittenMaster = await rewritePlaylist(
  master, GEM, 'https://mahvareh-proxy.example.workers.dev',
  (u) => signUrl(u, SECRET));
check('rewrite: relative variant wrapped + signed',
  rewrittenMaster.includes('/p?u=' + encodeURIComponent('https://cp12.adabmedia.com/hls/live1/720p/index.m3u8') + '&s='));
check('rewrite: absolute variant on foreign CDN wrapped + signed',
  rewrittenMaster.includes('/p?u=' + encodeURIComponent('https://other-cdn.example.net/360/index.m3u8?tok=abc') + '&s='));
check('rewrite: EXT-X-MEDIA URI wrapped',
  rewrittenMaster.includes('URI="https://mahvareh-proxy.example.workers.dev/p?u='
    + encodeURIComponent('https://cp12.adabmedia.com/hls/live1/audio/fa.m3u8') + '&s='));
check('rewrite: tag lines preserved verbatim',
  rewrittenMaster.includes('#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720'));

const media = [
  '#EXTM3U',
  '#EXT-X-TARGETDURATION:4',
  '#EXT-X-KEY:METHOD=AES-128,URI="key.bin",IV=0x1234',
  '#EXT-X-MAP:URI="init.mp4"',
  '#EXTINF:4.0,',
  'seg1.ts',
  '#EXTINF:4.0,',
  '../shared/seg2.ts',
  '#EXT-X-ENDLIST',
].join('\n');
const rewrittenMedia = await rewritePlaylist(media, GEM, 'https://px.example', null);
check('rewrite: key URI wrapped (no token without secret)',
  rewrittenMedia.includes('URI="https://px.example/p?u='
    + encodeURIComponent('https://cp12.adabmedia.com/hls/live1/key.bin') + '"'));
check('rewrite: map URI wrapped', rewrittenMedia.includes('init.mp4'));
check('rewrite: segment relative resolved',
  rewrittenMedia.includes('/p?u=' + encodeURIComponent('https://cp12.adabmedia.com/hls/live1/seg1.ts')));
check('rewrite: dotdot segment resolved',
  rewrittenMedia.includes('/p?u=' + encodeURIComponent('https://cp12.adabmedia.com/hls/shared/seg2.ts')));
check('rewrite: no token param without secret', !rewrittenMedia.includes('&s='));

// --- request handling (mocked fetch) ---
const calls = [];
const mockFetch = async (url, init) => {
  calls.push({ url, init });
  if (url === GEM) {
    return new Response(media, {
      status: 200,
      headers: { 'content-type': 'application/vnd.apple.mpegurl' },
    });
  }
  if (url === segUrl) {
    const range = init.headers.Range;
    return new Response('TSBYTES', {
      status: range ? 206 : 200,
      headers: {
        'content-type': 'video/mp2t',
        ...(range ? { 'content-range': 'bytes 0-6/100' } : { 'content-length': '7' }),
      },
    });
  }
  if (url.includes('dead')) return new Response('gone', { status: 404 });
  return new Response('?', { status: 500 });
};
const env = { PROXY_SECRET: SECRET };
const req = (path, init) => new Request('https://mahvareh-proxy.example.workers.dev' + path, init);

// Preflight + health + unknown route + method
let res = await handleRequest(req('/p?u=x', { method: 'OPTIONS' }), env, mockFetch);
check('http: OPTIONS preflight 204 + CORS',
  res.status === 204 && res.headers.get('access-control-allow-origin') === '*');
res = await handleRequest(req('/'), env, mockFetch);
check('http: health route', res.status === 200 && (await res.text()).includes('mahvareh-proxy'));
res = await handleRequest(req('/nope'), env, mockFetch);
check('http: unknown route 404', res.status === 404);
res = await handleRequest(req('/p?u=' + encodeURIComponent(GEM), { method: 'POST' }), env, mockFetch);
check('http: POST 405', res.status === 405);

// Authorization failures never reach the upstream.
calls.length = 0;
res = await handleRequest(req('/p?u=' + encodeURIComponent('https://example.com/x.m3u8')), env, mockFetch);
check('http: non-allowlisted entry 403, no upstream fetch',
  res.status === 403 && calls.length === 0);
res = await handleRequest(req('/p?u=' + encodeURIComponent('https://127.0.0.1/admin')), env, mockFetch);
check('http: private upstream 403, no upstream fetch',
  res.status === 403 && calls.length === 0);
res = await handleRequest(req('/p?u=' + encodeURIComponent(segUrl) + '&s=badtokenbadtokenbadto'), env, mockFetch);
check('http: bad token 403, no upstream fetch',
  res.status === 403 && calls.length === 0);

// Allowlisted playlist: rewritten, CORS, short cache, browser UA.
res = await handleRequest(req('/p?u=' + encodeURIComponent(GEM)), env, mockFetch);
const body = await res.text();
check('http: playlist 200 + CORS + mpegurl type',
  res.status === 200
  && res.headers.get('access-control-allow-origin') === '*'
  && res.headers.get('content-type') === 'application/vnd.apple.mpegurl');
check('http: playlist segments rewritten with tokens',
  body.includes('/p?u=' + encodeURIComponent('https://cp12.adabmedia.com/hls/live1/seg1.ts') + '&s='));
check('http: playlist cache max-age=2',
  res.headers.get('cache-control') === 'public, max-age=2');
check('http: upstream got browser UA',
  calls.at(-1).init.headers['User-Agent'].includes('Chrome/'));

// Signed segment on a foreign CDN: authorized by token alone.
res = await handleRequest(
  req('/p?u=' + encodeURIComponent(segUrl) + '&s=' + token), env, mockFetch);
check('http: signed foreign segment 200 passthrough',
  res.status === 200 && (await res.text()) === 'TSBYTES'
  && res.headers.get('content-type') === 'video/mp2t'
  && res.headers.get('cache-control') === 'public, max-age=60');

// Range passthrough.
res = await handleRequest(
  req('/p?u=' + encodeURIComponent(segUrl) + '&s=' + token,
    { headers: { Range: 'bytes=0-6' } }), env, mockFetch);
check('http: range forwarded, 206 + content-range back, no-store',
  res.status === 206
  && res.headers.get('content-range') === 'bytes 0-6/100'
  && res.headers.get('cache-control') === 'no-store'
  && calls.at(-1).init.headers.Range === 'bytes=0-6');

// Upstream error status passes through with CORS.
res = await handleRequest(
  req('/p?u=' + encodeURIComponent('https://cp12.adabmedia.com/hls/dead/stream.m3u8')),
  env, mockFetch);
check('http: upstream 404 passes through + CORS',
  res.status === 404 && res.headers.get('access-control-allow-origin') === '*');

// Upstream no-store is respected on segments.
const noStoreFetch = async () => new Response('X', {
  status: 200,
  headers: { 'content-type': 'video/mp2t', 'cache-control': 'no-store' },
});
res = await handleRequest(
  req('/p?u=' + encodeURIComponent(segUrl) + '&s=' + token), env, noStoreFetch);
check('http: upstream no-store respected',
  res.headers.get('cache-control') === 'no-store');

// Without a secret, foreign segments are refused (allowlist only).
res = await handleRequest(
  req('/p?u=' + encodeURIComponent(segUrl) + '&s=' + token), {}, mockFetch);
check('http: no secret -> token worthless, foreign host 403', res.status === 403);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
