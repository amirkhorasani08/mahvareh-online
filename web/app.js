// Mahvareh Online — FULLY STATIC front-end (2026-12-01).
// No backend, no /api/*, no Telegram Serverless, no initData, no auth.
// The app fetches the public playlists DIRECTLY in the browser and
// parses them client-side (data.js: FEEDS + parseM3u + filters). Both
// playlist hosts (iptv-org.github.io, raw.githubusercontent.com) send
// Access-Control-Allow-Origin: *, so no proxy is needed. Playback is
// direct from the phone to the origin CDN via hls.js (or native HLS
// on iOS Safari) — exactly as before.
// Favorites live in localStorage (web) or Telegram CloudStorage
// (Mini App, syncs across the user's devices). Language lives in
// localStorage. Works identically inside Telegram and in a plain
// browser — open the URL and it just works.
// The ONE exception to "no backend calls": a fire-and-forget
// anonymous analytics beacon (sendEvent, below) POSTs to the
// same-origin /event endpoint. It carries no identity, no query
// text and no auth — and if /event is missing (e.g. the app opened
// directly from GitHub Pages, where it 404s) the app works
// identically, just without analytics. See static/README.md.

const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
// Inside Telegram only when initData is present: in a plain browser
// the SDK object exists but initData is '' (and CloudStorage is dead).
// NOTE: initData is used here ONLY as a boolean "are we inside
// Telegram" flag, to decide whether to try CloudStorage for favorites.
// It is never read, sent, or used for auth — the app makes no backend
// calls and sends no auth headers anywhere.
const IN_TELEGRAM = !!(tg && tg.initData);
if (tg) { try { tg.ready(); tg.expand(); } catch (e) { /* plain browser */ } }
// Device platform ('android', 'ios', ...), used for the VLC deep
// link format. The no-CORS visibility filter no longer keys off the
// platform — it keys off native-HLS capability (NATIVE_HLS_CAPABLE
// below), like the TV app always did. Outside Telegram, fall back
// to a UA test.
const PLATFORM = (tg && typeof tg.platform === 'string' && tg.platform)
  ? tg.platform.toLowerCase()
  : (/android/i.test(navigator.userAgent || '') ? 'android' : '');

// CORS proxy Worker (proxy-worker/, separate from the stats/fonts
// Worker) — last-resort playback for no-CORS channels, offered ONLY
// as a manual «پخش با پروکسی» button in the failure panel, never
// automatically: the free tier holds ~55 viewing-hours/day across
// all users (~1,800 requests/viewer-hour, 100k/day). Empty string =
// disabled (zero UI/behavior change). After deploying the Worker,
// set this to its origin, e.g.
// 'https://mahvareh-proxy.reza-shakeri.workers.dev', sync
// static/ -> web/, rebuild, and GitHub-sync.
const PROXY_BASE = '';

// --- Anonymous usage analytics (Cloudflare only) ---
// The app reports exactly ONE event: 'app_open', once per tab. That
// is the only stat the app collects — how many users it has. No
// play, search, favorite, report, or feed events are sent, and the
// Worker only counts distinct users (total users) from app_open.
// sendEvent(name) reports one aggregate event to the Worker
// /event endpoint (ABSOLUTE URL, not same-origin) so stats are
// recorded no matter where the app is opened from — the Worker URL,
// GitHub Pages, or a local file. The Worker allows cross-origin
// posts to /event (CORS *). ANONYMOUS by design: no IP, no Telegram
// id, no persistent user id, no search query text, no free text of
// any kind. The only identity is a random per-BROWSER id
// (generated once, stored in localStorage — the same browser keeps
// the same id across tabs and days, so the Worker counts real users,
// not sessions; a new tab does NOT create a new user). Clearing
// browser data resets it. Fire-and-forget: fetch({keepalive: true}),
// no await, no retry, never throws. The payload is exactly
// {event, session}.
const EVENT_ALLOWLIST = new Set(['app_open']);
const SESSION_KEY = 'msat_user';
let sessionId = '';
try { sessionId = localStorage.getItem(SESSION_KEY) || ''; } catch (e) { sessionId = ''; }
if (!sessionId) {
  try {
    sessionId = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : ('s' + Math.random().toString(36).slice(2) + Date.now().toString(36));
  } catch (e) {
    sessionId = 's' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
  try { localStorage.setItem(SESSION_KEY, sessionId); } catch (e) { /* in-memory only */ }
}

function sendEvent(name) {
  try {
    if (!EVENT_ALLOWLIST.has(name)) return;
    const body = { event: name, session: sessionId };
    fetch('https://mahvareh-online.reza-shakeri.workers.dev/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(() => {});
  } catch (e) { /* analytics must never break the app */ }
}

const I18N = {
  fa: {
    advBtn: 'فیلتر پیشرفته',
    advTitle: 'فیلتر پیشرفته',
    advCountry: 'کشور',
    advContent: 'محتوا',
    advLang: 'زبان',
    advAny: 'همه',
    advApply: 'نمایش',
    advClear: 'پاک کردن',
    advNeedOne: 'حداقل یکی از کشور، محتوا یا زبان را انتخاب کن',
    brandTitle: 'ماهواره آنلاین',
    brandSub: 'پخش زنده‌ی شبکه‌های ماهواره‌ای، بدون دیش',
    idleText: 'برای تماشا، یه شبکه رو انتخاب کن',
    reportBtn: 'پخش نمی‌شه؟ گزارش بده',
    statusPick: 'یه شبکه رو از لیست پایین انتخاب کن 👇',
    searchPh: 'جستجوی شبکه…',
    favChip: '⭐ علاقه‌مندی‌ها',
    searching: 'در حال جستجو…',
    fasLabel: '🇮🇷 ایران',
    loading: 'در حال بارگذاری شبکه‌ها…',
    noChannels: 'شبکه‌ای پیدا نشد.',
    noFav: 'هنوز شبکه‌ای رو به علاقه‌مندی‌ها اضافه نکردی — روی ستاره‌ی کنار هر شبکه بزن.',
    favSaveFail: 'نتونستم علاقه‌مندی رو ذخیره کنم.',
    reportHint: 'چت پشتیبانی باز شد — نام شبکه رو بفرست تا بررسی کنیم.',
    loadFail: 'خطا در بارگذاری شبکه‌ها — دوباره امتحان کن.',
    playing: 'در حال پخش…',
    nowPlaying: 'در حال پخش: ',
    playFail: 'پخش نشد — بعضی شبکه‌ها با فیلترشکن پخش می‌شن، بعضی‌ها بدون اون. یه بار با فیلترشکن روشن امتحان کن، اگه نشد یه شبکه‌ی دیگه رو امتحان کن.',
    playFailShort: 'پخش نشد — یه بار با فیلترشکن روشن امتحان کن.',
    empty: 'چیزی پیدا نشد.',
    note: 'فقط شبکه‌هایی نشون داده می‌شن که مستقیم توی گوشی پخش می‌شن. اگه شبکه‌ای پخش نشد، دکمه‌ی «گزارش بده» رو بزن تا چت پشتیبانی باز بشه.',
    favLabel: 'علاقه‌مندی',
    tryOther: 'منبع دیگه رو امتحان کن',
    altNone: 'منبع دیگه‌ای برای این شبکه پیدا نشد.',
    fsEnter: 'تمام صفحه',
    fsExit: 'خروج از تمام صفحه',
    qualityAuto: 'خودکار',
    continueTitle: 'ادامه‌ی تماشا',
    audioOnly: 'فقط صدا',
    pipLabel: 'تصویر در تصویر',
    sleepLabel: 'تایمر خواب',
    sleepOff: 'خاموش',
    sleepDone: 'تایمر خواب تموم شد — پخش متوقف شد.',
    shareLabel: 'اشتراک‌گذاری',
    linkCopied: 'لینک کانال کپی شد.',
    recLabel: 'ضبط',
    recStop: 'توقف ضبط',
    recRecording: 'در حال ضبط',
    recSaved: 'ضبط ذخیره شد.',
    recFail: 'ضبط ممکن نشد — این مرورگر یا این شبکه ضبط رو پشتیبانی نمی‌کنه.',
    recNotSupported: 'ضبط تو این مرورگر پشتیبانی نمی‌شه.',
    recNoChannel: 'اول یه شبکه رو پخش کن، بعد ضبط رو بزن.',
    recStoppedNewChannel: 'ضبط متوقف شد چون کانال عوض شد — بخش ضبط‌شده دانلود شد.',
    recSegmentMode: 'در حال ضبط تکه‌ای (TS)…',
    recSegOffset: 'ضبط تکه‌ای ممکنه چند ثانیه با چیزی که می‌بینی اختلاف داشته باشه',
    subtitleLabel: 'زیرنویس زنده',
    translateLabel: 'ترجمه زنده',
    subtitleNoChannel: 'اول یه شبکه رو پخش کن، بعد زیرنویس زنده رو بزن.',
    subtitleUnsupported: 'زیرنویس زنده تو این مرورگر پشتیبانی نمی‌شه.',
    subtitleNoAudio: 'صدای این شبکه برای زیرنویس در دسترس نیست — یه شبکه‌ی دیگه رو امتحان کن.',
    subtitleIosUnsupported: 'زیرنویس زنده روی این آیفون پشتیبانی نمی‌شه — روی اندروید یا دسکتاپ امتحان کن.',
    subtitleLoadFail: 'دانلود مدل زیرنویس نشد — اینترنت رو چک کن و دوباره بزن.',
    subtitleFail: 'زیرنویس زنده متوقف شد — دوباره بزن تا از نو شروع بشه.',
    subtitleSettings: 'تنظیمات زیرنویس',
    subLangLabel: 'زبان شبکه',
    subLangAuto: 'خودکار',
    subOutputLabel: 'خروجی زیرنویس',
    subOutputSame: 'همان زبان شبکه',
    subOutputEn: 'ترجمه به انگلیسی',
    subSizeLabel: 'اندازه‌ی زیرنویس',
    subSizeSmall: 'کوچک',
    subSizeMedium: 'متوسط',
    subSizeLarge: 'بزرگ',
    vlcLabel: 'پخش در VLC',
    proxyLabel: 'پخش با پروکسی',
    nativeFail: 'پخش مستقیم این شبکه نشد — می‌تونی با VLC امتحان کنی یا منبع دیگه رو بزنی.',
    reportShort: 'گزارش',
    radioLabel: '📻 رادیو',
    epgNow: 'الان',
    epgNext: 'بعدی',
    installIosTitle: 'نصب روی آیفون',
    installIosStep1: 'دکمه‌ی Share (مربع با فلش به بالا) رو بزن',
    installIosStep2: 'گزینه‌ی «Add to Home Screen» رو انتخاب کن',
    installIosStep3: 'دکمه‌ی Add رو بزن — آیکون Mahvareh Online میاد روی هوم‌اسکرین',
    installAndroidHint: 'برای نصب، از منوی مرورگر گزینه‌ی «Install app» رو بزن',
    installClose: 'باشه',
  },
  en: {
    advBtn: 'Advanced filter',
    advTitle: 'Advanced filter',
    advCountry: 'Country',
    advContent: 'Content',
    advLang: 'Language',
    advAny: 'Any',
    advApply: 'Show',
    advClear: 'Clear',
    advNeedOne: 'Pick at least a country, content or language',
    brandTitle: 'Mahvareh Online',
    brandSub: 'Live satellite TV channels, no dish',
    idleText: 'Pick a channel to watch',
    reportBtn: 'Not playing? Report it',
    statusPick: 'Pick a channel from the list below 👇',
    searchPh: 'Search channels…',
    favChip: '⭐ Favorites',
    searching: 'Searching…',
    fasLabel: '🇮🇷 Iran',
    loading: 'Loading channels…',
    noChannels: 'No channels found.',
    noFav: 'You haven’t added any favorites yet — tap the star next to a channel.',
    favSaveFail: 'Couldn’t save the favorite.',
    reportHint: 'Support chat opened — send the channel name so we can check it.',
    loadFail: 'Failed to load channels — try again.',
    playing: 'Playing…',
    nowPlaying: 'Now playing: ',
    playFail: 'Couldn’t play — some channels need a VPN, others don’t. Try once with your VPN on; if it still doesn’t play, try another channel.',
    playFailShort: 'Couldn’t play — try once with your VPN on.',
    empty: 'Nothing found.',
    note: 'Only channels that play directly on your phone are shown. If a channel doesn’t play, tap “Report it” to open the support chat.',
    favLabel: 'Favorite',
    tryOther: 'Try another source',
    altNone: 'No other source found for this channel.',
    fsEnter: 'Fullscreen',
    fsExit: 'Exit fullscreen',
    qualityAuto: 'Auto',
    continueTitle: 'Continue watching',
    audioOnly: 'Audio only',
    pipLabel: 'Picture in picture',
    sleepLabel: 'Sleep timer',
    sleepOff: 'Off',
    sleepDone: 'Sleep timer finished — playback stopped.',
    shareLabel: 'Share',
    linkCopied: 'Channel link copied.',
    recLabel: 'Record',
    recStop: 'Stop recording',
    recRecording: 'Recording',
    recSaved: 'Recording saved.',
    recFail: 'Recording failed — this browser or channel does not support recording.',
    recNotSupported: 'Recording is not supported in this browser.',
    recNoChannel: 'Play a channel first, then tap Record.',
    recStoppedNewChannel: 'Recording stopped because the channel changed — the recorded part was downloaded.',
    recSegmentMode: 'Recording segments (TS)…',
    recSegOffset: 'Segment recording may be a few seconds ahead of what you see',
    subtitleLabel: 'Live captions',
    translateLabel: 'Live translate',
    subtitleNoChannel: 'Play a channel first, then tap Live captions.',
    subtitleUnsupported: 'Live captions are not supported in this browser.',
    subtitleNoAudio: 'This channel’s audio is not available for captions — try another channel.',
    subtitleIosUnsupported: 'Live captions are not supported on this iPhone — try Android or desktop.',
    subtitleLoadFail: 'Couldn’t download the caption model — check your connection and tap again.',
    subtitleFail: 'Live captions stopped — tap again to restart.',
    subtitleSettings: 'Caption settings',
    subLangLabel: 'Channel language',
    subLangAuto: 'Auto',
    subOutputLabel: 'Caption output',
    subOutputSame: 'Same as channel',
    subOutputEn: 'Translate to English',
    subSizeLabel: 'Caption size',
    subSizeSmall: 'Small',
    subSizeMedium: 'Medium',
    subSizeLarge: 'Large',
    vlcLabel: 'Play in VLC',
    proxyLabel: 'Play via proxy',
    nativeFail: 'Direct playback failed — try VLC or another source.',
    reportShort: 'Report',
    radioLabel: '📻 Radio',
    epgNow: 'Now',
    epgNext: 'Next',
    installIosTitle: 'Install on iPhone',
    installIosStep1: 'Tap the Share button (square with an arrow pointing up)',
    installIosStep2: 'Choose “Add to Home Screen”',
    installIosStep3: 'Tap Add — the Mahvareh Online icon appears on your home screen',
    installAndroidHint: 'To install, open the browser menu and choose “Install app”',
    installClose: 'Got it',
  },
  zh: {
    advBtn: '高级筛选',
    advTitle: '高级筛选',
    advCountry: '国家',
    advContent: '内容',
    advLang: '语言',
    advAny: '全部',
    advApply: '显示',
    advClear: '清除',
    advNeedOne: '请至少选择国家、内容或语言之一',
    brandTitle: '卫星在线',
    brandSub: '卫星电视频道直播，无需卫星锅',
    idleText: '选择一个频道开始观看',
    reportBtn: '无法播放？请报告',
    statusPick: '从下方列表中选择一个频道 👇',
    searchPh: '搜索频道…',
    favChip: '⭐ 收藏',
    searching: '正在搜索…',
    fasLabel: '🇮🇷 伊朗',
    loading: '正在加载频道…',
    noChannels: '未找到频道。',
    noFav: '你还没有收藏任何频道——点击频道旁的星标即可收藏。',
    favSaveFail: '无法保存收藏。',
    reportHint: '客服聊天已打开——请发送频道名称以便我们核查。',
    loadFail: '加载频道失败——请重试。',
    playing: '正在播放…',
    nowPlaying: '正在播放：',
    playFail: '无法播放——有些频道需要 VPN，有些不需要。请开启 VPN 再试一次，如果还是不行，请试试其他频道。',
    playFailShort: '无法播放——请开启 VPN 再试一次。',
    empty: '未找到内容。',
    note: '仅显示可在手机上直接播放的频道。如果某个频道无法播放，请点击“报告”打开客服聊天。',
    favLabel: '收藏',
    tryOther: '试试其他来源',
    altNone: '没有找到该频道的其他来源。',
    fsEnter: '全屏',
    fsExit: '退出全屏',
    qualityAuto: '自动',
    continueTitle: '继续观看',
    audioOnly: '仅音频',
    pipLabel: '画中画',
    sleepLabel: '睡眠定时',
    sleepOff: '关闭',
    sleepDone: '睡眠定时结束——已停止播放。',
    shareLabel: '分享',
    linkCopied: '频道链接已复制。',
    recLabel: '录制',
    recStop: '停止录制',
    recRecording: '正在录制',
    recSaved: '录制已保存。',
    recFail: '无法录制——此浏览器或频道不支持录制。',
    recNotSupported: '此浏览器不支持录制。',
    recNoChannel: '请先播放一个频道，再点击录制。',
    recStoppedNewChannel: '频道已切换，录制停止——已录制的部分已下载。',
    recSegmentMode: '正在分段录制 (TS)…',
    recSegOffset: '分段录制可能比您看到的画面快几秒',
    subtitleLabel: '实时字幕',
    translateLabel: '实时翻译',
    subtitleNoChannel: '请先播放一个频道，再点击实时字幕。',
    subtitleUnsupported: '此浏览器不支持实时字幕。',
    subtitleNoAudio: '此频道的音频无法用于字幕——请试试其他频道。',
    subtitleIosUnsupported: '此 iPhone 不支持实时字幕——请在 Android 或桌面端试试。',
    subtitleLoadFail: '字幕模型下载失败——请检查网络后重试。',
    subtitleFail: '实时字幕已停止——再次点击重新开始。',
    subtitleSettings: '字幕设置',
    subLangLabel: '频道语言',
    subLangAuto: '自动',
    subOutputLabel: '字幕输出',
    subOutputSame: '与频道相同',
    subOutputEn: '翻译成英语',
    subSizeLabel: '字幕大小',
    subSizeSmall: '小',
    subSizeMedium: '中',
    subSizeLarge: '大',
    vlcLabel: '用 VLC 播放',
    proxyLabel: '通过代理播放',
    nativeFail: '直接播放失败——可以试试 VLC 或其他来源。',
    reportShort: '报告',
    radioLabel: '📻 广播',
    epgNow: '正在播出',
    epgNext: '接下来',
    installIosTitle: '在 iPhone 上安装',
    installIosStep1: '点击分享按钮（带向上箭头的方框）',
    installIosStep2: '选择“添加到主屏幕”',
    installIosStep3: '点击“添加”——“Mahvareh Online”图标会出现在主屏幕上',
    installAndroidHint: '要安装，请打开浏览器菜单并选择“安装应用”',
    installClose: '知道了',
  },
  ar: {
    advBtn: 'تصفية متقدمة',
    advTitle: 'تصفية متقدمة',
    advCountry: 'الدولة',
    advContent: 'المحتوى',
    advLang: 'اللغة',
    advAny: 'الكل',
    advApply: 'عرض',
    advClear: 'مسح',
    advNeedOne: 'اختر دولة أو محتوى أو لغة على الأقل',
    brandTitle: 'البث الفضائي عبر الإنترنت',
    brandSub: 'قنوات فضائية مباشرة، بدون طبق',
    idleText: 'اختر قناة للمشاهدة',
    reportBtn: 'لا يعمل؟ أبلغ عنه',
    statusPick: 'اختر قناة من القائمة أدناه 👇',
    searchPh: 'ابحث عن قناة…',
    favChip: '⭐ المفضلة',
    searching: 'جارٍ البحث…',
    fasLabel: '🇮🇷 إيران',
    loading: 'جارٍ تحميل القنوات…',
    noChannels: 'لم يتم العثور على قنوات.',
    noFav: 'لم تضف أي قناة إلى المفضلة بعد — اضغط على النجمة بجانب أي قناة.',
    favSaveFail: 'تعذّر حفظ القناة في المفضلة.',
    reportHint: 'تم فتح محادثة الدعم — أرسل اسم القناة لنراجعها.',
    loadFail: 'تعذّر تحميل القنوات — حاول مجدداً.',
    playing: 'جارٍ التشغيل…',
    nowPlaying: 'يُعرض الآن: ',
    playFail: 'تعذّر التشغيل — بعض القنوات تحتاج VPN وبعضها لا. جرّب مرة مع تشغيل VPN، وإن لم يعمل جرّب قناة أخرى.',
    playFailShort: 'تعذّر التشغيل — جرّب مرة مع تشغيل VPN.',
    empty: 'لم يتم العثور على شيء.',
    note: 'تُعرض فقط القنوات التي تعمل مباشرة على هاتفك. إذا لم تعمل قناة، اضغط «أبلغ عنه» لفتح محادثة الدعم.',
    favLabel: 'مفضلة',
    tryOther: 'جرّب مصدرًا آخر',
    altNone: 'لم يتم العثور على مصدر آخر لهذه القناة.',
    fsEnter: 'ملء الشاشة',
    fsExit: 'الخروج من ملء الشاشة',
    qualityAuto: 'تلقائي',
    continueTitle: 'متابعة المشاهدة',
    audioOnly: 'الصوت فقط',
    pipLabel: 'صورة داخل صورة',
    sleepLabel: 'مؤقت النوم',
    sleepOff: 'إيقاف',
    sleepDone: 'انتهى مؤقت النوم — توقف التشغيل.',
    shareLabel: 'مشاركة',
    linkCopied: 'تم نسخ رابط القناة.',
    recLabel: 'تسجيل',
    recStop: 'إيقاف التسجيل',
    recRecording: 'جارٍ التسجيل',
    recSaved: 'تم حفظ التسجيل.',
    recFail: 'تعذّر التسجيل — هذا المتصفح أو هذه القناة لا يدعم التسجيل.',
    recNotSupported: 'التسجيل غير مدعوم في هذا المتصفح.',
    recNoChannel: 'شغّل قناة أولاً، ثم اضغط «تسجيل».',
    recStoppedNewChannel: 'توقف التسجيل لأن القناة تغيّرت — تم تنزيل الجزء المسجّل.',
    recSegmentMode: 'جارٍ تسجيل المقاطع (TS)…',
    recSegOffset: 'قد يكون تسجيل المقاطع متقدماً بضع ثوانٍ عما تشاهده',
    subtitleLabel: 'ترجمة مباشرة',
    translateLabel: 'ترجمة فورية',
    subtitleNoChannel: 'شغّل قناة أولاً، ثم اضغط «ترجمة مباشرة».',
    subtitleUnsupported: 'الترجمة المباشرة غير مدعومة في هذا المتصفح.',
    subtitleNoAudio: 'صوت هذه القناة غير متاح للترجمة — جرّب قناة أخرى.',
    subtitleIosUnsupported: 'الترجمة المباشرة غير مدعومة على هذا الآيفون — جرّب أندرويد أو سطح المكتب.',
    subtitleLoadFail: 'تعذّر تنزيل نموذج الترجمة — تحقق من الاتصال واضغط مجدداً.',
    subtitleFail: 'توقفت الترجمة المباشرة — اضغط مجدداً لإعادة البدء.',
    subtitleSettings: 'إعدادات الترجمة',
    subLangLabel: 'لغة القناة',
    subLangAuto: 'تلقائي',
    subOutputLabel: 'إخراج الترجمة',
    subOutputSame: 'نفس لغة القناة',
    subOutputEn: 'ترجمة إلى الإنجليزية',
    subSizeLabel: 'حجم الترجمة',
    subSizeSmall: 'صغير',
    subSizeMedium: 'متوسط',
    subSizeLarge: 'كبير',
    vlcLabel: 'تشغيل في VLC',
    proxyLabel: 'التشغيل عبر البروكسي',
    nativeFail: 'فشل التشغيل المباشر — جرّب VLC أو مصدرًا آخر.',
    reportShort: 'إبلاغ',
    radioLabel: '📻 راديو',
    epgNow: 'الآن',
    epgNext: 'التالي',
    installIosTitle: 'التثبيت على آيفون',
    installIosStep1: 'اضغط على زر المشاركة (مربع بسهم لأعلى)',
    installIosStep2: 'اختر «إضافة إلى الشاشة الرئيسية»',
    installIosStep3: 'اضغط «إضافة» — ستظهر أيقونة «Mahvareh Online» على شاشتك الرئيسية',
    installAndroidHint: 'للتثبيت، افتح قائمة المتصفح واختر «تثبيت التطبيق»',
    installClose: 'حسنًا',
  },
  ru: {
    advBtn: 'Расширенный фильтр',
    advTitle: 'Расширенный фильтр',
    advCountry: 'Страна',
    advContent: 'Контент',
    advLang: 'Язык',
    advAny: 'Все',
    advApply: 'Показать',
    advClear: 'Сбросить',
    advNeedOne: 'Выберите хотя бы страну, контент или язык',
    brandTitle: 'Спутник онлайн',
    brandSub: 'Спутниковые каналы в прямом эфире, без антенны',
    idleText: 'Выберите канал для просмотра',
    reportBtn: 'Не работает? Сообщить',
    statusPick: 'Выберите канал из списка ниже 👇',
    searchPh: 'Поиск каналов…',
    favChip: '⭐ Избранное',
    searching: 'Поиск…',
    fasLabel: '🇮🇷 Иран',
    loading: 'Загрузка каналов…',
    noChannels: 'Каналы не найдены.',
    noFav: 'У вас пока нет избранного — нажмите на звезду рядом с каналом.',
    favSaveFail: 'Не удалось сохранить в избранное.',
    reportHint: 'Чат поддержки открыт — пришлите название канала, мы проверим.',
    loadFail: 'Не удалось загрузить каналы — попробуйте ещё раз.',
    playing: 'Воспроизведение…',
    nowPlaying: 'Сейчас играет: ',
    playFail: 'Не удалось воспроизвести — некоторым каналам нужен VPN, а некоторым нет. Попробуйте один раз с включённым VPN, а если не получится — другой канал.',
    playFailShort: 'Не удалось воспроизвести — попробуйте один раз с включённым VPN.',
    empty: 'Ничего не найдено.',
    note: 'Показаны только каналы, которые играют прямо на телефоне. Если канал не работает, нажмите «Сообщить», чтобы открыть чат поддержки.',
    favLabel: 'В избранное',
    tryOther: 'Другой источник',
    altNone: 'Других источников для этого канала нет.',
    fsEnter: 'На весь экран',
    fsExit: 'Выйти из полноэкранного режима',
    qualityAuto: 'Авто',
    continueTitle: 'Продолжить просмотр',
    audioOnly: 'Только звук',
    pipLabel: 'Картинка в картинке',
    sleepLabel: 'Таймер сна',
    sleepOff: 'Выкл',
    sleepDone: 'Таймер сна завершён — воспроизведение остановлено.',
    shareLabel: 'Поделиться',
    linkCopied: 'Ссылка на канал скопирована.',
    recLabel: 'Запись',
    recStop: 'Остановить запись',
    recRecording: 'Идёт запись',
    recSaved: 'Запись сохранена.',
    recFail: 'Запись не удалась — этот браузер или канал не поддерживает запись.',
    recNotSupported: 'Запись не поддерживается в этом браузере.',
    recNoChannel: 'Сначала запустите канал, затем нажмите «Запись».',
    recStoppedNewChannel: 'Запись остановлена: канал сменился — записанная часть скачана.',
    recSegmentMode: 'Запись сегментов (TS)…',
    recSegOffset: 'Запись сегментов может на несколько секунд опережать то, что вы видите',
    subtitleLabel: 'Живые субтитры',
    translateLabel: 'Живой перевод',
    subtitleNoChannel: 'Сначала запустите канал, затем нажмите «Живые субтитры».',
    subtitleUnsupported: 'Живые субтитры не поддерживаются в этом браузере.',
    subtitleNoAudio: 'Звук этого канала недоступен для субтитров — попробуйте другой канал.',
    subtitleIosUnsupported: 'Живые субтитры не поддерживаются на этом iPhone — попробуйте Android или компьютер.',
    subtitleLoadFail: 'Не удалось загрузить модель субтитров — проверьте соединение и нажмите ещё раз.',
    subtitleFail: 'Живые субтитры остановлены — нажмите ещё раз, чтобы начать заново.',
    subtitleSettings: 'Настройки субтитров',
    subLangLabel: 'Язык канала',
    subLangAuto: 'Авто',
    subOutputLabel: 'Вывод субтитров',
    subOutputSame: 'Как на канале',
    subOutputEn: 'Перевод на английский',
    subSizeLabel: 'Размер субтитров',
    subSizeSmall: 'Мелкий',
    subSizeMedium: 'Средний',
    subSizeLarge: 'Крупный',
    vlcLabel: 'Открыть в VLC',
    proxyLabel: 'Воспроизвести через прокси',
    nativeFail: 'Прямое воспроизведение не удалось — попробуйте VLC или другой источник.',
    reportShort: 'Сообщить',
    radioLabel: '📻 Радио',
    epgNow: 'Сейчас',
    epgNext: 'Далее',
    installIosTitle: 'Установка на iPhone',
    installIosStep1: 'Нажмите кнопку «Поделиться» (квадрат со стрелкой вверх)',
    installIosStep2: 'Выберите «На экран „Домой“»',
    installIosStep3: 'Нажмите «Добавить» — значок «Mahvareh Online» появится на главном экране',
    installAndroidHint: 'Чтобы установить, откройте меню браузера и выберите «Установить приложение»',
    installClose: 'Понятно',
  },
};

const RTL_LANGS = new Set(['fa', 'ar']);
const NUM_LOCALES = { fa: 'fa-IR', en: 'en-US', zh: 'zh-CN', ar: 'ar', ru: 'ru-RU' };
const LANG_KEY = 'msat_lang';
const FAV_LS_KEY = 'msat_favs_v1';
// CloudStorage keys (Mini App only): the favorites JSON is chunked
// because a CloudStorage value holds ~4 KB; 3,000 chars per chunk.
const FAV_CS_KEY = 'msat_favs_v1';
const CS_CHUNK = 3000;
const CS_TIMEOUT_MS = 3000;

let lang = 'fa';

function S(key) {
  return (I18N[lang] && I18N[lang][key]) || I18N.fa[key] || '';
}

function num(n) {
  return Number(n || 0).toLocaleString(NUM_LOCALES[lang] || 'fa-IR');
}

function countText(n) {
  const s = num(n);
  if (lang === 'en') return n === 1 ? '1 channel' : s + ' channels';
  if (lang === 'zh') return s + ' 个频道';
  if (lang === 'ar') {
    if (n === 1) return 'قناة واحدة';
    if (n === 2) return 'قناتان';
    if (n >= 3 && n <= 10) return s + ' قنوات';
    return s + ' قناة';
  }
  if (lang === 'ru') {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return s + ' канал';
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return s + ' канала';
    return s + ' каналов';
  }
  return s + ' شبکه';
}

const video = document.getElementById('video');
const listEl = document.getElementById('list');
const chipsEl = document.getElementById('chips');
const searchEl = document.getElementById('search');
const statusEl = document.getElementById('status');
const countEl = document.getElementById('count');
const emptyEl = document.getElementById('empty');
const nowPlayingEl = document.getElementById('nowPlaying');
const npNameEl = document.getElementById('npName');
const npGroupEl = document.getElementById('npGroup');
const favBtn = document.getElementById('favBtn');
const qualityBtn = document.getElementById('qualityBtn');
const reportBtn = document.getElementById('reportBtn');
const idleOverlay = document.getElementById('idleOverlay');
const videoWrap = document.querySelector('.video-wrap');
const fsBtn = document.getElementById('fsBtn');
const audioBtn = document.getElementById('audioBtn');
const pipBtn = document.getElementById('pipBtn');
const sleepBtn = document.getElementById('sleepBtn');
const shareBtn = document.getElementById('shareBtn');
const recBtn = document.getElementById('recBtn');
const subtitleBtn = document.getElementById('subtitleBtn');
const translateBtn = document.getElementById('translateBtn');
const subSettingsBtn = document.getElementById('subSettingsBtn');
const subSettingsPanel = document.getElementById('subSettings');
const subLangSelect = document.getElementById('subLangSelect');
const subOutputSelect = document.getElementById('subOutputSelect');
const vlcBtn = document.getElementById('vlcBtn');
const embedFrame = document.getElementById('embedFrame');
const subtitleOverlay = document.getElementById('subtitleOverlay');
const subtitleTextEl = document.getElementById('subtitleText');
const subtitleProgressEl = document.getElementById('subtitleProgress');
const subtitleProgressBar = document.getElementById('subtitleProgressBar');
const audioOverlay = document.getElementById('audioOverlay');
const audioLogo = document.getElementById('audioLogo');
const audioName = document.getElementById('audioName');
const continueSection = document.getElementById('continueSection');
const continueTitleEl = document.getElementById('continueTitle');
const continueRow = document.getElementById('continueRow');
const npEpgEl = document.getElementById('npEpg');

// Player tool buttons are icon-only (2026-12-14): no visible text
// labels. Names live in aria-label/title; functional values ride
// as tiny .btn-badge pills (sleep countdown, subtitle download %).
// Only the record button keeps a .btn-label, for its live timer
// while recording (empty — and hidden — when idle).
function setBtnLabel(btn, text) {
  if (!btn) return;
  const label = btn.querySelector('.btn-label');
  if (label) label.textContent = text;
}
function setBtnBadge(btn, text) {
  if (!btn) return;
  const badge = btn.querySelector('.btn-badge');
  if (!badge) return;
  badge.textContent = text || '';
  badge.hidden = !text;
}
function setBtnName(btn, text) {
  if (!btn) return;
  btn.setAttribute('aria-label', text);
  btn.setAttribute('title', text);
}

// Fullscreen: the native fullscreen button is dead inside Telegram's
// Android WebView (the WebView never implements the fullscreen API, so
// Chromium greys the button out). This custom button tries real
// fullscreen first (desktop Chrome, iOS webkitEnterFullscreen) and
// falls back to a CSS "pseudo-fullscreen" that fills the viewport,
// plus WebApp.requestFullscreen() to hide Telegram's own chrome, and
// the Telegram Back button to exit (Android system back fires it).
let pseudoFs = false;

function syncFsBtn() {
  const active = pseudoFs || !!document.fullscreenElement;
  fsBtn.classList.toggle('is-fullscreen', active);
  fsBtn.setAttribute('aria-label', active ? S('fsExit') : S('fsEnter'));
}

async function enterRealFullscreen() {
  try {
    if (video.requestFullscreen) {
      const p = video.requestFullscreen();
      if (p && p.catch) await p;
      return !!document.fullscreenElement;
    }
  } catch (e) { /* no fullscreen support in this WebView */ }
  try {
    if (video.webkitEnterFullscreen) { video.webkitEnterFullscreen(); return true; }
  } catch (e) { /* iOS only */ }
  return false;
}

function enterPseudoFullscreen() {
  pseudoFs = true;
  videoWrap.classList.add('fs-fallback');
  try { if (tg && tg.requestFullscreen) tg.requestFullscreen(); } catch (e) { /* optional */ }
  try { if (tg && tg.BackButton) tg.BackButton.show(); } catch (e) { /* optional */ }
  syncFsBtn();
}

function exitPseudoFullscreen() {
  pseudoFs = false;
  videoWrap.classList.remove('fs-fallback');
  try { if (tg && tg.exitFullscreen) tg.exitFullscreen(); } catch (e) { /* optional */ }
  try { if (tg && tg.BackButton) tg.BackButton.hide(); } catch (e) { /* optional */ }
  syncFsBtn();
}

async function toggleFullscreen() {
  if (pseudoFs) { exitPseudoFullscreen(); return; }
  if (document.fullscreenElement) {
    try { await document.exitFullscreen(); } catch (e) { /* already out */ }
    return;
  }
  if (!(await enterRealFullscreen())) enterPseudoFullscreen();
  syncFsBtn();
}

fsBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleFullscreen(); });
document.addEventListener('fullscreenchange', syncFsBtn);
try { if (tg && tg.onEvent) tg.onEvent('backButtonClicked', () => { if (pseudoFs) exitPseudoFullscreen(); }); } catch (e) { /* optional */ }
syncFsBtn();
const langSelect = document.getElementById('langSelect');
const failActionsEl = document.getElementById('failActions');
const altBtn = document.getElementById('altBtn');
const vlcFailBtn = document.getElementById('vlcFailBtn');
const proxyFailBtn = document.getElementById('proxyFailBtn');
const reportFailBtn = document.getElementById('reportFailBtn');

