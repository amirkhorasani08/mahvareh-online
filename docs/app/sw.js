// Mahvareh Online — service worker (PWA).
// Caches the app shell (same-origin files) so the app loads fast and
// can be installed. Playlists and video streams are NEVER cached —
// they are live network data, and analytics (/event) always goes to
// the network.
const CACHE = 'os-v42-tinyasr';
// NOTE: subtitles-worker.js and the Whisper model are deliberately
// NOT precached — live subtitles load lazily on first tap only.
const SHELL = [
  './',
  './index.html',
  './app.js?v=37',
  './data.js?v=37',
  './quality.json',
  './styles.css?v=37',
  './themes.css?v=37',
  './theme.js?v=37',
  './fonts/vazirmatn-vf.woff2',
  './fonts/vazirmatn-regular.woff2',
  './fonts/vazirmatn-bold.woff2',
  './hls.min.js',
  './mp4-muxer.js?v=37',
  './rec-mp4.js?v=37',
  './telegram-web-app.js',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && !k.startsWith('tinyasr-')).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Only handle same-origin GETs. Everything else (playlists, video
  // streams, fonts, analytics) goes straight to the network.
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/event')) return;
  // Navigation (the page itself): network first, cache as fallback,
  // so updates reach users immediately.
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return res;
      }).catch(() => caches.match(event.request))
    );
    return;
  }
  // App shell assets: cache first, refresh in the background.
  // index.html references app.js/styles.css/etc. with ?v=<n> matching
  // the CACHE version, so a fresh page never mixes with stale cached
  // assets (2026-12-14: new gear button + old app.js = dead button).
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const network = fetch(event.request).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return res;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
