// Patches the generated android/ project for phone + Android TV:
// - AndroidManifest: Leanback launcher, TV banner, optional leanback/
//   touchscreen features (one APK installs on phones AND TVs),
//   cleartext off (streams are https).
// - Launcher icons (all densities + adaptive) and 320x180 TV banner,
//   generated from ../static/icon-512.png with sharp.
// - No splash at all (Reza, 2026-12-13: «کلا اسپلش اسکرین اولیه
//   رو نمی خوام»): Capacitor's default white splash (blue X) and
//   the later dark+red-logo splash are both gone — splash
//   drawables are plain #0d0d0f, the launch theme has no splash
//   drawable, and the Android 12+ system splash gets a
//   transparent icon. The app opens straight to the dark UI.
// - MainActivity: native TV detection (UiMode television / Leanback
//   feature) loads the TV UI directly; the JS boot router in
//   sync-www.mjs is only a fallback for odd firmware. It also routes
//   the Android Back button into the page (one step back at a time:
//   player -> grid, search -> feed) and only exits at the root, and
//   installs a WebChromeClient subclass that really shows HTML5
//   fullscreen custom views (Capacitor's default instantly cancels
//   them, so ⛶ did nothing on Reza's TV, 2026-12-13).
// - Release signing + version: app/build.gradle gets versionCode 1 /
//   versionName "1.0.0" and a release signingConfig read from env
//   (KEYSTORE_PATH, KEYSTORE_PASSWORD, KEY_ALIAS, KEY_PASSWORD).
//   No env = unsigned release build, so local patching still works;
//   CI release job supplies the secrets. Keystore never in repo.
// Idempotent: safe to run after every `cap sync` / fresh `cap add android`.
// CI runs this because android/ is regenerated there, not committed.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const android = join(root, 'android');
const main = join(android, 'app', 'src', 'main');
const manifestPath = join(main, 'AndroidManifest.xml');
if (!existsSync(manifestPath)) {
  console.error('android/ not found — run `npx cap add android` first');
  process.exit(1);
}

let m = readFileSync(manifestPath, 'utf8');
const once = (marker, insert, anchor) => {
  if (!m.includes(marker)) m = m.replace(anchor, insert + anchor);
};

// Optional TV features so the same APK installs everywhere.
once('android.software.leanback',
  '    <uses-feature android:name="android.software.leanback" android:required="false" />\n' +
  '    <uses-feature android:name="android.hardware.touchscreen" android:required="false" />\n',
  '    <application');
// TV banner + no cleartext on <application ...>
if (!m.includes('android:banner')) {
  m = m.replace('<application', '<application android:banner="@drawable/tv_banner" android:usesCleartextTraffic="false"');
}
// Leanback launcher category next to the normal LAUNCHER category.
once('LEANBACK_LAUNCHER',
  '                <category android:name="android.intent.category.LEANBACK_LAUNCHER" />\n',
  '            </intent-filter>');
writeFileSync(manifestPath, m);

// App name in strings.xml
const stringsPath = join(main, 'res', 'values', 'strings.xml');
if (existsSync(stringsPath)) {
  let s = readFileSync(stringsPath, 'utf8');
  s = s.replace(/(<string name="app_name">)[^<]*(<\/string>)/, '$1Mahvareh Online$2');
  s = s.replace(/(<string name="title_activity_main">)[^<]*(<\/string>)/, '$1Mahvareh Online$2');
  writeFileSync(stringsPath, s);
}

// Icons + banner from the current logo.
const logo = join(root, '..', 'static', 'icon-512.png');
const densities = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
for (const [d, px] of Object.entries(densities)) {
  const dir = join(main, 'res', `mipmap-${d}`);
  mkdirSync(dir, { recursive: true });
  await sharp(logo).resize(px, px).png().toFile(join(dir, 'ic_launcher.png'));
  await sharp(logo).resize(px, px).png().toFile(join(dir, 'ic_launcher_round.png'));
  // Adaptive foreground: artwork at ~66% centered, transparent padding.
  const fg = Math.round(px * 2.25); // 108dp canvas
  const art = Math.round(fg * 0.66);
  const artBuf = await sharp(logo).resize(art, art).png().toBuffer();
  await sharp({ create: { width: fg, height: fg, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: artBuf, gravity: 'center' }]).png()
    .toFile(join(dir, 'ic_launcher_foreground.png'));
}
// Adaptive background = logo red.
const bgPath = join(main, 'res', 'values', 'ic_launcher_background.xml');
writeFileSync(bgPath,
  '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#C8102E</color>\n</resources>\n');