// Native-HLS capability decides the no-CORS filter (same rule as the
// TV app): a browser whose own media stack plays HLS (iOS Safari,
// Android Chrome/WebView, recent desktop Chrome, desktop Safari)
// can attempt no-CORS streams directly — the native player is not
// bound by CORS, only JavaScript reads are. A browser without it
// (Firefox, older desktop Chrome) can only use hls.js, which can
// never read a no-CORS stream, so those rows stay hidden there
// instead of erroring on every tap. Capability, not UA sniffing:
// canPlayType is the browser's own answer.
const NATIVE_HLS_CAPABLE = (() => {
  try { return !!video.canPlayType('application/vnd.apple.mpegurl'); } catch (e) { return false; }
})();

let hls = null;
let currentFeed = 'fas';
let channels = [];
// Pagination (client-side now): the feed's full row list lives in
// memory; the list renders PAGE_SIZE at a time, more on scroll.
const PAGE_SIZE = 100;
let renderedCount = 0;
let feedTotal = 0;
let hasMore = false;
// URLs already tried (and failed) for the current channel, so «منبع
// دیگه» never replays the same dead stream twice.
let triedUrls = new Set();
// Favorites: Map id -> channel snapshot (name/logo/group/url), so the
// favorites chip renders even when its feed was never loaded.
let favorites = new Map();
let currentChannel = null;
let query = '';
let allResults = [];
let searchTimer = null;
let searchSeq = 0;
// List phases ('loading' | 'ready' | 'error'), tracked separately
// for the feed and for search so renderList can tell "still
// fetching" (skeleton loader) apart from "loaded but empty"
// («چیزی پیدا نشد») and from a load error (status line only).
// feedPhase starts 'loading': the first render happens before
// loadFeed() runs, and it must show the loader, not the empty
// text (Reza's screenshot, 2026-12-12).
let feedPhase = 'loading';
let searchPhase = 'ready';

// --- Feed cache: feedKey -> { rows, fetchedAt } (in-memory, 12h TTL) ---
const feedCache = new Map();
// Hidden list: Set of 'feed|url' from hidden.json (currently empty —
// the 151 old hidden flags live only in the tgcloud DB; see README).
let hiddenSet = new Set();
let hiddenLoaded = false;

async function loadHidden() {
  try {
    const res = await fetch('hidden.json', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    const list = Array.isArray(data) ? data : (data.hidden || []);
    hiddenSet = new Set(list.map((h) => (h.feed || '') + '|' + (h.url || '')));
  } catch (e) { hiddenSet = new Set(); }
  hiddenLoaded = true;
}

// Rows the user may actually see: https only (an http stream cannot
// play inside the https page — mixed content), hidden rows removed,
// and — only where the browser has no native HLS — the no-CORS hosts
// removed (hls.js can never read them; a native-HLS browser attempts
// them directly and falls back to the VLC panel on failure, so
// Android now shows them like iOS always did). Favorites are NOT
// filtered here — the server didn't filter them either, and the user
// chose them explicitly.
function visibleRows(rows) {
  return rows.filter((c) => {
    if (c.tier !== 'https') return false;
    if (hiddenSet.has(c.feed + '|' + c.url)) return false;
    if (!NATIVE_HLS_CAPABLE && isNoCorsUrl(c.url)) return false;
    return true;
  });
}

async function fetchFeedRows(feedKey) {
  const def = FEEDS[feedKey];
  if (!def) return [];
  const sources = def.sources || [{ key: feedKey, url: def.url }];
  const texts = {};
  // Sources are fetched in parallel; one failing source must not kill
  // the feed (fas has two sources — persiana alone still yields rows).
  // Each fetch has a 12s timeout: a plain fetch() never times out, and
  // on a stalled VPN connection it can hang forever, which used to
  // leave «منبع دیگه» stuck on «در حال جستجو» (the full search awaits
  // every feed). A timed-out source just contributes nothing.
  await Promise.all(sources.map(async (src) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const res = await fetch(src.url, { signal: ctrl.signal });
      if (!res.ok) throw new Error('playlist fetch failed: ' + res.status);
      texts[src.key] = await res.text();
    } catch (e) {
      console.warn('feed source failed', feedKey, src.key, e);
    } finally {
      clearTimeout(timer);
    }
  }));
  if (Object.keys(texts).length === 0) throw new Error('playlist fetch failed');
  return buildFeedRows(feedKey, texts);
}

// True when getFeedRows would answer from cache without a network
// fetch — loadFeed uses it to skip the skeleton on cached feeds.
function isFeedFresh(feedKey) {
  const cached = feedCache.get(feedKey);
  return !!cached && Date.now() - cached.fetchedAt < REFRESH_AFTER_S * 1000;
}

async function getFeedRows(feedKey, { force = false } = {}) {
  const now = Date.now();
  const cached = feedCache.get(feedKey);
  if (cached && !force && now - cached.fetchedAt < REFRESH_AFTER_S * 1000) return cached.rows;
  try {
    const rows = await fetchFeedRows(feedKey);
    feedCache.set(feedKey, { rows, fetchedAt: now });
    return rows;
  } catch (e) {
    // A failed refresh still serves the stale cache, if any.
    if (cached) return cached.rows;
    throw e;
  }
}

// --- Favorites store: localStorage (web) or Telegram CloudStorage ---
// CloudStorage is the Telegram WebView's per-user key-value store —
// client-side SDK only, no bot token, syncs across the user's
// devices. Values hold ~4 KB, so the favorites JSON is chunked.
// Any CloudStorage error/timeout falls back to localStorage for the
// rest of the session (flag below). NOTE: the CloudStorage path could
// not be verified from this VM (no Telegram WebView here) — the
// fallback is automatic, but Reza's phone test is the real proof.
const hasCloudStorage = IN_TELEGRAM && tg && tg.CloudStorage
  && typeof tg.CloudStorage.getItem === 'function'
  && typeof tg.CloudStorage.setItem === 'function';
let favBackend = hasCloudStorage ? 'cloud' : 'local';

function csCall(method, key, value) {
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; reject(new Error('cloudstorage timeout')); } }, CS_TIMEOUT_MS);
    try {
      const cb = (err, res) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (err) reject(new Error(String(err)));
        else resolve(res);
      };
      if (method === 'get') tg.CloudStorage.getItem(key, cb);
      else if (method === 'set') tg.CloudStorage.setItem(key, value, cb);
      else if (method === 'remove') tg.CloudStorage.removeItem(key, cb);
    } catch (e) {
      if (!done) { done = true; clearTimeout(timer); reject(e); }
    }
  });
}

function favsToJson() {
  return JSON.stringify([...favorites.values()]);
}

function favsFromJson(text) {
  try {
    const arr = JSON.parse(text || '[]');
    if (!Array.isArray(arr)) return new Map();
    return new Map(arr.filter((c) => c && c.id && c.url).map((c) => [c.id, c]));
  } catch (e) { return new Map(); }
}

async function loadFavsCloud() {
  const countRaw = await csCall('get', FAV_CS_KEY);
  const count = parseInt(countRaw || '0', 10);
  if (!count || count < 0) return new Map();
  const parts = [];
  for (let i = 0; i < count; i++) {
    parts.push(await csCall('get', FAV_CS_KEY + ':' + i));
  }
  return favsFromJson(parts.join(''));
}

async function saveFavsCloud() {
  const json = favsToJson();
  const chunks = [];
  for (let i = 0; i < json.length; i += CS_CHUNK) chunks.push(json.slice(i, i + CS_CHUNK));
  const prevRaw = await csCall('get', FAV_CS_KEY).catch(() => '0');
  const prev = parseInt(prevRaw || '0', 10) || 0;
  await csCall('set', FAV_CS_KEY, String(chunks.length));
  for (let i = 0; i < chunks.length; i++) {
    await csCall('set', FAV_CS_KEY + ':' + i, chunks[i]);
  }
  for (let i = chunks.length; i < prev; i++) {
    await csCall('remove', FAV_CS_KEY + ':' + i).catch(() => {});
  }
}

function loadFavsLocal() {
  try {
    return favsFromJson(localStorage.getItem(FAV_LS_KEY) || '[]');
  } catch (e) { return new Map(); }
}

function saveFavsLocal() {
  try { localStorage.setItem(FAV_LS_KEY, favsToJson()); } catch (e) { /* storage unavailable */ }
}

async function loadFavorites() {
  if (favBackend === 'cloud') {
    try {
      favorites = await loadFavsCloud();
      // One-time adoption: favorites made in the web version move
      // into CloudStorage the first time the Mini App opens.
      if (favorites.size === 0) {
        const local = loadFavsLocal();
        if (local.size > 0) {
          favorites = local;
          await saveFavsCloud().catch(() => {});
        }
      }
      return;
    } catch (e) {
      console.warn('CloudStorage failed, falling back to localStorage', e);
      favBackend = 'local';
    }
  }
  favorites = loadFavsLocal();
}

async function saveFavorites() {
  try {
    if (favBackend === 'cloud') await saveFavsCloud();
    else saveFavsLocal();
  } catch (e) {
    if (favBackend === 'cloud') {
      console.warn('CloudStorage save failed, falling back to localStorage', e);
      favBackend = 'local';
      saveFavsLocal();
    } else {
      setStatus(S('favSaveFail'), true);
    }
  }
}

function setStatus(text, isError) {
  statusEl.textContent = text;
  statusEl.classList.toggle('error', !!isError);
}

function applyLang(l) {
  if (!I18N[l]) l = 'fa';
  lang = l;
  document.documentElement.lang = l;
  document.documentElement.dir = RTL_LANGS.has(l) ? 'rtl' : 'ltr';
  document.title = S('brandTitle');
  document.getElementById('brandTitle').textContent = S('brandTitle');
  document.getElementById('brandSub').textContent = S('brandSub');
  document.getElementById('idleText').textContent = S('idleText');
  reportBtn.textContent = S('reportBtn');
  altBtn.textContent = S('tryOther');
  if (vlcBtn) setBtnName(vlcBtn, S('vlcLabel'));
  if (vlcFailBtn) { vlcFailBtn.textContent = '▶ ' + S('vlcLabel'); vlcFailBtn.setAttribute('aria-label', S('vlcLabel')); }
  if (proxyFailBtn) { proxyFailBtn.textContent = '▶ ' + S('proxyLabel'); proxyFailBtn.setAttribute('aria-label', S('proxyLabel')); }
  if (reportFailBtn) reportFailBtn.textContent = S('reportShort');
  if (audioBtn) setBtnName(audioBtn, S('audioOnly'));
  if (pipBtn) setBtnName(pipBtn, S('pipLabel'));
  if (favBtn) setBtnName(favBtn, S('favLabel'));
  if (shareBtn) setBtnName(shareBtn, S('shareLabel'));
  if (recBtn) updateRecBtn();
  updateSubtitleBtn();
  renderSubtitleSettings();
  retranslateForLang();
  if (continueTitleEl) continueTitleEl.textContent = S('continueTitle');
  updateSleepBtn();
  searchEl.placeholder = S('searchPh');
  searchEl.setAttribute('aria-label', S('searchPh'));
  emptyEl.textContent = S('empty');
  document.getElementById('noteText').textContent = S('note');
  if (langSelect) langSelect.value = l;
  if (!currentChannel) setStatus(S('statusPick'));
  try { localStorage.setItem(LANG_KEY, l); } catch (e) { /* storage unavailable */ }
  renderChips();
  renderList();
}

function feedList() {
  return fetchableFeeds().map((key) => ({
    key,
    label: key === 'fas' ? S('fasLabel') : (key === 'radio' ? S('radioLabel') : FEEDS[key].label),
  }));
}

// --- Category order + advanced filter (fork, 2026-12-15, Amir) ---
// Chips: Favorites, Iran, Movies, Entertainment, News, then the rest
// in catalog order. The advanced filter combines country + content +
// language: each chosen axis is one iptv-org playlist, and the result
// is the intersection of their stream URLs (e.g. US + news + English).
const CHIP_PRIORITY = ['fas', 'movies', 'entertainment', 'news'];
const IPTV = 'https://iptv-org.github.io/iptv/';
const ADV_CONTENT = [
  ['news', 'خبری', 'News'], ['movies', 'فیلم', 'Movies'], ['entertainment', 'سرگرمی', 'Entertainment'],
  ['series', 'سریال', 'Series'], ['sports', 'ورزشی', 'Sports'], ['music', 'موسیقی', 'Music'],
  ['kids', 'کودک', 'Kids'], ['documentary', 'مستند', 'Documentary'], ['comedy', 'کمدی', 'Comedy'],
  ['general', 'عمومی', 'General'], ['culture', 'فرهنگی', 'Culture'], ['education', 'آموزشی', 'Education'],
  ['religious', 'مذهبی', 'Religious'], ['business', 'اقتصادی', 'Business'], ['cooking', 'آشپزی', 'Cooking'],
  ['travel', 'سفر', 'Travel'], ['science', 'علمی', 'Science'], ['lifestyle', 'سبک زندگی', 'Lifestyle'],
];
const ADV_LANGS = [
  ['fas', 'فارسی', 'Persian'], ['eng', 'انگلیسی', 'English'], ['ara', 'عربی', 'Arabic'],
  ['tur', 'ترکی', 'Turkish'], ['fra', 'فرانسوی', 'French'], ['deu', 'آلمانی', 'German'],
  ['spa', 'اسپانیایی', 'Spanish'], ['rus', 'روسی', 'Russian'], ['zho', 'چینی', 'Chinese'],
  ['hin', 'هندی', 'Hindi'], ['urd', 'اردو', 'Urdu'], ['pus', 'پشتو', 'Pashto'],
  ['kur', 'کردی', 'Kurdish'], ['aze', 'آذری', 'Azerbaijani'], ['ita', 'ایتالیایی', 'Italian'],
  ['por', 'پرتغالی', 'Portuguese'], ['jpn', 'ژاپنی', 'Japanese'], ['kor', 'کره‌ای', 'Korean'],
];
let advSel = { country: '', content: '', language: '' };

function orderedFeedList() {
  const list = feedList();
  const head = [];
  CHIP_PRIORITY.forEach((k) => { const f = list.find((x) => x.key === k); if (f) head.push(f); });
  return head.concat(list.filter((x) => !CHIP_PRIORITY.includes(x.key)));
}

function advCountryOptions() {
  // Country feeds = every catalog feed backed by an iptv-org country
  // playlist, plus Iran (its own feed is multi-source, so the filter
  // uses iptv-org's countries/ir.m3u).
  const out = [['ir', S('fasLabel')]];
  Object.keys(FEEDS).forEach((k) => {
    const d = FEEDS[k];
    const m = d && d.url && d.url.match(/\/countries\/([a-z]+)\.m3u$/);
    if (m) out.push([m[1], d.label]);
  });
  return out;
}

function advLabel() {
  const parts = [];
  if (advSel.country) { const c = advCountryOptions().find((x) => x[0] === advSel.country); if (c) parts.push(c[1]); }
  if (advSel.content) { const c = ADV_CONTENT.find((x) => x[0] === advSel.content); if (c) parts.push(lang === 'fa' ? c[1] : c[2]); }
  if (advSel.language) { const c = ADV_LANGS.find((x) => x[0] === advSel.language); if (c) parts.push(lang === 'fa' ? c[1] : c[2]); }
  return parts.join(' · ');
}

async function fetchAdvRows() {
  const urls = [];
  if (advSel.country) urls.push(IPTV + 'countries/' + advSel.country + '.m3u');
  if (advSel.content) urls.push(IPTV + 'categories/' + advSel.content + '.m3u');
  if (advSel.language) urls.push(IPTV + 'languages/' + advSel.language + '.m3u');
  const lists = await Promise.all(urls.map(async (u) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const res = await fetch(u, { signal: ctrl.signal });
      if (!res.ok) throw new Error('playlist fetch failed: ' + res.status);
      return filterSourceRows(parseM3u(await res.text()), 'adv', 'adv');
    } finally { clearTimeout(timer); }
  }));
  if (!lists.length) return [];
  const sets = lists.slice(1).map((l) => new Set(l.map((r) => r.url)));
  const seen = new Set();
  const rows = lists[0].filter((r) => {
    if (seen.has(r.url) || !sets.every((s) => s.has(r.url))) return false;
    seen.add(r.url);
    return true;
  });
  rows.sort((a, b) => a.name.localeCompare(b.name, lang));
  return rows;
}

function fillAdvSelect(sel, opts, value) {
  sel.innerHTML = '';
  const any = document.createElement('option');
  any.value = ''; any.textContent = S('advAny');
  sel.appendChild(any);
  opts.forEach(([v, fa, en]) => {
    const o = document.createElement('option');
    o.value = v; o.textContent = en === undefined ? fa : (lang === 'fa' ? fa : en);
    sel.appendChild(o);
  });
  sel.value = value || '';
}

function openAdvPanel() {
  const panel = document.getElementById('advPanel');
  if (!panel) return;
  if (!panel.hidden) { panel.hidden = true; return; }
  document.getElementById('advTitle').textContent = S('advTitle');
  document.getElementById('advCountryLbl').textContent = S('advCountry');
  document.getElementById('advContentLbl').textContent = S('advContent');
  document.getElementById('advLangLbl').textContent = S('advLang');
  document.getElementById('advApply').textContent = S('advApply');
  document.getElementById('advClear').textContent = S('advClear');
  fillAdvSelect(document.getElementById('advCountry'), advCountryOptions(), advSel.country);
  fillAdvSelect(document.getElementById('advContent'), ADV_CONTENT, advSel.content);
  fillAdvSelect(document.getElementById('advLang'), ADV_LANGS, advSel.language);
  panel.hidden = false;
}

function applyAdvFilter() {
  const sel = {
    country: document.getElementById('advCountry').value,
    content: document.getElementById('advContent').value,
    language: document.getElementById('advLang').value,
  };
  if (!sel.country && !sel.content && !sel.language) { setStatus(S('advNeedOne'), true); return; }
  advSel = sel;
  document.getElementById('advPanel').hidden = true;
  currentFeed = 'adv';
  searchEl.value = '';
  query = '';
  clearTimeout(searchTimer);
  searchSeq++;
  allResults = [];
  renderChips();
  loadFeed();
}

function clearAdvFilter() {
  advSel = { country: '', content: '', language: '' };
  ['advCountry', 'advContent', 'advLang'].forEach((id) => { const el = document.getElementById(id); if (el) el.value = ''; });
  document.getElementById('advPanel').hidden = true;
  if (currentFeed === 'adv') { currentFeed = 'fas'; renderChips(); loadFeed(); }
}

(() => {
  const a = document.getElementById('advApply');
  const c = document.getElementById('advClear');
  if (a) a.addEventListener('click', applyAdvFilter);
  if (c) c.addEventListener('click', clearAdvFilter);
})();

function renderChips() {
  chipsEl.innerHTML = '';
  // Advanced filter button first, then Favorites, Iran, Movies,
  // Entertainment, News and the rest (orderedFeedList).
  const adv = document.createElement('button');
  adv.type = 'button';
  adv.className = 'chip adv-chip' + (currentFeed === 'adv' ? ' active' : '');
  adv.setAttribute('aria-label', S('advBtn'));
  adv.title = S('advBtn');
  adv.innerHTML = '<svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg>';
  const advText = document.createElement('span');
  advText.textContent = currentFeed === 'adv' && advLabel() ? advLabel() : S('advBtn');
  adv.appendChild(advText);
  adv.addEventListener('click', openAdvPanel);
  chipsEl.appendChild(adv);
  const all = [{ key: 'fav', label: S('favChip') }].concat(orderedFeedList());
  all.forEach((f) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (currentFeed === f.key ? ' active' : '');
    b.textContent = f.label;
    b.addEventListener('click', () => {
      const ap = document.getElementById('advPanel');
      if (ap) ap.hidden = true;
      currentFeed = f.key;
      searchEl.value = '';
      query = '';
      clearTimeout(searchTimer);
      searchSeq++;
      allResults = [];
      renderChips();
      loadFeed();
    });
    chipsEl.appendChild(b);
  });
}

