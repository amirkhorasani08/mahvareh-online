// Mahvareh Online TV — service worker: caches the app shell so the TV app can be installed.
// Playlists and video streams always go to the network.
const CACHE = 'os-tv-v6-adv-filter';
const SHELL = ['./', './index.html', './app.js?v=6', './data.js', './hls.min.js', './styles.css?v=6', './fonts/vazirmatn-regular.woff2', './fonts/vazirmatn-bold.woff2', './themes.css', './theme.js', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});
