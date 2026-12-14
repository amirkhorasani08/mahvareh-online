/* Online Satellite — theme switcher (phone web app, Android app, TV).
   Loaded in <head> before styles so the saved theme applies before
   the first paint. Sets <html data-theme="...">, stores the choice in
   localStorage and keeps the browser theme-color in sync. The phone
   UI shows a palette button with a list of themes; the TV UI cycles
   the theme with OK on its palette button (D-pad friendly). */
(function () {
  var KEY = 'os-theme';
  var THEMES = [
    { id: 'neon',    color: '#070b1a', sw: ['#a78bfa', '#22d3ee'],
      n: { fa: 'شیشه‌ای نئونی', en: 'Neon Glass', ar: 'زجاجي نيون', ru: 'Неоновое стекло', zh: '霓虹玻璃', es: 'Neón cristal' } },
    { id: 'classic', color: '#140a0a', sw: ['#ff0000', '#b30000'],
      n: { fa: 'قرمز کلاسیک', en: 'Classic Red', ar: 'أحمر كلاسيكي', ru: 'Классический красный', zh: '经典红', es: 'Rojo clásico' } },
    { id: 'ocean',   color: '#03161f', sw: ['#22d3ee', '#34d399'],
      n: { fa: 'اقیانوسی', en: 'Ocean', ar: 'محيطي', ru: 'Океан', zh: '海洋', es: 'Océano' } },
    { id: 'gold',    color: '#0d0a05', sw: ['#f5c451', '#d97706'],
      n: { fa: 'طلایی شب', en: 'Night Gold', ar: 'ذهبي ليلي', ru: 'Ночное золото', zh: '夜金', es: 'Oro nocturno' } },
    { id: 'light',   color: '#f3f5fb', sw: ['#6d28d9', '#0891b2'],
      n: { fa: 'روشن', en: 'Light', ar: 'فاتح', ru: 'Светлая', zh: '浅色', es: 'Claro' } }
  ];
  var TITLE = { fa: 'تم', en: 'Theme', ar: 'السمة', ru: 'Тема', zh: '主题', es: 'Tema' };

  function find(id) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return THEMES[i];
    return null;
  }
  function lang() {
    var l = (document.documentElement.getAttribute('lang') || 'fa').slice(0, 2);
    return TITLE[l] ? l : 'en';
  }
  function current() {
    var id = null;
    try { id = localStorage.getItem(KEY); } catch (e) { /* no storage */ }
    return find(id) ? id : 'neon';
  }
  function name(t) { return t.n[lang()] || t.n.en; }

  function apply(id) {
    var t = find(id) || THEMES[0];
    document.documentElement.setAttribute('data-theme', t.id);
    try { localStorage.setItem(KEY, t.id); } catch (e) { /* no storage */ }
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i++) metas[i].setAttribute('content', t.color);
    refresh();
    return t;
  }
  function next() {
    var cur = current();
    for (var i = 0; i < THEMES.length; i++) {
      if (THEMES[i].id === cur) return apply(THEMES[(i + 1) % THEMES.length].id);
    }
    return apply(THEMES[0].id);
  }

  // ----- UI -----
  var btn = null, menu = null, toast = null, toastTimer = null;
  var PALETTE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 3a9 9 0 0 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.4A4.6 4.6 0 0 0 22 9.8C22 5.9 17.5 3 12 3zM6.5 12a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3-4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm5 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3 4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z"/></svg>';

  function refresh() {
    if (btn) {
      var t = find(current());
      btn.setAttribute('aria-label', TITLE[lang()] + ': ' + name(t));
      btn.setAttribute('title', TITLE[lang()] + ': ' + name(t));
      var lbl = btn.querySelector('.theme-label');
      if (lbl) lbl.textContent = name(t);
    }
    if (menu && !menu.hidden) buildMenu();
  }

  function buildMenu() {
    var cur = current();
    var html = '<div class="theme-menu-title">' + TITLE[lang()] + '</div>';
    for (var i = 0; i < THEMES.length; i++) {
      var t = THEMES[i];
      html += '<button type="button" class="theme-opt' + (t.id === cur ? ' on' : '') + '" data-id="' + t.id + '">' +
        '<span class="theme-sw" style="background:linear-gradient(135deg,' + t.sw[0] + ',' + t.sw[1] + ');box-shadow:inset 0 0 0 3px ' + t.color + '"></span>' +
        '<span>' + name(t) + '</span>' + (t.id === cur ? '<span class="theme-check">✓</span>' : '') + '</button>';
    }
    menu.innerHTML = html;
  }

  function closeMenu() { if (menu) menu.hidden = true; }

  function showToast(text) {
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'theme-toast';
      document.body.appendChild(toast);
    }
    toast.textContent = text;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.hidden = true; }, 1800);
  }

  // mode 'menu' (phone) or 'cycle' (TV). Inserts the button before
  // the language select in the top bar.
  function mount(mode) {
    var sel = document.getElementById('langSelect') || document.getElementById('langBtn');
    if (!sel || btn) return btn;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'themeBtn';
    btn.className = 'theme-btn' + (mode === 'cycle' ? ' theme-btn-tv' : '');
    btn.innerHTML = PALETTE + (mode === 'cycle' ? '<span class="theme-label"></span>' : '');
    sel.parentNode.insertBefore(btn, sel);
    if (mode === 'cycle') {
      btn.addEventListener('click', function () { var t = next(); showToast('🎨 ' + name(t)); });
    } else {
      menu = document.createElement('div');
      menu.className = 'theme-menu';
      menu.hidden = true;
      document.body.appendChild(menu);
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (menu.hidden) {
          buildMenu();
          var r = btn.getBoundingClientRect();
          menu.style.top = (r.bottom + window.scrollY + 8) + 'px';
          var rtl = document.documentElement.dir === 'rtl';
          if (rtl) { menu.style.left = Math.max(8, r.left) + 'px'; menu.style.right = 'auto'; }
          else { menu.style.right = Math.max(8, document.documentElement.clientWidth - r.right) + 'px'; menu.style.left = 'auto'; }
          menu.hidden = false;
        } else closeMenu();
      });
      menu.addEventListener('click', function (e) {
        var o = e.target.closest ? e.target.closest('.theme-opt') : null;
        if (o) { apply(o.getAttribute('data-id')); closeMenu(); }
        e.stopPropagation();
      });
      document.addEventListener('click', closeMenu);
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenu(); });
    }
    refresh();
    try {
      new MutationObserver(refresh).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    } catch (e) { /* old browser */ }
    return btn;
  }

  apply(current());
  window.OSTheme = { themes: THEMES, apply: apply, next: next, current: current, mount: mount, toast: showToast, name: function (id) { return name(find(id) || THEMES[0]); } };
})();