function filtered() {
  // Any search query (2+ chars) searches ALL feeds (client-side);
  // with no query, the current feed's own list is shown.
  if (query.trim().length >= 2) return allResults;
  return channels;
}

function playIcon() {
  const s = document.createElement('span');
  s.className = 'item-play';
  s.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  return s;
}

// Quality badge (1080p / 720p / SD …) beside the channel name.
// Probed fas heights come from quality.json (merged in data.js via
// setQualityMap); other feeds use the quality marker in the name.
// Unknown quality -> null (no badge, never a guess).
function qualityBadge(c) {
  const q = channelQuality(c);
  if (!q) return null;
  const b = document.createElement('span');
  b.className = 'quality-badge' + (q.height >= 720 ? ' hd' : '');
  b.textContent = q.label;
  b.setAttribute('aria-label', q.label);
  return b;
}

async function loadQualityMap() {
  try {
    const res = await fetch('quality.json');
    if (!res.ok) return;
    setQualityMap(await res.json());
  } catch (e) { /* badges fall back to name markers only */ }
}

function appendRows(rows) {
  rows.forEach((c) => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'item' + (currentChannel && currentChannel.id === c.id ? ' playing' : '');
    // Logo missing or broken -> red play tile (no app-logo fallback).
    const logoEl = c.logo ? document.createElement('img') : playIcon();
    if (c.logo) {
      logoEl.className = 'item-logo';
      logoEl.alt = '';
      logoEl.loading = 'lazy';
      logoEl.src = c.logo;
      logoEl.onerror = () => { logoEl.replaceWith(playIcon()); };
    }
    const body = document.createElement('div');
    body.className = 'item-body';
    const nameRow = document.createElement('div');
    nameRow.className = 'item-name-row';
    const name = document.createElement('div');
    name.className = 'item-name';
    name.textContent = displayChannelName(c);
    nameRow.appendChild(name);
    const badge = qualityBadge(c);
    if (badge) nameRow.appendChild(badge);
    const group = document.createElement('div');
    group.className = 'item-group';
    group.textContent = c.group || '';
    body.appendChild(nameRow);
    body.appendChild(group);
    const epg = document.createElement('div');
    epg.className = 'item-epg';
    epg.hidden = true;
    if (c.tvgId) epg.dataset.tvgid = c.tvgId;
    epg.dataset.name = c.name;
    body.appendChild(epg);
    const star = document.createElement('button');
    star.type = 'button';
    star.className = 'item-star' + (favorites.has(c.id) ? '' : ' off');
    star.textContent = favorites.has(c.id) ? '★' : '☆';
    star.setAttribute('aria-label', S('favLabel'));
    star.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFav(c);
    });
    btn.appendChild(logoEl);
    btn.appendChild(body);
    btn.appendChild(star);
    btn.addEventListener('click', () => play(c));
    li.appendChild(btn);
    listEl.appendChild(li);
  });
}

// Skeleton placeholder rows shown while a feed/search is loading:
// same height and logo shape as a real .item row, so the list does
// not jump when the channels arrive. Purely decorative
// (aria-hidden); the status line carries the loading text.
function appendSkeletonRows() {
  for (let i = 0; i < 6; i++) {
    const li = document.createElement('li');
    li.className = 'skel-row';
    li.setAttribute('aria-hidden', 'true');
    const logo = document.createElement('div');
    logo.className = 'skel skel-logo';
    const body = document.createElement('div');
    body.className = 'skel-body';
    const line1 = document.createElement('div');
    line1.className = 'skel skel-line skel-w60';
    const line2 = document.createElement('div');
    line2.className = 'skel skel-line skel-w35';
    body.appendChild(line1);
    body.appendChild(line2);
    li.appendChild(logo);
    li.appendChild(body);
    listEl.appendChild(li);
  }
}

function renderList() {
  renderContinue();
  const rows = filtered();
  const phase = query.trim().length >= 2 ? searchPhase : feedPhase;
  listEl.innerHTML = '';
  // «چیزی پیدا نشد» is only for a finished, genuinely empty list —
  // never while loading (skeleton instead) or after a load error
  // (the status line already explains).
  emptyEl.hidden = rows.length !== 0 || phase !== 'ready';
  listEl.setAttribute('aria-busy', phase === 'loading' ? 'true' : 'false');
  const n = rows.length;
  countEl.textContent = rows.length ? countText(n) : '';
  renderedCount = Math.min(PAGE_SIZE, rows.length);
  hasMore = renderedCount < rows.length;
  if (phase === 'loading' && rows.length === 0) appendSkeletonRows();
  else appendRows(rows.slice(0, renderedCount));
  fillEpgLines();
}

function loadMoreRows() {
  const rows = filtered();
  if (renderedCount >= rows.length) { hasMore = false; return; }
  const next = rows.slice(renderedCount, renderedCount + PAGE_SIZE);
  renderedCount += next.length;
  hasMore = renderedCount < rows.length;
  appendRows(next);
  fillEpgLines();
}

let playSeq = 0;
// Generation token for the stream currently being loaded into the
// <video> element. playSeq alone is not enough to attribute media
// events: an error queued by the PREVIOUS channel (or by resetPlayer
// removing its src) can be dispatched after the next channel has
// already installed its handlers, and the property handler has no
// idea which load the event belongs to. That made one dead channel
// poison every later selection with the same failure panel until
// the user tapped the native big-play button (Reza, 2026-12-12).
// Every loadStream() therefore gets its own token; handlers and
// play() rejections only act while their token is still active.
let loadSeq = 0;
let activeLoad = null;
function invalidateActiveLoad() {
  if (activeLoad && activeLoad.onLoadStart && video.removeEventListener) {
    video.removeEventListener('loadstart', activeLoad.onLoadStart);
  }
  loadSeq++;
  activeLoad = null;
  video.onerror = null;
  video.onplaying = null;
}

// Native-playback attempt watchdog (no-CORS channels on Android /
// desktop): success is the 'playing' event (or enough buffered data
// by the deadline); failure is an error event, a play() rejection,
// or NATIVE_ATTEMPT_TIMEOUT_MS with no progress — some native stacks
// hang silently instead of erroring. `let`, not const, so tests can
// shrink the window.
let NATIVE_ATTEMPT_TIMEOUT_MS = 8000;
let nativeAttempt = null; // { timer } of the in-flight attempt
function clearNativeAttempt() {
  if (nativeAttempt) { clearTimeout(nativeAttempt.timer); nativeAttempt = null; }
}

// Full player reset before every channel switch. Just assigning a new
// video.src does NOT reliably recover a <video> element whose previous
// load failed: on iOS (native HLS) the element stays in its error state
// (video.error set, NETWORK_NO_SOURCE) and every later play() rejects
// immediately — so after ONE dead channel, NO channel played until the
// Mini App was closed and reopened. pause + remove src + load() forces
// the element back to NETWORK_EMPTY and clears the error.
function resetPlayer() {
  clearNativeAttempt();
  // Detach the previous load's handlers BEFORE touching the element:
  // pause/remove-src/load can queue an error event, and it must not
  // be delivered to the next channel's handler as if that channel
  // had failed. beginLoad() installs fresh, token-guarded handlers.
  invalidateActiveLoad();
  hideEmbedPlayer();
  try { video.pause(); } catch (e) { /* already paused */ }
  if (hls) { try { hls.destroy(); } catch (e) { /* already dead */ } hls = null; }
  video.removeAttribute('src');
  video.load();
}


// --- Continue watching (history) ---
// Recently played channels in localStorage (same key family as
// favorites; the TV app shares the key). Cap 20, deduped by URL,
// newest first. Rendered as a horizontal row above the controls
// whenever it is non-empty and no search is active.
const HIST_KEY = 'msat_history_v1';
const HIST_CAP = 20;
let watchHistory = [];
try {
  const raw = JSON.parse(localStorage.getItem(HIST_KEY) || '[]');
  if (Array.isArray(raw)) watchHistory = raw.filter((c) => c && c.url && c.name);
} catch (e) { watchHistory = []; }

function pushHistory(c) {
  try {
    watchHistory = watchHistory.filter((x) => x.url !== c.url);
    watchHistory.unshift({ id: c.id, feed: c.feed, name: c.name, logo: c.logo || '', group: c.group || '', url: c.url, tvgId: c.tvgId || null, embed: c.embed || null, ts: Date.now() });
    if (watchHistory.length > HIST_CAP) watchHistory.length = HIST_CAP;
    try { localStorage.setItem(HIST_KEY, JSON.stringify(watchHistory)); } catch (e) { /* storage unavailable */ }
    renderContinue();
  } catch (e) { /* history must never break playback */ }
}

function renderContinue() {
  if (!continueSection || !continueRow) return;
  const searching = query.trim().length >= 2;
  if (!watchHistory.length || searching) { continueSection.hidden = true; return; }
  continueSection.hidden = false;
  continueRow.innerHTML = '';
  watchHistory.forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'continue-card';
    if (c.logo) {
      const img = document.createElement('img');
      img.className = 'continue-logo';
      img.alt = '';
      img.loading = 'lazy';
      img.src = c.logo;
      img.onerror = () => { img.replaceWith(playIcon()); };
      b.appendChild(img);
    } else {
      b.appendChild(playIcon());
    }
    const n = document.createElement('span');
    n.className = 'continue-name';
    n.textContent = displayChannelName(c);
    b.appendChild(n);
    const badge = qualityBadge(c);
    if (badge) b.appendChild(badge);
    b.addEventListener('click', () => play(c));
    continueRow.appendChild(b);
  });
}

// --- Wake lock: keep the screen on while playing ---
// Silent no-op where unsupported (older WebViews). Released on
// pause/end; re-acquired when the tab becomes visible again while
// still playing (the browser drops the lock when hidden).
let wakeLock = null;
async function acquireWakeLock() {
  try {
    if (!navigator.wakeLock || wakeLock) return;
    wakeLock = await navigator.wakeLock.request('screen');
    if (wakeLock && wakeLock.addEventListener) {
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch (e) { wakeLock = null; }
}
function releaseWakeLock() {
  try { if (wakeLock) wakeLock.release(); } catch (e) { /* already gone */ }
  wakeLock = null;
}
video.addEventListener('playing', () => { acquireWakeLock(); });
video.addEventListener('pause', () => { releaseWakeLock(); });
video.addEventListener('ended', () => { releaseWakeLock(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !video.paused && currentChannel) acquireWakeLock();
});

// --- Sleep timer ---
// Cycles off -> 15 -> 30 -> 60 -> 90 -> off. The button shows the
// remaining time (mm:ss) while armed; when it fires, playback stops
// and the idle overlay returns.
const SLEEP_STEPS = [0, 15, 30, 60, 90];
let sleepIdx = 0;
let sleepEndsAt = 0;
let sleepTimer = null;
let sleepTicker = null;

function fmtRemaining(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return m + ':' + String(sec).padStart(2, '0');
}

function updateSleepBtn() {
  if (!sleepBtn) return;
  if (!sleepEndsAt) {
    setBtnBadge(sleepBtn, '');
    setBtnName(sleepBtn, S('sleepLabel') + ': ' + S('sleepOff'));
    sleepBtn.classList.remove('on');
  } else {
    const left = fmtRemaining(sleepEndsAt - Date.now());
    setBtnBadge(sleepBtn, left);
    setBtnName(sleepBtn, S('sleepLabel') + ': ' + left);
    sleepBtn.classList.add('on');
  }
}

function clearSleep() {
  sleepIdx = 0;
  sleepEndsAt = 0;
  if (sleepTimer) { clearTimeout(sleepTimer); sleepTimer = null; }
  if (sleepTicker) { clearInterval(sleepTicker); sleepTicker = null; }
  updateSleepBtn();
}

function cycleSleep() {
  sleepIdx = (sleepIdx + 1) % SLEEP_STEPS.length;
  const mins = SLEEP_STEPS[sleepIdx];
  if (sleepTimer) { clearTimeout(sleepTimer); sleepTimer = null; }
  if (sleepTicker) { clearInterval(sleepTicker); sleepTicker = null; }
  if (!mins) { sleepEndsAt = 0; updateSleepBtn(); return; }
  sleepEndsAt = Date.now() + mins * 60 * 1000;
  sleepTicker = setInterval(updateSleepBtn, 1000);
  sleepTimer = setTimeout(() => {
    clearSleep();
    if (recIsActive()) stopRecording('change');
    // No restore reload: resetPlayer() stops the element next.
    if (subState === 'loading' || subState === 'on') stopSubtitles(false);
    resetPlayer();
    idleOverlay.hidden = false;
    fsBtn.hidden = true;
    setStatus(S('sleepDone'));
  }, mins * 60 * 1000);
  updateSleepBtn();
}
if (sleepBtn) sleepBtn.addEventListener('click', cycleSleep);

// --- Picture in picture ---
// Standard API (Android Chrome/desktop) or iOS Safari's
// webkitSetPresentationMode. The button stays hidden where neither
// exists (e.g. Telegram's Android WebView).
const PIP_SUPPORTED = !!((document.pictureInPictureEnabled && video.requestPictureInPicture)
  || (video.webkitSupportsPresentationMode && typeof video.webkitSetPresentationMode === 'function'));
if (pipBtn) {
  pipBtn.hidden = !PIP_SUPPORTED;
  pipBtn.addEventListener('click', async () => {
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (video.requestPictureInPicture) {
        await video.requestPictureInPicture();
      } else if (video.webkitSetPresentationMode) {
        const mode = video.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture';
        video.webkitSetPresentationMode(mode);
      }
    } catch (e) { /* PiP refused (no video track yet, etc.) */ }
  });
}

// --- Share channel link (deep link) ---
// ?ch=<base64url(JSON {f,n,u,l,g,t})> — feed, name, stream URL,
// logo, group, tvg-id. The URL makes the link self-contained (it
// plays even before the feed list loads); the param is cleaned from
// the address bar after handling, like the install param.
function encodeChannelLink(c) {
  const payload = JSON.stringify({ f: c.feed, n: c.name, u: c.url, l: c.logo || '', g: c.group || '', t: c.tvgId || null, e: c.embed || null });
  const b64 = btoa(unescape(encodeURIComponent(payload)));
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeChannelLink(param) {
  try {
    let b64 = String(param || '').replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const o = JSON.parse(decodeURIComponent(escape(atob(b64))));
    if (!o || !o.u || !o.n) return null;
    const feed = o.f || 'fas';
    return { id: feed + '|' + o.u, feed, name: o.n, logo: o.l || '', group: o.g || '', url: o.u, tvgId: o.t || null, embed: o.e || null };
  } catch (e) { return null; }
}

async function shareCurrentChannel() {
  if (!currentChannel) return;
  const url = location.origin + location.pathname + '?ch=' + encodeChannelLink(currentChannel);
  try {
    if (navigator.share) {
      await navigator.share({ title: S('brandTitle'), text: currentChannel.name, url });
      return;
    }
    throw new Error('no web share');
  } catch (e) {
    if (e && e.name === 'AbortError') return; // user dismissed the sheet
    try {
      await navigator.clipboard.writeText(url);
      setStatus(S('linkCopied'));
    } catch (e2) {
      setStatus(url);
    }
  }
}
if (shareBtn) shareBtn.addEventListener('click', shareCurrentChannel);

// --- External player (VLC) for no-CORS channels ---
// A native app is not a browser: CORS does not exist there, so VLC
// plays streams hls.js can never read. Offered as a player tool on
// no-CORS channels and in their failure panel. Deep-link formats:
// Android intent (package-pinned, Play Store fallback when VLC is
// not installed), iOS vlc-x-callback, desktop vlc:// handler.
function vlcUrlFor(url, platform) {
  if (platform === 'android') {
    const rest = String(url).replace(/^https?:\/\//i, '');
    return 'intent://' + rest
      + '#Intent;scheme=https;package=org.videolan.vlc;type=video/*'
      + ';S.browser_fallback_url='
      + encodeURIComponent('https://play.google.com/store/apps/details?id=org.videolan.vlc')
      + ';end';
  }
  if (platform === 'ios') {
    return 'vlc-x-callback://x-callback-url/stream?url=' + encodeURIComponent(url);
  }
  return 'vlc://' + url;
}
function vlcPlatform() {
  const ua = navigator.userAgent || '';
  if (PLATFORM === 'android' || /android/i.test(ua)) return 'android';
  if (PLATFORM === 'ios' || /iPad|iPhone|iPod/.test(ua)
    || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  return 'other';
}
function openInVlc() {
  if (!currentChannel) return;
  // Stop in-app playback first so the two players never overlap.
  try { video.pause(); } catch (e) { /* already paused */ }
  window.location.href = vlcUrlFor(currentChannel.url, vlcPlatform());
}
if (vlcBtn) vlcBtn.addEventListener('click', openInVlc);
if (vlcFailBtn) vlcFailBtn.addEventListener('click', openInVlc);

// --- CORS proxy (last resort, manual only) ---
// When PROXY_BASE is set (proxy Worker deployed), the failure panel
// of a no-CORS channel gains «پخش با پروکسی»: the stream is loaded
// through the Worker, which re-serves it with CORS *, so hls.js
// plays it in-app with full features (quality / recording / live
// subtitles). Never automatic — the Worker's free tier holds only
// ~55 viewing-hours/day across all users. While PROXY_BASE is ''
// this whole section is inert: no button, no behavior change.
let proxyMode = false; // current play() goes through the proxy
let proxyForUrl = ''; // channel URL the user chose proxy for
function proxiedUrl(url) {
  return PROXY_BASE + '/p?u=' + encodeURIComponent(url);
}
function playViaProxy() {
  if (!PROXY_BASE || !currentChannel) return;
  proxyForUrl = currentChannel.url;
  // keepTried: this is the same channel, second attempt — «منبع
  // دیگه» must still not replay streams already tried.
  play(currentChannel, true);
}
if (proxyFailBtn) proxyFailBtn.addEventListener('click', playViaProxy);

// --- Dormant iframe-embed player ---
// If a channel row ever carries an embed URL (the network's official
// player page), play() renders it in an iframe instead of the video
// element. No current channel has one — mechanism + data plumbing
// only (parseM3u embed-url attribute -> row.embed -> favorites /
// history / share snapshots). https only: an http embed would be
// mixed content inside the https page.
function channelEmbedUrl(c) {
  return (c && typeof c.embed === 'string' && /^https:\/\//i.test(c.embed)) ? c.embed : null;
}
function showEmbedPlayer(c) {
  if (!embedFrame) return;
  video.hidden = true;
  videoWrap.classList.add('embed-on');
  embedFrame.src = channelEmbedUrl(c);
  embedFrame.hidden = false;
  idleOverlay.hidden = true;
  fsBtn.hidden = true;
}
function hideEmbedPlayer() {
  if (!embedFrame || embedFrame.hidden) return;
  embedFrame.hidden = true;
  embedFrame.removeAttribute('src');
  videoWrap.classList.remove('embed-on');
  video.hidden = false;
}


// --- Live subtitles (prototype, 2026-12-12) ---
// In-browser Whisper (transformers.js) transcribes the playing
// channel's audio to Persian captions, entirely on the user's
// device. LAZY BY DESIGN: nothing for this feature loads until
// the button is tapped — no worker, no transformers.js CDN
// import, no ~79 MB model download, no Web Audio graph. The
// worker (subtitles-worker.js) is created on first tap; it pulls
// transformers.js from jsDelivr and whisper-base (q8) from
// Hugging Face, both cached by the browser afterwards. Neither
// is in the service-worker precache.
//
// Audio path: createMediaElementSource(video) permanently
// reroutes the element's audio through the AudioContext, so once
// created, source -> destination stays connected FOREVER (that is
// what the user hears). Toggling subtitles off disconnects only
// the capture tap; disconnecting the source itself would mute
// the channel. Re-enabling reconnects the same capture node —
// createMediaElementSource may only be called once per element.
//
// Capture: AudioWorklet where available, ScriptProcessor
// fallback. PCM is mixed to mono, accumulated into ~8 s windows
// (1 s overlap), downsampled to 16 kHz, and sent to the worker.
// While inference is busy only the LATEST window is kept, so a
// slow phone drops stale audio instead of lagging further and
// further behind. Exact-zero PCM for 4 s while the video is
// demonstrably playing means the tap is silent — a no-CORS
// stream (native HLS / direct file) or a channel with no audio
// track — and the user gets an honest message instead of a
// hanging "listening" state.
//
// Apple devices (2026-12-14, after two failed iPhone retests):
// WebKit feeds exact-zero PCM to createMediaElementSource —
// native HLS AND hls.js/ManagedMediaSource both (TV Afghanistan
// 1 and 24 Hour Free Movies, CORS *, still silent; video itself
// kept playing). So on Apple the tap is not used at all: the
// app fetches the channel's own HLS segments directly (lowest
// variant, CORS-known channels only), demuxes the AAC audio out
// of the TS, decodes it with decodeAudioData (ADTS first, MP4
// wrap fallback), and feeds the same Whisper pipeline. The
// <video> element is never touched — no reload, no audio graph,
// no pause/blacken risk. Android/desktop keep the tap path.
// Non-CORS channels get the honest message; segment/decode
// failure does too, overlay only, video untouched.
const SUB_WINDOW_S = 8;
const SUB_OVERLAP_S = 1;
const SUB_TARGET_RATE = 16000;
const SUB_SILENCE_S = 4;
const SUB_RMS_MIN = 0.0015;
const SUB_LOAD_IDLE_MS = 90000;
let subState = 'off'; // 'off' | 'loading' | 'on' | 'error'
let subWorker = null;
let subWorkerReady = false;
let subSession = 0;
let subJobId = 0;
let subJobSession = 0;
let subBusy = false;
let subPendingAudio = null;
let subAudioCtx = null;
let subSourceNode = null;
let subCaptureNode = null;
let subMuteGain = null;
let subCaptureConnected = false;
let subPcmChunks = [];
let subPcmLength = 0;
let subSilenceSamples = 0;
let subHeardAudio = false;
let subLastVideoTime = null;
let subLastAdvanceAt = 0;
let subCaptionTimer = null;
let subLoadTimer = null;
let subProgressFiles = new Map();
let subProgressPct = 0;
let subForceHls = false; // legacy Apple hls.js force (unused since segment path)
let subSegTimer = null;
let subSegGen = 0; // bumped to cancel the segment loop
let subSegMediaUrl = '';
let subSegInitBytes = null;
let subSegSeen = new Set();
let subSegFailures = 0;
let subDecodeCtx = null;

// Subtitle settings (2026-12-14, Reza): channel language
// (auto-detect default — forced 'fa' garbled English channels),
// output (same language, or Whisper translate-to-English; no
// free in-browser model translates INTO Persian, so that is
// not offered), caption size. Persisted; language/output apply
// to the next audio window, size immediately.
const SUB_SETTINGS_KEY = 'msat_sub_settings_v1';
const SUB_LANGS = ['auto', 'fa', 'en', 'ar', 'tr', 'ur', 'ps'];
const SUB_LANG_NAMES = { fa: 'فارسی', en: 'English', ar: 'العربية', tr: 'Türkçe', ur: 'اردو', ps: 'پښتو / دری' };
const SUB_SIZES = { small: 14, medium: 17, large: 22 };
let subSettings = { lang: 'auto', output: 'same', size: 'medium' };
try {
  const saved = JSON.parse(localStorage.getItem(SUB_SETTINGS_KEY) || '{}');
  if (SUB_LANGS.includes(saved.lang)) subSettings.lang = saved.lang;
  if (saved.output === 'en' || saved.output === 'same') subSettings.output = saved.output;
  if (SUB_SIZES[saved.size]) subSettings.size = saved.size;
} catch (e) { /* defaults */ }

function saveSubtitleSettings() {
  try { localStorage.setItem(SUB_SETTINGS_KEY, JSON.stringify(subSettings)); } catch (e) { /* in-memory */ }
}

// Live translation (fork addition, 2026-12-14): «ترجمه زنده» reuses
// the whole subtitle pipeline (same worker, same audio path, same
// settings) but Whisper only transcribes (source language, from the
// channel-language setting, auto by default) and each caption is
// translated into the current UI language over the network: Google
// gtx first (4s timeout), MyMemory as fallback, the original text if
// both fail. Only one of the two modes is active at a time; tapping
// the other button switches mode without restarting the pipeline.
let subMode = 'subtitle'; // 'subtitle' | 'translate'
const TR_TARGET = { fa: 'fa', en: 'en', zh: 'zh-CN', ar: 'ar', ru: 'ru' };
const TR_CACHE_MAX = 60;
const trCache = new Map();
let trSeq = 0;
let trLastSource = '';

function trTarget() { return TR_TARGET[lang] || 'fa'; }

function trFetchJson(url, ms) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) { /* gone */ } }, ms) : null;
  return fetch(url, ctrl ? { signal: ctrl.signal } : {})
    .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .finally(() => { if (timer) clearTimeout(timer); });
}

async function translateCaption(text, tl) {
  const key = tl + '\u0000' + text;
  if (trCache.has(key)) return trCache.get(key);
  let out = '';
  try {
    const j = await trFetchJson('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl='
      + encodeURIComponent(tl) + '&dt=t&q=' + encodeURIComponent(text), 4000);
    if (Array.isArray(j) && Array.isArray(j[0])) out = j[0].map((seg) => (seg && seg[0]) || '').join('').trim();
  } catch (e) { /* fall back to MyMemory */ }
  if (!out) {
    try {
      const j = await trFetchJson('https://api.mymemory.translated.net/get?langpair=autodetect%7C'
        + encodeURIComponent(tl) + '&q=' + encodeURIComponent(text.slice(0, 480)), 5000);
      const t = j && j.responseData && typeof j.responseData.translatedText === 'string' ? j.responseData.translatedText.trim() : '';
      // MyMemory reports quota/errors inside translatedText.
      if (t && j.responseStatus == 200 && !/MYMEMORY WARNING|INVALID|QUERY LENGTH/i.test(t)) out = t;
    } catch (e) { /* show the original */ }
  }
  if (!out) return text; // not cached: retry on the next caption
  if (trCache.size >= TR_CACHE_MAX) trCache.delete(trCache.keys().next().value);
  trCache.set(key, out);
  return out;
}

// --- Server speech recognition (test, 2026-12-14) ---
// Default engine for live subtitles / live translate: each ~3 s
// window (0.5 s overlap) is sent as a 16 kHz mono 16-bit WAV to the
// os-stt Cloudflare Worker (Workers AI whisper-large-v3-turbo, and
// m2m100 for translation). Up to SRV_MAX_INFLIGHT requests run at
// once so audio keeps flowing while earlier chunks are still being
// recognised (the on-device path drops audio while busy); results
// are shown strictly in send order. Repeated words in the overlap
// are trimmed. Only when the server falls SRV_QUEUE_MAX windows
// behind is the oldest waiting window dropped. If the worker fails
// before any success, or twice in a row, the session falls back to
// on-device Whisper (model download as before). ?stt=device /
// ?stt=server picks the engine (remembered); default server.
const SRV_STT_URL = 'https://os-stt.5s45ut8udt.workers.dev/stt';
const SRV_WINDOW_S = 3;
const SRV_OVERLAP_S = 0.5;
const SRV_MAX_INFLIGHT = 3;
const SRV_QUEUE_MAX = 8;
const SRV_TIMEOUT_MS = 15000;
const SRV_ENGINE_KEY = 'msat_stt_engine';
let srvFallback = false; // this session fell back to on-device
let srvGen = 0;
let srvNextSeq = 0;
let srvShowSeq = 0;
let srvInflight = 0;
let srvQueue = [];
let srvResults = new Map();
let srvFailures = 0;
let srvOk = false;
let srvPrevText = '';
let srvCaptions = []; // ordered captions waiting for screen time
let srvCaptionTimer = null;
const SRV_CAPTION_MIN_MS = 1200;

function sttEngine() {
  try {
    const q = new URLSearchParams(location.search).get('stt');
    if (q === 'device' || q === 'server' || q === 'tiny') { try { localStorage.setItem(SRV_ENGINE_KEY, q); } catch (e) { /* in-memory */ } return q; }
    const saved = localStorage.getItem(SRV_ENGINE_KEY);
    return saved === 'device' || saved === 'server' ? saved : 'tiny';
  } catch (e) { return 'tiny'; }
}

// 'tiny' (default since 2026-12-15) = tinyasr streaming for same-language
// subtitles once its model is loaded; until then, and for both translate
// modes, the server engine runs exactly as before.
function sttServerActive() {
  if (srvFallback) return false;
  const e = sttEngine();
  return e === 'server' || e === 'tiny';
}

function srvReset() {
  srvGen++;
  srvNextSeq = 0;
  srvShowSeq = 0;
  srvInflight = 0;
  srvQueue = [];
  srvResults = new Map();
  srvFailures = 0;
  srvOk = false;
  srvPrevText = '';
  srvCaptions = [];
  if (srvCaptionTimer) { clearTimeout(srvCaptionTimer); srvCaptionTimer = null; }
}

// Float32 [-1,1] mono -> 16-bit PCM WAV bytes.
function subtitleEncodeWav(pcm, rate) {
  const n = pcm.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const x = Math.max(-1, Math.min(1, pcm[i]));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

// Drop the words the overlap repeated: the longest run (<= 5
// words) that ends prev and starts cur.
function srvDedupe(prev, cur) {
  const norm = (w) => w.replace(/[.,!?؟،؛:«»"'()\-]/g, '').toLowerCase();
  const a = String(prev || '').trim().split(/\s+/).filter(Boolean);
  const b = String(cur || '').trim().split(/\s+/).filter(Boolean);
  for (let k = Math.min(5, a.length, b.length); k >= 1; k--) {
    let same = true;
    for (let i = 0; i < k; i++) if (norm(a[a.length - k + i]) !== norm(b[i])) { same = false; break; }
    if (same) return b.slice(k).join(' ');
  }
  return b.join(' ');
}

function srvRequestParams() {
  if (subMode === 'translate') return { mode: 'translate', target: TR_TARGET[lang] ? lang : 'fa' };
  if (subSettings.output === 'en') return { mode: 'translate', target: 'en' };
  return { mode: 'subtitle', target: 'fa' };
}

function srvEnqueue(audio) {
  srvQueue.push({ seq: srvNextSeq++, audio });
  while (srvQueue.length > SRV_QUEUE_MAX) {
    const dropped = srvQueue.shift();
    srvResults.set(dropped.seq, null); // keep ordering moving
  }
  srvFlush();
  srvPump();
}

function srvPump() {
  while (srvInflight < SRV_MAX_INFLIGHT && srvQueue.length) {
    srvInflight++;
    srvSend(srvQueue.shift(), srvGen, subSession);
  }
}

function srvSend(job, gen, session) {
  const p = srvRequestParams();
  let url = SRV_STT_URL + '?mode=' + p.mode + '&target=' + p.target;
  if (subSettings.lang !== 'auto') url += '&lang=' + encodeURIComponent(subSettings.lang);
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) { /* gone */ } }, SRV_TIMEOUT_MS) : null;
  let status = 0;
  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'audio/wav' },
    body: subtitleEncodeWav(job.audio, SUB_TARGET_RATE),
    signal: ctrl ? ctrl.signal : undefined,
  }).then((r) => {
    status = r.status;
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }).then((data) => {
    if (gen !== srvGen || session !== subSession) return;
    srvFailures = 0;
    srvOk = true;
    srvResults.set(job.seq, data || null);
  }).catch(() => {
    if (gen !== srvGen || session !== subSession) return;
    srvResults.set(job.seq, null);
    if (status === 429) return; // rate limited: skip this window only
    srvFailures++;
    if (!srvOk || srvFailures >= 2) srvFallbackToDevice(session);
  }).finally(() => {
    if (timer) clearTimeout(timer);
    if (gen !== srvGen || session !== subSession) return;
    srvInflight = Math.max(0, srvInflight - 1);
    srvFlush();
    srvPump();
  });
}

