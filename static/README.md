# Mahvareh Online — FULLY STATIC build (2026-12-01)

No backend, no database, no tokens, no Telegram dependency. Open the
URL and it just works — in the Telegram Mini App AND in a plain browser.

**Status: LIVE since 2026-12-01 ~15:00 Tehran** (GitHub sync #33,
commit 71d36142; Worker static-only redeployed, Version 68f6e609).
The analytics piece below is BUILT and verified locally, NOT yet
deployed or synced — see "Next steps". The `cloudflare/` Worker +
D1 backend is SUPERSEDED by this build — do not deploy it. The D1
database `satellite-tv` (created 2026-12-01, schema applied) is
UNUSED — it costs $0 while idle; delete it only if Reza asks.

Live URL (unchanged by this build): `https://mahvareh-online.reza-shakeri.workers.dev`

## Architecture

One static site, served from GitHub Pages via a thin Worker:

```
browser / Telegram WebView
  -> https://mahvareh-online.reza-shakeri.workers.dev/   (static worker.js)
  -> GitHub Pages copy (mahvareh-online.github.io/mahvareh-online/app)
  -> app fetches playlists DIRECTLY from their origins:
       iptv-org.github.io  (fas + 187 country + 5 category feeds)
       raw.githubusercontent.com (persiana final.m3u)
     ...parses m3u client-side (data.js), renders, plays direct.
```

There is no `/api/*` any more. The app makes no backend calls and
sends no auth headers — with ONE exception: the anonymous analytics
beacon below (same-origin `POST /event`, fire-and-forget, no-ops
when the endpoint is missing). `initData` is used ONLY as a boolean
"are we inside Telegram" flag (to decide whether to try CloudStorage
for favorites) — it is never read, sent, or used for auth; `initDataUnsafe`
is not used anywhere.

## Files

```
static/
  index.html            app shell (same as web/index.html + data.js)
  app.js                the static frontend (see below)
  data.js               GENERATED: FEEDS (194) + EXTRA_FAS (100) +
                        PLAYABLE_FAS (142) + PERSIANA_DEAD + DEAD_URLS
                        + parseM3u + filters (see scripts/gen-data.mjs)
  styles.css            copied from web/ (unchanged)
  telegram-web-app.js   frozen Telegram SDK copy (as in web/)
  hls.min.js            hls.js 1.5.13 (as in web/)
  hidden.json           {"hidden": []} — see "Hidden channels" below
  worker.js             static-only Worker (replaces worker-proxy/worker.js)
  wrangler.toml         name "shabakehaye" (same live name/URL)
  README.md             this file
  scripts/
    gen-data.mjs        regenerates data.js from tgcloud/lib/catalog.js
                        + tgcloud/lib/probe.js (single source of truth)
    gen-hidden.mjs      builds hidden.json from a tgcloud export
  tests/
    test.mjs            node tests: data + filters + no-backend checks
    dom-smoke.mjs       runs the real app.js in a stubbed browser
                        (node:vm) against a local HTTP server + the
                        real playlist origins
```

## How the app works (client-side)

- **Feeds load lazily**: a feed is fetched (its playlist URLs, in
  parallel) the first time its chip is tapped, parsed with `parseM3u`,
  filtered exactly like the server (PLAYABLE_FAS for `fas`,
  radio + PERSIANA_DEAD for `persiana`, `isUnplayableUrl` everywhere,
  EXTRA_FAS appended for `fas`, deduped by URL), then cached in memory
  for 12h (`REFRESH_AFTER_S`). A failed refresh serves the stale cache.
- **193 of 194 feeds are fetchable.** The `other` feed (🌍 سایر) is
  dropped: it is manual — its rows live only in the tgcloud DB, there
  is no playlist URL and no export available, so the static app cannot
  load it. Its ~2,228 channels are the one content loss (see below).
- **Only https rows are shown** (an http stream cannot play inside the
  https page — mixed content), same as the server default.
- **Android CORS filter**: `abntv.live` rows are hidden on Android
  only (hls.js needs CORS; iOS native HLS does not). 17 rows in `fas`
  (server: iOS 281 vs Android 264 — the same 17).
- **Search is substring, client-side** (better than the D1 build's
  prefix-only FTS5): loaded feeds answer instantly; the rest are
  fetched in the background (6 at a time) and results update as they
  arrive. Deduped by URL, capped at 200, sorted by name. A full search
  fetches ~193 playlists (a few MB total, once per 12h — then cached).
- **Pagination is client-side**: the feed's rows live in memory; 100
  render at a time, more on scroll (same as before).
- **"منبع دیگه" (alternate source)**: client-side search by channel
  name, excluding tried URLs — loaded feeds answer fast, otherwise the
  full background search runs.