// TV banner: FULL-BLEED 16:9 (Reza, 2026-12-13: «لوگوی
// اپلیکیشن هم بساز و جوری که کادر رو پر کنه و کناره هاش رو
// expand کن» — the old banner was the square logo centered on
// dark, leaving dark bars on both sides of the launcher tile).
// The canvas is the logo's own vertical red gradient extended
// edge to edge (stops sampled from icon-512.png: 242,64,60 at
// the top to 165,16,54 at the bottom), and the square artwork
// is composited full-height in the center with its left/right
// edges alpha-faded into that gradient, so there is no square
// seam, no dark bar, and the baked white rounded corners of
// the icon fade out instead of showing as white triangles.
const drawable = join(main, 'res', 'drawable');
mkdirSync(drawable, { recursive: true });
async function makeBanner(w, h, outPath) {
  const bgSvg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">` +
    '<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#f2403c"/>' +
    '<stop offset="0.25" stop-color="#e1343a"/>' +
    '<stop offset="0.5" stop-color="#cd2838"/>' +
    '<stop offset="0.75" stop-color="#b91c39"/>' +
    '<stop offset="1" stop-color="#a51036"/>' +
    `</linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/></svg>`;
  // Horizontal alpha mask: transparent at both edges, opaque in
  // the middle 70% — the artwork melts into the gradient.
  const maskSvg = `<svg width="${h}" height="${h}" xmlns="http://www.w3.org/2000/svg">` +
    '<defs><linearGradient id="m" x1="0" y1="0" x2="1" y2="0">' +
    '<stop offset="0" stop-color="#000"/>' +
    '<stop offset="0.15" stop-color="#fff"/>' +
    '<stop offset="0.85" stop-color="#fff"/>' +
    '<stop offset="1" stop-color="#000"/>' +
    `</linearGradient></defs><rect width="${h}" height="${h}" fill="url(#m)"/></svg>`;
  const art = await sharp(logo).resize(h, h).ensureAlpha()
    .composite([{ input: Buffer.from(maskSvg), blend: 'dest-in' }])
    .png().toBuffer();
  await sharp(Buffer.from(bgSvg))
    .composite([{ input: art, gravity: 'center' }]).png()
    .toFile(outPath);
}
// 320x180 is the xhdpi banner size; ship density variants so
// the big launcher tile is not an upscaled blur, plus the
// plain drawable/ fallback.
await makeBanner(320, 180, join(drawable, 'tv_banner.png'));
for (const [d, w, h] of [['xhdpi', 320, 180], ['xxhdpi', 480, 270], ['xxxhdpi', 640, 360]]) {
  const dir = join(main, 'res', `drawable-${d}`);
  mkdirSync(dir, { recursive: true });
  await makeBanner(w, h, join(dir, 'tv_banner.png'));
}

// --- No splash: plain dark drawables, no logo ---
// Overwrite Capacitor's default white splash.png wherever it
// exists with a plain #0d0d0f canvas (original dimensions kept),
// so nothing — no blue X, no red logo — flashes at launch.
const DARK = { r: 13, g: 13, b: 15, alpha: 1 }; // #0d0d0f, app bg
let splashCount = 0;
for (const entry of readdirSync(join(main, 'res'))) {
  if (!/^drawable(-land|-port)?(-[a-z]+)?$/.test(entry)) continue;
  const splashPath = join(main, 'res', entry, 'splash.png');
  if (!existsSync(splashPath)) continue;
  const meta = await sharp(splashPath).metadata();
  const buf = await sharp({ create: { width: meta.width, height: meta.height, channels: 4, background: DARK } })
    .png().toBuffer();
  writeFileSync(splashPath, buf);
  splashCount++;
}
// Transparent icon for the Android 12+ system splash, so the
// launcher logo does not show there either.
writeFileSync(join(drawable, 'splash_icon_transparent.xml'),
  '<?xml version="1.0" encoding="utf-8"?>\n' +
  '<shape xmlns:android="http://schemas.android.com/apk/res/android"\n' +
  '    android:shape="rectangle">\n' +
  '    <solid android:color="@android:color/transparent" />\n' +
  '</shape>\n');

