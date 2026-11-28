'use strict';
/* Общие утилиты: создание DOM, id, нормализация строк, ссылки. */
const U = (() => {
  const PROP_KEYS = new Set(['checked', 'disabled', 'selected', 'textContent', 'innerHTML', 'htmlFor', 'multiple', 'indeterminate']);
  // Тексты интерфейса переводятся здесь (см. i18n.js). Пользовательские данные передавайте через textContent - они не переводятся.
  const TR_ATTRS = new Set(['placeholder', 'title', 'data-ph', 'aria-label']);
  const tr = s => (typeof I18n !== 'undefined' ? I18n.tr(String(s)) : String(s));

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    let deferredValue;
    if (props) {
      for (const k in props) {
        const v = props[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'style') {
          if (typeof v === 'string') el.style.cssText = v;
          else for (const sk in v) {
            if (v[sk] == null) continue;
            if (sk.startsWith('--')) el.style.setProperty(sk, v[sk]);
            else el.style[sk] = v[sk];
          }
        } else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k === 'value') deferredValue = v;
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (PROP_KEYS.has(k)) el[k] = v;
        else el.setAttribute(k, v === true ? '' : (TR_ATTRS.has(k) ? tr(v) : v));
      }
    }
    append(el, kids);
    if (deferredValue !== undefined) el.value = deferredValue;
    return el;
  }

  function append(el, kids) {
    for (const k of kids) {
      if (k == null || k === false || k === true) continue;
      if (Array.isArray(k)) append(el, k);
      else if (k instanceof Node) el.appendChild(k);
      else el.appendChild(document.createTextNode(tr(k)));
    }
  }

  const uid = (p = '') => p + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 9);
  // Безопасность данных из чужих файлов и облака:
  // ссылка - только http(s) (никаких javascript:, file: и т. п.)
  const safeUrl = u => (typeof u === 'string' && /^https?:\/\//i.test(u.trim()) ? u.trim() : null);
  // id картинки - только вида img_… (из него собирается имя файла на диске)
  const validImgId = id => typeof id === 'string' && /^img_[A-Za-z0-9_-]{1,64}$/.test(id);
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pickRandom = a => a[Math.floor(Math.random() * a.length)];
  // Уровень анимаций: full | reduced | off (если не задан - full)
  const motion = () => document.documentElement.dataset.motion || 'full';
  // Enter/пробел на кнопке, ссылке или списке - это нажатие на них, а не горячая клавиша
  const isActivation = e => (e.key === 'Enter' || e.key === ' ') && !!(e.target && e.target.closest && e.target.closest('button, a, select, summary, [role=button]'));
  // Знак приложения (тот же, что в боковой панели)
  const logoMark = () => { const l = document.querySelector('.brand .logo-mark'); return l ? l.cloneNode(true) : null; };
  const norm = s => String(s == null ? '' : s).toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function debounce(fn, ms) {
    let t = null, args = null;
    const d = (...a) => { args = a; clearTimeout(t); t = setTimeout(() => { t = null; fn(...args); }, ms); };
    d.flush = () => { if (t) { clearTimeout(t); t = null; fn(...(args || [])); } };
    d.cancel = () => { clearTimeout(t); t = null; };
    return d;
  }

  // Иконки сервисов - глифы Segoe Fluent Icons (рисовать через U.ic)
  const GL = { music: '', video: '', film: '', game: '', book: '', globe: '', people: '', link: '' };
  // Сервис определяется по имени сайта целиком (сам сайт или его поддомен)
  const SERVICES = [
    [/^music\.youtube\.com$/, 'YouTube Music', GL.music],
    [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube', GL.video],
    [/(^|\.)spotify\.com$/, 'Spotify', GL.music],
    [/^music\.yandex\.(ru|com|by|kz|uz)$/, 'Яндекс Музыка', GL.music],
    [/^(music|itunes)\.apple\.com$/, 'Apple Music', GL.music],
    [/(^|\.)soundcloud\.com$/, 'SoundCloud', GL.music],
    [/(^|\.)deezer\.com$/, 'Deezer', GL.music],
    [/(^|\.)bandcamp\.com$/, 'Bandcamp', GL.music],
    [/(^|\.)vk\.(com|ru)$/, 'VK', GL.people],
    [/(^|\.)kinopoisk\.ru$/, 'Кинопоиск', GL.film],
    [/(^|\.)imdb\.com$/, 'IMDb', GL.film],
    [/(^|\.)letterboxd\.com$/, 'Letterboxd', GL.film],
    [/(^|\.)themoviedb\.org$/, 'TMDB', GL.film],
    [/(^|\.)(shikimori\.(one|me|io)|myanimelist\.net|anilist\.co)$/, 'Anime', GL.film],
    [/(^|\.)(steampowered|steamcommunity)\.com$/, 'Steam', GL.game],
    [/(^|\.)twitch\.tv$/, 'Twitch', GL.video],
    [/(^|\.)vimeo\.com$/, 'Vimeo', GL.video],
    [/(^|\.)wikipedia\.org$/, 'Википедия', GL.globe],
    [/(^|\.)(goodreads\.com|livelib\.ru)$/, 'Книги', GL.book],
  ];

  function linkInfo(url) {
    let host = '';
    try { host = new URL(url).hostname.replace(/^www\./, ''); } catch (e) { /* not a url */ }
    const s = SERVICES.find(([re]) => re.test(host));
    return { host, service: s ? s[1] : (host || 'link'), icon: s ? s[2] : GL.link };
  }

  // Значки досок (вместо эмодзи) - глифы Segoe Fluent Icons
  const BOARD_ICONS = {
    star: '', starFill: '', music: '', note: '', headphones: '', play: '', video: '',
    film: '', game: '', tv: '', book: '', library: '', heart: '', heartFill: '',
    fire: '', bolt: '', flag: '', like: '', idea: '', puzzle: '', globe: '',
    earth: '', home: '', people: '', person: '', education: '', gift: '', palette: '',
    camera: '', picture: '', pizza: '', health: '', car: '', run: '', sun: '', moon: '',
  };
  const LEGACY_EMOJI = { '🎧': 'headphones', '🎵': 'music', '🎶': 'music', '🎬': 'film', '🎥': 'film', '🎮': 'game', '📚': 'library', '📖': 'book', '❤️': 'heart', '❤': 'heart', '🔥': 'fire', '⭐': 'star', '🌟': 'star', '🏆': 'star', '📺': 'tv', '🍕': 'pizza', '⚡': 'bolt', '🎁': 'gift', '📷': 'camera', '🚗': 'car', '🌍': 'earth' };
  const boardIconKey = b => (b && BOARD_ICONS[b.icon] ? b.icon : (b && LEGACY_EMOJI[b.emoji]) || 'star');
  const boardIcon = b => BOARD_ICONS[boardIconKey(b)];

  function youtubeId(url) {
    const m = /(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/.exec(url || '');
    return m ? m[1] : null;
  }

  const isUrl = s => /^https?:\/\/[^\s]+$/i.test(String(s || '').trim());
  const isImageUrl = s => isUrl(s) && /\.(png|jpe?g|gif|webp|avif|bmp|svg)(\?.*)?$/i.test(s.trim());

  function titleFromUrl(url) {
    try {
      const u = new URL(url);
      if (youtubeId(url)) return 'YouTube: ' + youtubeId(url);
      const parts = u.pathname.split('/').filter(Boolean);
      let last = parts.length ? decodeURIComponent(parts[parts.length - 1]) : '';
      last = last.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_+]+/g, ' ').trim();
      if (last && !/^[\w]{16,}$/.test(last) && !/^\d+$/.test(last)) return last.charAt(0).toUpperCase() + last.slice(1);
      return u.hostname.replace(/^www\./, '');
    } catch (e) { return url; }
  }

  function levenshtein(a, b, max = 3) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      let rowMin = i;
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < rowMin) rowMin = cur[j];
      }
      if (rowMin > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }

  async function download(name, blob) {
    // В Telegram на телефоне обычное скачивание не срабатывает: открываем меню «Поделиться»
    // (отправить в чат, сохранить в «Файлы»). Если меню недоступно, скачиваем как обычно.
    if (document.documentElement.classList.contains('in-telegram') && navigator.canShare) {
      // Android делится не любыми файлами: JSON отдаём как текстовый .txt (импорт его тоже примет)
      const variants = [new File([blob], name, { type: blob.type || 'application/octet-stream' })];
      if (/json/.test(blob.type)) variants.push(new File([blob], name.replace(/\.json$/i, '') + '.txt', { type: 'text/plain' }));
      const file = variants.find(f => { try { return navigator.canShare({ files: [f] }); } catch (e) { return false; } });
      if (file) {
        const share = () => navigator.share({ files: [file], title: name });
        try { await share(); return; } catch (e) {
          if (e && e.name === 'AbortError') return;
          // пока файл готовился, разрешение «по нажатию» истекло: нужно новое нажатие
          if (e && e.name === 'NotAllowedError') { UI.gesture('Файл готов', 'Поделиться', () => share().catch(() => {})); return; }
        }
      }
    }
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  function pickFiles(accept = 'image/*', multiple = true) {
    return new Promise(res => {
      const inp = h('input', { type: 'file', accept, multiple, style: 'display:none' });
      inp.addEventListener('change', () => { res([...inp.files]); inp.remove(); });
      document.body.appendChild(inp);
      inp.click();
    });
  }

  const blobToDataURL = blob => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });

  async function dataURLToBlob(d) { return (await fetch(d)).blob(); }

  const curLang = () => (typeof I18n !== 'undefined' ? I18n.lang : 'ru');

  function fmtBytes(n) {
    const u = curLang() === 'ru' ? ['Б', 'КБ', 'МБ', 'ГБ'] : ['B', 'KB', 'MB', 'GB'];
    if (n < 1024) return n + ' ' + u[0];
    if (n < 1048576) return (n / 1024).toFixed(1) + ' ' + u[1];
    if (n < 1073741824) return (n / 1048576).toFixed(1) + ' ' + u[2];
    return (n / 1073741824).toFixed(2) + ' ' + u[3];
  }

  function fmtTime(ts) {
    if (!ts) return '-';
    return new Date(ts).toLocaleString(typeof I18n !== 'undefined' ? I18n.locale() : 'ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  function plural(n, one, few, many) {
    if (typeof I18n !== 'undefined') return I18n.plural(n, one, few, many);
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }

  function hashHue(s) {
    let x = 0;
    for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) >>> 0;
    return x % 360;
  }

  // Относительная яркость цвета (WCAG) или null, если это не #rrggbb
  function luminance(hex) {
    const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(hex || '');
    if (!m) return null;
    const [r, g, b] = [m[1], m[2], m[3]].map(x => { const v = parseInt(x, 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const hexToRgb = hex => { const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(hex); return m ? [m[1], m[2], m[3]].map(x => parseInt(x, 16)) : null; };
  const rgbToHex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  // Тёмный и светлый оттенок того же цвета: текст «в тон» плашке, а не чисто чёрный или белый
  const shade = rgb => rgbToHex(rgb.map(v => v * 0.2));
  const tint = rgb => rgbToHex(rgb.map(v => v + (255 - v) * 0.88));
  // Цвет текста для плашек тиров доски. Если тёмный (или светлый) оттенок читается на всех тирах - он у всех.
  // Иначе у каждого свой, но в тон его цвету, поэтому переход от тира к тиру плавный, без скачка чёрный/белый
  function inkFor(colors) {
    const rgbs = colors.map(hexToRgb);
    const pick = (rgb, dark) => (rgb ? (dark ? shade(rgb) : tint(rgb)) : (dark ? '#15161c' : '#ffffff'));
    const contrast = (rgb, dark) => (rgb ? ratio(luminance(rgbToHex(rgb)), luminance(pick(rgb, dark))) : 21);
    const known = rgbs.filter(Boolean);
    const worst = dark => (known.length ? Math.min(...known.map(rgb => contrast(rgb, dark))) : 21);
    const d = worst(true), w = worst(false);
    const shared = d >= 3 || w >= 3 ? d >= w : null;
    return rgbs.map(rgb => pick(rgb, shared != null ? shared : (rgb ? contrast(rgb, true) >= contrast(rgb, false) : true)));
  }

  // Скопировать текст в буфер обмена (запасной способ - для старых WebView и Telegram)
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return; } catch (e) { /* ниже - запасной способ */ }
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (!ok) throw new Error('copy');
  }

  // Открыт ли сейчас системный выбор цвета у поля внутри root (перерисовка root его бы закрыла)
  const pickingColor = root => { const a = document.activeElement; return !!(a && a.type === 'color' && root.contains(a)); };

  // Читаемый цвет текста поверх фона
  function contrastText(hex) {
    const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(hex || '');
    if (!m) return '#111';
    const [r, g, b] = [m[1], m[2], m[3]].map(x => parseInt(x, 16));
    return (r * 299 + g * 587 + b * 114) / 1000 > 140 ? '#15161c' : '#ffffff';
  }

  // Иконки шрифта Segoe Fluent Icons / Segoe MDL2 Assets
  const G = {
    add: '', close: '', more: '', settings: '', search: '', del: '', edit: '',
    link: '', tag: '', cloud: '', sync: '', help: '', back: '', fwd: '',
    up: '', down: '', pic: '', theme: '', undo: '', copy: '', download: '',
    upload: '', folder: '', check: '', star: '', starFill: '', menu: '', color: '',
    bolt: '', filter: '', merge: '', pane: '', paneOpen: '', trophy: '', list: '',
    globe: '', speed: '', info: '', person: '', restart: '', keyboard: '', lock: '', motion: '',
  };
  const ic = (glyph, cls = '') => h('span', { class: 'ic' + (cls ? ' ' + cls : ''), 'aria-hidden': 'true' }, glyph);

  const isTyping = el =>!!(el && el.closest && el.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'));

  return {
    h, append, uid, safeUrl, validImgId, shuffle, pickRandom, motion, isActivation, logoMark, norm, clamp, debounce, linkInfo, youtubeId, isUrl, isImageUrl, titleFromUrl,
    levenshtein, download, pickFiles, blobToDataURL, dataURLToBlob, fmtBytes, fmtTime, plural, hashHue,
    contrastText, inkFor, pickingColor, copyText, isTyping, G, ic, BOARD_ICONS, boardIcon, boardIconKey,
  };
})();
