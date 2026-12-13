# Mahvareh Online — Samsung Tizen TV

نسخه‌ی وب تلویزیون (`../static/tv`) به‌صورت وب‌اپ Tizen: `config.xml` +
فایل‌های رابط TV. با `node sync.mjs` از روی `static/` بازتولید می‌شود.

## واقعیت نصب روی تلویزیون سامسونگ (مهم)

برخلاف اندروید، نصب مستقیم روی Tizen ساده نیست:

1. تلویزیون باید در **Developer Mode** باشد (اپ Apps ← وارد کردن کد
   12345 با ریموت ← روشن کردن Developer Mode و وارد کردن IP کامپیوتر).
2. اپ باید با **گواهی (certificate profile)** امضا شود: گواهی نویسنده +
   گواهی توزیع سامسونگ، ساخته‌شده با Tizen Studio و حساب سامسونگ.
3. پکیج `.wgt` با Tizen Studio ساخته و با Device Manager / `sdb`
   روی تلویزیون نصب می‌شود. اپ امضاشده با گواهی توسعه فقط روی
   تلویزیون‌هایی نصب می‌شود که شناسه‌شان (DUID) در پروفایل آمده باشد.
4. انتشار عمومی فقط از مسیر Samsung TV Seller Office ممکن است.

یعنی بدون کامپیوتر و Tizen Studio، فعلاً خروجی قابل‌نصب برای کاربر
نهایی نداریم. این پوشه اسکلت آماده است تا هر وقت مسیر گواهی/استودیو
فراهم شد، پکیج ساخته شود.

## بیلد در GitHub Actions؟

اکشن رسمی و نگهداری‌شده‌ای برای Tizen وجود ندارد. نصب Tizen Studio CLI
در CI ممکن است ولی سنگین و شکننده است و امضا به گواهی و رمز آن به‌صورت
secret نیاز دارد؛ فعلاً عمداً ساخته نشده تا بیلد جعلی تحویل ندهیم.
اگر بعداً خواستی، قدم بعدی: ساخت certificate profile و افزودن ورک‌فلوی
پکیج `.wgt` با secretهای گواهی.

## پکیج دستی (با Tizen Studio)

```sh
node sync.mjs
tizen package -t wgt -s <certificate-profile-name> -- .
# نصب روی تلویزیونِ در حالت توسعه:
sdb connect <tv-ip>
tizen install -n MahvarehTV.wgt -t <device-name>
```