// Dark window backgrounds so no white shows before the UI.
// (AppTheme.NoActionBar ships android:background @null = white.)
const stylesPath = join(main, 'res', 'values', 'styles.xml');
if (existsSync(stylesPath)) {
  let st = readFileSync(stylesPath, 'utf8');
  // Deterministic whole-block rewrites: idempotent by construction.
  st = st.replace(/<style name="AppTheme\.NoActionBar"[\s\S]*?<\/style>/,
    '<style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">\n' +
    '        <item name="windowActionBar">false</item>\n' +
    '        <item name="windowNoTitle">true</item>\n' +
    '        <item name="android:background">#0d0d0f</item>\n' +
    '        <item name="android:windowBackground">#0d0d0f</item>\n' +
    '    </style>');
  st = st.replace(/<style name="AppTheme\.NoActionBarLaunch"[\s\S]*?<\/style>/,
    '<style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">\n' +
    '        <item name="android:background">#0d0d0f</item>\n' +
    '        <item name="android:windowBackground">#0d0d0f</item>\n' +
    '    </style>');
  writeFileSync(stylesPath, st);
}
// Android 12+ system splash: dark bg + transparent icon (no logo),
// handing off to the launch theme above (same plain dark).
const v31Dir = join(main, 'res', 'values-v31');
mkdirSync(v31Dir, { recursive: true });
writeFileSync(join(v31Dir, 'styles.xml'),
  '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n\n' +
  '    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">\n' +
  '        <item name="android:background">#0d0d0f</item>\n' +
  '        <item name="android:windowBackground">#0d0d0f</item>\n' +
  '        <item name="android:windowSplashScreenBackground">#0d0d0f</item>\n' +
  '        <item name="android:windowSplashScreenAnimatedIcon">@drawable/splash_icon_transparent</item>\n' +
  '        <item name="android:windowSplashScreenIconBackgroundColor">#0d0d0f</item>\n' +
  '    </style>\n\n</resources>\n');