function srvFlush() {
  while (srvResults.has(srvShowSeq)) {
    const r = srvResults.get(srvShowSeq);
    srvResults.delete(srvShowSeq);
    srvShowSeq++;
    if (r && subState === 'on') srvShow(r);
  }
}

function srvShow(r) {
  const raw = String(r.text || '').trim();
  const text = srvDedupe(srvPrevText, raw);
  if (raw) srvPrevText = raw;
  if (!text) return;
  const translated = String(r.translated || '').trim();
  if (subMode === 'translate') {
    if (translated && translated !== raw) {
      trSeq++; // a late network translation must not overwrite this one
      trLastSource = raw;
      srvCaption(translated);
    } else {
      showTranslatedCaption(text, subSession); // existing Google/MyMemory chain
    }
  } else if (subSettings.output === 'en') {
    srvCaption(translated || text);
  } else {
    srvCaption(text);
  }
}

// Results that land together (a slow chunk releasing faster ones
// behind it) each get SRV_CAPTION_MIN_MS on screen instead of
// flashing by; when more than 3 wait, the oldest are merged.
function srvCaption(text) {
  srvCaptions.push(text);
  if (srvCaptions.length > 3) srvCaptions = [srvCaptions.slice(0, -2).join(' ')].concat(srvCaptions.slice(-2));
  if (!srvCaptionTimer) srvCaptionNext();
}

function srvCaptionNext() {
  srvCaptionTimer = null;
  if (!srvCaptions.length || subState !== 'on') return;
  showCaption(srvCaptions.shift());
  srvCaptionTimer = setTimeout(srvCaptionNext, SRV_CAPTION_MIN_MS);
}

// Server failed: continue this session with on-device Whisper.
function srvFallbackToDevice(session) {
  if (srvFallback || session !== subSession) return;
  srvFallback = true;
  srvReset();
  stopSubtitleCapture();
  stopSubtitleSegments();
  if (subWorkerReady && subWorker) {
    subState = 'on';
    if (subtitleSegmentMode()) startSubtitleSegments();
    else connectSubtitleCapture();
    updateSubtitleBtn();
    return;
  }
  subState = 'loading';
  subProgressPct = 0;
  subProgressFiles = new Map();
  updateSubtitleBtn();
  const worker = ensureSubtitleWorker(session);
  armSubtitleLoadTimer(session);
  worker.postMessage({ type: 'load' });
}

// --- Streaming on-device captions: tinyasr (fork, 2026-12-15, Amir) ---
// tinyasr-worker.js runs tinyasr (Zipformer, INT4, WebAssembly) on the
// live audio as it plays: words appear while they are spoken instead of
// after each 3 s server window. Used only for same-language subtitles in
// a language it has a model for (translation stays on the server). The
// model (~30-36 MB) downloads in the background on the first use while
// the server keeps captioning; once it is ready the session switches to
// streaming by itself. Any tinyasr failure: back to the server for the
// rest of the page's life.
const TINY_MODELS = {
  auto: { file: 'en-fa.tzf', langs: 'fa,en' },
  fa: { file: 'en-fa.tzf', langs: 'fa' },
  en: { file: 'en-fa.tzf', langs: 'en' },
  ar: { file: 'ar.tzf', langs: 'ar' },
  tr: { file: 'tr-az.tzf', langs: 'tr' },
  ur: { file: 'hi-mr-ur.tzf', langs: 'ur' },
};
const TINY_PUSH_S = 0.25; // audio per push
const TINY_MAX_BACKLOG_S = 4; // worker this far behind: drop new audio
const TINY_CAPTION_WORDS = 14;
let tinyWorker = null;
let tinyFailed = false;
let tinyReadyKey = '';
let tinyLoadingKey = '';
let tinyRaw = [];
let tinyRawLen = 0;
let tinyBacklog = 0; // samples (16 kHz) sent but not answered
let tinyPushId = 0;
let tinyWords = []; // committed words of the current caption line
let tinyPartial = [];
let tinyBreak = false; // end of turn: the next words start a new line
let tinyShown = '';

function tinyWanted() {
  if (tinyFailed || srvFallback || sttEngine() !== 'tiny') return null;
  if (subMode !== 'subtitle' || subSettings.output !== 'same') return null;
  const m = TINY_MODELS[subSettings.lang];
  return m ? { file: m.file, langs: m.langs, key: m.file + '|' + m.langs } : null;
}

function tinyActive() {
  const w = tinyWanted();
  return !!w && !!tinyWorker && tinyReadyKey === w.key;
}

function tinyResetText() {
  tinyWords = [];
  tinyPartial = [];
  tinyBreak = false;
  tinyShown = '';
}

function tinyResetAudio() {
  tinyRaw = [];
  tinyRawLen = 0;
}

function tinyFail() {
  tinyFailed = true;
  tinyReadyKey = '';
  tinyLoadingKey = '';
  if (tinyWorker) { try { tinyWorker.terminate(); } catch (e) { /* gone */ } }
  tinyWorker = null;
  tinyResetAudio();
  tinyResetText();
}

// Starts (or switches) the model in the background; captions keep
// coming from the server meanwhile.
function tinyEnsure() {
  const w = tinyWanted();
  if (!w || tinyReadyKey === w.key || tinyLoadingKey === w.key) return;
  if (typeof WebAssembly !== 'object' || typeof DecompressionStream !== 'function') { tinyFailed = true; return; }
  if (!tinyWorker) {
    try {
      tinyWorker = new Worker('tinyasr-worker.js?v=1');
    } catch (e) { tinyFailed = true; return; }
    tinyWorker.onmessage = (event) => tinyOnMessage(event.data || {});
    tinyWorker.onerror = () => tinyFail();
  }
  tinyReadyKey = '';
  tinyLoadingKey = w.key;
  tinyBacklog = 0;
  tinyResetAudio();
  tinyWorker.postMessage({ type: 'start', file: w.file, langs: w.langs });
}

function tinyOnMessage(msg) {
  if (msg.type === 'ready') {
    if (msg.key !== tinyLoadingKey) return;
    tinyLoadingKey = '';
    tinyReadyKey = msg.key;
    tinyResetText();
    // Late server windows must not overwrite streaming captions.
    if (tinyActive()) srvReset();
  } else if (msg.type === 'events') {
    tinyBacklog = Math.max(0, tinyBacklog - (msg.n || 0));
    if (tinyActive() && subState === 'on') tinyApply(msg.ev || []);
  } else if (msg.type === 'error') {
    tinyFail();
  }
}

function tinyJoin(words) {
  let out = '';
  for (const w of words) {
    const t = String((w && w.text) || '');
    if (!t || t === '\n' || t === '\n\n') continue;
    out += out && !w.join ? ' ' + t : t;
  }
  return out;
}

function tinyApply(events) {
  for (const e of events) {
    if (!e) continue;
    if (e.type === 'commit' && Array.isArray(e.words)) {
      if (tinyBreak) { tinyWords = []; tinyBreak = false; }
      tinyWords = tinyWords.concat(e.words).slice(-40);
      tinyPartial = [];
    } else if (e.type === 'partial') {
      tinyPartial = [].concat(e.open || [], e.tail || []);
      if (tinyBreak && tinyPartial.length) { tinyWords = []; tinyBreak = false; }
    } else if (e.type === 'eou' && e.p > 0.5) {
      tinyBreak = true;
    }
  }
  const text = tinyJoin(tinyWords.concat(tinyPartial).slice(-TINY_CAPTION_WORDS));
  if (text && text !== tinyShown) {
    tinyShown = text;
    showCaption(text);
  }
}

// Raw tap/segment PCM at `rate` -> 16 kHz pushes of TINY_PUSH_S.
// Plain box average, no per-chunk gain (a streaming model needs a
// steady level; it has its own VAD).
function tinyFeed(chunk, rate) {
  tinyRaw.push(chunk);
  tinyRawLen += chunk.length;
  if (tinyRawLen < TINY_PUSH_S * rate) return;
  const all = new Float32Array(tinyRawLen);
  let o = 0;
  for (const c of tinyRaw) { all.set(c, o); o += c.length; }
  tinyResetAudio();
  const ratio = rate / SUB_TARGET_RATE;
  const n = Math.floor(all.length / ratio);
  const used = Math.floor(n * ratio);
  if (used < all.length) { tinyRaw = [all.slice(used)]; tinyRawLen = all.length - used; }
  if (tinyBacklog > TINY_MAX_BACKLOG_S * SUB_TARGET_RATE) return; // slow device: skip, don't lag
  const pcm = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * ratio);
    const b = Math.max(a + 1, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = a; j < b; j++) sum += all[j];
    pcm[i] = sum / (b - a);
  }
  tinyBacklog += n;
  tinyWorker.postMessage({ type: 'push', id: ++tinyPushId, n, pcm }, [pcm.buffer]);
}

// New channel / restart: fresh session, nothing carried over.
function tinyRestartSession() {
  tinyResetAudio();
  tinyResetText();
  tinyBacklog = 0;
  if (tinyWorker && tinyReadyKey) tinyWorker.postMessage({ type: 'reset' });
}

function showCaption(text) {
  setSubtitleOverlay(text);
  if (subCaptionTimer) clearTimeout(subCaptionTimer);
  subCaptionTimer = setTimeout(() => {
    if (subState === 'on') setSubtitleOverlay(null);
  }, 12000);
}

// Newest caption only: an older translation that lands late is
// dropped, as is one from a previous session or mode.
function showTranslatedCaption(text, session) {
  const seq = ++trSeq;
  const tl = trTarget();
  trLastSource = text;
  translateCaption(text, tl).then((out) => {
    if (seq !== trSeq || session !== subSession || subState !== 'on' || subMode !== 'translate') return;
    showCaption(out);
  });
}

function setSubMode(mode) {
  subMode = mode === 'translate' ? 'translate' : 'subtitle';
  tinyRestartSession();
  srvReset();
  trSeq++;
  trLastSource = '';
  applySubtitleSettings();
}

function applySubtitleSettings() {
  if (subtitleTextEl) subtitleTextEl.style.fontSize = SUB_SIZES[subSettings.size] + 'px';
  if (subtitleOverlay) {
    if (subMode === 'translate') {
      // Captions arrive in the UI language: follow its direction.
      subtitleOverlay.dir = RTL_LANGS.has(lang) ? 'rtl' : 'ltr';
      subtitleOverlay.lang = trTarget();
    } else {
      const ltr = subSettings.output === 'en' || subSettings.lang === 'en' || subSettings.lang === 'tr';
      subtitleOverlay.dir = ltr ? 'ltr' : 'rtl';
      subtitleOverlay.lang = subSettings.output === 'en' ? 'en' : (subSettings.lang === 'auto' ? '' : subSettings.lang);
    }
  }
}

// applyLang: translated captions follow the new UI language.
function retranslateForLang() {
  applySubtitleSettings();
  if (subMode === 'translate' && subState === 'on' && trLastSource) showTranslatedCaption(trLastSource, subSession);
}

function renderSubtitleSettings() {
  if (subSettingsBtn) setBtnName(subSettingsBtn, S('subtitleSettings'));
  if (!subSettingsPanel) return;
  const langLabel = document.getElementById('subLangLabel');
  const outLabel = document.getElementById('subOutputLabel');
  const sizeLabel = document.getElementById('subSizeLabel');
  if (langLabel) langLabel.textContent = S('subLangLabel');
  if (outLabel) outLabel.textContent = S('subOutputLabel');
  if (sizeLabel) sizeLabel.textContent = S('subSizeLabel');
  if (subLangSelect) {
    subLangSelect.innerHTML = '';
    SUB_LANGS.forEach((code) => {
      const opt = document.createElement('option');
      opt.value = code;
      opt.textContent = code === 'auto' ? S('subLangAuto') : SUB_LANG_NAMES[code];
      subLangSelect.appendChild(opt);
    });
    subLangSelect.value = subSettings.lang;
  }
  if (subOutputSelect) {
    subOutputSelect.innerHTML = '';
    [['same', S('subOutputSame')], ['en', S('subOutputEn')]].forEach(([value, text]) => {
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = text;
      subOutputSelect.appendChild(opt);
    });
    subOutputSelect.value = subSettings.output;
  }
  subSettingsPanel.querySelectorAll('[data-sub-size]').forEach((btn) => {
    btn.textContent = S('subSize' + btn.dataset.subSize[0].toUpperCase() + btn.dataset.subSize.slice(1));
    btn.classList.toggle('on', btn.dataset.subSize === subSettings.size);
    btn.setAttribute('aria-pressed', btn.dataset.subSize === subSettings.size ? 'true' : 'false');
  });
  applySubtitleSettings();
}

function subtitleSupported() {
  const AC = window.AudioContext || window.webkitAudioContext;
  return !!((subtitleBtn || translateBtn) && typeof Worker !== 'undefined' && AC);
}

function updateSubtitleBtn() {
  const running = subState === 'loading' || subState === 'on';
  const pct = num(subProgressPct) + (RTL_LANGS.has(lang) ? '٪' : '%');
  [[subtitleBtn, 'subtitle', 'subtitleLabel'], [translateBtn, 'translate', 'translateLabel']].forEach(([btn, mode, key]) => {
    if (!btn) return;
    const active = running && subMode === mode;
    setBtnBadge(btn, active && subState === 'loading' ? pct : '');
    setBtnName(btn, S(key));
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    btn.classList.toggle('on', active);
  });
}

function setSubtitleOverlay(text, pct) {
  if (!subtitleOverlay || !subtitleTextEl) return;
  if (text == null) {
    subtitleOverlay.hidden = true;
    subtitleTextEl.textContent = '';
    if (subtitleProgressEl) subtitleProgressEl.hidden = true;
    return;
  }
  subtitleOverlay.hidden = false;
  subtitleTextEl.textContent = text;
  if (subtitleProgressEl && subtitleProgressBar) {
    if (typeof pct === 'number') {
      subtitleProgressEl.hidden = false;
      subtitleProgressBar.style.width = Math.max(0, Math.min(100, pct)) + '%';
    } else {
      subtitleProgressEl.hidden = true;
    }
  }
}

function clearSubtitleTimers() {
  if (subCaptionTimer) { clearTimeout(subCaptionTimer); subCaptionTimer = null; }
  if (subLoadTimer) { clearTimeout(subLoadTimer); subLoadTimer = null; }
}

function resetSubtitleBuffer() {
  subPcmChunks = [];
  subPcmLength = 0;
  subPendingAudio = null;
}

// CORS-known = not a known no-CORS host (or proxied, which
// re-serves with CORS *). Only those channels can be read by
// hls.js / the audio tap at all.
function subtitleCorsKnown() {
  return !!currentChannel && (!isNoCorsUrl(currentChannel.url) || proxyMode);
}

// Native path = the element itself holds the stream (iOS native
// HLS, Android native attempt, direct file). With an hls.js
// instance attached (Android/desktop CORS playback) the tap
// already gets audio and nothing must change.
function subtitleNativePath() {
  return !hls && !!(currentStreamUrl || video.src);
}

function subtitleHlsJsAvailable() {
  try { return !!(window.Hls && window.Hls.isSupported()); } catch (e) { return false; }
}

// Apple = segment-fetch audio (tap is silent there, proven on
// Reza's iPhone twice). Everyone else keeps the tap.
function subtitleSegmentMode() {
  return preferNativeHls();
}

// Reload the current stream through loadStream (which honours
// subForceHls), preserving the playing state. Used when
// subtitles switch Apple playback native<->hls.js. If it was
// playing, loadStream re-plays; if paused, stay paused.
function reloadSubtitleStream() {
  const url = currentStreamUrl || (currentChannel && currentChannel.url);
  if (!url || channelEmbedUrl(currentChannel)) return;
  const wasPlaying = !video.paused && !video.ended;
  resetPlayer();
  loadStream(url, playSeq);
  if (!wasPlaying) { try { video.pause(); } catch (e) { /* stub */ } }
}

// Apple native path: force hls.js so the tap gets MSE audio.
// Returns false when hls.js cannot run here (old iOS) — caller
// shows the honest message WITHOUT touching playback.
function applySubtitleHlsForce() {
  if (subForceHls || !subtitleNativePath() || !preferNativeHls()) return true;
  if (!subtitleHlsJsAvailable()) return false;
  subForceHls = true;
  reloadSubtitleStream();
  return true;
}

// Back to native Apple playback. reload=false when the caller is
// about to load/reset the element itself (channel switch, sleep
// timer, playback failure) — clearing the flag is enough there,
// and reloading would resurrect a stream that should stay stopped.
function restoreSubtitleHlsForce(reload) {
  if (!subForceHls) return;
  subForceHls = false;
  if (reload) reloadSubtitleStream();
}

function stopSubtitleCapture() {
  if (subCaptureConnected && subSourceNode && subCaptureNode) {
    try { subSourceNode.disconnect(subCaptureNode); } catch (e) { /* already disconnected */ }
    try { subCaptureNode.disconnect(); } catch (e) { /* already disconnected */ }
  }
  subCaptureConnected = false;
  resetSubtitleBuffer();
  // NOTE: subSourceNode -> destination is intentionally left
  // connected; it carries the audible channel audio.
}

function failSubtitles(messageKey, terminateWorker, restoreReload = true) {
  subSession++;
  srvReset();
  tinyRestartSession();
  subState = 'error';
  subBusy = false;
  clearSubtitleTimers();
  stopSubtitleCapture();
  stopSubtitleSegments();
  // Subtitles are not running: the element goes back to plain
  // (non-CORS-mode) loading, exactly as before the tap.
  restoreSubtitleHlsForce(restoreReload);
  if (terminateWorker && subWorker) {
    try { subWorker.terminate(); } catch (e) { /* already gone */ }
    subWorker = null;
    subWorkerReady = false;
  }
  // Overlay only — the same text under the player too was the
  // duplicated error in Reza's screenshot. Status goes back to
  // the playing channel; the video itself keeps playing.
  setSubtitleOverlay(S(messageKey));
  if (currentChannel) setStatus(S('nowPlaying') + currentChannel.name);
  updateSubtitleBtn();
}

function stopSubtitles(restoreReload = true) {
  const wasLoading = subState === 'loading';
  subSession++;
  srvReset();
  tinyRestartSession();
  subState = 'off';
  subBusy = false;
  clearSubtitleTimers();
  stopSubtitleCapture();
  stopSubtitleSegments();
  restoreSubtitleHlsForce(restoreReload);
  if (wasLoading && subWorker) {
    // Tapping again during the model download cancels it; a
    // later tap starts a fresh worker (browser cache keeps any
    // files that already arrived).
    try { subWorker.terminate(); } catch (e) { /* already gone */ }
    subWorker = null;
    subWorkerReady = false;
  }
  setSubtitleOverlay(null);
  if (currentChannel) setStatus(S('nowPlaying') + currentChannel.name);
  updateSubtitleBtn();
}

// Called from play() / cycleQuality() BEFORE the new stream
// loads: captions keep running across channel changes (the
// audio graph is per-element, not per-channel), but buffered
// audio and the silence verdict belong to the old channel and
// must not leak into the new one. The hls.js force flag is
// decided here too, while it can still take effect on the
// upcoming load with no extra reload: kept/set for a CORS-known
// channel on the native-first path (Apple/Safari), cleared
// otherwise — a known no-CORS channel gets the honest message
// immediately instead of after a silence verdict.
// (currentChannel is already the new channel when play() calls
// this.)
function onSubtitleChannelChange() {
  resetSubtitleBuffer();
  srvReset();
  tinyRestartSession();
  subSilenceSamples = 0;
  subHeardAudio = false;
  subLastVideoTime = null;
  subLastAdvanceAt = Date.now();
  if (subState === 'loading' || subState === 'on') {
    if (!subtitleCorsKnown() || channelEmbedUrl(currentChannel)) {
      // play() is about to load the new channel itself: clear the
      // force flag, no reload from here.
      subForceHls = false;
      failSubtitles('subtitleNoAudio', false, false);
      return;
    }
    subForceHls = false;
    // Apple segment path: restart fetching for the new channel
    // once it is playing; the video load itself is untouched.
    if (subtitleSegmentMode() && subState === 'on') startSubtitleSegments();
    else if (subtitleSegmentMode()) stopSubtitleSegments();
  }
  if (subState === 'on') setSubtitleOverlay(null);
  else if (subState === 'error') {
    subState = 'off';
    setSubtitleOverlay(null);
    updateSubtitleBtn();
  }
}

function armSubtitleLoadTimer(session) {
  if (subLoadTimer) clearTimeout(subLoadTimer);
  subLoadTimer = setTimeout(() => {
    if (session === subSession && subState === 'loading') {
      failSubtitles('subtitleLoadFail', true);
    }
  }, SUB_LOAD_IDLE_MS);
}

function handleSubtitleProgress(msg, session) {
  if (session !== subSession || subState !== 'loading') return;
  if (msg.file && typeof msg.loaded === 'number' && typeof msg.total === 'number' && msg.total > 0) {
    subProgressFiles.set(msg.file, { loaded: msg.loaded, total: msg.total });
    let loaded = 0;
    let total = 0;
    subProgressFiles.forEach((f) => { loaded += f.loaded; total += f.total; });
    if (total > 0) subProgressPct = Math.max(subProgressPct, Math.floor((loaded / total) * 100));
  } else if (typeof msg.progress === 'number') {
    subProgressPct = Math.max(subProgressPct, Math.floor(msg.progress));
  }
  subProgressPct = Math.min(99, subProgressPct);
  // Download progress lives on the CC button only — no text
  // over the video (Reza, 2026-12-14).
  updateSubtitleBtn();
  armSubtitleLoadTimer(session);
}

function dispatchSubtitleAudio(audio) {
  if (!subWorker || !subWorkerReady) return;
  subBusy = true;
  subJobSession = subSession;
  const id = ++subJobId;
  try {
    subWorker.postMessage({
      type: 'transcribe', id, audio,
      language: subMode === 'translate' && subSettings.lang === 'auto' ? null : subSettings.lang,
      task: subMode === 'translate' ? 'transcribe' : (subSettings.output === 'en' ? 'translate' : 'transcribe'),
    }, [audio.buffer]);
  } catch (e) {
    subBusy = false;
    failSubtitles('subtitleFail', true);
  }
}

function handleSubtitleResult(msg, session) {
  subBusy = false;
  if (session !== subSession || subState !== 'on') return;
  const text = String(msg.text || '').trim();
  if (text && subMode === 'translate') {
    showTranslatedCaption(text, session);
  } else if (text) {
    showCaption(text);
  } else {
    setSubtitleOverlay(null);
  }
  if (subPendingAudio) {
    const next = subPendingAudio;
    subPendingAudio = null;
    dispatchSubtitleAudio(next);
  }
}

function ensureSubtitleWorker(session) {
  if (subWorker) return subWorker;
  const worker = new Worker('subtitles-worker.js?v=38', { type: 'module' });
  subWorker = worker;
  worker.onmessage = (event) => {
    const msg = event.data || {};
    if (msg.type === 'progress') {
      handleSubtitleProgress(msg, session);
    } else if (msg.type === 'ready') {
      subWorkerReady = true;
      if (session !== subSession || subState !== 'loading') return;
      if (subLoadTimer) { clearTimeout(subLoadTimer); subLoadTimer = null; }
      subState = 'on';
      subProgressPct = 100;
      if (subtitleSegmentMode()) startSubtitleSegments();
      else connectSubtitleCapture();
      setSubtitleOverlay(null);
      updateSubtitleBtn();
    } else if (msg.type === 'result') {
      // The job's own session: a reused worker's closure session is
      // stale after an off/on toggle, which dropped every caption.
      handleSubtitleResult(msg, subJobSession);
    } else if (msg.type === 'error') {
      if (session !== subSession) return;
      failSubtitles(msg.stage === 'load' ? 'subtitleLoadFail' : 'subtitleFail', true);
    }
  };
  worker.onerror = () => {
    if (session !== subSession) return;
    failSubtitles(subWorkerReady ? 'subtitleFail' : 'subtitleLoadFail', true);
  };
  return worker;
}

const SUB_WORKLET_CODE = `
class MahvarehSubtitleCapture extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input.length && input[0] && input[0].length) {
      const frames = input[0].length;
      const mono = new Float32Array(frames);
      for (let ch = 0; ch < input.length; ch++) {
        const data = input[ch];
        for (let i = 0; i < frames; i++) mono[i] += data[i] / input.length;
      }
      this.port.postMessage(mono, [mono.buffer]);
    }
    return true;
  }
}
registerProcessor('mahvareh-subtitle-capture', MahvarehSubtitleCapture);
`;

