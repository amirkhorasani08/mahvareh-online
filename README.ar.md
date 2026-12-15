# Online Satellite (الأقمار الصناعية أونلاين) — شاهد القنوات الفضائية مجاناً بدون صحن لاقط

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

> **بث مباشر لأكثر من 20,000 قناة تلفزيونية وإذاعية من أكثر من 185 دولة على هواتف أندرويد وأندرويد TV والتلفزيونات الذكية (LG وسامسونج) وأي متصفح. مجاني ومفتوح المصدر وبدون تسجيل.**

## 📲 التحميل والتشغيل

| النسخة | الرابط |
| --- | --- |
| 📱 تطبيق أندرويد | [online-satellite.apk](https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite.apk) |
| 📺 تطبيق أندرويد TV | [online-satellite-tv.apk](https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-tv.apk) |
| 📺 تطبيق تلفزيون LG (webOS) | [online-satellite-webos.ipk](https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-webos.ipk) — [دليل التثبيت](#-التثبيت-على-تلفزيون-lg-webos) |
| 🤖 بوت تيليجرام (Mini App) | [@online_sat_bot](https://t.me/online_sat_bot) |
| 🌐 تطبيق الويب للهاتف (PWA) | [https://amirkhorasani08.github.io/online-satellite/app/](https://amirkhorasani08.github.io/online-satellite/app/) |
| 🖥️ تطبيق الويب للتلفزيون (LG / سامسونج) | [https://amirkhorasani08.github.io/online-satellite/tv/](https://amirkhorasani08.github.io/online-satellite/tv/) |

## 📺 التثبيت على تلفزيون LG (webOS)

ملف التثبيت: [online-satellite-webos.ipk](https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-webos.ipk). بعد التثبيت يظهر التطبيق في قائمة تطبيقات التلفزيون، ويجلب قوائم القنوات والإصلاحات من الموقع تلقائياً، فلا حاجة لإعادة التثبيت عند كل تحديث. لا تسمح LG للمستخدم العادي بتثبيت الملفات من USB، لذا استخدم إحدى الطريقتين:

### الطريقة 1: وضع المطوّر Developer Mode (بدون روت، لكل الطرازات)
1. أنشئ حساباً مجانياً على [webostv.developer.lge.com](https://webostv.developer.lge.com).
2. على التلفزيون ثبّت تطبيق **Developer Mode** من LG Content Store، وسجّل الدخول بالحساب نفسه، وفعّل **Dev Mode Status** ثم أعد تشغيل التلفزيون. بعدها فعّل **Key Server** ودوّن عنوان IP وعبارة Passphrase الظاهرين.
3. على حاسوب (ويندوز/ماك/لينكس) مثبّت عليه Node.js نفّذ الأوامر التالية (استبدل `TV_IP`، وأدخل عبارة Passphrase المكوّنة من ستة أحرف عند الطلب):

```sh
npm install -g @webos-tools/cli
ares-setup-device --add tv --info "host=TV_IP" --info "port=9922" --info "username=prisoner"
ares-novacom --device tv --getkey      # PASSPHRASE
curl -L -o online-satellite-webos.ipk https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-webos.ipk
ares-install --device tv online-satellite-webos.ipk
```

4. مهم: لوضع المطوّر مؤقّت. اضغط **Extend** في تطبيق Developer Mode قبل انتهائه، وإلا تُحذف التطبيقات المثبّتة.
5. تفضّل واجهة رسومية؟ برنامج [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop) يقوم بالمهمة نفسها ببضع نقرات.

### الطريقة 2: Homebrew Channel (تلفزيون مُروَّت)
1. يجب أن يكون التلفزيون مُروَّتاً ومثبّتاً عليه Homebrew Channel. تحقّق من توافق الطراز والإصدار على [cani.rootmy.tv](https://cani.rootmy.tv).
2. فعّل **SSH Server** من إعدادات Homebrew Channel.
3. اتصل بالتلفزيون عبر SSH من الحاسوب (كلمة المرور الافتراضية: `alpine`) ونفّذ:

```sh
ssh root@TV_IP
curl -L -o /tmp/os.ipk https://github.com/amirkhorasani08/online-satellite/releases/latest/download/online-satellite-webos.ipk
luna-send-pub -i 'luna://com.webos.appInstallService/dev/install' '{"id":"com.ares.defaultName","ipkUrl":"/tmp/os.ipk","subscribe":true}'
```

4. لا يوجد مؤقّت لوضع المطوّر على التلفزيون المُروَّت، فيبقى التطبيق مثبّتاً.

> بدون تثبيت: افتح متصفح التلفزيون واذهب إلى [amirkhorasani08.github.io/online-satellite/tv/](https://amirkhorasani08.github.io/online-satellite/tv/).

## ✨ المميزات

- 📺 أكثر من 20,000 قناة مباشرة: أخبار، أفلام، رياضة، موسيقى، أطفال
- 📻 قسم للإذاعات وقسم للقنوات العربية
- 🎨 5 سمات: زجاجي نيون، أحمر كلاسيكي، محيطي، ذهبي ليلي، فاتح — مع زر لتغيير السمة في التطبيق والويب ونسخة التلفزيون
- ⏺️ تسجيل البرامج بصيغة MP4 وحفظها في معرض الهاتف
- ⭐ المفضلة، البحث في جميع القنوات، جودة HD
- 📺 نسخة التلفزيون مع تحكم كامل بالريموت: تشغيل/إيقاف، ملء الشاشة، أزرار الوسائط
- 🌍 5 لغات للواجهة: الفارسية، الإنجليزية، العربية، الروسية، الصينية

## 🏗 كيف يعمل؟

ثابت بالكامل وبدون خادم: تُقرأ قوائم IPTV العامة داخل المتصفح ويُبث الفيديو مباشرة من المصدر. تطبيق الويب مستضاف على GitHub Pages وتطبيقات أندرويد تعرضه، فتصل كل التحديثات فوراً.

## 🔎 كلمات مفتاحية

قنوات فضائية أونلاين، مشاهدة التلفزيون بدون دش، بث مباشر مجاني، IPTV مجاني، تطبيق قنوات لأندرويد TV، قنوات على تلفزيون LG وسامسونج

## ⚖️ ملاحظة

يعرض هذا المشروع فقط البث العام من فهارس IPTV العامة (مثل iptv-org) ولا يستضيف أي فيديو. مبني على مشروع Mahvareh Online مفتوح المصدر.

</div>
