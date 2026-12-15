# ماهواره آنلاین (Online Satellite) — تماشای رایگان تلویزیون ماهواره‌ای بدون دیش

🌐 **[فارسی](README.md) · [English](README.en.md) · [العربية](README.ar.md) · [Español](README.es.md) · [Русский](README.ru.md)**

<p align="center">
  <a href="https://amirkhorasani08.github.io/online-satellite/app/"><img src="https://img.shields.io/badge/web%20app-live-8b5cf6" alt="Web App"></a>
  <a href="https://github.com/amirkhorasani08/online-satellite/releases/latest"><img src="https://img.shields.io/github/v/release/amirkhorasani08/online-satellite?label=APK" alt="Release"></a>
  <img src="https://img.shields.io/badge/channels-20%2C000%2B-22d3ee" alt="Channels">
  <img src="https://img.shields.io/badge/themes-5-f5c451" alt="Themes">
  <img src="https://img.shields.io/badge/platforms-Android%20%7C%20Android%20TV%20%7C%20Web%20%7C%20Smart%20TV-34d399" alt="Platforms">
</p>

<p align="center"><img src="docs/screens/themes-phone.png" alt="Online Satellite themes" width="100%"></p>

<div dir="rtl">

> **پخش زنده‌ی بیش از ۲۰٬۰۰۰ شبکه‌ی تلویزیونی و رادیویی از ۱۸۵+ کشور، با ۲۸۳ شبکه‌ی فارسی — روی گوشی اندروید، اندروید تی‌وی، تلویزیون هوشمند (LG، سامسونگ) و مرورگر. رایگان، متن‌باز، بدون ثبت‌نام.**

## 📲 دانلود و اجرا