async function ensureSubtitleAudio() {
  if (subAudioCtx && subSourceNode && subCaptureNode) {
    try { await subAudioCtx.resume(); } catch (e) { /* resume retried on tap */ }
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) throw new Error('Web Audio unavailable');
  if (!subAudioCtx) subAudioCtx = new AC({ latencyHint: 'interactive' });
  if (!subSourceNode) {
    subSourceNode = subAudioCtx.createMediaElementSource(video);
    // The audible path. Never disconnected after this point.
    subSourceNode.connect(subAudioCtx.destination);
  }
  if (!subMuteGain) {
    subMuteGain = subAudioCtx.createGain();
    subMuteGain.gain.value = 0;
    subMuteGain.connect(subAudioCtx.destination);
  }
  if (!subCaptureNode) {
    let node = null;
    if (subAudioCtx.audioWorklet && typeof AudioWorkletNode !== 'undefined'
        && typeof URL !== 'undefined' && URL.createObjectURL) {
      try {
        const blobUrl = URL.createObjectURL(new Blob([SUB_WORKLET_CODE], { type: 'application/javascript' }));
        try {
          await subAudioCtx.audioWorklet.addModule(blobUrl);
        } finally {
          URL.revokeObjectURL(blobUrl);
        }
        node = new AudioWorkletNode(subAudioCtx, 'mahvareh-subtitle-capture', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [1],
        });
        node.port.onmessage = (event) => handleSubtitlePcm(event.data);
      } catch (e) {
        node = null; // fall through to ScriptProcessor
      }
    }
    if (!node) {
      if (typeof subAudioCtx.createScriptProcessor !== 'function') {
        throw new Error('audio capture unavailable');
      }
      node = subAudioCtx.createScriptProcessor(8192, 2, 1);
      node.onaudioprocess = (event) => {
        const input = event.inputBuffer;
        const frames = input.length;
        const channels = input.numberOfChannels || 1;
        const mono = new Float32Array(frames);
        for (let ch = 0; ch < channels; ch++) {
          const data = input.getChannelData(ch);
          for (let i = 0; i < frames; i++) mono[i] += data[i] / channels;
        }
        handleSubtitlePcm(mono);
      };
    }
    subCaptureNode = node;
  }
  try { await subAudioCtx.resume(); } catch (e) { /* checked by caller via state */ }
}

function connectSubtitleCapture() {
  if (!subSourceNode || !subCaptureNode || !subMuteGain || subCaptureConnected) return;
  resetSubtitleBuffer();
  subSilenceSamples = 0;
  subHeardAudio = false;
  subLastVideoTime = null;
  subLastAdvanceAt = Date.now();
  subSourceNode.connect(subCaptureNode);
  subCaptureNode.connect(subMuteGain);
  subCaptureConnected = true;
}

// Box-average resample mono PCM to 16 kHz and gently normalize
// quiet streams (gain capped so noise is not blown up).
function subtitleDownsample(input, inputRate) {
  if (!input || !input.length || !inputRate) return new Float32Array(0);
  const ratio = inputRate / SUB_TARGET_RATE;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLength);
  let peak = 0;
  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    const v = sum / (end - start);
    out[i] = v;
    const a = Math.abs(v);
    if (a > peak) peak = a;
  }
  if (peak > 0 && peak < 0.8) {
    const gain = Math.min(4, 0.8 / peak);
    for (let i = 0; i < out.length; i++) out[i] *= gain;
  }
  return out;
}

function subtitleTakeWindow(windowSamples, dropSamples) {
  const win = new Float32Array(windowSamples);
  let written = 0;
  let toDrop = dropSamples;
  const kept = [];
  let keptLength = 0;
  for (const chunk of subPcmChunks) {
    if (written < windowSamples) {
      const take = Math.min(chunk.length, windowSamples - written);
      win.set(chunk.subarray(0, take), written);
      written += take;
    }
    // Everything past the drop point (the overlap tail plus any
    // overshoot) stays buffered for the next window.
    if (toDrop > 0) {
      const skipped = Math.min(chunk.length, toDrop);
      toDrop -= skipped;
      if (skipped < chunk.length) {
        const rest = chunk.slice(skipped);
        kept.push(rest);
        keptLength += rest.length;
      }
    } else {
      kept.push(chunk);
      keptLength += chunk.length;
    }
  }
  subPcmChunks = kept;
  subPcmLength = keptLength;
  return win;
}

function handleSubtitlePcm(chunk, rateOverride, fromSegments) {
  if (subState !== 'on' || !chunk || !chunk.length) return;
  if (!fromSegments && !subAudioCtx) return;
  const rate = rateOverride || (subAudioCtx && subAudioCtx.sampleRate) || 48000;
  let peak = 0;
  for (let i = 0; i < chunk.length; i++) {
    const a = Math.abs(chunk[i]);
    if (a > peak) peak = a;
  }
  const now = Date.now();
  if (typeof video.currentTime === 'number') {
    if (subLastVideoTime === null || video.currentTime > subLastVideoTime + 0.05) {
      subLastVideoTime = video.currentTime;
      subLastAdvanceAt = now;
    }
  }
  const playing = !!currentChannel && !video.paused && !video.ended
    && (typeof video.readyState !== 'number' || video.readyState >= 2)
    && now - subLastAdvanceAt < 1500;
  if (peak > 1e-7) {
    subHeardAudio = true;
    subSilenceSamples = 0;
  } else if (!fromSegments && playing && !subHeardAudio) {
    subSilenceSamples += chunk.length;
    if (subSilenceSamples >= SUB_SILENCE_S * rate) {
      failSubtitles('subtitleNoAudio', false);
      return;
    }
  }
  tinyEnsure();
  if (tinyActive()) {
    tinyFeed(chunk, rate);
    return;
  }
  subPcmChunks.push(chunk);
  subPcmLength += chunk.length;
  const server = sttServerActive();
  const winS = server ? SRV_WINDOW_S : SUB_WINDOW_S;
  const windowSamples = Math.floor(winS * rate);
  const dropSamples = Math.floor((winS - (server ? SRV_OVERLAP_S : SUB_OVERLAP_S)) * rate);
  while (subPcmLength >= windowSamples && subState === 'on') {
    const win = subtitleTakeWindow(windowSamples, dropSamples);
    let sumSq = 0;
    for (let i = 0; i < win.length; i++) sumSq += win[i] * win[i];
    const rms = Math.sqrt(sumSq / win.length);
    if (rms < SUB_RMS_MIN) continue; // silence/music bed: don't burn inference
    const audio = subtitleDownsample(win, rate);
    if (server) srvEnqueue(audio); // continuous, nothing dropped
    else if (subBusy) subPendingAudio = audio; // latest only
    else dispatchSubtitleAudio(audio);
  }
}

// --- Segment-fetch audio (Apple) ---
// Pure parsers first (unit-tested in dom-smoke): master -> lowest
// variant; media playlist -> segment list with sequence numbers.
function subtitleResolveUrl(url, base) {
  try { return new URL(url, base).href; } catch (e) { return url; }
}

function parseSubtitleMaster(text, baseUrl) {
  const lines = String(text || '').split(/\r?\n/);
  let best = null;
  let bestBw = Infinity;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line.startsWith('#EXT-X-STREAM-INF')) continue;
    const m = /BANDWIDTH=(\d+)/.exec(line);
    const bw = m ? parseInt(m[1], 10) : 0;
    for (let j = i + 1; j < lines.length; j++) {
      const uri = lines[j].trim();
      if (!uri || uri.startsWith('#')) continue;
      if (bw < bestBw) { bestBw = bw; best = subtitleResolveUrl(uri, baseUrl); }
      break;
    }
  }
  return best; // null = already a media playlist
}

function parseSubtitleMedia(text, baseUrl) {
  const lines = String(text || '').split(/\r?\n/);
  let seq = 0;
  let target = 6;
  let mapUrl = null;
  let dur = 0;
  const segments = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) {
      seq = parseInt(line.slice(22), 10) || 0;
    } else if (line.startsWith('#EXT-X-TARGETDURATION:')) {
      target = parseFloat(line.slice(22)) || target;
    } else if (line.startsWith('#EXT-X-MAP:')) {
      const m = /URI="([^"]+)"/.exec(line);
      if (m) mapUrl = subtitleResolveUrl(m[1], baseUrl);
    } else if (line.startsWith('#EXTINF:')) {
      dur = parseFloat(line.slice(8)) || 0;
    } else if (line && !line.startsWith('#')) {
      segments.push({ seq: seq++, url: subtitleResolveUrl(line, baseUrl), dur });
      dur = 0;
    }
  }
  return { segments, target, mapUrl };
}

// Minimal TS audio demux (adapted from rec-mp4.js): returns the
// concatenated audio PES payloads (ADTS AAC for type 0x0f, MP3
// frames for 0x03/0x04) or null when there is no usable audio.
function subtitleDemuxTsAudio(data) {
  let pmtPid = -1;
  let audioPid = -1;
  let audioType = 0;
  const chunks = [];
  let cur = null;
  const flush = () => {
    if (!cur || !cur.length) { cur = null; return; }
    let total = 0;
    for (const c of cur) total += c.length;
    const body = new Uint8Array(total);
    let o = 0;
    for (const c of cur) { body.set(c, o); o += c.length; }
    cur = null;
    if (body.length < 9 || body[0] !== 0 || body[1] !== 0 || body[2] !== 1) return;
    chunks.push(body.subarray(9 + body[8]));
  };
  let start = 0;
  while (start < data.length - 188 && !(data[start] === 0x47 && data[start + 188] === 0x47)) start++;
  for (let p = start; p + 188 <= data.length; p += 188) {
    if (data[p] !== 0x47) {
      let q = p + 1;
      while (q + 188 <= data.length && !(data[q] === 0x47 && (q + 188 === data.length || data[q + 188] === 0x47))) q++;
      p = q - 188;
      continue;
    }
    const pusi = (data[p + 1] & 0x40) !== 0;
    const pid = ((data[p + 1] & 0x1f) << 8) | data[p + 2];
    const afc = (data[p + 3] >> 4) & 3;
    if ((data[p + 3] & 0xc0) !== 0) return null; // scrambled
    let off = p + 4;
    if (afc === 2) continue;
    if (afc === 3) off += 1 + data[p + 4];
    if (off >= p + 188) continue;
    if (pid === 0) {
      if (pusi) off += 1 + data[off];
      const secLen = ((data[off + 1] & 0x0f) << 8) | data[off + 2];
      const end = Math.min(off + 3 + secLen - 4, p + 188);
      for (let i = off + 8; i + 4 <= end; i += 4) {
        const prog = (data[i] << 8) | data[i + 1];
        if (prog !== 0) { pmtPid = ((data[i + 2] & 0x1f) << 8) | data[i + 3]; break; }
      }
      continue;
    }
    if (pid === pmtPid) {
      if (pusi) off += 1 + data[off];
      const secLen = ((data[off + 1] & 0x0f) << 8) | data[off + 2];
      const end = Math.min(off + 3 + secLen - 4, p + 188);
      const progInfoLen = ((data[off + 10] & 0x0f) << 8) | data[off + 11];
      for (let i = off + 12 + progInfoLen; i + 5 <= end;) {
        const type = data[i];
        const epid = ((data[i + 1] & 0x1f) << 8) | data[i + 2];
        const esLen = ((data[i + 3] & 0x0f) << 8) | data[i + 4];
        if (audioPid < 0 && (type === 0x0f || type === 0x03 || type === 0x04)) {
          audioPid = epid; audioType = type;
        }
        i += 5 + esLen;
      }
      continue;
    }
    if (pid !== audioPid) continue;
    if (pusi) { flush(); cur = []; }
    if (cur) cur.push(data.subarray(off, p + 188));
  }
  flush();
  if (audioPid < 0 || !chunks.length) return null;
  let total = 0;
  for (const c of chunks) total += c.length;
  if (!total) return null;
  const bytes = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { bytes.set(c, o); o += c.length; }
  return { audioType, bytes };
}

const SUB_AAC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

// Wrap raw ADTS AAC frames into an audio-only MP4 (vendored
// mp4-muxer) — Safari's decodeAudioData definitely accepts MP4
// AAC even where raw ADTS is refused.
function subtitleWrapAacMp4(adts) {
  try {
    if (!window.Mp4Muxer) return null;
    const frames = [];
    let rate = 0;
    let ch = 2;
    let obj = 2;
    let i = 0;
    while (i + 7 <= adts.length) {
      if (adts[i] !== 0xff || (adts[i + 1] & 0xf6) !== 0xf0) { i++; continue; }
      const prot = adts[i + 1] & 1;
      const o = ((adts[i + 2] >> 6) & 3) + 1;
      const fi = (adts[i + 2] >> 2) & 0x0f;
      const c = ((adts[i + 2] & 1) << 2) | (adts[i + 3] >> 6);
      const len = ((adts[i + 3] & 3) << 11) | (adts[i + 4] << 3) | (adts[i + 5] >> 5);
      const hl = prot ? 7 : 9;
      if (len < hl || fi >= SUB_AAC_RATES.length || i + len > adts.length) { i++; continue; }
      if (!rate) { rate = SUB_AAC_RATES[fi]; ch = c || 2; obj = o; }
      frames.push(adts.slice(i + hl, i + len));
      i += len;
    }
    if (!frames.length || !rate) return null;
    const target = new window.Mp4Muxer.ArrayBufferTarget();
    const muxer = new window.Mp4Muxer.Muxer({
      target,
      audio: { codec: 'aac', numberOfChannels: ch, sampleRate: rate },
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });
    const ri = SUB_AAC_RATES.indexOf(rate);
    const asc = new Uint8Array([(obj << 3) | (ri >> 1), ((ri & 1) << 7) | (ch << 3)]);
    const meta = { decoderConfig: { codec: 'mp4a.40.' + obj, numberOfChannels: ch, sampleRate: rate, description: asc } };
    const durUs = Math.round(1024 * 1e6 / rate);
    frames.forEach((f, idx) => {
      muxer.addAudioChunkRaw(f, 'key', idx * durUs, durUs, idx === 0 ? meta : undefined);
    });
    muxer.finalize();
    return new Uint8Array(target.buffer);
  } catch (e) {
    return null;
  }
}

function subtitleDecodeAudio(bytes) {
  // Promise + legacy callback forms (old Safari).
  return new Promise((resolve, reject) => {
    if (!subDecodeCtx || typeof subDecodeCtx.decodeAudioData !== 'function') {
      reject(new Error('decodeAudioData unavailable'));
      return;
    }
    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    let settled = false;
    const ok = (b) => { if (!settled) { settled = true; resolve(b); } };
    const bad = (e) => { if (!settled) { settled = true; reject(e || new Error('decode failed')); } };
    try {
      const r = subDecodeCtx.decodeAudioData(buf, ok, bad);
      if (r && typeof r.then === 'function') r.then(ok, bad);
    } catch (e) { bad(e); }
  });
}

async function subtitleSegmentToPcm(segBytes, isFmp4) {
  let audioBuf = null;
  if (isFmp4) {
    const parts = subSegInitBytes ? [subSegInitBytes, segBytes] : [segBytes];
    let total = 0;
    for (const p of parts) total += p.length;
    const joined = new Uint8Array(total);
    let o = 0;
    for (const p of parts) { joined.set(p, o); o += p.length; }
    audioBuf = await subtitleDecodeAudio(joined);
  } else {
    const demuxed = subtitleDemuxTsAudio(segBytes);
    if (!demuxed) throw new Error('no usable audio in segment');
    try {
      audioBuf = await subtitleDecodeAudio(demuxed.bytes);
    } catch (e) {
      const mp4 = demuxed.audioType === 0x0f ? subtitleWrapAacMp4(demuxed.bytes) : null;
      if (!mp4) throw e;
      audioBuf = await subtitleDecodeAudio(mp4);
    }
  }
  const channels = audioBuf.numberOfChannels || 1;
  const frames = audioBuf.length;
  const mono = new Float32Array(frames);
  for (let ch = 0; ch < channels; ch++) {
    const data = audioBuf.getChannelData(ch);
    for (let i = 0; i < frames; i++) mono[i] += data[i] / channels;
  }
  return { pcm: mono, rate: audioBuf.sampleRate || 48000 };
}

function stopSubtitleSegments() {
  subSegGen++;
  if (subSegTimer) { clearTimeout(subSegTimer); subSegTimer = null; }
  subSegMediaUrl = '';
  subSegInitBytes = null;
  subSegSeen = new Set();
  subSegFailures = 0;
}

async function subtitleFetchBytes(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res || !res.ok) throw new Error('fetch failed ' + (res && res.status));
  return new Uint8Array(await res.arrayBuffer());
}

async function subtitleFetchText(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res || !res.ok) throw new Error('fetch failed ' + (res && res.status));
  return res.text();
}

// Poll the media playlist, download each new segment once,
// decode its audio, feed the shared window pipeline. Any
// repeated failure = honest message, video untouched.
async function subtitleSegmentLoop(gen) {
  const alive = () => gen === subSegGen && subState === 'on';
  try {
    if (!subSegMediaUrl) {
      const masterUrl = proxyMode ? proxiedUrl(currentChannel.url) : currentChannel.url;
      const text = await subtitleFetchText(masterUrl);
      if (!alive()) return;
      subSegMediaUrl = parseSubtitleMaster(text, masterUrl) || masterUrl;
    }
    const mediaText = await subtitleFetchText(subSegMediaUrl);
    if (!alive()) return;
    const media = parseSubtitleMedia(mediaText, subSegMediaUrl);
    if (!media.segments.length) throw new Error('empty media playlist');
    if (media.mapUrl && !subSegInitBytes) {
      subSegInitBytes = await subtitleFetchBytes(media.mapUrl);
      if (!alive()) return;
    }
    // First poll: start near the live edge (last two segments)
    // so captions begin quickly without a data burst.
    if (!subSegSeen.size && media.segments.length > 2) {
      for (const s of media.segments.slice(0, -2)) subSegSeen.add(s.seq);
    }
    for (const seg of media.segments) {
      if (!alive()) return;
      if (subSegSeen.has(seg.seq)) continue;
      subSegSeen.add(seg.seq);
      const bytes = await subtitleFetchBytes(seg.url);
      if (!alive()) return;
      const { pcm, rate } = await subtitleSegmentToPcm(bytes, !!media.mapUrl);
      if (!alive()) return;
      subSegFailures = 0;
      handleSubtitlePcm(pcm, rate, true);
    }
    // Keep the seen-set bounded on long sessions.
    if (subSegSeen.size > 200) {
      const keep = media.segments.map((s) => s.seq);
      subSegSeen = new Set(keep);
    }
    const delay = Math.max(2000, Math.min(5000, (media.target || 6) * 500));
    subSegTimer = setTimeout(() => { subtitleSegmentLoop(gen); }, delay);
  } catch (e) {
    if (!alive()) return;
    subSegFailures++;
    subSegMediaUrl = ''; // re-resolve variant next try
    if (subSegFailures >= 3) {
      failSubtitles('subtitleNoAudio', false, false);
      return;
    }
    subSegTimer = setTimeout(() => { subtitleSegmentLoop(gen); }, 3000);
  }
}

function startSubtitleSegments() {
  stopSubtitleSegments();
  resetSubtitleBuffer();
  const gen = subSegGen;
  subtitleSegmentLoop(gen);
}

async function toggleSubtitles(mode = 'subtitle') {
  if (subState === 'loading' || subState === 'on') {
    if (subMode === mode) { stopSubtitles(); return; }
    // The other mode is running: switch in place (one active at a
    // time), keeping the model and the audio path.
    setSubMode(mode);
    if (subState === 'on') setSubtitleOverlay(null);
    updateSubtitleBtn();
    return;
  }
  setSubMode(mode);
  srvFallback = false; // a fresh start tries the server again
  srvReset();
  tinyRestartSession();
  if (!currentChannel || video.paused) {
    setStatus(S('subtitleNoChannel'), true);
    return;
  }
  if (!subtitleSupported()) {
    failSubtitles('subtitleUnsupported', false);
    return;
  }
  // Known no-CORS channel: the tap can never get audio —
  // honest message
  // immediately, no model download, no silence wait. (The
  // button is hidden for these channels; this is the guard for
  // every other path that lands here.)
  if (!subtitleCorsKnown()) {
    failSubtitles('subtitleNoAudio', false, false);
    return;
  }
  const session = ++subSession;
  subState = 'loading';
  subProgressPct = subWorkerReady ? 100 : 0;
  subProgressFiles = new Map();
  setSubtitleOverlay(null);
  updateSubtitleBtn();
  if (session !== subSession || subState !== 'loading') return;
  try {
    if (subtitleSegmentMode()) {
      // Apple: segment-fetch path. Only a decode context is
      // created inside the gesture; the video element and its
      // playback are never touched.
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!subDecodeCtx) subDecodeCtx = new AC();
      try { await subDecodeCtx.resume(); } catch (e) { /* decode may still work */ }
    } else {
      // Create/resume the audio graph inside the tap gesture so
      // the context is allowed to run; the capture tap itself
      // connects only once the model is ready.
      await ensureSubtitleAudio();
    }
    if (session !== subSession || subState !== 'loading') return;
    if (!subtitleSegmentMode() && subAudioCtx && subAudioCtx.state && subAudioCtx.state !== 'running') {
      try { await subAudioCtx.resume(); } catch (e) { /* fall through */ }
    }
    if (session !== subSession || subState !== 'loading') return;
    if (sttServerActive()) {
      // Server engine: no model download, captions start at once.
      subState = 'on';
      subProgressPct = 100;
      if (subtitleSegmentMode()) startSubtitleSegments();
      else connectSubtitleCapture();
      setSubtitleOverlay(null);
      updateSubtitleBtn();
      return;
    }
    if (subWorkerReady && subWorker) {
      subState = 'on';
      if (subtitleSegmentMode()) startSubtitleSegments();
      else connectSubtitleCapture();
      setSubtitleOverlay(null);
      updateSubtitleBtn();
      return;
    }
    const worker = ensureSubtitleWorker(session);
    armSubtitleLoadTimer(session);
    worker.postMessage({ type: 'load' });
  } catch (e) {
    if (session === subSession) failSubtitles('subtitleUnsupported', false);
  }
}
if (subtitleBtn) subtitleBtn.addEventListener('click', () => { toggleSubtitles('subtitle'); });
if (translateBtn) translateBtn.addEventListener('click', () => { toggleSubtitles('translate'); });
if (subSettingsBtn && subSettingsPanel) {
  subSettingsBtn.addEventListener('click', () => {
    subSettingsPanel.hidden = !subSettingsPanel.hidden;
    subSettingsBtn.setAttribute('aria-expanded', subSettingsPanel.hidden ? 'false' : 'true');
    if (!subSettingsPanel.hidden) renderSubtitleSettings();
  });
}
if (subLangSelect) subLangSelect.addEventListener('change', () => {
  if (SUB_LANGS.includes(subLangSelect.value)) {
    subSettings.lang = subLangSelect.value;
    saveSubtitleSettings();
    applySubtitleSettings();
  }
});
if (subOutputSelect) subOutputSelect.addEventListener('change', () => {
  subSettings.output = subOutputSelect.value === 'en' ? 'en' : 'same';
  saveSubtitleSettings();
  applySubtitleSettings();
});
if (subSettingsPanel) {
  subSettingsPanel.querySelectorAll('[data-sub-size]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (SUB_SIZES[btn.dataset.subSize]) {
        subSettings.size = btn.dataset.subSize;
        saveSubtitleSettings();
        renderSubtitleSettings();
      }
    });
  });
}
renderSubtitleSettings();
// Once the media-element source exists, the audible channel audio
// flows through this context even with subtitles off. If the OS
// suspends it (call, backgrounding), resume on playback so the
// channel never stays muted because of the subtitle graph.
video.addEventListener('playing', () => {
  if (subAudioCtx && subAudioCtx.state && subAudioCtx.state !== 'running') {
    subAudioCtx.resume().catch(() => {});
  }
});

// --- Recording the playing channel ---
// Records whatever is playing in <video> via video.captureStream()
// + MediaRecorder — so it works for HLS (hls.js) and direct streams
// alike, with no server and no new dependency. The file is .webm
// (or .mp4 where the browser only offers that) and is downloaded
// when recording stops. Long recordings are split into parts
// (~250 MB or 15 min per part) so a long session does not grow one
// huge in-memory blob. Recording stops automatically when the
// channel changes, the quality changes, the sleep timer fires, the
// video errors, or a capture track ends. The tab must stay open and
// the channel must keep playing — closing the tab ends the recording.
// Known limits: iOS Safari / native-HLS streams and some no-CORS
// channels may record silence/black or refuse to start; in that case
// the user gets a clear status message and playback is untouched.
// v2 fallback: when v1 fails to start (no tracks, MediaRecorder
// constructor/start throws, or it errors immediately with no data),
// HLS channels fall back to segment recording — the .m3u8 playlist
// is polled and each new .ts segment is fetched (CORS * required)
// and concatenated into a .ts file (plays in VLC). Encrypted
// (EXT-X-KEY) or non-.ts streams cannot use the fallback.
// v3: the fallback first captures the fragments hls.js actually
// loads (FRAG_LOADED, in playback order, from the fragment playing
// at record start) so the .ts matches what the user sees. Only if
// no fragment arrives in 10s, or there is no hls.js instance, does
// it poll the live-edge playlist — with an explicit offset warning
// (recSegOffset), because that file can run ahead of the picture.
// v4: v3 still shifted, because hls.js downloads fragments up to
// ~30s (maxBufferLength) BEFORE they are shown, and the fragment
// playing at record start was already buffered, so FRAG_LOADED never
// fires for it at all. So v4 (a) backfills the already-buffered
// fragments from hls.levels[].details.fragments at record start
// (fetched by URL, same CORS requirement as polling), and (b) holds
// every fragment in a pending queue and commits it to the file ONLY
// when video.currentTime reaches its start — i.e. when the user
// actually starts seeing it. On stop, only released fragments are
// kept (plus the fragment playing at stop, so a very short recording
// is not empty); buffered-ahead fragments the user never saw are
// discarded. If timeline mapping is unavailable for a fragment, it
// is released after the live delay measured at record start
// (liveSyncPosition / seekable end minus currentTime).
const REC_MIME_CANDIDATES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
const REC_PART_MAX_BYTES = 250 * 1024 * 1024;
const REC_PART_MAX_MS = 15 * 60 * 1000;
const REC_TIMESLICE_MS = 5000;
let recRecorder = null;
let recStream = null;
let recChunks = [];
let recBytes = 0;
let recPart = 0;
let recStartedAt = 0;
let recPartStartedAt = 0;
let recTimer = null;
let recChannel = null;
let recMime = '';
let recExt = 'webm';
let recStopReason = '';
// v2 segment-recording state. recSegActive is true while the
// fallback is running (or starting); recSegSeq invalidates in-flight
// fetches when recording stops or a new attempt starts.
let recSegActive = false;
let recSegSeq = 0;
let recSegTimer = null;
let recSegSeen = null; // Set of absolute segment URLs already fetched
let recSegFailCount = 0;
let recV1GotData = false;
let recSegTried = false;
let recSuppressFinish = false;
// v3: FRAG_LOADED capture state. When hls.js is the player, the
// fallback first tries to collect exactly the fragments hls.js
// loads for playback (in playback order, from the fragment playing
// at record start onward) instead of polling the live-edge playlist,
// which lags/leads what the user sees by ~30-60s. recFragMode is
// true only while that capture is the active source; recSegPolling
// is true once the polling path has started, so the two never run
// together and no segment is counted twice.
let recFragHls = null;
let recFragHandler = null;
let recFragTimer = null;
let recFragMode = false;
let recFragGotData = false;
let recFragLastSn = -1;
let recSegPolling = false;
let recSegUrl = '';
// v4: time-gated release. recFragPending holds fragments that have
// been loaded (via FRAG_LOADED or the start-of-recording backfill)
// but not yet shown to the user, in playback order. A fragment is
// committed to recChunks only when the player starts playing it
// (video.currentTime >= frag.start). recFragReleaseTimer ticks every
// 500ms to release due fragments. recLiveDelayMs is the live delay
// (live edge minus currentTime) measured at record start, used as
// the fallback release delay when a fragment has no usable start.
let recFragPending = [];
let recFragReleaseTimer = null;
let recLiveDelayMs = null;
// v7: precise window. recFragT0 is the picture position when Record
// was pressed. A boundary fragment is kept only if at least half of
// it lies inside [Record, Stop], so the file starts/ends within half
// a segment (~2s on 4s segments) of what the user actually watched,
// instead of up to a whole extra segment on each side.
let recFragT0 = null;
let recFragLastCommit = null; // { chunk, start, duration } of the newest committed fragment
function recFragCommit(p) {
  try {
    if (recFragT0 !== null && typeof p.start === 'number' && typeof p.duration === 'number' && p.duration > 0) {
      const inside = (p.start + p.duration) - recFragT0;
      if (inside < p.duration / 2) return; // mostly before Record was pressed
    }
  } catch (e) { /* timing unknown: keep it */ }
  recSegAddChunk(p.chunk);
  recFragLastCommit = { chunk: p.chunk, start: p.start, duration: p.duration };
}
// v4: v1 retry state. recV1Retried is set once a recording attempt
// has used its single captureStream retry (see startRecording).
let recV1RetryTimer = null;
let recV1Retried = false;
// The URL most recently handed to loadStream (master URL, or the
// chosen quality variant) — the fallback records this exact stream.
let currentStreamUrl = '';