- **Player, fullscreen button, theme, logo fallback**: unchanged from
  `web/app.js` (native HLS first on iOS, hls.js elsewhere, full player
  reset before every switch, custom ⛶ button with CSS fallback).
- **Language**: localStorage + `navigator.language` fallback, 5
  languages (fa/en/zh/ar/ru, strings reused from `web/app.js`).

## Favorites — localStorage + Telegram CloudStorage

- **Web (plain browser): localStorage** (`msat_favs_v1`), snapshots of
  the channel (id/feed/name/logo/group/url) so the favorites chip
  renders without loading the feed.
- **Mini App: Telegram CloudStorage** (`Telegram.WebApp.CloudStorage`,
  client-side SDK only — no bot token, no backend). It syncs across
  the user's devices. Values hold ~4 KB, so the favorites JSON is
  chunked (3,000 chars per key, `msat_favs_v1` + `:0`, `:1`, …).
- **Fallback is automatic**: any CloudStorage error or 3s timeout
  switches to localStorage for the rest of the session. If CloudStorage
  is empty but localStorage has favorites, they are adopted into
  CloudStorage once.
- **NOT verified live**: the CloudStorage path could not be tested from
  this VM (no Telegram WebView here). The SDK exposes the API (checked
  in the frozen `telegram-web-app.js`), the code paths are exercised
  only via the localStorage fallback in the DOM smoke test. **Reza's
  phone test is the real proof** — if CloudStorage misbehaves, the
  fallback keeps favorites working, just not synced.

## Reports — now a link to the bot

There is no backend to receive reports, so the report button opens
the bot chat instead: `https://t.me/watch_satellite_tv_bot`
(`tg.openTelegramLink` inside Telegram, `window.open` in a browser)
and tells the user to send the channel name. The bot's support inbox
still runs on tgcloud and is unaffected — the report lands there as a
normal user message. (Alternative considered and rejected: dropping
the button entirely — the link preserves the reporting path.)

## Analytics (anonymous, Cloudflare only)

The app reports a handful of aggregate events to the same-origin
`POST /event` endpoint; the Worker records them in Cloudflare
Analytics Engine (dataset `satellite_tv_events`, binding `EVENTS`
in `worker-proxy/wrangler.toml`). No database, no Firebase, no
Google, no extra external scripts.

**Privacy — what is NOT collected:** no IP, no Telegram user id, no
persistent user id, no search query text, no free text of any kind.
The only identity is a random per-tab session id (`crypto.randomUUID`,
stored in `sessionStorage`, regenerated every tab session). The
Worker adds only the 2-letter country from `request.cf.country` — it
never reads or stores `CF-Connecting-IP`, `User-Agent`, or any other
header. The `/stats` page shows aggregate counts only.

**Events** (all from `sendEvent(name, extra)` in `app.js` —
fire-and-forget `fetch({keepalive: true})`, no await, no retry,
never throws; if `/event` is missing — e.g. the app opened directly
from GitHub Pages, where it 404s — the app works identically, just
without analytics):

| Event | When | Extra |
|---|---|---|
| `app_open` | once per page load | — |
| `feed_open` | a feed chip is opened (incl. ⭐ favorites) | `feed` |
| `play` | a real play attempt in `play()` | `feed`, `channel_id` (`feed\|url`) |
| `search` | a search completes | — (NO query text; the count is not sent either) |
| `favorite_add` / `favorite_remove` | star toggled | `feed`, `channel_id` |
| `report` | the report link is tapped | — |

**Payload** is exactly `{event, session, feed?, channel_id?}`
(`feed`/`channel_id` truncated to 128 chars client-side). The
Worker validates strictly and rejects anything else with 400:
unknown event, missing/empty/>64-char session, `feed`/`channel_id`
>128 chars or wrong type, unknown fields, body >~1 KB, malformed
JSON. On success it writes ONE data point and returns 204
(`indexes: [event]`, `blobs: [session, feed, channel_id, country]`,
`doubles: [1]`). If the Analytics Engine binding is missing (local
dev) the write is skipped and the endpoint still returns 204.

**`/stats`** (`GET https://mahvareh-online.reza-shakeri.workers.dev/stats`) is
a small server-rendered Persian RTL page (same red theme) showing,
for the last 7 days: daily active users (distinct sessions) + today,
top 10 feeds, top 10 played channels (shown as `feed — host/path`,
because channel NAMES are never stored), totals for app opens /
plays / searches / favorites / reports, and top countries. It queries
the Analytics Engine SQL API with the `AE_READ_TOKEN` Worker secret
(see deploy below); without the token it shows a Persian
"not configured" message instead of erroring. Rendered stats are
cached in memory for 5 minutes (one render = 5 read queries).

