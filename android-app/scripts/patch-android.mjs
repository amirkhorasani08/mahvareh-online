// Patches the generated android/ project for phone + Android TV:
// - AndroidManifest: Leanback launcher, TV banner, optional leanback/
//   touchscreen features (one APK installs on phones AND TVs),
//   cleartext off (streams are https).
// - Launcher icons (all densities + adaptive) and 320x180 TV banner,
//   generated from ../static/icon-512.png with sharp.
// - Splash: Capacitor's default white splash (blue X) replaced with
//   the red logo on the app background #0d0d0f at every density, dark
//   window backgrounds, and an Android 12+ splash theme — no white
//   flash anywhere in the launch sequence.
// - MainActivity: native TV detection (UiMode television / Leanback
//   feature) loads the TV UI directly; the JS boot router in
//   sync-www.mjs is only a fallback for odd firmware. It also routes
//   the Android Back button into the page (one step back at a time:
//   player -> grid, search -> feed) and only exits at the root.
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

// TV banner 320x180: logo centered on app dark background.
const drawable = join(main, 'res', 'drawable');
mkdirSync(drawable, { recursive: true });
const bannerArt = await sharp(logo).resize(180, 180).png().toBuffer();
await sharp({ create: { width: 320, height: 180, channels: 4, background: { r: 13, g: 13, b: 15, alpha: 1 } } })
  .composite([{ input: bannerArt, gravity: 'center' }]).png()
  .toFile(join(drawable, 'tv_banner.png'));

// --- Splash: dark canvas + red logo, every density/orientation ---
// Overwrite Capacitor's default white splash.png wherever it exists,
// keeping each file's original dimensions.
const DARK = { r: 13, g: 13, b: 15, alpha: 1 }; // #0d0d0f, app bg
let splashCount = 0;
for (const entry of readdirSync(join(main, 'res'))) {
  if (!/^drawable(-land|-port)?(-[a-z]+)?$/.test(entry)) continue;
  const splashPath = join(main, 'res', entry, 'splash.png');
  if (!existsSync(splashPath)) continue;
  const meta = await sharp(splashPath).metadata();
  const art = Math.round(Math.min(meta.width, meta.height) * 0.38);
  const artBuf = await sharp(logo).resize(art, art).png().toBuffer();
  const buf = await sharp({ create: { width: meta.width, height: meta.height, channels: 4, background: DARK } })
    .composite([{ input: artBuf, gravity: 'center' }]).png().toBuffer();
  writeFileSync(splashPath, buf);
  splashCount++;
}

// Dark window backgrounds so no white shows before the splash/UI.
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
    '        <item name="android:background">@drawable/splash</item>\n' +
    '        <item name="android:windowBackground">#0d0d0f</item>\n' +
    '    </style>');
  writeFileSync(stylesPath, st);
}
// Android 12+ system splash: dark bg + launcher icon, no white, and
// it hands off to the launch theme above (same dark background).
const v31Dir = join(main, 'res', 'values-v31');
mkdirSync(v31Dir, { recursive: true });
writeFileSync(join(v31Dir, 'styles.xml'),
  '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n\n' +
  '    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">\n' +
  '        <item name="android:background">@drawable/splash</item>\n' +
  '        <item name="android:windowBackground">#0d0d0f</item>\n' +
  '        <item name="android:windowSplashScreenBackground">#0d0d0f</item>\n' +
  '        <item name="android:windowSplashScreenAnimatedIcon">@mipmap/ic_launcher</item>\n' +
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
import android.webkit.ValueCallback;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

// Generated by android-app/scripts/patch-android.mjs — do not edit
// the copy under android/ (regenerated in CI).
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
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

    // Back = one step back inside the app, not straight out of it.
    // Ask the page (window.__mahvarehHandleBack in phone/TV UI):
    // true = it took a step back (player -> grid, search -> feed,
    // fullscreen/modal closed); false / no handler = root, exit.
    @Override
    public void onBackPressed() {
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

console.log(`android/ patched: leanback + banner + icons + dark splash (${splashCount} drawables) + TV MainActivity (phone & TV, one APK)`);