function recSupported() {
  return typeof MediaRecorder !== 'undefined'
    && (typeof video.captureStream === 'function' || typeof video.mozCaptureStream === 'function');
}
function recFmtSize(bytes) { return (bytes / 1048576).toFixed(1) + ' MB'; }
function recFmtTime(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
function recFileBase() {
  const raw = (recChannel && recChannel.name ? recChannel.name : 'channel');
  const name = raw.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'channel';
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return name + '-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes());
}
function recIsActive() { return !!recRecorder || recSegActive; }
function updateRecBtn() {
  if (!recBtn) return;
  if (recIsActive()) {
    setBtnLabel(recBtn, recFmtTime(Date.now() - recStartedAt) + ' · ' + recFmtSize(recBytes));
    setBtnName(recBtn, S('recStop'));
    recBtn.classList.add('on');
    recBtn.classList.add('rec-on');
  } else {
    setBtnLabel(recBtn, '');
    setBtnName(recBtn, S('recLabel'));
    recBtn.classList.remove('on');
    recBtn.classList.remove('rec-on');
  }
}
// v8: MediaRecorder writes WebM with no Duration in its header
// (it streams, so it can't know the length up front). Phone galleries
// read that as 00:00 and close the video at once. Before saving, add
// the real duration to the WebM Info element. Any parse problem
// returns null and the original file is saved unchanged.
function recWebmReadVint(u8, pos, keepMarker) {
  const b = u8[pos];
  if (b === undefined) return null;
  let len = 1, mask = 0x80;
  while (len <= 8 && !(b & mask)) { len++; mask >>= 1; }
  if (len > 8 || pos + len > u8.length) return null;
  let val = keepMarker ? b : (b & (mask - 1));
  let allOnes = (b & (mask - 1)) === (mask - 1);
  for (let i = 1; i < len; i++) {
    val = val * 256 + u8[pos + i];
    if (u8[pos + i] !== 0xff) allOnes = false;
  }
  return { len, val, unknown: !keepMarker && allOnes };
}
function recWebmFixDuration(buf, durationMs) {
  try {
    const u8 = new Uint8Array(buf);
    let p = 0;
    const ebml = recWebmReadVint(u8, p, true);
    if (!ebml || ebml.val !== 0x1A45DFA3) return null;
    p += ebml.len;
    const ebmlSize = recWebmReadVint(u8, p, false);
    if (!ebmlSize) return null;
    p += ebmlSize.len + ebmlSize.val;
    const seg = recWebmReadVint(u8, p, true);
    if (!seg || seg.val !== 0x18538067) return null;
    p += seg.len;
    const segSize = recWebmReadVint(u8, p, false);
    if (!segSize) return null;
    p += segSize.len;
    // Walk the Segment's children until Info.
    for (let guard = 0; guard < 16 && p < u8.length; guard++) {
      const idStart = p;
      const id = recWebmReadVint(u8, p, true);
      if (!id) return null;
      p += id.len;
      const sz = recWebmReadVint(u8, p, false);
      if (!sz || sz.unknown) return null;
      p += sz.len;
      const bodyStart = p, bodyEnd = p + sz.val;
      if (bodyEnd > u8.length) return null;
      if (id.val === 0x1F43B675) return null; // reached a Cluster: no Info
      if (id.val !== 0x1549A966) { p = bodyEnd; continue; }
      // Inside Info: find TimecodeScale and Duration.
      let scale = 1000000, q = bodyStart, durPos = -1, durLen = 0;
      while (q < bodyEnd) {
        const cid = recWebmReadVint(u8, q, true); if (!cid) return null;
        const csz = recWebmReadVint(u8, q + cid.len, false); if (!csz) return null;
        const cb = q + cid.len + csz.len;
        if (cid.val === 0x2AD7B1) { let v = 0; for (let i = 0; i < csz.val; i++) v = v * 256 + u8[cb + i]; if (v > 0) scale = v; }
        if (cid.val === 0x4489) { durPos = cb; durLen = csz.val; }
        q = cb + csz.val;
      }
      const dur = durationMs * 1e6 / scale;
      if (durPos >= 0 && (durLen === 8 || durLen === 4)) {
        const out = u8.slice(0);
        const dv = new DataView(out.buffer);
        if (durLen === 8) dv.setFloat64(durPos, dur); else dv.setFloat32(durPos, dur);
        return out;
      }
      // No Duration: rebuild Info with an 8-byte float Duration added.
      const newBodyLen = sz.val + 11;
      const head = new Uint8Array(4 + 8);
      head.set([0x15, 0x49, 0xA9, 0x66], 0);
      head[4] = 0x01; // 8-byte size vint
      let n = newBodyLen;
      for (let i = 11; i >= 5; i--) { head[i] = n % 256; n = Math.floor(n / 256); }
      const durEl = new Uint8Array(11);
      durEl.set([0x44, 0x89, 0x88], 0);
      new DataView(durEl.buffer).setFloat64(3, dur);
      const out = new Uint8Array(idStart + head.length + sz.val + durEl.length + (u8.length - bodyEnd));
      out.set(u8.subarray(0, idStart), 0);
      let o = idStart;
      out.set(head, o); o += head.length;
      out.set(u8.subarray(bodyStart, bodyEnd), o); o += sz.val;
      out.set(durEl, o); o += durEl.length;
      out.set(u8.subarray(bodyEnd), o);
      return out;
    }
    return null;
  } catch (e) { return null; }
}
// Android app (MahvarehAndroid bridge): write the file straight into
// the phone gallery in base64 pieces; WebView can't download blob: URLs.
function recSaveViaAndroid(blob, name) {
  const br = window.MahvarehAndroid;
  const id = br.begin(name, blob.type || 'video/mp4');
  if (!id) return Promise.reject(new Error('begin failed'));
  const STEP = 768 * 1024; // multiple of 3 so base64 pieces join cleanly
  let off = 0;
  const next = () => {
    if (off >= blob.size) { br.finish(id); return Promise.resolve(); }
    const piece = blob.slice(off, Math.min(off + STEP, blob.size));
    off += STEP;
    return piece.arrayBuffer().then((ab) => {
      const u8 = new Uint8Array(ab);
      let bin = '';
      for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
      if (!br.append(id, btoa(bin))) throw new Error('append failed');
      return next();
    });
  };
  return next().catch((e) => { try { br.abort(id); } catch (e2) { /* ignore */ } throw e; });
}
function recSaveBlob(blob, name) {
  if (window.MahvarehAndroid && typeof window.MahvarehAndroid.begin === 'function') {
    recSaveViaAndroid(blob, name).catch(() => { try { setStatus(S('recFail'), true); } catch (e) { /* ignore */ } });
    return;
  }
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) { /* already revoked */ } }, 60000);
  } catch (e) { /* download failed — recording itself already ended */ }
}
function recDownloadPart() {
  if (!recChunks.length) return;
  const part = recPart;
  const name = recFileBase() + '-part' + part + '.' + recExt;
  const mime = recMime || 'video/webm';
  const durationMs = Math.max(0, Date.now() - (recPartStartedAt || Date.now()));
  try {
    if (recExt === 'ts' && typeof window.recTsToMp4 === 'function') {
      const parts = recChunks;
      const tsName = name;
      const mp4Name = name.replace(/\.ts$/, '.mp4');
      setTimeout(() => {
        let mp4 = null;
        try { mp4 = window.recTsToMp4(parts); } catch (e) { mp4 = null; }
        if (mp4 && mp4.length) recSaveBlob(new Blob([mp4], { type: 'video/mp4' }), mp4Name);
        else recSaveBlob(new Blob(parts, { type: mime }), tsName);
      }, 30);
      recChunks = [];
      recBytes = 0;
      return;
    }
    const blob = new Blob(recChunks, { type: mime });
    if (recExt === 'webm' && durationMs > 0 && typeof blob.arrayBuffer === 'function') {
      blob.arrayBuffer().then((buf) => {
        const fixed = recWebmFixDuration(buf, durationMs);
        recSaveBlob(fixed ? new Blob([fixed], { type: mime }) : blob, name);
      }).catch(() => recSaveBlob(blob, name));
    } else {
      recSaveBlob(blob, name);
    }
  } catch (e) { /* download failed — recording itself already ended */ }
  recChunks = [];
  recBytes = 0;
}
function recFinishStop() {
  // Runs from MediaRecorder.onstop (after the final chunk arrives).
  recDownloadPart();
  recStream = null;
  recChannel = null;
  const reason = recStopReason;
  recStopReason = '';
  updateRecBtn();
  if (reason === 'change') setStatus(S('recStoppedNewChannel'));
  else if (reason === 'stop') setStatus(S('recSaved'));
  else if (reason === 'error') setStatus(S('recFail'), true);
}
function recSegAddChunk(chunk) {
  // Shared by the v3 FRAG_LOADED path and the polling path: append
  // one segment, update size, and split into a new part at the
  // same ~250 MB / 15 min limits as v1.
  try {
    const size = (chunk && typeof chunk.byteLength === 'number') ? chunk.byteLength
      : (chunk && typeof chunk.size === 'number') ? chunk.size : 0;
    recChunks.push(chunk);
    recBytes += size;
    if (recBytes >= REC_PART_MAX_BYTES || Date.now() - recPartStartedAt >= REC_PART_MAX_MS) {
      recDownloadPart();
      recPart += 1;
      recPartStartedAt = Date.now();
    }
    updateRecBtn();
  } catch (e) { /* a bad chunk must never break playback */ }
}
function recDetachFrag() {
  // Detach the FRAG_LOADED listener (if any) so later playback is
  // unaffected. Also stops the v4 release ticker and discards the
  // pending queue: unreleased fragments were never shown to the user,
  // so they must not leak into a later recording. Never throws into
  // playback or recording teardown.
  if (recFragReleaseTimer) { try { clearInterval(recFragReleaseTimer); } catch (e) { /* already cleared */ } recFragReleaseTimer = null; }
  recFragPending = [];
  if (recFragTimer) { try { clearTimeout(recFragTimer); } catch (e) { /* already fired */ } recFragTimer = null; }
  if (recFragHls && recFragHandler) {
    try {
      if (typeof recFragHls.off === 'function') {
        const ev = (window.Hls && window.Hls.Events && window.Hls.Events.FRAG_LOADED) || 'hlsFragLoaded';
        recFragHls.off(ev, recFragHandler);
      }
    } catch (e) { /* instance already destroyed */ }
  }
  recFragHls = null;
  recFragHandler = null;
  recFragMode = false;
}
function recStopSegment(reason) {
  // Synchronous stop for v2/v3/v4 segment recording: cancel the poll
  // loop, detach the FRAG_LOADED listener, download whatever was
  // collected, and report like v1.
  if (!recSegActive) return;
  // v4: flush first, while the listener/queue still exist — only
  // fragments already released (i.e. actually seen) are kept, plus
  // the fragment playing at stop time so a very short recording is
  // not empty. Buffered-ahead fragments are discarded by detach.
  if (recFragMode) recFragFlushOnStop();
  recDetachFrag();
  recSegActive = false;
  recSegPolling = false;
  recSegSeq++;
  if (recSegTimer) { clearTimeout(recSegTimer); recSegTimer = null; }
  recDownloadPart();
  recChannel = null;
  updateRecBtn();
  if (reason === 'change') setStatus(S('recStoppedNewChannel'));
  else if (reason === 'stop') setStatus(S('recSaved'));
  else if (reason === 'error') setStatus(S('recFail'), true);
}
function stopRecording(reason) {
  if (recSegActive) { recStopSegment(reason || 'stop'); return; }
  // v4: cancel a pending v1 captureStream retry so it cannot start
  // a recording after the user stopped / changed channel.
  if (recV1RetryTimer) { try { clearTimeout(recV1RetryTimer); } catch (e) { /* already fired */ } recV1RetryTimer = null; }
  recV1Retried = false;
  if (!recRecorder) return;
  const r = recRecorder;
  recRecorder = null;
  recStopReason = reason || 'stop';
  if (recTimer) { clearInterval(recTimer); recTimer = null; }
  try {
    if (r.state === 'inactive') { recFinishStop(); return; }
    r.stop();
  } catch (e) { recFinishStop(); }
}
function recFailOrSegmentFallback() {
  // v1 could not start. For HLS, try the v2 segment fallback; for
  // anything else (or a browser with no MediaRecorder at all on a
  // non-HLS stream) keep the original message.
  const url = currentStreamUrl || (currentChannel && currentChannel.url) || '';
  if (url.toLowerCase().includes('.m3u8')) { startSegmentRecording(url); return; }
  if (!recSupported()) setStatus(S('recNotSupported'), true);
  else setStatus(S('recFail'), true);
}
// v9: on Android/Chrome (hls.js playing an MPEG-TS stream) record the
// broadcast's own fragments and save them as a standard MP4 (see
// rec-mp4.js): original quality, plays and seeks in the phone gallery.
// Browser WebM from MediaRecorder shows 00:00 / won't play in MIUI's
// gallery. If the stream turns out to be fMP4 or encrypted, fall back
// to MediaRecorder before anything was collected.
let recSegFirst = false;
function recMp4Capable() {
  try {
    return typeof window.recTsToMp4 === 'function' && !!window.Mp4Muxer
      && typeof hls !== 'undefined' && !!hls && !preferNativeHls();
  } catch (e) { return false; }
}
function recSegAbortToV1() {
  recDetachFrag();
  recSegActive = false;
  recSegPolling = false;
  recSegSeq++;
  if (recSegTimer) { clearTimeout(recSegTimer); recSegTimer = null; }
  recChunks = [];
  recBytes = 0;
  recChannel = null;
  recSegFirst = false;
  setTimeout(() => { if (!recIsActive()) startRecordingV1(); }, 0);
}
function startRecording() {
  if (recIsActive()) { stopRecording('stop'); return; }
  if (!currentChannel || video.paused) { setStatus(S('recNoChannel'), true); return; }
  const url = currentStreamUrl || (currentChannel && currentChannel.url) || '';
  recSegFirst = false;
  if (url.toLowerCase().includes('.m3u8') && recMp4Capable()) {
    recSegFirst = true;
    recSegTried = false;
    recSuppressFinish = false;
    startSegmentRecording(url);
    return;
  }
  startRecordingV1();
}
function startRecordingV1() {
  if (recIsActive()) return;
  if (!currentChannel || video.paused) { setStatus(S('recNoChannel'), true); return; }
  recV1GotData = false;
  recSegTried = false;
  recSuppressFinish = false;
  if (!recSupported()) { recFailOrSegmentFallback(); return; }
  let stream = null;
  try { stream = video.captureStream ? video.captureStream() : video.mozCaptureStream(); } catch (e) { stream = null; }
  if (!stream || !stream.getTracks || stream.getTracks().length === 0) {
    // v4: on Chrome/Android the capture tracks sometimes appear only
    // once the first frame has rendered — retry once after 1.5s
    // before giving up to the segment fallback. The retry is bound
    // to the same channel and only fires while nothing is recording.
    if (!recV1Retried) {
      recV1Retried = true;
      const ch = currentChannel;
      recV1RetryTimer = setTimeout(() => {
        recV1RetryTimer = null;
        if (recIsActive() || currentChannel !== ch || !currentChannel || video.paused) return;
        startRecordingV1();
      }, 1500);
      return;
    }
    recFailOrSegmentFallback(); return;
  }
  let mime = '';
  try {
    for (const m of REC_MIME_CANDIDATES) {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) { mime = m; break; }
    }
  } catch (e) { mime = ''; }
  let recorder = null;
  try { recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream); } catch (e) { recFailOrSegmentFallback(); return; }
  recMime = recorder.mimeType || mime || 'video/webm';
  recExt = recMime.indexOf('video/mp4') === 0 ? 'mp4' : 'webm';
  recStream = stream;
  recChannel = currentChannel;
  recChunks = [];
  recBytes = 0;
  recPart = 1;
  recStartedAt = Date.now();
  recPartStartedAt = recStartedAt;
  recorder.ondataavailable = (e) => {
    if (e && e.data && e.data.size) {
      recV1GotData = true;
      recChunks.push(e.data);
      recBytes += e.data.size;
      if (recBytes >= REC_PART_MAX_BYTES || Date.now() - recPartStartedAt >= REC_PART_MAX_MS) {
        recDownloadPart();
        recPart += 1;
        recPartStartedAt = Date.now();
      }
    }
    updateRecBtn();
  };
  // If v1 dies immediately with no data at all, it never really
  // recorded — switch to the segment fallback instead of failing.
  // Once real data arrived, an error is a genuine failure.
  // v4: the same applies if the recorder runs but silently delivers
  // no data at all (black/silent capture on some Android builds) —
  // the 1s watchdog below calls this after 10s with no data.
  const recV1EarlyFail = () => {
    if (!recRecorder || recV1GotData || recSegTried) return false;
    if (Date.now() - recStartedAt > 15000) return false;
    recSegTried = true;
    recSuppressFinish = true;
    const r = recRecorder;
    recRecorder = null;
    if (recTimer) { clearInterval(recTimer); recTimer = null; }
    try { r.stop(); } catch (e) { /* already stopped */ }
    recFailOrSegmentFallback();
    return true;
  };
  recorder.onerror = () => { if (recRecorder && !recV1EarlyFail()) stopRecording('error'); };
  recorder.onstop = () => {
    if (recSuppressFinish) { recSuppressFinish = false; return; }
    recFinishStop();
  };
  stream.getTracks().forEach((t) => {
    try { t.onended = () => { if (recRecorder && !recV1EarlyFail()) stopRecording('error'); }; } catch (e) { /* track has no onended */ }
  });
  try { recorder.start(REC_TIMESLICE_MS); } catch (e) { recFailOrSegmentFallback(); return; }
  recRecorder = recorder;
  recV1Retried = false; // a fresh attempt may use its retry again
  // v4 watchdog: a recorder that runs but never delivers a chunk
  // (silent black capture) must fall back to segments, not sit
  // forever producing an empty file.
  recTimer = setInterval(() => {
    updateRecBtn();
    if (!recV1GotData && Date.now() - recStartedAt > 10000) recV1EarlyFail();
  }, 1000);
  updateRecBtn();
  setStatus(S('recRecording') + ' — ' + (recChannel ? recChannel.name : ''));
}
// --- v2: HLS segment recording (fallback) ---
// Fetches the .m3u8 playlist directly and downloads each new .ts
// segment in order. This needs no captureStream/MediaRecorder, so it
// works where v1 refuses to start — as long as the playlist and its
// segments allow cross-origin fetch (CORS *). Encrypted streams
// (EXT-X-KEY) and fMP4/.m4s streams cannot be recorded this way.
function recResolveUrl(uri, base) {
  try { return new URL(uri, base).href; } catch (e) { return uri; }
}
async function recFetchText(url) {
  const res = await fetch(url);
  if (!res || !res.ok) throw new Error('playlist fetch failed: ' + (res && res.status));
  return await res.text();
}
function recPickVariant(masterText, masterUrl) {
  const lines = masterText.split(/\r?\n/);
  let best = null;
  let bestBw = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = (lines[i] || '').trim();
    if (line.indexOf('#EXT-X-STREAM-INF') !== 0) continue;
    const bwMatch = line.match(/BANDWIDTH=(\d+)/);
    const bw = bwMatch ? parseInt(bwMatch[1], 10) : 0;
    let j = i + 1;
    while (j < lines.length && ((lines[j] || '').trim() === '' || (lines[j] || '').trim().charAt(0) === '#')) j++;
    const uri = j < lines.length ? (lines[j] || '').trim() : '';
    if (!uri) continue;
    if (bw >= bestBw) { bestBw = bw; best = recResolveUrl(uri, masterUrl); }
  }
  return best;
}
function recParseMedia(text, baseUrl) {
  if (text.indexOf('#EXT-X-KEY') !== -1) return { encrypted: true, segments: [], target: 6 };
  if (text.indexOf('#EXT-X-MAP') !== -1) return { fmp4: true, segments: [], target: 6 };
  const targetMatch = text.match(/#EXT-X-TARGETDURATION:\s*(\d+)/);
  const target = targetMatch ? parseInt(targetMatch[1], 10) : 6;
  const segments = [];
  text.split(/\r?\n/).forEach((raw) => {
    const line = (raw || '').trim();
    if (!line || line.charAt(0) === '#') return;
    segments.push(recResolveUrl(line, baseUrl));
  });
  return { encrypted: false, fmp4: false, segments, target: target || 6 };
}
async function recSegFetchNew(mediaUrl, seq) {
  // One poll: re-fetch the media playlist and download every .ts
  // segment we have not seen yet, in playlist order.
  const text = await recFetchText(mediaUrl);
  if (seq !== recSegSeq || !recSegActive) return;
  const parsed = recParseMedia(text, mediaUrl);
  if (parsed.encrypted || parsed.fmp4) throw new Error('segment recording unsupported for this stream');
  // v4 DVR safety: only ever take segments from the playlist tail
  // (~30s of video). A DVR playlist (e.g. Russia Today: ~10,800
  // segments / 12 hours) lists hours of old segments — taking
  // "everything unseen" would download the whole window and the
  // file would contain content from hours before the user pressed
  // Record. The tail slides forward with the playlist, so polling
  // still catches every new segment.
  const tail = parsed.segments.filter((u) => u.toLowerCase().indexOf('.ts') !== -1).slice(-recSegTailCount(parsed.target));
  const fresh = tail.filter((u) => !recSegSeen.has(u));
  for (const u of fresh) {
    if (seq !== recSegSeq || !recSegActive) return;
    const res = await fetch(u);
    if (!res || !res.ok) continue; // skip one bad segment, keep the rest
    const buf = await res.arrayBuffer();
    if (seq !== recSegSeq || !recSegActive) return;
    if (!buf || !buf.byteLength) continue;
    recSegSeen.add(u);
    recChunks.push(buf);
    recBytes += buf.byteLength;
    if (recBytes >= REC_PART_MAX_BYTES || Date.now() - recPartStartedAt >= REC_PART_MAX_MS) {
      recDownloadPart();
      recPart += 1;
      recPartStartedAt = Date.now();
    }
    updateRecBtn();
  }
  return parsed.target;
}
function recSegSchedule(mediaUrl, seq, delayMs) {
  if (seq !== recSegSeq || !recSegActive) return;
  if (recSegTimer) clearTimeout(recSegTimer);
  recSegTimer = setTimeout(async () => {
    if (seq !== recSegSeq || !recSegActive) return;
    try {
      recSegFailCount = 0;
      const target = await recSegFetchNew(mediaUrl, seq);
      if (seq !== recSegSeq || !recSegActive) return;
      recSegSchedule(mediaUrl, seq, Math.max(2000, (target || 6) * 1000));
    } catch (e) {
      // A few bad polls (flaky network) are tolerated; persistent
      // failure means the stream is gone — stop with an error.
      recSegFailCount++;
      if (recSegFailCount >= 3) { if (recSegActive) recStopSegment('error'); return; }
      recSegSchedule(mediaUrl, seq, 3000);
    }
  }, delayMs);
}
// --- v4: time-gated fragment release + backfill ---
// hls.js downloads fragments up to ~30s (maxBufferLength) BEFORE
// they are shown, so committing a fragment when it loads puts the
// file ~a buffer ahead of the picture. These helpers hold fragments
// in recFragPending and release each one only when the player
// actually starts playing it (video.currentTime >= frag.start).
function recFragNow() {
  try {
    return (video && typeof video.currentTime === 'number' && !isNaN(video.currentTime)) ? video.currentTime : null;
  } catch (e) { return null; }
}
function recFragLiveDelayMs() {
  // Live edge minus picture position, in ms, or null if unknowable.
  // Guarded: hls.liveSyncPosition and video.seekable may not exist.
  try {
    const t = recFragNow();
    if (t === null) return null;
    let edge = null;
    try { if (typeof hls !== 'undefined' && hls && typeof hls.liveSyncPosition === 'number' && !isNaN(hls.liveSyncPosition)) edge = hls.liveSyncPosition; } catch (e) { edge = null; }
    if (edge === null) {
      try {
        if (video && video.seekable && video.seekable.length) {
          const e2 = video.seekable.end(video.seekable.length - 1);
          if (typeof e2 === 'number' && !isNaN(e2)) edge = e2;
        }
      } catch (e) { edge = null; }
    }
    if (edge === null) return null;
    const d = (edge - t) * 1000;
    return (d > 0 && d < 120000) ? d : null;
  } catch (e) { return null; }
}
function recFragQueue(chunk, sn, start, duration) {
  // Insert one loaded fragment into the pending queue, kept sorted
  // by playback start (then sn) so release is always in order even
  // when the backfill and FRAG_LOADED interleave.
  const releaseAt = (start === null && recLiveDelayMs !== null) ? Date.now() + recLiveDelayMs : null;
  recFragPending.push({ chunk, sn, start, duration, releaseAt });
  recFragPending.sort((a, b) => {
    const sa = (typeof a.start === 'number') ? a.start : 1e9;
    const sb = (typeof b.start === 'number') ? b.start : 1e9;
    if (sa !== sb) return sa - sb;
    const na = (typeof a.sn === 'number') ? a.sn : 1e9;
    const nb = (typeof b.sn === 'number') ? b.sn : 1e9;
    return na - nb;
  });
}
function recFragReleaseDue() {
  // Commit every pending fragment whose playback time has arrived.
  // The queue is sorted, so stop at the first one not yet due.
  try {
    if (!recSegActive || !recFragMode || !recFragPending.length) return;
    const t = recFragNow();
    const now = Date.now();
    let i = 0;
    while (i < recFragPending.length) {
      const p = recFragPending[i];
      let due = false;
      if (t !== null && typeof p.start === 'number') due = t >= p.start - 0.25;
      else if (typeof p.releaseAt === 'number') due = now >= p.releaseAt;
      else due = true; // no timing info at all: release, don't stall forever
      if (!due) break;
      recFragCommit(p);
      i++;
    }
    if (i) recFragPending.splice(0, i);
  } catch (e) { /* release must never break playback */ }
}
function recFragFlushOnStop() {
  // On stop, keep only what was actually seen. If nothing was
  // released yet (very short recording), commit the fragment playing
  // at stop time — or, if its start is unknown, the earliest queued
  // one — so the file is not empty. Buffered-ahead fragments stay
  // in the queue and are discarded by recDetachFrag.
  try {
    if (!recFragMode || !recFragPending.length) return;
    recFragReleaseDue();
    // Keep every queued fragment that had started playing by the
    // moment Stop was pressed (start < now). The release ticker runs
    // every 500ms, so the fragment on screen at stop is often still
    // queued — dropping it cut the last few seconds off the file.
    const tStop = recFragNow();
    if (tStop !== null) {
      let k = 0;
      while (k < recFragPending.length) {
        const p = recFragPending[k];
        if (typeof p.start === 'number' && p.start < tStop) {
          // the on-screen fragment at Stop: keep it only if at least
          // half of it was actually watched
          const half = (typeof p.duration === 'number' && p.duration > 0) ? p.duration / 2 : 0;
          if (tStop - p.start >= half) recFragCommit(p);
          recFragPending.splice(k, 1);
          continue;
        }
        k++;
      }
      // The ticker may already have committed the fragment on screen
      // at Stop; drop it again if less than half of it was watched
      // (never leave the file empty).
      const lc = recFragLastCommit;
      if (lc && recChunks.length > 1 && recChunks[recChunks.length - 1] === lc.chunk
        && typeof lc.start === 'number' && typeof lc.duration === 'number' && lc.duration > 0
        && tStop - lc.start < lc.duration / 2) {
        recChunks.pop();
        try { recBytes -= lc.chunk.byteLength || 0; } catch (e) { /* size unknown */ }
      }
    }
    if (recChunks.length) return;
    const t = recFragNow();
    let idx = -1;
    if (t !== null) {
      for (let i = 0; i < recFragPending.length; i++) {
        const p = recFragPending[i];
        if (typeof p.start === 'number' && typeof p.duration === 'number' && t >= p.start && t < p.start + p.duration) { idx = i; break; }
      }
    }
    if (idx < 0) idx = 0;
    recSegAddChunk(recFragPending[idx].chunk);
    recFragPending.splice(idx, 1);
  } catch (e) { /* stop must never fail */ }
}
async function recFragBackfill(seq) {
  // v4: the fragment playing at record start was already buffered
  // BEFORE Record was pressed, so FRAG_LOADED never fires for it —
  // without this, the file would start ~a buffer (~30s) into the
  // recording. Enumerate the fragments hls.js currently holds
  // (hls.levels[].details.fragments, guarded — this is internal
  // hls.js state and may be absent) and fetch the ones not yet
  // fully played, by URL (same CORS requirement as polling).
  // Best-effort: any failure just means those fragments are missed.
  try {
    if (!recSegActive || !recFragMode || seq !== recSegSeq) return;
    let frags = null;
    try {
      const lv = (typeof hls !== 'undefined' && hls && hls.levels) ? hls.levels : null;
      if (!lv || !lv.length) return;
      let idx = -1;
      try { if (typeof hls.currentLevel === 'number' && hls.currentLevel >= 0 && hls.currentLevel < lv.length) idx = hls.currentLevel; } catch (e) { idx = -1; }
      const order = idx >= 0 ? [idx].concat(lv.map((_, i) => i).filter((i) => i !== idx)) : lv.map((_, i) => i);
      for (const i of order) {
        const det = lv[i] && lv[i].details;
        if (det && det.fragments && det.fragments.length) { frags = det.fragments; break; }
      }
    } catch (e) { return; }
    if (!frags) return;
    const t = recFragNow();
    for (const f of frags) {
      if (!recSegActive || !recFragMode || seq !== recSegSeq) return;
      try {
        if (!f || (f.type && f.type !== 'main')) continue;
        const u = f.url || '';
        if (!u || u.toLowerCase().indexOf('.m4s') !== -1) continue;
        if (f.decryptdata && f.decryptdata.uri) continue;
        const start = (typeof f.start === 'number') ? f.start : null;
        const dur = (typeof f.duration === 'number') ? f.duration : null;
        if (t !== null && start !== null && dur !== null && start + dur <= t) continue;
        const sn = (typeof f.sn === 'number') ? f.sn : null;
        const key = u || ('sn:' + sn + ':' + start);
        if (recSegSeen.has(key)) continue;
        const res = await fetch(u);
        if (!recSegActive || !recFragMode || seq !== recSegSeq) return;
        if (!res || !res.ok) continue;
        const buf = await res.arrayBuffer();
        if (!buf || !buf.byteLength) continue;
        if (recSegSeen.has(key)) continue;
        recSegSeen.add(key);
        if (sn !== null && sn > recFragLastSn) recFragLastSn = sn;
        recFragQueue(buf, sn, start, dur);
        recFragGotData = true;
        if (recFragTimer) { try { clearTimeout(recFragTimer); } catch (e) { /* already fired */ } recFragTimer = null; }
      } catch (e) { /* one bad backfill segment must not stop the rest */ }
    }
  } catch (e) { /* backfill is best-effort */ }
}
// How many playlist-tail segments the polling fallback may take at
// once — enough for ~30s of video, never the whole playlist. DVR
// playlists (e.g. Russia Today's, ~10,800 segments / 12 hours)
// would otherwise be downloaded in full and the file would contain
// hours of content the user never saw.
function recSegTailCount(target) {
  const n = Math.round(30 / (target || 6));
  return Math.min(10, Math.max(3, n));
}

async function startSegmentRecording(url) {
  // Entry point for the v2/v3 fallback. Non-HLS callers must not
  // reach here (recFailOrSegmentFallback guards that).
  // v3: prefer FRAG_LOADED capture when hls.js is the player, so
  // the file contains the fragments the player actually plays, in
  // playback order, from the fragment playing at record start
  // onward — not the live-edge playlist, which is ~30-60s ahead of
  // what the user sees. Only if no fragment arrives within 10s
  // (or there is no hls.js instance) do we fall back to polling,
  // with an explicit offset warning (recSegOffset).
  // v4: hold loaded fragments in a pending queue and commit each
  // only when the player starts playing it (time-gated release),
  // backfill the fragments already buffered at record start, and
  // cap polling to the playlist tail — a DVR playlist (Russia
  // Today: ~10,800 segments / 12h) must never be downloaded whole.
  if (recIsActive()) return;
  recSegSeq++;
  const seq = recSegSeq;
  recSegActive = true;
  recSegTried = true;
  recSegSeen = new Set();
  recSegFailCount = 0;
  recSegPolling = false;
  recSegUrl = url;
  recFragGotData = false;
  recFragLastSn = -1;
  recFragMode = false;
  recFragHls = null;
  recFragHandler = null;
  recFragPending = [];
  recLiveDelayMs = null;
  recMime = 'video/mp2t';
  recExt = 'ts';
  recChannel = currentChannel;
  recChunks = [];
  recBytes = 0;
  recPart = 1;
  recStartedAt = Date.now();
  recPartStartedAt = recStartedAt;
  updateRecBtn();
  setStatus(S('recSegmentMode') + ' — ' + (recChannel ? recChannel.name : ''));
  let fragHls = null;
  try {
    fragHls = (typeof hls !== 'undefined' && hls && typeof hls.on === 'function'
      && window.Hls && window.Hls.Events && window.Hls.Events.FRAG_LOADED) ? hls : null;
  } catch (e) { fragHls = null; }
  if (fragHls) {
    recFragHls = fragHls;
    recFragMode = true;
    recFragHandler = (_event, data) => {
      try {
        if (!recSegActive || !recFragMode || seq !== recSegSeq) return;
        const d = data || {};
        const frag = d.frag || {};
        // Only main video fragments: audio/subtitle fragments would
        // corrupt the concatenated .ts.
        if (frag.type && frag.type !== 'main') return;
        const fragUrl = frag.url || '';
        // fMP4 (.m4s) and encrypted fragments cannot go in a .ts.
        if ((fragUrl && fragUrl.toLowerCase().indexOf('.m4s') !== -1) || (frag.decryptdata && frag.decryptdata.uri)) {
          if (recSegFirst && !recChunks.length) { recSegAbortToV1(); return; }
          recStopSegment('error'); return;
        }
        const sn = (typeof frag.sn === 'number') ? frag.sn : null;
        if (sn !== null && sn <= recFragLastSn) return; // already collected / played
        // Skip fragments that finished playing before record start.
        // Keep the fragment playing now (start <= now < end) and
        // every fragment the player loads after it.
        let t = null;
        try { t = (video && typeof video.currentTime === 'number' && !isNaN(video.currentTime)) ? video.currentTime : null; } catch (e) { t = null; }
        if (t !== null && typeof frag.start === 'number' && typeof frag.duration === 'number') {
          if (frag.start + frag.duration <= t) return;
        }
        const payload = d.payload;
        // Duck-typed, not instanceof: hls.js may hand over a buffer
        // from another realm (worker/transmuxer), where instanceof
        // ArrayBuffer/Blob fails even though the payload is usable.
        // Blob accepts any ArrayBuffer / ArrayBufferView / Blob part.
        let chunk = null;
        if (payload && typeof payload === 'object') {
          if (typeof payload.byteLength === 'number' && payload.byteLength > 0) chunk = payload;
          else if (typeof payload.size === 'number' && payload.size > 0 && typeof payload.arrayBuffer === 'function') chunk = payload;
        }
        // v7: copy the bytes NOW. hls.js hands this same ArrayBuffer
        // to its transmux worker as a transferable right after this
        // event, which detaches it (byteLength becomes 0) — every
        // fragment loaded after Record was pressed used to end up as
        // an empty chunk, so files were seconds short. If the copy
        // fails or comes back empty, re-fetch the fragment by URL
        // (normally served from the browser cache).
        if (chunk && typeof chunk.byteLength === 'number') {
          try { chunk = chunk.slice(0); } catch (e) { chunk = null; }
          if (chunk && !chunk.byteLength) chunk = null;
        }
        const key = fragUrl || ('sn:' + sn + ':' + frag.start);
        if (recSegSeen.has(key)) return;
        recSegSeen.add(key);
        if (sn !== null && sn > recFragLastSn) recFragLastSn = sn;
        recFragGotData = true;
        if (recFragTimer) { try { clearTimeout(recFragTimer); } catch (e) { /* already fired */ } recFragTimer = null; }
        const fStart = (typeof frag.start === 'number') ? frag.start : null;
        const fDur = (typeof frag.duration === 'number') ? frag.duration : null;
        if (chunk) {
          // v4: do NOT commit yet — hold until the player actually
          // starts playing this fragment (recFragReleaseDue, 500ms).
          recFragQueue(chunk, sn, fStart, fDur);
        } else if (fragUrl) {
          fetch(fragUrl).then((res) => (res && res.ok) ? res.arrayBuffer() : null).then((buf) => {
            if (!buf || !buf.byteLength || !recSegActive || !recFragMode || seq !== recSegSeq) return;
            recFragQueue(buf, sn, fStart, fDur);
          }).catch(() => { /* one missed fragment must not stop recording */ });
        }
      } catch (e) { /* a bad fragment must never break playback */ }
    };
    try {
      fragHls.on(window.Hls.Events.FRAG_LOADED, recFragHandler);
    } catch (e) {
      recDetachFrag();
      startSegmentPolling(url, seq);
      return;
    }
    // v4: measure the live delay once, start the release ticker,
    // and backfill the fragments hls.js already buffered before
    // Record was pressed (FRAG_LOADED never fires for those).
    recLiveDelayMs = recFragLiveDelayMs();
    recFragT0 = recFragNow();
    recFragLastCommit = null;
    recFragReleaseTimer = setInterval(() => { try { recFragReleaseDue(); } catch (e) { /* never break playback */ } }, 500);
    recFragBackfill(seq);
    // No fragment within ~10s (player stalled, or hls.js already
    // buffered everything it needs): do NOT blindly fall back to
    // polling — on DVR playlists (e.g. Russia Today, ~12h of
    // segments) polling used to dump the whole window into the
    // file. If the player is actually playing with buffered data,
    // the buffer is simply full and the next fragment loads only
    // when playback advances — stay in frag mode and wait longer
    // (up to ~30s). Only when the player is NOT playing do we try
    // polling (now capped to the playlist tail), and if even that
    // wait produces nothing, fail cleanly instead of guessing.
    let recFragWaits = 0;
    const recFragWait = () => {
      if (!recSegActive || seq !== recSegSeq || !recFragMode) return;
      if (recFragGotData) return;
      let playing = false;
      try {
        playing = !!video && !video.paused && video.readyState >= 2
          && video.buffered && video.buffered.length > 0;
      } catch (e) { playing = false; }
      if (playing && recFragWaits < 2) {
        recFragWaits++;
        recFragTimer = setTimeout(recFragWait, 10000);
        return;
      }
      if (playing) {
        // Player is fine but hls.js gave us nothing to record in
        // ~30s — fail cleanly rather than record the wrong content.
        recStopSegment('error');
        return;
      }
      recDetachFrag();
      startSegmentPolling(url, seq);
    };
    recFragTimer = setTimeout(recFragWait, 10000);
    return;
  }
  // No hls.js instance (native HLS / direct): polling is the only
  // segment source available.
  startSegmentPolling(url, seq);
}
async function startSegmentPolling(url, seq) {
  // v2 polling path, used only when FRAG_LOADED capture is not
  // available or produced nothing in 10s. Downloads the live-edge
  // playlist segments, so the file can be a few seconds ahead of
  // what the user sees — the status says so (recSegOffset).
  if (!recSegActive || seq !== recSegSeq) return;
  recSegPolling = true;
  recSegSeen = new Set();
  recSegFailCount = 0;
  setStatus(S('recSegmentMode') + ' — ' + (recChannel ? recChannel.name : '') + ' · ' + S('recSegOffset'));
  try {
    let playlistUrl = url;
    let text = await recFetchText(url);
    if (seq !== recSegSeq || !recSegActive) return;
    if (text.indexOf('#EXT-X-STREAM-INF') !== -1) {
      const variant = recPickVariant(text, url);
      if (!variant) throw new Error('no variant in master playlist');
      playlistUrl = variant;
      text = await recFetchText(variant);
      if (seq !== recSegSeq || !recSegActive) return;
    }
    const parsed = recParseMedia(text, playlistUrl);
    if (parsed.encrypted || parsed.fmp4) throw new Error('segment recording unsupported for this stream');
    const mediaSegs = parsed.segments.filter((u) => u.toLowerCase().indexOf('.ts') !== -1);
    if (!mediaSegs.length) throw new Error('no .ts segments in playlist');
    // v4 DVR safety: download ONLY the tail of the playlist (~30s),
    // never the whole list. Russia Today's media playlist holds
    // ~10,800 segments (12 hours of DVR); downloading all of them
    // used to produce a file of completely different content.
    for (const u of mediaSegs.slice(-recSegTailCount(parsed.target))) {
      if (seq !== recSegSeq || !recSegActive) return;
      const res = await fetch(u);
      if (!res || !res.ok) continue;
      const buf = await res.arrayBuffer();
      if (seq !== recSegSeq || !recSegActive) return;
      if (!buf || !buf.byteLength) continue;
      recSegSeen.add(u);
      recChunks.push(buf);
      recBytes += buf.byteLength;
      updateRecBtn();
    }
    if (!recChunks.length) throw new Error('no segments downloaded');
    recSegSchedule(playlistUrl, seq, Math.max(2000, (parsed.target || 6) * 1000));
  } catch (e) {
    if (seq !== recSegSeq) return; // stopped meanwhile — stay quiet
    recDetachFrag();
    recSegActive = false;
    recSegPolling = false;
    recSegSeq++;
    if (recSegTimer) { clearTimeout(recSegTimer); recSegTimer = null; }
    recChunks = [];
    recBytes = 0;
    recChannel = null;
    updateRecBtn();
    setStatus(S('recFail'), true);
  }
}
if (recBtn) recBtn.addEventListener('click', () => {
  if (recIsActive()) stopRecording('stop');
  else startRecording();
});
window.addEventListener('beforeunload', (e) => {
  if (recIsActive()) { e.preventDefault(); e.returnValue = ''; }
});

let deepLinkChannel = null;
try {
  const chParam = new URLSearchParams(location.search).get('ch');
  if (chParam) deepLinkChannel = decodeChannelLink(chParam);
} catch (e) { deepLinkChannel = null; }

// --- Audio-only mode ---
// Hides the video surface (logo + name overlay) and, where the
// stream allows it, actually saves bandwidth: an audio-only
// rendition (EXT-X-MEDIA TYPE=AUDIO with its own URI) is preferred,
// else the lowest video variant. Single-rendition streams keep
// downloading video data — the overlay still helps battery/screen,
// but the bandwidth saving there is limited (stated in the report).
// Cycling the quality selector exits audio-only mode.
let audioOnly = false;
let audioRenditions = [];
let audioSwitchedStream = false;

function showAudioOverlay(c) {
  if (!audioOverlay) return;
  if (audioName) audioName.textContent = c ? displayChannelName(c) : '';
  if (audioLogo) {
    if (c && c.logo) { audioLogo.src = c.logo; audioLogo.hidden = false; }
    else audioLogo.hidden = true;
  }
  audioOverlay.hidden = false;
}

function hideAudioOverlay() {
  if (audioOverlay) audioOverlay.hidden = true;
}

function setAudioOnly(on) {
  if (!currentChannel) return;
  audioOnly = !!on;
  if (audioBtn) audioBtn.classList.toggle('on', audioOnly);
  if (audioOnly) {
    showAudioOverlay(currentChannel);
    let target = null;
    if (audioRenditions.length) target = audioRenditions[0];
    else if (qualityLevels.length > 1) {
      qualitySel = qualityLevels.length; // lowest variant
      updateQualityBtn();
      target = qualityLevels[qualityLevels.length - 1].url;
    }
    if (target) {
      audioSwitchedStream = true;
      setStatus(S('playing'));
      resetPlayer();
      loadStream(target, playSeq);
    }
  } else {
    hideAudioOverlay();
    if (audioSwitchedStream) {
      audioSwitchedStream = false;
      qualitySel = 0;
      updateQualityBtn();
      setStatus(S('playing'));
      resetPlayer();
      // Restore the master — through the proxy if this play is proxied
      // (rendition/variant URLs parsed from the proxied playlist are
      // already proxied; the master URL is not).
      loadStream(proxyMode ? proxiedUrl(currentChannel.url) : currentChannel.url, playSeq);
    }
  }
}
if (audioBtn) audioBtn.addEventListener('click', () => setAudioOnly(!audioOnly));

// Parse audio-only renditions (EXT-X-MEDIA TYPE=AUDIO ... URI="...")
// from a master playlist. Returns absolute URIs.
function parseAudioRenditions(text, masterUrl) {
  const out = [];
  try {
    for (const raw of String(text).split('\n')) {
      const line = raw.trim();
      if (!line.startsWith('#EXT-X-MEDIA')) continue;
      if (!/TYPE=AUDIO/.test(line)) continue;
      const m = /URI="([^"]+)"/.exec(line);
      if (!m) continue;
      try { out.push(new URL(m[1], masterUrl).href); } catch (e) { /* bad URI */ }
    }
  } catch (e) { return []; }
  return out;
}