**Retention:** 3 months (Analytics Engine drops older points).

**Free-tier budget (Workers Free):** Analytics Engine allows
100,000 data points written/day and 10,000 read queries/day. At
~1,000 DAU the app sends ~10–20k events/day. The events add ~10k
extra Worker requests/day on top of the ~4–5 static requests per
session — still well inside the Worker's own 100,000 requests/day.
The stats page uses at most ~1,440 read queries/day (5 queries per
render, one render per 5 min). All $0.

**Deploy (after the static cutover — needs the API key, transient):**
1. Create an API token with **Account → Analytics Engine → Read**
   (Cloudflare dashboard → My Profile → API Tokens → Create Token,
   or via the API with the Global API Key).
2. `cd worker-proxy && wrangler secret put AE_READ_TOKEN` (paste the
   token; it is stored as a Worker secret, never in a file).
3. Copy `static/app.js` → `web/`, run `node scripts/build.mjs`,
   sync `web/app.js` + `docs/app/app.js` to `mahvareh-online`
   (Reza's per-sync approval), then `wrangler deploy` from
   `worker-proxy/` (the same deploy carries the new `worker.js`,
   the Analytics Engine binding, and `ACCOUNT_ID`).
4. Verify live: `POST /event` with a valid payload → 204, with a
   bad event → 400; `GET /stats` → 200 and the page renders (once
   the first events land — before that it shows "no data yet").

**Still needs live verification:** a real event written from a
phone and visible on `/stats` (the local checks below prove the
plumbing; only a real device run proves the end-to-end path, and
the CloudStorage-favorites caveat from the static build still
applies to the phone test, not to analytics).

## Hidden channels

`hidden.json` is currently `{"hidden": []}` — **empty on purpose**.
The 151 channels hidden by the old system live only in the tgcloud
DB and there is no token available to read them, so no entries are
invented. Consequence, stated plainly: **those 151 channels will
reappear in the static app** until the list is populated. To restore
them later (needs the tgcloud token once):
`node static/scripts/gen-hidden.mjs --file cloudflare/export-YYYYMMDD.json`
reads the export's `hidden_channels` table (`{feed, url}` rows) and
writes `hidden.json`; then re-sync the file to Pages. Nothing hides
automatically any more (the votes are gone) — new hides are manual
edits to `hidden.json`.

## CORS findings (probed 2026-12-01 from this VM)

Only TWO hosts serve all 193 fetchable playlists, and both send
`Access-Control-Allow-Origin: *`:

| Host | Feeds | CORS | Notes |
|---|---|---|---|
| `iptv-org.github.io` | fas.m3u + 187 country + 5 category | `*` | 200, 37,714 B (fas.m3u) |
| `raw.githubusercontent.com` | persiana `final.m3u` | `*` | 200, 47,257 B |

**No Worker proxy is needed for playlists.** (The stream URLs
themselves keep the old CORS behaviour — that is why the Android
`abntv.live` filter still exists; playback is unchanged.)

## What was lost vs the server version

- **Server favorites (4,605) are lost.** They live in the tgcloud DB
  and there is no token to migrate them. Users start fresh; new
  favorites are device-local (localStorage) or Telegram-synced
  (CloudStorage, if the phone test confirms it).
- **The `other` feed (🌍 سایر)** — no playlist source, no export;
  dropped (its row count is unknown — it lives only in the tgcloud
  DB).
- **Reports as data** — the button is now a link to the bot chat
  (above); there is no reports table, no `/reports` admin view.
- **Admin /stats /broadcast** — there is no backend, so no stats,
  no broadcasts, no server-side admin panel. The bot's chat-side
  admin (`/admin`, `/stats` via tgcloud) keeps working as long as the
  tgcloud app runs — it is a separate path and is unaffected by this
  build. If the tgcloud app is ever torn down, the bot chat features
  go with it (separate decision, not part of this build).
- **The 151 hidden channels reappear** until `hidden.json` is
  populated (above). Dead channels are otherwise visible — nothing
  hides automatically any more.
- **Search fetches playlists on demand** — the first full search in a
  session downloads ~193 playlists (a few MB total); afterwards they
  are cached in memory for 12h. Feed chips are unaffected (one playlist
  per tap, same as the server's lazy refresh).

## Verification (local only — nothing deployed)

- `node --check` passes on every JS file (app, data, worker, scripts,
  tests).
- `node static/tests/test.mjs`: **43 passed, 0 failed** — data
  integrity (FEEDS 194, fetchable 193, EXTRA_FAS 100, PLAYABLE_FAS
  142), filter unit checks (incl. the `notabntv.live` lookalike),
  real-playlist checks (fas.m3u 201 entries → **283 rows, exactly the
  server's count**; us.m3u → **1,387 https rows** vs the server's
  ~1,380; no `.mpd`/onetv/dup rows; the 17 abntv rows), hidden.json
  empty, and no-backend assertions (no `Serverless.call`, no `/api/`
  fetch, no `Authorization`, no `playbackFeedback`, no
  `initDataUnsafe`, no `tgcloud.ai` host).
- `node static/tests/dom-smoke.mjs` (real `app.js` in a stubbed
  browser via `node:vm`, served from a local HTTP server, real
  playlist fetches): **12 passed, 0 failed** — fas feed renders
  (first page 100 rows, count ۲۸۳), chips render (fav + 193 feeds),
  favorites toggle persists to localStorage and removes, search
  `"جم"` finds جم اسپورت across feeds (deduped, background fetch
  populates the cache).
- **Still needs Reza's phone test** (as always): the app opens from
  the Worker URL in a plain browser AND in the Mini App, channels
  load and play, favorites save (and, in Telegram, sync), search
  returns the same results as the server version, and the report
  button opens the bot chat. The CloudStorage path in particular is
  unproven until a real Telegram WebView runs it.
- **Analytics (new, 2026-12-01):** `node --check` passes on
  `worker-proxy/worker.js` and the extended tests.
  `node static/tests/test.mjs`: **103 passed, 0 failed** (43 original
  + 60 new) — frontend no-PII assertions (one `/event` beacon, search
  carries no query text, payload keys only
  event/session/feed/channel_id), Worker validation unit checks
  (allowlist, oversize, bad types, unknown fields), `/event` handler
  tests with a stubbed env (binding present → 204 + one correctly
  shaped data point; binding missing → still 204; bad event /
  oversize / malformed JSON / unknown field → 400, nothing written),
  the five `STATS_QUERIES` (dataset + 7-day window +
  `sum(_sample_interval)`), `/stats` without a token → 200
  not-configured page, and `renderStatsHtml` (Persian headings,
  today DAU, shortened channel ids, HTML escaping, empty states).
  `node static/tests/dom-smoke.mjs`: **12 passed, 0 failed** (unchanged).
  `wrangler dev --local`: the Analytics Engine binding IS supported
  locally (`env.EVENTS (satellite_tv_events) — local`); `POST /event`
  valid → 204, bad event → 400 "bad event", `GET /stats` → 200
  not-configured page. The static-serving path returns 500 under
  `wrangler dev --local` ONLY — miniflare's outbound fetch to Pages
  fails TLS through this VM's egress proxy; the code is byte-identical
  to the live Worker (GET / 200 live) and a direct curl to Pages is
  200, so this is a local-dev artifact, not a code bug.

## Next steps (in order — do not reorder)

1. **Ship the analytics** (needs Reza's per-sync approval +
   API key, transient): copy `static/app.js` → `web/`, run
   `node scripts/build.mjs`, sync `web/app.js` + `docs/app/app.js`
   to `mahvareh-online`, then create the Analytics Engine Read
   token, `wrangler secret put AE_READ_TOKEN` in `worker-proxy/`,
   and `wrangler deploy` from `worker-proxy/` (carries the new
   `worker.js`, the `EVENTS` binding and `ACCOUNT_ID`). Verify live
   per the Analytics section above, then do the phone test
   (browser + Mini App) and confirm a real event shows on `/stats`.
   (The original static cutover — steps 1–2 below — is DONE.)
2. **~~Ship the frontend to GitHub~~ — DONE 2026-12-01 ~15:00**
   (sync #33, commit 71d36142).
3. **~~Redeploy the Worker as static-only~~ — DONE 2026-12-01 ~15:00**
   (Version 68f6e609, verified live 3×).
4. **Phone test** (Reza's): browser + Mini App (see "Verification").
5. **Optional cleanup** (separate decisions, not part of the cutover):
   - Delete the unused D1 database: `wrangler d1 delete satellite-tv`
     (needs the API key). It costs $0 while idle, so there is no rush.
   - Populate `hidden.json` from a tgcloud export (needs the tgcloud
     token once) — see "Hidden channels".
   - Leave the tgcloud app alone: it costs nothing while idle and the
     bot's chat-side admin/support still runs on it. Tearing it down
     is a separate decision.
   - The `cloudflare/` Worker + D1 backend is superseded — leave the
     files as a record, do not deploy them.

**Rollback:** the live proxy Worker code is kept in `worker-proxy/`
(git history + the pre-static `worker.js` — restore it and
`wrangler deploy` to go back to tgcloud in one deploy; the tgcloud
app is untouched). The static frontend itself needs no rollback —
it is inert without the Worker cutover.
