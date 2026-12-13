// Mahvareh Online — Cloudflare Worker, STATIC-ONLY build.
// Serves the static files from the GitHub Pages copy. No /api/*,
// no tgcloud proxy, no database, no secrets, no Telegram dependency.
// The app fetches its playlists directly in the browser (both hosts
// send Access-Control-Allow-Origin: *), so the Worker is only a
// same-origin file server for the address users already know:
// https://mahvareh-online.reza-shakeri.workers.dev
// (GitHub Pages alone would serve the same files, but the Worker URL
// is the established address — BotFather points at it — and
// workers.dev is directly reachable from Iran.)
// Video playback never touches the Worker: phones stream straight
// from the channel CDNs (hls.js / native HLS).
// COST: $0 on Workers Free (100,000 req/day; ~4-5 static requests per
// session). Deploy needs Reza's Cloudflare API key (see README.md).

const PAGES = 'https://mahvareh-online.github.io/mahvareh-online/app';

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const page = url.pathname === '/' ? '/index.html' : url.pathname;
    const res = await fetch(PAGES + page, {
      headers: { 'User-Agent': 'watch-satellite-tv-worker/1.0' },
    });
    if (res.status === 404 && page !== '/index.html') {
      return new Response('Not found', { status: 404 });
    }
    const out = new Headers(res.headers);
    out.set('Cache-Control', 'public, max-age=300');
    return new Response(res.body, { status: res.status, headers: out });
  },
};