// --- EPG (program guide) ---
// Two free XMLTV guides, fetched LAZILY (never on app load — first
// list render of a guide-bearing feed, or first play) and parsed
// with a targeted regex scan (no DOMParser over 3.7 MB of XML on a
// phone). Only programmes within [now-1h, now+48h] are kept.
// Sources (verified 2026-12-11, CORS *):
//  - sepehr.xml: IRIB nationals + provincials (46 channels, ~80 KB
//    on the wire). ~2-day window, refreshed about daily.
//  - persiana.xml: Persiana mains + MBC/Shahid block (~300 KB
//    wire, 9-day window, daily). Also gives the sa feed a bonus.
// NOT used: persiana final.xml.gz / irib.xml.gz (June-stale) and
// iptv-org's hosted EPG (404). Matching: tvg-id (strip @SD), else
// normalized Persian name (display-names from the XML itself plus
// a small alias map for digit forms). Placeholder titles
// (میان برنامه, آگهی, time blocks) are filtered — showing nothing
// beats showing «18:00 - 20:00». No guide exists for GEM / Iran
// International / BBC Persian / satellite channels; those rows
// simply get no line. Any fetch/parse failure degrades to no EPG.
const EPG_SOURCES = [
  'https://raw.githubusercontent.com/Samhouston010/sepehr-irib-epg/main/sepehr.xml',
  'https://raw.githubusercontent.com/Samhouston010/persiana-tv-epg/main/persiana.xml',
];
const EPG_ALIASES = {
  '1': 'IRIB1.ir', '2': 'IRIB2.ir', '3': 'IRIB3.ir', '4': 'IRIB4.ir',
  'تهران': 'TehranTV.ir', 'ورزش': 'VarzeshTV.ir', 'خبر': 'IRINN.ir',
  'خبر 2': 'IRINN2.ir', 'نسیم': 'Nasim.ir', 'افق': 'OfoghTV.ir',
  'آموزش': 'AmouzeshTV.ir', 'نمایش': 'NamayeshTV.ir',
  'مستند': 'IRIBMostanad.ir', 'سلامت': 'SalamatTV.ir',
  'پویا': 'PooyaTV.ir', 'امید': 'IRIBOmid.ir', 'فراتر': 'IRIBUHD.ir',
  'آی فیلم': 'iFilmPersian.ir', 'پرشیانا چین': 'China',
  'پرشیانا پادکست': 'Podcast', 'پرشیانا وویاژ': 'Voyage',
};
const EPG_PLACEHOLDERS = new Set([
  'میان برنامه', 'آگهی بازرگانی', 'آرم استیشن', 'آگهی',
  'TV guide is not available',
]);
let epgById = new Map(); // epgId -> [{start, stop, title}] sorted
let epgNameToId = new Map(); // normalized display name -> epgId
let epgFetchStarted = false;

function normalizeEpgName(name) {
  let n = String(name || '').toLowerCase()
    .replace(/ي/g, 'ی').replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  n = n.replace(/^شبکه\s+/, '');
  const words = { 'یک': '1', 'دو': '2', 'سه': '3', 'چهار': '4', 'پنج': '5' };
  n = n.split(' ').map((w) => words[w] || w).join(' ');
  return n.trim();
}

function xmltvTime(s, offset) {
  // "20261210210723" + "+0000" -> epoch ms
  const y = +s.slice(0, 4), mo = +s.slice(4, 6) - 1, d = +s.slice(6, 8);
  const h = +s.slice(8, 10), mi = +s.slice(10, 12), sec = +s.slice(12, 14);
  const sign = offset[0] === '-' ? -1 : 1;
  const offMin = sign * ((+offset.slice(1, 3)) * 60 + (+offset.slice(3, 5)));
  return Date.UTC(y, mo, d, h, mi, sec) - offMin * 60000;
}

function decodeXmlEntities(t) {
  return String(t || '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&').trim();
}

function parseEpgXml(text) {
  const now = Date.now();
  const from = now - 3600 * 1000;
  const to = now + 48 * 3600 * 1000;
  // Channel display-names -> name matching (MBC Persia, provincials).
  const chRe = /<channel id="([^"]*)">([\s\S]*?)<\/channel>/g;
  let m;
  while ((m = chRe.exec(text)) !== null) {
    const id = m[1];
    if (!id) continue;
    const dn = /<display-name[^>]*>([^<]*)<\/display-name>/.exec(m[2]);
    if (!dn) continue;
    const key = normalizeEpgName(decodeXmlEntities(dn[1]));
    if (key && !epgNameToId.has(key)) epgNameToId.set(key, id);
  }
  const prRe = /<programme start="(\d{14}) ([+-]\d{4})" stop="(\d{14}) ([+-]\d{4})" channel="([^"]*)">\s*<title[^>]*>([^<]*)<\/title>/g;
  while ((m = prRe.exec(text)) !== null) {
    const id = m[5];
    if (!id) continue;
    const start = xmltvTime(m[1], m[2]);
    const stop = xmltvTime(m[3], m[4]);
    if (stop < from || start > to) continue;
    const title = decodeXmlEntities(m[6]);
    if (!title) continue;
    if (!epgById.has(id)) epgById.set(id, []);
    epgById.get(id).push({ start, stop, title });
  }
  for (const list of epgById.values()) list.sort((a, b) => a.start - b.start);
}

function isPlaceholderTitle(t) {
  return EPG_PLACEHOLDERS.has(t) || /^\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}$/.test(t);
}

function epgIdFor(c) {
  if (!c) return null;
  if (c.tvgId) {
    const id = String(c.tvgId).split('@')[0];
    if (epgById.has(id)) return id;
  }
  const key = normalizeEpgName(c.name);
  const alias = EPG_ALIASES[key];
  if (alias && epgById.has(alias)) return alias;
  const byName = epgNameToId.get(key);
  if (byName && epgById.has(byName)) return byName;
  return null;
}

function epgNowNext(c) {
  const id = epgIdFor(c);
  if (!id) return null;
  const list = epgById.get(id) || [];
  const now = Date.now();
  let cur = null;
  let next = null;
  for (const p of list) {
    if (isPlaceholderTitle(p.title)) continue;
    if (p.start <= now && now < p.stop) cur = p;
    else if (p.start > now && !next) next = p;
    if (cur && next) break;
  }
  if (!cur && !next) return null;
  return { now: cur, next };
}

function fmtEpgTime(ts) {
  try {
    return new Date(ts).toLocaleTimeString(NUM_LOCALES[lang] || 'fa-IR', { hour: '2-digit', minute: '2-digit' });
  } catch (e) { return ''; }
}

function epgLineText(c) {
  const nn = epgNowNext(c);
  if (!nn) return '';
  const parts = [];
  if (nn.now) parts.push(S('epgNow') + ': ' + nn.now.title);
  if (nn.next) parts.push(S('epgNext') + ' ' + fmtEpgTime(nn.next.start) + ': ' + nn.next.title);
  return parts.join(' • ');
}

function updateNpEpg(c) {
  if (!npEpgEl) return;
  const text = c ? epgLineText(c) : '';
  npEpgEl.textContent = text;
  npEpgEl.hidden = !text;
  if (c) ensureEpg();
}

function ensureEpg() {
  if (epgFetchStarted) return;
  epgFetchStarted = true;
  (async () => {
    for (const url of EPG_SOURCES) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 20000);
        let res;
        try { res = await fetch(url, { signal: ctrl.signal }); }
        finally { clearTimeout(timer); }
        if (!res || !res.ok) continue;
        parseEpgXml(await res.text());
        fillEpgLines();
        if (currentChannel) updateNpEpg(currentChannel);
      } catch (e) { /* no guide from this source — degrade silently */ }
    }
  })();
}


function fillEpgLines() {
  if (typeof document.querySelectorAll !== 'function') return;
  // Only guide-bearing views trigger the lazy fetch.
  if (['fas', 'sa', 'ae', 'ar', 'fav'].includes(currentFeed) || query.trim().length >= 2) ensureEpg();
  document.querySelectorAll('.item-epg').forEach((el) => {
    const text = epgLineText({ tvgId: el.dataset.tvgid || null, name: el.dataset.name || '' });
    el.textContent = text;
    el.hidden = !text;
  });
}

// --- Playback quality (variant URLs — works on every player) ---
// Some streams are multi-bitrate: their master playlist lists several
// renditions (e.g. 1080p / 720p / 480p). For those, the user can pick
// a quality — lower saves data and eases the VPN load. This works on
// EVERY player, including iOS native HLS (which has no level API):
// we fetch the master playlist, parse the variant URLs, and RELOAD
// the player with the chosen variant's direct URL. Picking Auto
// reloads with the original master URL. Most streams are
// single-bitrate (one variant only) — then the button stays hidden.
// If the playlist fetch fails (CORS blocked, network error, not a
// master playlist), the button stays hidden and playback is
// unaffected. There is no server-side transcoding: the selector only
// picks among the variants the stream itself offers.
// qualityLevels: [{height, url}] deduplicated by height, high→low.
// qualitySel: 0 = Auto (the master URL), 1..n = qualityLevels[sel-1].
let qualityLevels = [];
let qualitySel = 0;

function qualityLabel() {
  if (qualitySel === 0) return S('qualityAuto');
  return qualityLevels[qualitySel - 1].height + 'p';
}

function updateQualityBtn() {
  if (!qualityBtn) return;
  // Show only when the stream offers more than one distinct height
  // to choose from — regardless of which player is driving playback.
  if (qualityLevels.length <= 1) {
    qualityBtn.hidden = true;
    return;
  }
  qualityBtn.hidden = false;
  setBtnName(qualityBtn, qualityLabel());
}

// Icon-only quality button: the chosen value flashes as a small
// toast over the video instead of sitting as text in the button.
let qualityToastTimer = null;
function showQualityToast() {
  const toast = document.getElementById('qualityToast');
  if (!toast) return;
  toast.textContent = qualityLabel();
  toast.hidden = false;
  if (qualityToastTimer) clearTimeout(qualityToastTimer);
  qualityToastTimer = setTimeout(() => { toast.hidden = true; }, 1600);
}

function resetQuality() {
  qualityLevels = [];
  qualitySel = 0;
  if (qualityBtn) qualityBtn.hidden = true;
}

