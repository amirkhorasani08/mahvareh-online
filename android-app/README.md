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

## انتشار رسمی (Release)

نسخه‌ی فعلی: **1.0.0** (`versionCode 1` — در `scripts/patch-android.mjs`
تنظیم می‌شود؛ برای نسخه‌ی بعد هر دو را همان‌جا بالا ببر).

امضا با keystore انتشار است که **هرگز وارد ریپو نمی‌شود**. ورک‌فلو آن را
از سکرت‌های ریپو می‌خواند (Settings ← Secrets and variables ← Actions):

| سکرت | مقدار |
|---|---|
| `KEYSTORE_BASE64` | خروجی `base64 -w0 release.keystore` |
| `KEYSTORE_PASSWORD` | رمز keystore |
| `KEY_ALIAS` | نام کلید داخل keystore |
| `KEY_PASSWORD` | رمز کلید |

`patch-android.mjs` این‌ها را از env می‌خواند
(`KEYSTORE_PATH`/`KEYSTORE_PASSWORD`/`KEY_ALIAS`/`KEY_PASSWORD`)؛ بدون
env بیلد release بدون امضا ساخته می‌شود تا پچ محلی نشکند.

انتشار نسخه‌ی جدید = تگ بزن:

```sh
git tag v1.0.0 && git push origin v1.0.0
```

ورک‌فلو APK امضاشده می‌سازد و GitHub Release با عنوان
«Mahvareh Online v1.0.0» و فایل `mahvareh-online.apk` منتشر می‌کند.
اسم فایل ثابت است تا لینک سایت همیشه کار کند:
`releases/latest/download/mahvareh-online.apk`.
برای تست بیلد امضاشده بدون انتشار: Actions ← Android APK ←
Run workflow با تیک «release» (فقط Artifact می‌دهد، Release نمی‌سازد).

> ⚠️ **از keystore و رمزهاش بکاپ امن بگیر** (مثلاً مدیر رمز + یک کپی
> آفلاین). اگر گم شود، نسخه‌ی بعدی با امضای دیگری ساخته می‌شود و
> اندروید آن را آپدیت اپ قبلی قبول نمی‌کند — کاربرها مجبور می‌شوند
> اپ را حذف و از اول نصب کنند.

## نسخه‌ی ۱ چه هست و چه نیست

- پخش با WebView است: پخش نیتیو HLS + hls.js، دقیقاً مثل نسخه‌ی وب روی
  اندروید (جم سریس و بقیه‌ی کانال‌های بدون CORS با پخش نیتیو کار می‌کنند).
- سرویس‌ورکر داخل اپ نیست (فایل‌ها داخل APK‌اند).
- **v2 (بعداً):** پلیر نیتیو ExoPlayer به‌جای WebView — پخش پایدارتر روی
  تلویزیون‌های ضعیف و کنترل کامل‌تر.

## توسعه‌ی محلی (اگر روزی لپ‌تاپ بود)

```sh
npm ci
npm run sync-www
npx cap add android   # فقط بار اول
npm run cap-sync      # sync-www + cap sync + patch
cd android && ./gradlew assembleDebug
```