// --- MainActivity: native TV detection ---
// Deterministic rewrite (idempotent). On a TV, load the TV UI
// directly instead of relying on WebView UA/screen heuristics.
const activityPath = join(main, 'java', 'com', 'mahvareh', 'watchtv', 'MainActivity.java');
mkdirSync(dirname(activityPath), { recursive: true });
writeFileSync(activityPath, `package com.mahvareh.watchtv;

import android.app.UiModeManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.widget.FrameLayout;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

// Generated by android-app/scripts/patch-android.mjs — do not edit
// the copy under android/ (regenerated in CI).
public class MainActivity extends BridgeActivity {

    // HTML5 fullscreen custom view (element requestFullscreen).
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private int originalSystemUiVisibility;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        installFullscreenChromeClient();
        if (isTelevision()) {
            // Load the TV UI (D-pad zones) directly. The initial
            // phone-UI load is superseded before first paint; the
            // JS boot router remains as a fallback only.
            String appUrl = getBridge().getAppUrl();
            if (appUrl != null) {
                if (!appUrl.endsWith("/")) appUrl += "/";
                getBridge().getWebView().loadUrl(appUrl + "tv/index.html");
            }
        }
    }

    // Capacitor's BridgeWebChromeClient.onShowCustomView() calls
    // callback.onCustomViewHidden() immediately, so HTML5
    // requestFullscreen is cancelled before it starts and the ⛶
    // button appears dead (Reza's Android TV, 2026-12-13).
    // Subclass it (dialogs, permissions, file chooser keep
    // working) and show the custom view for real: full-screen
    // child of the decor view, WebView hidden, immersive sticky.
    private void installFullscreenChromeClient() {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        final WebView webView = getBridge().getWebView();
        webView.setWebChromeClient(new BridgeWebChromeClient(getBridge()) {
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                customView = view;
                customViewCallback = callback;
                FrameLayout decor = (FrameLayout) getWindow().getDecorView();
                originalSystemUiVisibility = decor.getSystemUiVisibility();
                decor.addView(customView, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT));
                webView.setVisibility(View.GONE);
                getWindow().addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
                decor.setSystemUiVisibility(
                        View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
            }

            @Override
            public void onHideCustomView() {
                hideCustomView();
            }
        });
    }

    private void hideCustomView() {
        if (customView == null) return;
        FrameLayout decor = (FrameLayout) getWindow().getDecorView();
        decor.removeView(customView);
        customView = null;
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setVisibility(View.VISIBLE);
        }
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        decor.setSystemUiVisibility(originalSystemUiVisibility);
        if (customViewCallback != null) {
            customViewCallback.onCustomViewHidden();
            customViewCallback = null;
        }
    }

    // Back = one step back inside the app, not straight out of it.
    // A native fullscreen custom view exits first; otherwise ask
    // the page (window.__mahvarehHandleBack in phone/TV UI):
    // true = it took a step back (player -> grid, search -> feed,
    // fullscreen/modal closed); false / no handler = root, exit.
    @Override
    public void onBackPressed() {
        if (customView != null) {
            hideCustomView();
            return;
        }
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(
                "(window.__mahvarehHandleBack && window.__mahvarehHandleBack()) ? '1' : '0'",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (value == null || !value.contains("1")) {
                            MainActivity.super.onBackPressed();
                        }
                    }
                });
    }

    private boolean isTelevision() {
        UiModeManager uiMode = (UiModeManager) getSystemService(Context.UI_MODE_SERVICE);
        if (uiMode != null
                && uiMode.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION) {
            return true;
        }
        return getPackageManager().hasSystemFeature(PackageManager.FEATURE_LEANBACK);
    }
}
`);

// --- Release version + signing (env-driven, optional) ---
const gradlePath = join(android, 'app', 'build.gradle');
if (existsSync(gradlePath)) {
  let g = readFileSync(gradlePath, 'utf8');
  g = g.replace(/versionCode\s+\d+/, 'versionCode 1');
  g = g.replace(/versionName\s+"[^"]*"/, 'versionName "1.0.0"');
  if (!g.includes('mahvareh-release-signing')) {
    // signingConfig line inside the existing buildTypes.release
    // first (before signingConfigs adds another `release {`).
    g = g.replace(/(buildTypes\s*\{\s*release\s*\{)/,
      '$1\n            // mahvareh-release-signing\n' +
      '            if (System.getenv("KEYSTORE_PATH")) {\n' +
      '                signingConfig signingConfigs.release\n' +
      '            }');
    g = g.replace(/(\n    buildTypes \{)/,
      '\n    // mahvareh-release-signing: credentials come from CI secrets\n' +
      '    // via env; absent env = unsigned release (local-safe).\n' +
      '    signingConfigs {\n' +
      '        release {\n' +
      '            if (System.getenv("KEYSTORE_PATH")) {\n' +
      '                storeFile file(System.getenv("KEYSTORE_PATH"))\n' +
      '                storeType "PKCS12"\n' +
      '                storePassword System.getenv("KEYSTORE_PASSWORD")\n' +
      '                keyAlias System.getenv("KEY_ALIAS")\n' +
      '                keyPassword System.getenv("KEY_PASSWORD")\n' +
      '            }\n' +
      '        }\n' +
      '    }$1');
  }
  writeFileSync(gradlePath, g);
}

console.log(`android/ patched: leanback + banner + icons + no splash (${splashCount} plain-dark drawables) + TV MainActivity + release v1.0.0 signing (phone & TV, one APK)`);