// Parse a master playlist into [{height, url}]. Each
// #EXT-X-STREAM-INF line carries a RESOLUTION; the variant playlist
// URI is the next non-comment line after it (often relative —
// resolved against the master playlist URL).
function parseMasterPlaylist(text, masterUrl) {
  const byHeight = new Map();
  try {
    const lines = String(text).split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line.startsWith('#EXT-X-STREAM-INF')) continue;
      const m = /RESOLUTION=\d+x(\d+)/.exec(line);
      if (!m) continue;
      const height = parseInt(m[1], 10);
      if (!height || height <= 0 || byHeight.has(height)) continue;
      let uri = null;
      for (let j = i + 1; j < lines.length; j++) {
        const t = lines[j].trim();
        if (!t) continue;
        if (t.startsWith('#')) continue;
        uri = t;
        break;
      }
      if (!uri) continue;
      let abs;
      try { abs = new URL(uri, masterUrl).href; } catch (e) { continue; }
      byHeight.set(height, abs);
    }
  } catch (e) { return []; }
  return [...byHeight.entries()]
    .map(([height, url]) => ({ height, url }))
    .sort((a, b) => b.height - a.height);
}

// Fetch the master playlist and learn its variants. Runs in the
// background after play() starts; a failure (CORS, network,
// timeout, not a master playlist) just means no quality choice.
async function fetchQualityLevels(masterUrl, seq) {
  qualityLevels = [];
  qualitySel = 0;
  audioRenditions = [];
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    let res;
    try {
      res = await fetch(masterUrl, { signal: ctrl.signal });
    } finally {
      clearTimeout(timer);
    }
    if (!res || !res.ok) return;
    const text = await res.text();
    if (seq !== playSeq) return; // stale: the user already switched channel
    qualityLevels = parseMasterPlaylist(text, masterUrl);
    audioRenditions = parseAudioRenditions(text, masterUrl);
  } catch (e) {
    qualityLevels = [];
    audioRenditions = [];
  }
  if (seq === playSeq) updateQualityBtn();
}

// The fail/playing handlers of the current play() — loadStream
// routes its errors through them, so a variant reload fails (and
// recovers) exactly like the original play (same message, same
// «منبع دیگه» button).
let currentFail = null;
let currentPlaying = null;

// Loads a stream URL into the <video> element — native HLS on iOS,
// hls.js elsewhere, direct otherwise. Shared by play() (the master
// URL) and cycleQuality() (a variant URL, or the master URL for
// Auto), so there is ONE code path for both players.
function preferNativeHls() {
  // iPhone / iPad (incl. iPadOS desktop UA) and desktop Safari:
  // native HLS needs no CORS, so keep it first there.
  try {
    const ua = navigator.userAgent || '';
    if (/iPad|iPhone|iPod/.test(ua)) return true;
    if (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return true;
    if (/Safari/.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Android/.test(ua)) return true;
  } catch (e) { /* no navigator */ }
  return false;
}
// --- Per-load event attribution ---
// beginLoad() installs the element's error/playing handlers BEFORE
// the new resource is assigned, tagged with this load's token. An
// error event is only accepted once THIS load has actually begun
// (its loadstart fired — media events dispatch in queue order, so a
// stale error queued by the previous channel/reset arrives first
// and is ignored), or when the element is already in the terminal
// no-source state for exactly this URL (a genuine failure that
// somehow beat loadstart). Without this, one dead channel's queued
// error landed on every channel selected afterwards.
function normalizedMediaUrl(url) {
  try { return new URL(url, location.href).href; } catch (e) { return String(url || ''); }
}
function isActiveLoad(load) {
  return !!load && activeLoad === load && load.seq === playSeq;
}
function failLoad(load, msg) {
  if (isActiveLoad(load) && currentFail) currentFail(msg);
}
function armLoadOnLoadStart(load) {
  if (load.onLoadStart && video.removeEventListener) {
    video.removeEventListener('loadstart', load.onLoadStart);
  }
  load.onLoadStart = () => {
    if (video.removeEventListener) video.removeEventListener('loadstart', load.onLoadStart);
    if (activeLoad === load) load.armed = true;
  };
  if (video.addEventListener) video.addEventListener('loadstart', load.onLoadStart);
}
function beginLoad(url, seq, nativeSrc, failMsg) {
  if (activeLoad && activeLoad.onLoadStart && video.removeEventListener) {
    video.removeEventListener('loadstart', activeLoad.onLoadStart);
  }
  const load = {
    id: ++loadSeq,
    seq,
    url: normalizedMediaUrl(url),
    nativeSrc: !!nativeSrc,
    failMsg,
    armed: false,
    onLoadStart: null,
  };
  activeLoad = load;
  armLoadOnLoadStart(load);
  video.onplaying = () => {
    if (!isActiveLoad(load)) return;
    // A stale 'playing' from the previous channel must not clear
    // this channel's state before it has even started loading.
    if (!load.armed && video.readyState < 3) return;
    load.armed = true;
    if (currentPlaying) currentPlaying();
  };
  video.onerror = () => {
    if (!isActiveLoad(load)) return;
    if (!load.armed) {
      const terminalForThisUrl = !!video.error && video.networkState === 3
        && (!load.nativeSrc
          || normalizedMediaUrl(video.currentSrc || video.src) === load.url);
      if (!terminalForThisUrl) return; // stale error from the previous load
    }
    failLoad(load, load.failMsg);
  };
  return load;
}

// Native playback attempt with a watchdog: set video.src directly
// (the browser's own HLS stack is not bound by CORS) and judge the
// outcome — 'playing' (or buffered data by the deadline) is success;
// an error event (play()'s onerror), a play() rejection, or
// NATIVE_ATTEMPT_TIMEOUT_MS without progress is failure, routed to
// the fail panel ([VLC] [منبع دیگه] [گزارش] for no-CORS channels).
// Used for known no-CORS streams on Android/desktop and as the
// one-shot fallback when hls.js dies on a network error.
function startNativeAttempt(url, seq, failMsg, load) {
  clearNativeAttempt();
  const attempt = { timer: null };
  nativeAttempt = attempt;
  const onPlaying = () => {
    if (video.removeEventListener) video.removeEventListener('playing', onPlaying);
    if (nativeAttempt === attempt && isActiveLoad(load)) clearNativeAttempt();
  };
  if (video.addEventListener) video.addEventListener('playing', onPlaying);
  attempt.timer = setTimeout(() => {
    if (video.removeEventListener) video.removeEventListener('playing', onPlaying);
    if (nativeAttempt === attempt) nativeAttempt = null;
    if (!isActiveLoad(load)) return;
    // Enough data buffered = the stream works, even if the user
    // paused before 'playing' fired.
    if (video.readyState >= 3) return;
    failLoad(load, failMsg);
  }, NATIVE_ATTEMPT_TIMEOUT_MS);
  video.src = url;
  video.load();
  video.play().catch(() => {
    if (!isActiveLoad(load)) return;
    clearNativeAttempt();
    failLoad(load, failMsg);
  });
}

function loadStream(url, seq) {
  currentStreamUrl = url;
  clearNativeAttempt();
  // proxyMode: the URL is a /p?u=… wrapper — still HLS underneath,
  // and isNoCorsUrl() is false for it (Worker host), so hls.js
  // plays it with full data access.
  const isHls = url.toLowerCase().includes('.m3u8') || proxyMode;
  const noCors = isNoCorsUrl(url);
  // Native HLS only where hls.js cannot run, or on Apple devices
  // (iOS Safari / WKWebView). Android Chrome and recent desktop Chrome
  // also answer canPlayType('…mpegurl') with "maybe", but native HLS
  // there gives the recorder no hls.js fragments to anchor on and a
  // capture stream that is often blocked — the recording then came
  // from the live edge, ~15-30s away from the picture. hls.js first
  // on those browsers for CORS streams; known no-CORS streams skip
  // hls.js entirely (it can never read them) and go straight to the
  // native attempt, and if hls.js cannot load an unknown stream the
  // ERROR handler below falls back to native playback once.
  const nativeOk = isHls && !!video.canPlayType('application/vnd.apple.mpegurl');
  const hlsJsOk = isHls && window.Hls && window.Hls.isSupported();
  const useNativeAttempt = noCors && nativeOk && !preferNativeHls() && !subForceHls;
  const useNative = !useNativeAttempt && nativeOk && (!hlsJsOk || (preferNativeHls() && !subForceHls));
  const useHls = !useNativeAttempt && !useNative && hlsJsOk;
  // Token + handlers first, resource second: a stale error queued
  // by the previous channel can then be told apart from this
  // channel's own failure (see beginLoad).
  const load = beginLoad(url, seq, !useHls,
    noCors && !proxyMode && !preferNativeHls() ? S('nativeFail') : S('playFail'));
  const failShort = () => failLoad(load, S('playFailShort'));
  if (useNativeAttempt) {
    // Android / desktop native attempt for a no-CORS stream (e.g.
    // GEM Series on cp12): the browser's own player may just play
    // it, like iOS does. Quality/recording/subtitles stay hidden
    // for this path (play() handles that) — no data access.
    startNativeAttempt(url, seq, S('nativeFail'), load);
  } else if (useNative) {
    // iOS Safari / WKWebView: native HLS needs NO CORS header, so
    // streams without Access-Control-Allow-Origin (e.g. GEM on
    // abntv.live) play here while hls.js would refuse them. Native
    // first on iOS; hls.js only where native HLS is unavailable.
    video.src = url;
    video.load();
    video.play().catch(failShort);
  } else if (useHls) {
    hls = new window.Hls({ maxBufferLength: 30 });
    const inst = hls;
    hls.loadSource(url);
    hls.attachMedia(video);
    hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
      if (!isActiveLoad(load)) return;
      video.play().catch(() => {});
    });
    hls.on(window.Hls.Events.ERROR, (_e, data) => {
      if (data.fatal && isActiveLoad(load)) {
        // Subtitles forced hls.js on Apple and it died: subtitles
        // fail honestly and native playback is restored (one
        // reload inside failSubtitles) — video keeps playing.
        if (subForceHls && (subState === 'loading' || subState === 'on')) {
          try { inst.destroy(); } catch (e) { /* already dead */ }
          if (hls === inst) hls = null;
          failSubtitles('subtitleNoAudio', false);
          return;
        }
        // hls.js could not load it (typically a stream without CORS)
        // but the browser can play HLS natively: try that once.
        if (nativeOk && !inst._nativeTried && (!data.type || data.type === window.Hls.ErrorTypes.NETWORK_ERROR)) {
          inst._nativeTried = true;
          try { inst.destroy(); } catch (e) { /* already dead */ }
          if (hls === inst) hls = null;
          // Same load, new resource assignment: re-arm so an error
          // queued by the hls.js attempt cannot fail the native one.
          load.nativeSrc = true;
          load.armed = false;
          load.failMsg = S('playFail');
          armLoadOnLoadStart(load);
          startNativeAttempt(url, seq, S('playFail'), load);
          return;
        }
        // Known no-CORS stream with no native HLS to attempt (e.g. a
        // favorite opened on Firefox): the fail panel's VLC button
        // is the way out, so say so.
        failLoad(load, noCors ? S('nativeFail') : S('playFail'));
        // Don't leave a dead instance attached to the video element.
        try { inst.destroy(); } catch (e) { /* already dead */ }
        if (hls === inst) hls = null;
      }
    });
  } else {
    video.src = url;
    video.load();
    video.play().catch(failShort);
  }
}

function cycleQuality() {
  if (qualityLevels.length <= 1 || !currentChannel) return;
  // Changing the stream variant ends any in-progress recording.
  if (recIsActive()) stopRecording('change');
  onSubtitleChannelChange();
  if (audioOnly) { audioOnly = false; audioSwitchedStream = false; hideAudioOverlay(); if (audioBtn) audioBtn.classList.remove('on'); }
  qualitySel = (qualitySel + 1) % (qualityLevels.length + 1);
  updateQualityBtn();
  showQualityToast();
  // Reload the player with the chosen variant (or the master URL
  // for Auto). A variant playlist is single-bitrate, so it plays
  // fine on any player — native HLS included.
  // Variant URLs come from the (possibly proxied) master playlist,
  // so they are already proxied; Auto reloads the master itself.
  const url = qualitySel === 0
    ? (proxyMode ? proxiedUrl(currentChannel.url) : currentChannel.url)
    : qualityLevels[qualitySel - 1].url;
  setStatus(S('playing'));
  resetPlayer();
  loadStream(url, playSeq);
}

function play(c, keepTried) {
  const seq = ++playSeq;
  // A new channel ends any in-progress recording (its part is downloaded).
  if (recIsActive()) stopRecording('change');
  currentChannel = c;
  onSubtitleChannelChange();
  // Fresh tap on a channel starts a new attempt set; «منبع دیگه»
  // keeps the tried list so it never replays a dead stream. A fresh
  // tap also clears any proxy choice — direct playback first,
  // always (quota protection); playViaProxy() re-enters with
  // keepTried and proxyForUrl set to this channel.
  if (keepTried) triedUrls.add(c.url);
  else { triedUrls = new Set([c.url]); proxyForUrl = ''; }
  proxyMode = !!PROXY_BASE && proxyForUrl === c.url;
  failActionsEl.hidden = true;
  nowPlayingEl.hidden = false;
  npNameEl.textContent = displayChannelName(c);
  npGroupEl.textContent = c.group || '';
  favBtn.classList.toggle('fav', favorites.has(c.id));
  idleOverlay.hidden = true;
  fsBtn.hidden = false;
  setStatus(S('playing'));
  // Tool visibility for this channel: no-CORS streams play through
  // the native player (or VLC) with no JavaScript data access, so
  // recording + live subtitles cannot work and hide, while the VLC
  // button appears. Embed channels hide all three (the iframe owns
  // playback). CORS channels are unchanged. A proxied no-CORS
  // stream HAS data access (Worker re-serves with CORS *), so it
  // behaves exactly like a CORS channel.
  const noCors = isNoCorsUrl(c.url);
  const dataAccess = !noCors || proxyMode;
  const isEmbed = !!channelEmbedUrl(c);
  if (vlcBtn) vlcBtn.hidden = !noCors || proxyMode || isEmbed;
  if (recBtn) recBtn.hidden = !dataAccess || isEmbed;
  if (subtitleBtn) subtitleBtn.hidden = !dataAccess || isEmbed;
  if (translateBtn) translateBtn.hidden = !dataAccess || isEmbed;
  if (subSettingsBtn) subSettingsBtn.hidden = !dataAccess || isEmbed;
  if ((!dataAccess || isEmbed) && subSettingsPanel) subSettingsPanel.hidden = true;
  if (pipBtn) pipBtn.hidden = !PIP_SUPPORTED || isEmbed;
  if (audioBtn) audioBtn.hidden = isEmbed;
  pushHistory(c);
  // Fresh channel: audio-only resets; radio stations show the
  // logo overlay by default (there is no picture to watch).
  audioOnly = c.feed === 'radio';
  audioSwitchedStream = false;
  audioRenditions = [];
  if (audioBtn) audioBtn.classList.toggle('on', audioOnly);
  if (audioOnly) showAudioOverlay(c); else hideAudioOverlay();
  updateNpEpg(c);
  renderList();
  resetQuality();
  resetPlayer();
  const url = c.url;
  const isHls = url.toLowerCase().includes('.m3u8');
  // Dormant iframe embed: the network's official player page owns
  // playback; no stream is loaded into the video element.
  if (isEmbed) {
    currentFail = null;
    currentPlaying = null;
    hideAudioOverlay();
    showEmbedPlayer(c);
    setStatus(S('nowPlaying') + c.name);
    document.getElementById('playerBox').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  // Only the newest play may show a failure: a stale error from the
  // previous stream must not blank the current one. The failure is
  // also shown once per attempt — duplicate error events from the
  // same dead stream must not re-run the teardown; a later
  // successful 'playing' (e.g. the user taps the native play
  // button) re-arms it for a genuine later failure.
  let failed = false;
  const fail = (msg) => {
    if (seq !== playSeq || failed) return;
    failed = true;
    clearNativeAttempt();
    if (recIsActive()) stopRecording('error');
    // No restore reload: playback just failed; reloading here
    // would resurrect the stream behind the failure panel.
    if (subState === 'loading' || subState === 'on') stopSubtitles(false);
    if (pseudoFs) exitPseudoFullscreen();
    hideAudioOverlay();
    idleOverlay.hidden = false;
    fsBtn.hidden = true;
    setStatus(msg, true);
    // On failure only: show the failure panel — «منبع دیگه» (another
    // source for the same channel, if the client-side search finds
    // one), plus [پخش با پروکسی] (only when the proxy Worker is
    // deployed and this attempt was not already proxied), [VLC] and
    // [گزارش] for no-CORS channels, whose last in-app chance
    // (native playback) just failed.
    if (proxyFailBtn) proxyFailBtn.hidden = !(PROXY_BASE && noCors && !proxyMode);
    if (vlcFailBtn) vlcFailBtn.hidden = !noCors;
    if (reportFailBtn) reportFailBtn.hidden = !noCors;
    failActionsEl.hidden = false;
  };
  currentFail = fail;
  currentPlaying = () => {
    if (seq !== playSeq) return;
    failed = false;
    failActionsEl.hidden = true;
    idleOverlay.hidden = true;
    fsBtn.hidden = false;
    setStatus(S('nowPlaying') + c.name);
  };
  const streamUrl = proxyMode ? proxiedUrl(url) : url;
  // Handlers are installed inside loadStream (beginLoad), before
  // the resource is assigned — assigning video.onerror here, after
  // the load had already started, is what let the previous
  // channel's queued error land on this channel.
  loadStream(streamUrl, seq);
  // Learn the stream's quality variants in the background (the
  // button appears once the master playlist answers, if it has 2+
  // variants). Non-HLS URLs have no master playlist to parse, and a
  // no-CORS master playlist can never be fetched directly — skip
  // both. A proxied master playlist fetches fine (CORS *).
  if (isHls && dataAccess) fetchQualityLevels(streamUrl, seq);
  document.getElementById('playerBox').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// Client-side search across ALL feeds (substring on the channel name,
// case-insensitive — better than the D1 build's prefix-only FTS5).
// Feeds already in memory answer instantly; the rest are fetched in
// the background (bounded concurrency) and results update as they
// arrive. Deduped by URL, capped at 200, sorted by name.
const SEARCH_CAP = 200;
const SEARCH_CONCURRENCY = 6;

function searchRows(rows, q) {
  const needle = q.toLowerCase();
  const out = [];
  for (const c of rows) {
    if (c.name.toLowerCase().includes(needle)) out.push(c);
  }
  return out;
}

async function searchAllClient(q, { onProgress } = {}) {
  const needle = q.trim().toLowerCase();
  if (needle.length < 2) return [];
  const keys = fetchableFeeds();
  const seen = new Set();
  const matches = [];
  const addRows = (rows) => {
    for (const c of visibleRows(rows)) {
      if (seen.has(c.url)) continue;
      if (!c.name.toLowerCase().includes(needle)) continue;
      seen.add(c.url);
      matches.push(c);
    }
    matches.sort((a, b) => a.name.localeCompare(b.name, 'fa'));
    if (matches.length > SEARCH_CAP) matches.length = SEARCH_CAP;
    if (onProgress) onProgress(matches.slice());
  };
  // Loaded feeds first (instant), then the rest in the background.
  for (const k of keys) {
    const cached = feedCache.get(k);
    if (cached) addRows(cached.rows);
  }
  if (onProgress) onProgress(matches.slice());
  const pending = keys.filter((k) => !feedCache.has(k));
  let idx = 0;
  const workers = Array.from({ length: Math.min(SEARCH_CONCURRENCY, pending.length) }, async () => {
    while (idx < pending.length) {
      const key = pending[idx++];
      try {
        const rows = await getFeedRows(key);
        addRows(rows);
      } catch (e) { /* a failed feed just contributes nothing */ }
    }
  });
  await Promise.all(workers);
  return matches;
}

// «منبع دیگه»: search by channel name, play the first source whose
// URL hasn't already failed for this channel. Loaded feeds answer
// fast; if nothing is found there, the full background search runs.
// NOTE: feedCache values are {rows, fetchedAt} objects (not row
// arrays) — the loop must read entry.rows. A missing .rows here
// used to throw inside visibleRows (objects have no .filter), which
// left the status stuck on «در حال جستجو» forever (found 2026-12-01,
// Reza's report). The whole body is also wrapped in try/catch so a
// future error shows «منبع دیگه‌ای پیدا نشد» instead of hanging.
async function tryAlternate() {
  if (!currentChannel) return;
  setStatus(S('searching'));
  const name = currentChannel.name;
  const pick = (list) => (list || []).find((x) => x.url !== currentChannel.url && !triedUrls.has(x.url));
  let alt = null;
  try {
    for (const entry of feedCache.values()) {
      alt = pick(searchRows(visibleRows(entry.rows), name));
      if (alt) break;
    }
    if (!alt) {
      const all = await searchAllClient(name);
      alt = pick(all);
    }
  } catch (e) { /* fall through to altNone */ }
  if (alt) play(alt, true);
  else setStatus(S('altNone'), true);
}

function toggleFav(c) {
  if (favorites.has(c.id)) favorites.delete(c.id);
  else favorites.set(c.id, { id: c.id, feed: c.feed, name: c.name, logo: c.logo || '', group: c.group || '', url: c.url, embed: c.embed || null });
  if (currentChannel && currentChannel.id === c.id) {
    favBtn.classList.toggle('fav', favorites.has(c.id));
  }
  saveFavorites();
  renderList();
}

async function loadFeed() {
  setStatus(S('loading'));
  countEl.textContent = '';
  feedTotal = 0;
  renderedCount = 0;
  hasMore = false;
  try {
    if (currentFeed === 'fav') {
      channels = [...favorites.values()];
      feedTotal = channels.length;
      feedPhase = 'ready';
      setStatus(channels.length ? '' : S('noFav'));
      renderList();
      return;
    }
    if (currentFeed === 'adv') {
      feedPhase = 'loading';
      channels = [];
      renderList();
      channels = visibleRows(await fetchAdvRows());
      feedTotal = channels.length;
      feedPhase = 'ready';
      setStatus(channels.length ? '' : S('noChannels'));
      renderList();
      return;
    }
    if (!isFeedFresh(currentFeed)) {
      // Uncached feed: clear the old rows and show the skeleton
      // loader until the fetch lands. Cached feeds skip this so
      // switching back to them never flashes placeholders.
      feedPhase = 'loading';
      channels = [];
      renderList();
    }
    const rows = await getFeedRows(currentFeed);
    channels = visibleRows(rows);
    feedTotal = channels.length;
    feedPhase = 'ready';
    setStatus(channels.length ? '' : S('noChannels'));
    renderList();
  } catch (e) {
    feedPhase = 'error';
    channels = [];
    setStatus(S('loadFail'), true);
    renderList();
  }
}

window.addEventListener('scroll', () => {
  if (!hasMore || query.trim().length >= 2) return;
  if (window.innerHeight + window.scrollY > document.body.scrollHeight - 600) loadMoreRows();
});

favBtn.addEventListener('click', () => { if (currentChannel) toggleFav(currentChannel); });
qualityBtn.addEventListener('click', () => { cycleQuality(); });
altBtn.addEventListener('click', () => { tryAlternate(); });
// No backend to receive reports: the button opens the bot's support
// chat (still running on tgcloud, unaffected) so the user can send
// the channel name there.
function openReport() {
  if (!currentChannel) return;
  const url = 'https://t.me/watch_satellite_tv_bot';
  try {
    if (IN_TELEGRAM && tg && tg.openTelegramLink) tg.openTelegramLink(url);
    else window.open(url, '_blank');
  } catch (e) { window.open(url, '_blank'); }
  setStatus(S('reportHint'));
}
reportBtn.addEventListener('click', openReport);
if (reportFailBtn) reportFailBtn.addEventListener('click', openReport);
searchEl.addEventListener('input', () => {
  query = searchEl.value;
  // Search always runs across ALL feeds (debounced, client-side);
  // clearing the box returns to the current feed's own list.
  clearTimeout(searchTimer);
  const q = query.trim();
  if (q.length < 2) {
    allResults = [];
    searchPhase = 'ready';
    setStatus('');
    renderList();
    return;
  }
  setStatus(S('searching'));
  searchPhase = 'loading';
  renderList();
  const seq = ++searchSeq;
  searchTimer = setTimeout(async () => {
    try {
      const res = await searchAllClient(q, {
        onProgress: (partial) => {
          if (seq !== searchSeq) return;
          allResults = partial;
          renderList();
        },
      });
      if (seq !== searchSeq) return;
      allResults = res;
      searchPhase = 'ready';
      setStatus(allResults.length ? '' : S('empty'));
      renderList();
    } catch (e) {
      if (seq !== searchSeq) return;
      searchPhase = 'error';
      setStatus(S('loadFail'), true);
      renderList();
    }
  }, 300);
});
if (langSelect) {
  langSelect.addEventListener('change', () => {
    applyLang(langSelect.value);
  });
}

function detectLang() {
  // The Telegram bot opens the Mini App with ?lang=<code> — the language
  // the user picked on the bot's start page (fork, 2026-12-15, Amir).
  // It wins over the saved one and is then saved by applyLang().
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q && I18N[q]) return q;
  } catch (e) { /* ignore */ }
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved && I18N[saved]) return saved;
  } catch (e) { /* storage unavailable */ }
  // Default language is Persian for every new user, whatever the
  // device language is. A language the user picks is saved and kept.
  return 'fa';
}

// PWA install deep-link (?install=android | ?install=ios).
// The landing page sends users here so the installed page is the app
// itself, not the landing page.
let deferredInstallPrompt = null;
let installMode = null;
try {
  installMode = new URLSearchParams(location.search).get('install');
} catch (e) { /* ignore */ }
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (installMode === 'android') triggerAndroidInstall();
});
function triggerAndroidInstall() {
  if (!deferredInstallPrompt) return false;
  deferredInstallPrompt.prompt();
  deferredInstallPrompt.userChoice.then(() => { deferredInstallPrompt = null; });
  return true;
}
const installModal = document.getElementById('installModal');
const installModalTitle = document.getElementById('installModalTitle');
const installModalSteps = document.getElementById('installModalSteps');
const installModalNote = document.getElementById('installModalNote');
const installModalClose = document.getElementById('installModalClose');
function showInstallModal(title, steps, note) {
  if (!installModal) return;
  installModalTitle.textContent = title;
  installModalSteps.innerHTML = '';
  (steps || []).forEach((s) => {
    const li = document.createElement('li');
    li.textContent = s;
    installModalSteps.appendChild(li);
  });
  installModalSteps.hidden = !(steps && steps.length);
  installModalNote.textContent = note || '';
  installModalNote.hidden = !note;
  installModalClose.textContent = S('installClose');
  installModal.hidden = false;
}
function hideInstallModal() { if (installModal) installModal.hidden = true; }
if (installModalClose) installModalClose.addEventListener('click', hideInstallModal);
if (installModal) installModal.addEventListener('click', (e) => { if (e.target === installModal) hideInstallModal(); });

// Android hardware Back (Capacitor shell): MainActivity asks the
// page first; return true when a step back was taken (fullscreen ->
// inline, install modal -> closed, search -> feed), false at the
// root so Android exits the app.
window.__mahvarehHandleBack = function () {
  if (pseudoFs) { exitPseudoFullscreen(); return true; }
  if (document.fullscreenElement && document.exitFullscreen) {
    try { document.exitFullscreen(); } catch (e) { /* already out */ }
    return true;
  }
  if (installModal && !installModal.hidden) { hideInstallModal(); return true; }
  if (query) {
    query = '';
    if (searchEl) searchEl.value = '';
    allResults = [];
    searchPhase = 'ready';
    setStatus('');
    renderList();
    return true;
  }
  return false;
};
function handleInstallDeepLink() {
  if (!installMode) return;
  // Clean the URL so a refresh doesn't re-trigger the install flow.
  try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
  if (installMode === 'ios') {
    showInstallModal(S('installIosTitle'), [S('installIosStep1'), S('installIosStep2'), S('installIosStep3')], null);
  } else if (installMode === 'android') {
    if (!triggerAndroidInstall()) {
      setTimeout(() => {
        if (!deferredInstallPrompt) showInstallModal(S('brandTitle'), null, S('installAndroidHint'));
      }, 2500);
    }
  }
}

(async function init() {
  applyLang(detectLang());
  handleInstallDeepLink();
  sendEvent('app_open');
  await Promise.all([loadHidden(), loadQualityMap()]);
  await loadFavorites();
  await loadFeed();
  if (deepLinkChannel) {
    const c = deepLinkChannel;
    deepLinkChannel = null;
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
    play(c);
  }
})();
