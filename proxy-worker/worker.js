// Mahvareh Online — CORS proxy Worker (SEPARATE from worker-proxy/).
//
// Purpose: last-resort playback for no-CORS channels. The app only
// offers it as a manual «پخش با پروکسی» button in the failure panel
// (never automatic — quota protection, see README.md). The stream
// then flows phone -> this Worker -> channel CDN, and because every
// response carries Access-Control-Allow-Origin: *, hls.js can read
// it, so quality / recording / live subtitles work like on a CORS
// channel.
//
// Route: GET /p?u=<urlencoded upstream URL>[&s=<token>]
//   - Playlists (m3u8) are rewritten: every variant / segment / key
//     / rendition URI (relative or absolute) becomes another /p?u=…
//     URL, so the whole stream stays inside the proxy.
//   - Everything else (segments, keys) streams through untouched,
//     Range header included.
//
// Abuse control (this must never become an open proxy):
//   - ENTRY requests (the channel URL the app sends) must match the
//     allowlist below — the NO_CORS_HOSTS from tgcloud/lib/catalog.js
//     / static/data.js, i.e. exactly the hosts our no-CORS channels
//     live on. Keep the three lists in sync.
//   - REWRITTEN requests (segments/variants/keys, whose hosts are
//     often different CDNs we cannot list in advance) carry an
//     HMAC token (&s=) minted by this Worker during playlist
//     rewriting, keyed by the PROXY_SECRET Worker secret. A valid
//     token authorizes that exact URL only.
//   - Without PROXY_SECRET set, rewriting mints no tokens and every
//     request must pass the allowlist — playback then only works
//     when segment hosts are also allowlisted. Deploy WITH the
//     secret (see README.md).
//   - https upstreams only; credentials in URL rejected; localhost /
//     private / reserved IP hosts always rejected, token or not.
//
// Quota (Workers Free): 100,000 requests/day for THIS Worker alone
// (separate from the stats/fonts Worker on purpose). A proxied
// viewer costs ~1,800 requests/hour (playlist refresh + segments),
// so the free tier holds ~55 viewing-hours/day across ALL users.
// That is why the app button is manual and last-resort only.

const BROWSER_UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) '
  + 'AppleWebKit/537.36 (KHTML, like Gecko) '
  + 'Chrome/124.0.0.0 Mobile Safari/537.36';

// Mirror of NO_CORS_HOSTS (tgcloud/lib/catalog.js, static/data.js).
// Plain entries match the host and its subdomains; the one
// host/path entry matches that path prefix on that host.
export const ALLOW_HOSTS = [
  'abntv.live',
  '1681299670.rsc.cdn77.org',
  'dev-live.livetvstream.co.uk',
  'live.playstop.me',
  'piraxy.tamashaland.com',
  'alpha.tv.online.tm',
  'amagi.tv',
  'c5c391eb5d6c43019e76edc4ea5c726b.mediatailor.us-east-1.amazonaws.com',
  'cp12.adabmedia.com',
  'd234zyvf3b6a4t.cloudfront.net',
  'daioncdn.net',
  'duhnet.tv',
  'fa.imamhusseintv.com',
  'live-hls-web-aja.getaj.net',
  'rkhubpaomb.turknet.ercdn.net',
  'rnttwmjcin.turknet.ercdn.net',
  'service-stitcher.clusters.pluto.tv',
  'stream-us-east-1.getpublica.com',
  'stream.skynewsarabia.com',
  'stream01.gaplication.com',
  'turnerlive.warnermediacdn.com',
  'live-aburayhan1102.telewebion.ir',
  'live-aburayhan1105.telewebion.ir',
  'live-aburayhan1108.telewebion.ir',
  'live-aburayhan1101.telewebion.ir',
  'live-aburayhan1103.telewebion.ir',
  'live-aburayhan1104.telewebion.ir',
  'live-aburayhan1106.telewebion.ir',
  'live-aburayhan1107.telewebion.ir',
  'live-aburayhan1109.telewebion.ir',
  'live-aburayhan1110.telewebion.ir',
  'live-aburayhan1111.telewebion.ir',
  'live-aburayhan1112.telewebion.ir',
  'live-aburayhan1113.telewebion.ir',
  'ncdn.telewebion.ir/radio',
];

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Range',
  'Access-Control-Expose-Headers': 'Content-Length, Content-Range',
};