| نسخه | لینک |
| --- | --- |
| 📱 اپ اندروید | [online-satellite.apk](https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite.apk) |
| 📺 اپ اندروید تی‌وی | [online-satellite-tv.apk](https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-tv.apk) |
| 📺 اپ تلویزیون ال‌جی (webOS) | [online-satellite-webos.ipk](https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-webos.ipk) — [راهنمای نصب](#-نصب-روی-تلویزیون-lg-webos) |
| 🤖 ربات تلگرام (Mini App) | [@online_sat_bot](https://t.me/online_sat_bot) |
| 🌐 وب‌اپ گوشی (PWA) | [https://amirkhorasani08.github.io/online-satellite/app/](https://amirkhorasani08.github.io/online-satellite/app/) |
| 🖥️ وب‌اپ تلویزیون (LG / سامسونگ / مرورگر تی‌وی) | [https://amirkhorasani08.github.io/online-satellite/tv/](https://amirkhorasani08.github.io/online-satellite/tv/) |

## 📺 نصب روی تلویزیون LG (webOS)

فایل نصبی: [online-satellite-webos.ipk](https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-webos.ipk). اپ بعد از نصب در منوی اپ‌های تلویزیون نشان داده می‌شود و فهرست شبکه‌ها و اصلاحات را خودش از سایت می‌گیرد؛ برای هر به‌روزرسانی لازم نیست دوباره نصب کنی. ال‌جی نصب فایل از USB را برای کاربر عادی نمی‌پذیرد، پس یکی از این دو روش لازم است:

### روش ۱: Developer Mode (بدون روت، برای همه‌ی مدل‌ها)
1. در [webostv.developer.lge.com](https://webostv.developer.lge.com) یک حساب رایگان بساز.
2. روی تلویزیون از LG Content Store اپ **Developer Mode** را نصب کن، با همان حساب وارد شو، **Dev Mode Status** را روشن کن و تلویزیون را ری‌استارت کن. بعد **Key Server** را روشن کن و IP و Passphrase نمایش‌داده‌شده را یادداشت کن.
3. روی کامپیوتر (ویندوز/مک/لینوکس) با Node.js نصب‌شده، این دستورها را اجرا کن (`TV_IP` را با IP تلویزیون عوض کن و وقتی Passphrase خواست، همان شش حرف را بزن):

```sh
npm install -g @webos-tools/cli
ares-setup-device --add tv --info "host=TV_IP" --info "port=9922" --info "username=prisoner"
ares-novacom --device tv --getkey      # PASSPHRASE
curl -L -o online-satellite-webos.ipk https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-webos.ipk
ares-install --device tv online-satellite-webos.ipk
```

4. نکته‌ی مهم: Developer Mode تایمر دارد. قبل از تمام شدن زمان، در اپ Developer Mode دکمه‌ی **Extend** را بزن؛ وگرنه اپ‌های نصب‌شده پاک می‌شوند.
5. اگر خط فرمان نمی‌خواهی، برنامه‌ی گرافیکی [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop) همین کار را با چند کلیک انجام می‌دهد.

### روش ۲: Homebrew Channel (تلویزیون روت‌شده)
1. باید تلویزیونت روت شده باشد و Homebrew Channel رویش نصب باشد. سازگاری مدل و نسخه‌ی نرم‌افزارت را در [cani.rootmy.tv](https://cani.rootmy.tv) ببین.
2. در تنظیمات Homebrew Channel گزینه‌ی **SSH Server** را روشن کن.
3. از کامپیوتر به تلویزیون SSH بزن (رمز پیش‌فرض: `alpine`) و اجرا کن:

```sh
ssh root@TV_IP
curl -L -o /tmp/os.ipk https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-webos.ipk
luna-send-pub -i 'luna://com.webos.appInstallService/dev/install' '{"id":"com.ares.defaultName","ipkUrl":"/tmp/os.ipk","subscribe":true}'
```

4. روی تلویزیون روت‌شده تایمر Developer Mode وجود ندارد و اپ می‌ماند.

> بدون نصب: مرورگر تلویزیون را باز کن و به [amirkhorasani08.github.io/online-satellite/tv/](https://amirkhorasani08.github.io/online-satellite/tv/) برو.

## ✨ امکانات

- 📺 بیش از ۲۰٬۰۰۰ شبکه‌ی زنده: خبری، فیلم و سریال، ورزشی، موسیقی، کودک
- 🇮🇷 دسته‌ی جداگانه‌ی شبکه‌های فارسی‌زبان و رادیو
- 🎨 ۵ تم: شیشه‌ای نئونی، قرمز کلاسیک، اقیانوسی، طلایی شب، روشن — با دکمه‌ی تغییر تم در اپ، وب‌اپ و نسخه‌ی تلویزیون
- ⏺️ ضبط برنامه‌ها به MP4 و ذخیره در گالری گوشی
- ⭐ علاقه‌مندی‌ها، جستجو در همه‌ی شبکه‌ها، کیفیت HD
- 📺 نسخه‌ی تلویزیون با کنترل کامل ریموت: پخش/توقف، تمام‌صفحه، کلیدهای مدیا
- 🌍 ۵ زبان رابط: فارسی، انگلیسی، عربی، روسی، چینی

## 🏗 چطور کار می‌کنه؟

کاملاً استاتیک و بدون سرور: پلی‌لیست‌های عمومی IPTV مستقیم توی مرورگر خونده می‌شن و ویدیو مستقیم از منبع پخش می‌شه. وب‌اپ روی GitHub Pages میزبانی می‌شه و اپ‌های اندروید همون وب‌اپ رو نشون می‌دن، پس هر به‌روزرسانی فوری به همه می‌رسه.

## 🔎 کلیدواژه‌ها

ماهواره آنلاین، تماشای ماهواره بدون دیش، پخش زنده شبکه‌های فارسی، تلویزیون اینترنتی، IPTV رایگان، اپ ماهواره اندروید، ماهواره روی تلویزیون LG و سامسونگ

## ⚖️ نکته

این پروژه فقط استریم‌های عمومی را از فهرست‌های عمومی IPTV (مثل iptv-org) لیست می‌کند و خودش ویدیویی میزبانی نمی‌کند. بر پایه‌ی پروژه‌ی متن‌باز Mahvareh Online ساخته شده است.

</div>
