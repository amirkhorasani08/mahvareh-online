// Copies the current web UI (../static) into www/ for Capacitor.
// Run before every `cap sync` (CI does this automatically).
// - Excludes tests/scripts/worker files and sw.js: no service worker
//   inside the native shell (assets are bundled; SW would only serve
//   stale UI after an APK update).
// - Injects a TV boot-router into www/index.html: Android TV devices
//   are redirected to the TV UI (tv/), phones stay on the phone UI.
import { cpSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, '..', 'static');
const www = join(root, 'www');

const EXCLUDE = new Set(['tests', 'scripts', 'worker.js', 'wrangler.toml', 'README.md', 'sw.js']);

rmSync(www, { recursive: true, force: true });
cpSync(src, www, {
  recursive: true,
  filter: (p) => !EXCLUDE.has(p.split('/').pop()),
});

const indexPath = join(www, 'index.html');
let html = readFileSync(indexPath, 'utf8');

// Drop the service-worker registration (sw.js is not bundled).
html = html.replace(/<script>\s*if \('serviceWorker' in navigator\) \{[\s\S]*?<\/script>/, '');

// TV boot-router: first thing in <head>, before any UI script loads.
// NOTE: MainActivity also detects TVs natively (UiMode/Leanback) and
// loads tv/ directly; this router is the fallback for boxes whose
// firmware reports neither. Do NOT require screen >= 1280 CSS px or
// no-ontouchstart: Android TV WebViews commonly report 960x540 CSS px
// (1920 physical at density 2) and emulate touch, which is exactly
// how Reza's Panoramic TV ended up in the phone UI.
const router = `<script>
    // Native-shell boot router (injected by android-app/scripts/sync-www.mjs):
    // Android TV / Leanback devices go to the TV UI, phones stay here.
    // Append ?phone=1 to force the phone UI, ?tv=1 to force the TV UI.
    (function () {
      try {
        if (/[?&]phone=1/.test(location.search)) return;
        if (/[?&]tv=1/.test(location.search)) { location.replace('tv/index.html'); return; }
        var ua = navigator.userAgent || '';
        var uaTv = /Android TV|Leanback|BRAVIA|AFT|SmartTV|SMART-TV|GoogleTV|Chromecast|TV BOX|MIBOX|MiTV|SHIELD|\\bTV\\b/i.test(ua);
        var w = screen.width || 0, h = screen.height || 0;
        var coarse = false;
        try { coarse = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches); } catch (e) {}
        var touch = navigator.maxTouchPoints || 0;
        // Large landscape screen driven by a remote/air-mouse, not a
        // finger: phones/tablets in landscape have a coarse pointer
        // AND touch points, TVs have neither (or only one of them).
        var bigNoTouch = w > h && w >= 900 && (touch === 0 || !coarse);
        if (uaTv || bigNoTouch) location.replace('tv/index.html');
      } catch (e) {}
    })();
  </script>`;
if (!html.includes('boot router')) {
  html = html.replace('<head>', '<head>\n  ' + router);
}
writeFileSync(indexPath, html);

if (!existsSync(join(www, 'tv', 'index.html'))) throw new Error('www/tv/index.html missing after sync');
console.log('www synced from static/ (phone UI + tv/ UI, no service worker)');
