import { api } from 'sdk';

// One-off (not scheduled): sets the bot's start-page texts — the
// description shown in an empty chat before /start, and the short
// description on the bot's profile — in English (default), Persian,
// Arabic and Russian. Run with: npx tgcloud run tasks/setBotInfo
const TEXTS = {
  en: {
    description:
      '📡 Online Satellite — watch 20,000+ live TV and radio channels from 185+ countries, including Persian satellite channels. Free, no dish, no sign-up.\n\n' +
      '⭐ Favorites · 🔎 search · 🎛 advanced filter (country, content, language) · 🎬 movies, news and entertainment\n\n' +
      'Tap Start, then «Open app».',
    short: 'Live satellite TV & radio from 185+ countries. Free, no dish, no sign-up.',
  },
  fa: {
    description:
      '📡 ماهواره آنلاین — تماشای زنده‌ی بیش از ۲۰٬۰۰۰ شبکه‌ی تلویزیونی و رادیویی از ۱۸۵ کشور، از جمله شبکه‌های ماهواره‌ای فارسی‌زبان. رایگان، بدون دیش و بدون ثبت‌نام.\n\n' +
      '⭐ علاقه‌مندی‌ها · 🔎 جستجو · 🎛 فیلتر پیشرفته (کشور، محتوا، زبان) · 🎬 فیلم، خبر و سرگرمی\n\n' +
      'روی Start بزن و بعد «باز کردن اپ» را انتخاب کن.',
    short: 'تلویزیون و رادیوی زنده‌ی ماهواره‌ای از ۱۸۵ کشور. رایگان، بدون دیش و ثبت‌نام.',
  },
  ar: {
    description:
      '📡 الأقمار الصناعية أونلاين — شاهد أكثر من 20,000 قناة تلفزيونية وإذاعية مباشرة من أكثر من 185 دولة، بما فيها القنوات الفضائية العربية والفارسية. مجاناً، بدون صحن لاقط وبدون تسجيل.\n\n' +
      '⭐ المفضلة · 🔎 البحث · 🎛 فلتر متقدم (البلد، المحتوى، اللغة) · 🎬 أفلام وأخبار وترفيه\n\n' +
      'اضغط Start ثم «فتح التطبيق».',
    short: 'تلفزيون وإذاعة فضائية مباشرة من أكثر من 185 دولة. مجاناً وبدون صحن أو تسجيل.',
  },
  ru: {
    description:
      '📡 Online Satellite — более 20 000 телеканалов и радиостанций в прямом эфире из 185+ стран, включая персидские спутниковые каналы. Бесплатно, без тарелки и без регистрации.\n\n' +
      '⭐ Избранное · 🔎 поиск · 🎛 расширенный фильтр (страна, контент, язык) · 🎬 кино, новости и развлечения\n\n' +
      'Нажмите Start, затем «Открыть приложение».',
    short: 'Спутниковое ТВ и радио онлайн из 185+ стран. Бесплатно, без тарелки и регистрации.',
  },
};

export default async function () {
  const done = [];
  for (const [lang, t] of Object.entries(TEXTS)) {
    // English is also the default for every language not listed.
    const codes = lang === 'en' ? [undefined, 'en'] : [lang];
    for (const language_code of codes) {
      const extra = language_code ? { language_code } : {};
      await api.setMyDescription({ description: t.description, ...extra });
      await api.setMyShortDescription({ short_description: t.short, ...extra });
      done.push(language_code || 'default');
    }
  }
  return { ok: true, set: done };
}