// Hosts that must never be fetched, allowlist/token notwithstanding:
// loopback, private, link-local, CGNAT, multicast/reserved IPs and
// local-only names. (DNS rebinding to a private IP behind a public
// name is out of scope: Cloudflare's fetch resolves on its edge and
// our entry hosts are fixed CDN names.)
export function isPrivateHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local')
    || h.endsWith('.internal') || h.endsWith('.lan') || h.endsWith('.home')) {
    return true;
  }
  if (h.includes(':')) { // IPv6 literal
    return h === '::1' || h === '::'
      || h.startsWith('fe8') || h.startsWith('fe9')
      || h.startsWith('fea') || h.startsWith('feb') // fe80::/10
      || h.startsWith('fc') || h.startsWith('fd'); // fc00::/7
  }
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 0 || a === 10 || a === 127
      || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168)
      || (a === 192 && b === 0)
      || (a === 198 && (b === 18 || b === 19))
      || (a === 100 && b >= 64 && b <= 127)
      || a >= 224;
  }
  return false;
}

// Entry-point authorization: https, no embedded credentials, not a
// private host, and on the allowlist (host or subdomain; the
// host/path entry also requires the path prefix).
export function isAllowedUpstream(url) {
  let u;
  try { u = new URL(url); } catch (e) { return false; }
  if (u.protocol !== 'https:') return false;
  if (u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  if (isPrivateHost(host)) return false;
  return ALLOW_HOSTS.some((entry) => {
    const slash = entry.indexOf('/');
    if (slash >= 0) {
      const eh = entry.slice(0, slash);
      const ep = entry.slice(slash);
      return (host === eh || host.endsWith('.' + eh))
        && u.pathname.startsWith(ep);
    }
    return host === entry || host.endsWith('.' + entry);
  });
}

// --- HMAC tokens for rewritten URLs ---
const encoder = new TextEncoder();
let keyCache = { secret: null, key: null };
async function hmacKey(secret) {
  if (keyCache.secret === secret && keyCache.key) return keyCache.key;
  const key = await crypto.subtle.importKey(
    'raw', encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  keyCache = { secret, key };
  return key;
}
function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
// Token = first 18 bytes of HMAC-SHA256(secret, url), base64url.
export async function signUrl(url, secret) {
  if (!secret) return '';
  const key = await hmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(url));
  return b64url(new Uint8Array(sig).slice(0, 18));
}
export async function verifyToken(url, token, secret) {
  if (!secret || !token) return false;
  const expected = await signUrl(url, secret);
  if (expected.length !== token.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
  }
  return diff === 0;
}

// Rewrite an HLS playlist so every URI flows back through /p.
// Non-URI lines are preserved verbatim. Only https URIs are
// rewritten (data: / skd:// key URIs stay as they are — DRM streams
// are not playable through here anyway). `sign` maps an absolute
// URL to a token ('' when no secret is configured).
export async function rewritePlaylist(text, baseUrl, proxyBase, sign) {
  const wrap = async (uri) => {
    let abs;
    try { abs = new URL(uri, baseUrl); } catch (e) { return uri; }
    if (abs.protocol !== 'https:' || isPrivateHost(abs.hostname)) return uri;
    const token = sign ? await sign(abs.href) : '';
    return proxyBase + '/p?u=' + encodeURIComponent(abs.href)
      + (token ? '&s=' + token : '');
  };
  const lines = String(text).split(/\r?\n/);
  const out = await Promise.all(lines.map(async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return line;
    if (trimmed.startsWith('#')) {
      // URI="…" attributes: EXT-X-KEY, EXT-X-MEDIA, EXT-X-MAP,
      // EXT-X-I-FRAME-STREAM-INF, EXT-X-SESSION-KEY, …
      const m = /URI="([^"]+)"/.exec(line);
      if (!m) return line;
      const wrapped = await wrap(m[1]);
      return line.replace(m[0], 'URI="' + wrapped + '"');
    }
    return wrap(trimmed);
  }));
  return out.join('\n');
}

function isPlaylistResponse(upstreamUrl, contentType) {
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('mpegurl')) return true;
  try {
    const p = new URL(upstreamUrl).pathname.toLowerCase();
    return p.endsWith('.m3u8') || p.endsWith('.m3u');
  } catch (e) { return false; }
}

function cacheControlFor(upstream, kind) {
  const cc = String(upstream.headers.get('cache-control') || '').toLowerCase();
  if (cc.includes('no-store') || cc.includes('no-cache') || cc.includes('private')) {
    return 'no-store';
  }
  // Playlists move fast (live edge): 2s. Segments are immutable: 60s.
  return kind === 'playlist' ? 'public, max-age=2' : 'public, max-age=60';
}

