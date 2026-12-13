// Build the Mini App static site: copy web/ -> dist/ and place the
// chosen v3 logo as dist/logo.webp. Run before every push — `push`
// uploads dist/ as-is and never runs the build.
//
// The same files are ALSO copied to docs/app/: the Mini App is hosted
// on GitHub Pages there (https://watch-satellite-tv.github.io/
// watch-satellite-tv/app/) because tgcloud.ai does not load for many
// users in Iran (ERR_CONNECTION_REFUSED) while Pages does. The backend
// stays on tgcloud — the app talks to it through
// Telegram.WebApp.Serverless.call, which routes via Telegram's own
// servers, so the static host can move without touching the API.
// Keep docs/app/ in every GitHub sync that touches web/.
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const pagesApp = join(root, 'docs', 'app');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
cpSync(join(root, 'web'), dist, { recursive: true });

rmSync(pagesApp, { recursive: true, force: true });
mkdirSync(pagesApp, { recursive: true });
cpSync(join(root, 'web'), pagesApp, { recursive: true });

// TV app (smart TVs, D-pad): static/tv/ -> docs/tv/. The TV app
// reuses the phone app's data and player files via ../ paths in the
// source (static/tv/index.html loads ../data.js, ../hls.min.js,
// ../hidden.json, ../icon-*.png from static/), but docs/tv/ has no
// parent with those files — so the shared files are copied INTO
// docs/tv/ from static/ (the source of truth) and the ../ references
// in the copied index.html + manifest are rewritten to ./ . The
// darknama M3Us need no copy: data.js references them by absolute
// Pages URL (https://mahvareh-online.github.io/app/darknama*.m3u).
const pagesTv = join(root, 'docs', 'tv');
rmSync(pagesTv, { recursive: true, force: true });
mkdirSync(pagesTv, { recursive: true });
cpSync(join(root, 'static', 'tv'), pagesTv, { recursive: true });
for (const f of ['data.js', 'native-bridge.js', 'hls.min.js', 'hidden.json', 'quality.json', 'icon-192.png', 'icon-512.png']) {
  copyFileSync(join(root, 'static', f), join(pagesTv, f));
}
// Bundled Vazirmatn fallback font (TV styles.css references
// ../fonts/... in the source tree; docs/tv gets its own copy).
mkdirSync(join(pagesTv, 'fonts'), { recursive: true });
for (const f of ['vazirmatn-vf.woff2', 'vazirmatn-regular.woff2', 'vazirmatn-bold.woff2',
                 'vazirmatn-regular.ttf', 'vazirmatn-bold.ttf', 'OFL.txt']) {
  copyFileSync(join(root, 'static', 'fonts', f), join(pagesTv, 'fonts', f));
}
for (const f of ['index.html', 'manifest.webmanifest', 'app.js', 'styles.css']) {
  const p = join(pagesTv, f);
  const text = readFileSync(p, 'utf-8')
    .replaceAll('../data.js', 'data.js')
    .replaceAll('../native-bridge.js', 'native-bridge.js')
    .replaceAll('../hls.min.js', 'hls.min.js')
    .replaceAll('../hidden.json', 'hidden.json')
    .replaceAll('../quality.json', 'quality.json')
    .replaceAll('../icon-192.png', 'icon-192.png')
    .replaceAll('../icon-512.png', 'icon-512.png')
    .replaceAll('../fonts/', 'fonts/');
  writeFileSync(p, text);
}
console.log('build: static/tv/ -> docs/tv/ done');

const logo = join(root, 'logo-current.webp');
if (existsSync(logo)) {
  copyFileSync(logo, join(dist, 'logo.webp'));
  copyFileSync(logo, join(pagesApp, 'logo.webp'));
  console.log('logo: current -> dist/logo.webp + docs/app/logo.webp');
} else {
  console.warn('logo: current file not found, logo.webp not written');
}
console.log('build: web/ -> dist/ + docs/app/ done');
