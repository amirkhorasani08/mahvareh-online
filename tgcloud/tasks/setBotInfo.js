import { api } from 'sdk';

// One-off (not scheduled): sets the bot's start-page description (shown
// in an empty chat before /start) as ONE text holding all four languages
// (English, Persian, Arabic, Russian) plus the GitHub link, for every user.
// The short description (profile, max 120 chars) stays per language.
// Run with: npx tgcloud run tasks/setBotInfo
const DESCRIPTION =
  '🇬🇧 Online Satellite — 20,000+ live TV & radio channels from 185+ countries. Free, no dish, no sign-up.\n\n🇮🇷 ماهواره آنلاین — بیش از ۲۰٬۰۰۰ شبکه‌ی زنده‌ی تلویزیون و رادیو از ۱۸۵ کشور. رایگان، بدون دیش و ثبت‌نام.\n\n🇸🇦 الأقمار الصناعية أونلاين — أكثر من 20,000 قناة تلفزيون وراديو مباشرة من 185 دولة. مجاناً وبدون تسجيل.\n\n🇷🇺 Online Satellite — 20 000+ ТВ и радиоканалов в прямом эфире из 185 стран. Бесплатно, без регистрации.\n\n🔗 GitHub: https://github.com/amirkhorasani08/online-satellite';

const SHORT = {
  en: 'Live satellite TV & radio from 185+ countries. Free, no dish, no sign-up.',
  fa: 'تلویزیون و رادیوی زنده‌ی ماهواره‌ای از ۱۸۵ کشور. رایگان، بدون دیش و ثبت‌نام.',
  ar: 'تلفزيون وإذاعة فضائية مباشرة من أكثر من 185 دولة. مجاناً وبدون صحن أو تسجيل.',
  ru: 'Спутниковое ТВ и радио онлайн из 185+ стран. Бесплатно, без тарелки и регистрации.',
};

export default async function () {
  // Default (all languages): the combined four-language text.
  await api.setMyDescription({ description: DESCRIPTION });
  await api.setMyShortDescription({ short_description: SHORT.en });
  for (const language_code of Object.keys(SHORT)) {
    // Empty string clears the per-language description, so every user
    // sees the combined default.
    await api.setMyDescription({ description: '', language_code });
    await api.setMyShortDescription({ short_description: SHORT[language_code], language_code });
  }
  return { ok: true, length: DESCRIPTION.length };
}
