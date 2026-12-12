# ماهواره زنده — Watch Satellite TV

<p align="center">
  <a href="https://mahvareh-online.github.io/"><img src="https://img.shields.io/badge/website-live-red" alt="Website"></a>
  <a href="https://mahvareh-online.github.io/app/"><img src="https://img.shields.io/badge/web%20app-live-orange" alt="Web App"></a>
  <a href="https://t.me/watch_satellite_tv_bot"><img src="https://img.shields.io/badge/Telegram-bot-blue?logo=telegram" alt="Telegram Bot"></a>
  <a href="https://mahvareh-online.github.io/"><img src="https://img.shields.io/badge/channels-20%2C000%2B-red" alt="Channels"></a>
  <a href="https://mahvareh-online.github.io/"><img src="https://img.shields.io/badge/languages-5-brightgreen" alt="Languages"></a>
  <a href="https://github.com/mahvareh-online/mahvareh-online/stargazers"><img src="https://img.shields.io/github/stars/mahvareh-online/mahvareh-online" alt="GitHub Stars"></a>
  <a href="https://github.com/mahvareh-online/mahvareh-online/commits/main"><img src="https://img.shields.io/github/last-commit/mahvareh-online/mahvareh-online" alt="Last Commit"></a>
</p>

> **پخش زنده‌ی شبکه‌های ماهواره‌ای — بدون دیش، فقط با اینترنت.**
> بیش از ۲۰٬۰۰۰ شبکه‌ی تلویزیونی زنده از ۱۸۵+ کشور، مستقیم توی مرورگر. رایگان و متن‌باز — بدون نصب، بدون ثبت‌نام.

## 📲 دانلود اپ‌ها · Download apps

