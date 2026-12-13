# Mahvareh Online — CORS proxy Worker (`mahvareh-proxy`)

Status: **built, NOT deployed.** The app wiring ships disabled
(`PROXY_BASE = ''` in `static/app.js`); nothing changes for users
until this Worker is deployed and `PROXY_BASE` is set in a later
sync.

## What it is

A separate Cloudflare Worker (quota isolation from
`worker-proxy/` — stats/fonts/app) that fetches no-CORS HLS streams
server-side and re-serves them with
`Access-Control-Allow-Origin: *`, so hls.js can read them and
quality / recording / live subtitles work like on a CORS channel.

Route: `GET /p?u=<urlencoded upstream URL>[&s=<token>]`

- Playlists are rewritten: every variant / segment / key /
  rendition URI becomes another `/p?u=…` URL.
- Segments and keys stream through untouched; `Range` is passed
  through (206 + `Content-Range` preserved).
- `OPTIONS` preflight answered; every response carries CORS `*`.
- Cache: playlists `max-age=2`, segments `max-age=60` (upstream
  `no-store`/`no-cache`/`private` respected), plus the Cache API
  for repeat fetches inside the TTL. Honest note: the Cache API
  saves upstream load/latency, **not** Worker invocations — the
  Worker still runs per request. Only a custom domain with CDN
  cache rules in front could save invocations; on `workers.dev`
  there is no such layer.

## Abuse control (not an open proxy)

- **Entry requests** (the channel URL the app sends) must match
  the allowlist in `worker.js` — a mirror of `NO_CORS_HOSTS` in
  `tgcloud/lib/catalog.js` / `static/data.js`. Keep all three in
  sync when a host is added.
- **Rewritten requests** (segments/variants/keys — often on CDN
  hosts we cannot list in advance) carry an HMAC-SHA256 token
  (`&s=`, first 18 bytes, base64url) minted during playlist
  rewriting with the `PROXY_SECRET` Worker secret. A token
  authorizes that exact URL only.
- https upstreams only; URLs with embedded credentials rejected;
  localhost / private / reserved IP hosts always rejected.

Why signed tokens instead of allowlisting segment hosts: segment
hosts are discovered only by reading each playlist, they rotate
across CDN edges, and several allowlisted channels (Pluto, Amagi,
MediaTailor…) serve segments from unrelated domains. A static
allowlist would break mid-stream; tokens make exactly the URLs we
rewrote fetchable and nothing else.

## Quota math (Workers Free, $0)

- 100,000 requests/day for this Worker.
- One proxied viewer ≈ 1,800 requests/hour (media playlist
  refresh every few seconds + ~2s segments + variants/keys).
- ⇒ **~55 viewing-hours/day across ALL users.** When the cap is
  hit, Cloudflare stops serving the Worker until the next day
  (no charge) and the app's proxy button simply fails back to the
  failure panel ([VLC] [منبع دیگه] [گزارش]).

That is why the app offers the proxy **only** as a manual button
in the failure panel for no-CORS channels — never automatically,
never for channels that already play.

## Deploy (needs Reza's Cloudflare key, transient — never stored)

```sh
cd proxy-worker
wrangler deploy
openssl rand -hex 32 | wrangler secret put PROXY_SECRET
```

(Or the same Global-API-Key stdin route as `worker-proxy/`, and
set the secret via the dashboard: Workers → mahvareh-proxy →
Settings → Variables → add secret `PROXY_SECRET`.)

Expected URL: `https://mahvareh-proxy.reza-shakeri.workers.dev`
(account subdomain `reza-shakeri`, same as the stats Worker).

Checks after deploy:

1. `GET /` → `mahvareh-proxy ok`
2. `GET /p?u=https%3A%2F%2Fcp12.adabmedia.com%2Fhls%2Flive1%2Fstream.m3u8`
   → 200 playlist, segment URIs rewritten to `/p?u=…&s=…`,
   `Access-Control-Allow-Origin: *`
3. `GET /p?u=https%3A%2F%2Fexample.com%2Fx.m3u8` → 403 (not allowlisted)
4. Phone (Reza): set `PROXY_BASE` (below), sync, close/reopen the
   app, play جم سریس on Android, force the failure panel, tap
   «پخش با پروکسی» — stream should play in-app with
   quality/recording/subtitles available.

## Enabling in the app (after deploy)

In `static/app.js` set:

```js
const PROXY_BASE = 'https://mahvareh-proxy.reza-shakeri.workers.dev';
```

Then sync `static/` → `web/`, run `node scripts/build.mjs`, and
GitHub-sync as usual. The SW cache was already bumped when the
wiring shipped, so the button appears as soon as the new `app.js`
lands. To disable again, set `PROXY_BASE = ''` and re-sync — the
button disappears and behavior returns to exactly today's.

## Tests

`node proxy-worker/test.mjs` — allowlist, private-host rejection,
token sign/verify, playlist rewriting (relative/absolute/key/
rendition URIs), and full request handling with a mocked fetch
(preflight, 403s, playlist rewrite + CORS, segment passthrough,
Range, cache headers).
