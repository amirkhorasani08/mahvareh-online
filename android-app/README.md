# Mahvareh Online — اپ اندروید (گوشی + اندروید تی‌وی)

پوسته‌ی Capacitor دور همان رابط وب فعلی (`../static`) — یک APK برای گوشی و
Android TV. روی تلویزیون خودکار نسخه‌ی TV باز می‌شود، روی گوشی نسخه‌ی گوشی.

## بیلد (بدون لپ‌تاپ)

بیلد روی GitHub Actions انجام می‌شود: ورک‌فلوی
`.github/workflows/android.yml` با هر پوش به `android-app/` یا `static/`
(یا دستی از تب Actions) یک APK دیباگ می‌سازد. خروجی در بخش
**Artifacts** همان ران با نام `mahvareh-online-debug-apk` است
(`app-debug.apk`).

مراحل داخل ورک‌فلو: Node 20 + JDK 17 + Android SDK 34 ← `npm ci` ←
`scripts/sync-www.mjs` (رابط وب ← `www/`) ← `cap add android` +
`cap sync` ← `scripts/patch-android.mjs` (Leanback، بنر TV، آیکون‌ها) ←
`gradlew assembleDebug`. پوشه‌های `www/` و `android/` تولیدی‌اند و در
گیت نیستند؛ هر بیلد از صفر ساخته می‌شوند تا همیشه با رابط وب روز باشند.

## نصب برای تست

- **گوشی:** APK را دانلود و باز کن؛ اندروید اجازه‌ی «نصب از منبع ناشناس»
  می‌خواهد — تأیید کن. (APK دیباگ است، امضای انتشار ندارد.)
- **Android TV:** APK را با فلش USB یا اپ Send Files to TV منتقل و نصب
  کن؛ اپ در ردیف اپ‌های تلویزیون با بنر خودش دیده می‌شود (Leanback).
  ممکن است لازم باشد «نصب از منابع ناشناس» را برای فایل‌منیجر فعال کنی.

## نسخه‌ی ۱ چه هست و چه نیست

- پخش با WebView است: پخش نیتیو HLS + hls.js، دقیقاً مثل نسخه‌ی وب روی
  اندروید (جم سریس و بقیه‌ی کانال‌های بدون CORS با پخش نیتیو کار می‌کنند).
- سرویس‌ورکر داخل اپ نیست (فایل‌ها داخل APK‌اند).
- **v2 (بعداً):** پلیر نیتیو ExoPlayer به‌جای WebView — پخش پایدارتر روی
  تلویزیون‌های ضعیف و کنترل کامل‌تر؛ امضای انتشار (release keystore)
  برای توزیع عمومی.

## توسعه‌ی محلی (اگر روزی لپ‌تاپ بود)

```sh
npm ci
npm run sync-www
npx cap add android   # فقط بار اول
npm run cap-sync      # sync-www + cap sync + patch
cd android && ./gradlew assembleDebug
```