function textResponse(status, body) {
  return new Response(body, {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

export async function handleRequest(request, env, fetchImpl, ctx) {
  const url = new URL(request.url);
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: { ...CORS_HEADERS, 'Access-Control-Max-Age': '86400' },
    });
  }
  if (url.pathname === '/') {
    return textResponse(200, 'mahvareh-proxy ok');
  }
  if (url.pathname !== '/p') return textResponse(404, 'not found');
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return textResponse(405, 'method not allowed');
  }
  const target = url.searchParams.get('u') || '';
  let upstreamUrl;
  try { upstreamUrl = new URL(target); } catch (e) {
    return textResponse(400, 'bad u');
  }
  if (upstreamUrl.protocol !== 'https:' || upstreamUrl.username
    || upstreamUrl.password || isPrivateHost(upstreamUrl.hostname)) {
    return textResponse(403, 'forbidden upstream');
  }
  const secret = (env && env.PROXY_SECRET) || '';
  const token = url.searchParams.get('s') || '';
  const authorized = isAllowedUpstream(upstreamUrl.href)
    || await verifyToken(upstreamUrl.href, token, secret);
  if (!authorized) return textResponse(403, 'not allowlisted');

  // Edge cache (Cache API): repeat playlist/segment fetches inside
  // the TTL skip the upstream. Note this does NOT save Worker
  // invocations (the Worker still runs) — it saves upstream load
  // and latency. Range requests bypass the cache.
  const range = request.headers.get('range');
  const cache = (typeof caches !== 'undefined' && caches.default) || null;
  if (cache && request.method === 'GET' && !range) {
    try {
      const hit = await cache.match(request);
      if (hit) return hit;
    } catch (e) { /* cache unavailable: fall through */ }
  }

  const headers = { 'User-Agent': BROWSER_UA, Accept: '*/*' };
  if (range) headers.Range = range;
  let upstream;
  try {
    upstream = await fetchImpl(upstreamUrl.href, {
      method: request.method,
      headers,
      redirect: 'follow',
    });
  } catch (e) {
    return textResponse(502, 'upstream fetch failed');
  }
  if (!upstream.ok && upstream.status !== 206) {
    // Pass the status through (hls.js treats it as a load error and
    // the app shows its failure panel); body is ours, not theirs.
    return textResponse(upstream.status, 'upstream ' + upstream.status);
  }

  const finalUrl = upstream.url || upstreamUrl.href;
  const contentType = upstream.headers.get('content-type') || '';
  let response;
  if (request.method === 'HEAD') {
    response = new Response(null, {
      status: upstream.status,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': contentType || 'application/octet-stream',
      },
    });
  } else if (isPlaylistResponse(finalUrl, contentType)) {
    const text = await upstream.text();
    if (/^\s*#EXTM3U/.test(text.replace(/^\uFEFF/, ''))) {
      const proxyBase = url.origin;
      const sign = secret ? (u) => signUrl(u, secret) : null;
      const rewritten = await rewritePlaylist(text, finalUrl, proxyBase, sign);
      response = new Response(rewritten, {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          'Content-Type': 'application/vnd.apple.mpegurl',
          'Cache-Control': cacheControlFor(upstream, 'playlist'),
        },
      });
    } else {
      // .m3u8 URL but not a playlist (error page with 200): pass
      // through untouched so the player fails honestly.
      response = new Response(text, {
        status: upstream.status,
        headers: {
          ...CORS_HEADERS,
          'Content-Type': contentType || 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    }
  } else {
    const h = {
      ...CORS_HEADERS,
      'Content-Type': contentType || 'application/octet-stream',
      'Cache-Control': upstream.status === 206
        ? 'no-store' : cacheControlFor(upstream, 'segment'),
    };
    for (const name of ['content-length', 'content-range', 'accept-ranges']) {
      const v = upstream.headers.get(name);
      if (v) h[name] = v;
    }
    response = new Response(upstream.body, { status: upstream.status, headers: h });
  }

  if (cache && request.method === 'GET' && !range && response.status === 200
    && !(response.headers.get('cache-control') || '').includes('no-store')) {
    try {
      const put = cache.put(request, response.clone());
      if (ctx && ctx.waitUntil) ctx.waitUntil(put);
      else await put;
    } catch (e) { /* caching is best-effort */ }
  }
  return response;
}

export default {
  fetch(request, env, ctx) {
    return handleRequest(request, env, fetch, ctx);
  },
};