| | |
| --- | --- |
| 📱 Android | [mahvareh-online.apk](https://github.com/amirkhorasani08/mahvareh-online/releases/latest/download/mahvareh-online.apk) |
| 📺 Android TV | [mahvareh-tv.apk](https://github.com/amirkhorasani08/mahvareh-online/releases/latest/download/mahvareh-tv.apk) |
| 🌐 Web app (PWA) | [https://amirkhorasani08.github.io/mahvareh-online/app/](https://amirkhorasani08.github.io/mahvareh-online/app/) |
| 🖥️ TV web app | [https://amirkhorasani08.github.io/mahvareh-online/tv/](https://amirkhorasani08.github.io/mahvareh-online/tv/) |

📖 راهنمای کامل: [فارسی](APPS.fa.md) · [English](APPS.md) · [العربية](APPS.ar.md) · [Español](APPS.es.md)

## 🔗 لینک‌ها

|  |  |
| --- | --- |
| 🌐 **وب‌اپ** | [mahvareh-online.github.io/app](https://mahvareh-online.github.io/app/) |
| 🏠 **سایت** | [mahvareh-online.github.io](https://mahvareh-online.github.io/) |
| 🤖 **ربات تلگرام** | [@watch_satellite_tv_bot](https://t.me/watch_satellite_tv_bot) |
| 💻 **مخزن کد** | [github.com/mahvareh-online/mahvareh-online](https://github.com/mahvareh-online/mahvareh-online) |

## ✨ امکانات

- 📺 **۲۰٬۰۰۰+ شبکه‌ی زنده** — خبری، فیلم، ورزشی، موسیقی، کودک و بیشتر، از ۱۸۵+ کشور
- 🇮🇷 **۲۸۳ شبکه‌ی فارسی** — دسته‌ی فارسی جداگانه، اولین دسته‌ی اپ
- 🔎 **جستجو در همه‌ی شبکه‌ها** — همه‌ی ۱۹۴ دسته با هم، بدون اینکه حدس بزنی مال کدوم کشوره
- ⭐ **علاقه‌مندی‌ها** — شبکه‌های محبوبت رو ستاره‌دار کن و با یه ضربه پیداشون کن
- 🌍 **۵ زبان** — فارسی، انگلیسی، چینی، عربی و روسی
- 🚩 **گزارش شبکه‌ی خراب** — شبکه‌های مرده بررسی و حذف می‌شن
- 💬 **پیام به پشتیبانی** — از داخل ربات تلگرام، به ۵ زبان
- 📱 **روی هر دستگاه** — توی مرورگر هر گوشی و کامپیوتر کار می‌کنه؛ چیزی نصب نمی‌شه

## 📊 آمار

|  |  |
| --- | --- |
| شبکه‌ی تلویزیونی زنده | **۲۰٬۰۰۰+** |
| شبکه‌ی فارسی | **۲۸۳** |
| کشور تحت پوشش | **۱۸۵+** |
| دسته‌بندی | **۱۹۴** |
| زبان | **۵** |

## 🏗 چطور کار می‌کنه؟

پروژه دو بخش داره — هر دو بدون سرور و بدون هزینه:

- **وب‌اپ (استاتیک):** فرانت‌اند کاملاً استاتیک که روی GitHub Pages میزبانی می‌شه و از طریق یک Cloudflare Worker سرو می‌شه. بدون دیتابیس، بدون توکن، بدون بک‌اند — پلی‌لیست‌ها مستقیم توی مرورگر خونده و پارس می‌شن و پخش مستقیم از دستگاه کاربر به منبع استریمه. کدش توی `static/` و `docs/app/`ـه.
- **ربات تلگرام:** با [Telegram Serverless (tgcloud)](https://tgcloud.ai) — پنل ادمین، آمار، پیام همگانی و صندوق پشتیبانی. کدش توی `tgcloud/`ـه.

ویدیو هیچ‌وقت از سرور ما رد نمی‌شه؛ گوشی مستقیم به CDN کانال وصل می‌شه.

## 🚀 اجرای محلی

```bash
git clone https://github.com/mahvareh-online/mahvareh-online.git
cd mahvareh-online
npm install
npm run build
```

### ربات تلگرام (tgcloud)

```bash
cp owner.example.js tgcloud/lib/owner.js   # آیدی عددی تلگرام خودت رو بذار
TGCLOUD_TOKEN='<token>' npx tgcloud push
TGCLOUD_TOKEN='<token>' npx tgcloud migrate --yes
```

توکن tgcloud و توکن بات رو هیچ‌وقت کامیت نکن — فقط از طریق متغیر محیطی استفاده کن.

### ورکر (Cloudflare)

جزئیات دیپلوی ورکر توی [`worker-proxy/README.md`](worker-proxy/README.md)ـه.

## 📚 منابع داده

- [iptv-org/iptv](https://github.com/iptv-org/iptv) — پلی‌لیست‌های کشوری و موضوعی
- [Persiana TV](https://github.com/Samhouston010/persiana-tv-epg) — کانال‌های فارسی‌زبان

## 🤝 مشارکت

پروژه متن‌بازه و مشارکت استقبال می‌شه — Issue باز کن یا Pull Request بفرست. قبل از ارسال، `npm run build` رو اجرا کن و مطمئن شو تست‌ها پاس می‌شن.

## ⚖️ نکته

این پروژه فقط استریم‌های زنده‌ی عمومی رو از دایرکتوری‌های عمومی IPTV لیست می‌کنه؛ خودش ویدیو میزبانی نمی‌کنه. پخش مستقیم از دستگاه شما به منبع استریمه.

---

<p align="center">ساخته‌شده با ❤️ برای همه، همه‌جا — رایگان و متن‌باز.</p>

<a id="support-me"></a>

## ❤️ حمایت از من

اگه این اپ به دردت خورد، می‌تونی داوطلبانه از من حمایت کنی تا بتونم نگهش دارم و ابزارهای رایگان بیشتری بسازم. همه‌چیز اینجا رایگان می‌مونه، هیچ اجباری نیست. 🙏

<details>
 <summary><strong>برای دیدن لیست کلیک کنید</strong></summary>

Each address supports its network's native coin and the tokens on that network.

### Crypto

**TON**

```
UQBF_lHUaChxVW1ALJOXAAxTezTh0wdnDpPPfYeHxghbaHir
```

**Ethereum & EVM-compatible networks**

Ethereum, BNB Smart Chain, Base, Arbitrum, Optimism, Polygon, Avalanche, Monad, Hyperliquid, Arc, Robinhood

```
0x07b52D276215E77962F3C994B1C5c5E829D88231
```

**Solana (SOL)**

```
DcKQymDJstLBWZjLNrdFibtmGgax4YkJM52pmM2Si42G
```

**Bitcoin (BTC)**

```
bc1plw30ju7p042yevgrdrjf27apskfpyczmf2g743u7e53wgurk4xhsjwczk3
```

**Litecoin (LTC)**

```
ltc1pq3gp6fsf7v4spph3dkz8jlml0cvw2g4l699qwzvsxkqmh4twm0lqc8yszu
```

**Bitcoin Cash (BCH)**

```
qp09n7y2564urmc6ucrf80hvr8gv668gwckp0xxuq7
```

**Dogecoin (DOGE)**

```
DBnhm3h44wDZCpMvBHULbwG87iMi2uf7gt
```

**Tron (TRX)**

```
TGn5EoNHrLDdG57VvxH99V9HX6iQesbQac
```

### Bank Card (Iran)

**Reza Shakeri**

```
6219 8618 0808 5970
```

</details>
