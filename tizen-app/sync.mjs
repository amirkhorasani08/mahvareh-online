// Builds the Tizen TV web app from the TV UI (../static/tv) + shared
// files, flattened into this folder. Run: node sync.mjs
// Rewrites ../ asset paths to ./ since everything sits at the root here.
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const stat = join(root, '..', 'static');

for (const f of ['index.html', 'app.js', 'styles.css']) {
  cpSync(join(stat, 'tv', f), join(root, f));
}
for (const f of ['data.js', 'hls.min.js', 'darknama.m3u', 'darknama-alt.m3u',
                 'darknama-tr.m3u', 'darknama-ar.m3u', 'radio.m3u',
                 'quality.json', 'hidden.json', 'icon-192.png']) {
  cpSync(join(stat, f), join(root, f));
}
cpSync(join(stat, 'icon-512.png'), join(root, 'icon.png'));

let html = readFileSync(join(root, 'index.html'), 'utf8');
html = html.replaceAll('../', './').replace(/<link rel="manifest"[^>]*>\n?/, '');
writeFileSync(join(root, 'index.html'), html);
console.log('tizen-app synced from static/tv (flattened, paths rewritten)');
