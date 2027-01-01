'use strict';

const U = (() => {
  const PROP_KEYS = new Set(['checked', 'disabled', 'selected', 'textContent', 'innerHTML', 'htmlFor', 'multiple', 'indeterminate']);

  const TR_ATTRS = new Set(['placeholder', 'title', 'data-ph', 'aria-label']);
  const tr = s => (typeof I18n !== 'undefined' ? I18n.tr(String(s)) : String(s));
  const remember = (el, k, v) => { if (/\p{L}/u.test(String(v))) (el.__srcAttr || (el.__srcAttr = {}))[k] = String(v); };

  const setTip = (el, v) => { remember(el, 'title', v); el.title = I18n.tr(v); };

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

        else if (k === 'own') el.appendChild(raw(v));
        else if (k === 'ownTitle') { el.setAttribute('title', v); el.__ownTitle = true; }
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (PROP_KEYS.has(k)) el[k] = v;
        else if (TR_ATTRS.has(k)) { el.setAttribute(k, tr(v)); remember(el, k, v); }
        else el.setAttribute(k, v === true ? '' : v);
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
      else {

        const s = String(k), n = document.createTextNode(tr(s));
        if (/\p{L}/u.test(s)) n.__src = s;
        el.appendChild(n);
      }
    }
  }

  const raw = s => { const n = document.createTextNode(String(s == null ? '' : s)); n.__own = true; return n; };

  const tagText = name => h('bdi', { own: '#' + name });

  const DATE_RE = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;
  const pad2 = n => String(n).padStart(2, '0');
  function mkDate(y, mo, d) {
    y = +y; mo = mo == null ? 0 : +mo; d = d == null ? 0 : +d;
    if (!(y >= 1 && y <= 9999) || mo < 0 || mo > 12 || d < 0 || d > 31 || (d && !mo)) return null;
    return String(y).padStart(4, '0') + (mo ? '-' + pad2(mo) + (d ? '-' + pad2(d) : '') : '');
  }

  function parseDate(s) {
    s = String(s || '').trim();
    if (!s) return '';
    let m;
    if ((m = /^(\d{4})(?:[-./](\d{1,2})(?:[-./](\d{1,2}))?)?$/.exec(s))) return mkDate(m[1], m[2], m[3]);
    if ((m = /^(\d{1,2})[-./](\d{4})$/.exec(s))) return mkDate(m[2], m[1]);
    if ((m = /^(\d{1,2})[-./](\d{1,2})[-./](\d{4})$/.exec(s))) return mkDate(m[3], m[2], m[1]);
    return null;
  }
  const validDate = s => typeof s === 'string' && DATE_RE.test(s) && mkDate(...DATE_RE.exec(s).slice(1)) === s;
  function roman(n) {
    if (!(n > 0 && n < 4000)) return String(n);
    const R = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
    let out = '';
    for (const [v, r] of R) while (n >= v) { out += r; n -= v; }
    return out;
  }

  function fmtDate(iso, fmt = 'year', romanNum = false) {
    const m = DATE_RE.exec(iso || '');
    if (!m) return '';
    const y = +m[1], mo = m[2] ? +m[2] : 0, d = m[3] ? +m[3] : 0;
    const n = (v, two) => (romanNum ? roman(v) : two ? pad2(v) : String(v));
    if (fmt === 'full' && d) return `${n(d, true)}.${n(mo, true)}.${n(y)}`;
    if ((fmt === 'full' || fmt === 'month') && mo) return `${n(mo, true)}.${n(y)}`;
    return n(y);
  }
  const dateYear = iso => { const m = DATE_RE.exec(iso || ''); return m ? +m[1] : 0; };

  const uid = (p = '') => p + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 9);

  const safeUrl = u => (typeof u === 'string' && /^https?:\/\//i.test(u.trim()) ? u.trim() : null);

  const validImgId = id => typeof id === 'string' && /^img_[A-Za-z0-9_-]{1,64}$/.test(id);
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pickRandom = a => a[Math.floor(Math.random() * a.length)];

  const motion = () => document.documentElement.dataset.motion || 'full';

  const isActivation = e => (e.key === 'Enter' || e.key === ' ') && !!(e.target && e.target.closest && e.target.closest('button, a, select, summary, [role=button]'));

  const logoMark = () => { const l = document.querySelector('.brand .logo-mark'); return l ? l.cloneNode(true) : null; };
  const norm = s => String(s == null ? '' : s).toLowerCase().replace(/\u0451/g, '\u0435').replace(/\s+/g, ' ').trim();
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function inTurn() {
    let tail = Promise.resolve();
    return fn => { const p = tail.then(fn); tail = p.then(() => {}, () => {}); return p; };
  }

  async function mapLimit(list, limit, fn, onStep) {
    const out = new Array(list.length);
    let next = 0, done = 0;
    await Promise.all(Array.from({ length: Math.min(limit, list.length) }, async () => {
      while (next < list.length) {
        const k = next++;
        try { out[k] = await fn(list[k], k); } catch (e) { out[k] = null; }
        done++;
        if (onStep) onStep(done);
      }
    }));
    return out;
  }

  async function retry(fn) {
    for (let i = 0; ; i++) {
      try { return await fn(); } catch (e) {
        if (i >= 4) throw e;
        console.warn(e);
        await new Promise(r => setTimeout(r, 200 * (i + 1)));
      }
    }
  }

  function debounce(fn, ms) {
    let t = null, args = null;
    const d = (...a) => { args = a; clearTimeout(t); t = setTimeout(() => { t = null; fn(...args); }, ms); };
    d.flush = () => { if (t) { clearTimeout(t); t = null; return fn(...(args || [])); } };
    d.pending = () => t != null;
    d.cancel = () => { clearTimeout(t); t = null; };
    return d;
  }

  const GL = { music: '', video: '', film: '', game: '', book: '', globe: '', people: '', link: '', photo: '' };

  const SERVICES = [
    [/^music\.youtube\.com$/, 'YouTube Music', GL.music, 'youtube-music'],
    [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube', GL.video, 'youtube'],
    [/(^|\.)spotify\.com$/, 'Spotify', GL.music, 'spotify'],
    [/^music\.yandex\.(ru|com|by|kz|uz)$/, 'Yandex Music', GL.music, 'yandex-music'],
    [/^(music|itunes)\.apple\.com$/, 'Apple Music', GL.music, 'apple-music'],
    [/(^|\.)soundcloud\.com$/, 'SoundCloud', GL.music, 'soundcloud'],
    [/(^|\.)deezer\.(com|page\.link)$/, 'Deezer', GL.music, 'deezer'],
    [/(^|\.)bandcamp\.com$/, 'Bandcamp', GL.music],
    [/(^|\.)tidal\.com$/, 'TIDAL', GL.music],
    [/^music\.amazon\.[a-z.]+$/, 'Amazon Music', GL.music],
    [/(^|\.)qobuz\.com$/, 'Qobuz', GL.music],
    [/(^|\.)zvuk\.com$/, 'Zvuk', GL.music],
    [/(^|\.)mixcloud\.com$/, 'Mixcloud', GL.music],
    [/(^|\.)audiomack\.com$/, 'Audiomack', GL.music],
    [/(^|\.)vk\.(com|ru)$/, 'VK', GL.people],
    [/^hd\.kinopoisk\.ru$/, 'Kinopoisk', GL.film, '', 'watch'],
    [/(^|\.)kinopoisk\.ru$/, 'Kinopoisk', GL.film],
    [/(^|\.)netflix\.com$/, 'Netflix', GL.film, '', 'watch'],
    [/(^|\.)primevideo\.com$/, 'Prime Video', GL.film, '', 'watch'],
    [/(^|\.)disneyplus\.com$/, 'Disney+', GL.film, '', 'watch'],
    [/(^|\.)crunchyroll\.com$/, 'Crunchyroll', GL.film, '', 'watch'],
    [/(^|\.)ivi\.(ru|tv)$/, 'ivi', GL.film, '', 'watch'],
    [/(^|\.)okko\.tv$/, 'Okko', GL.film, '', 'watch'],
    [/(^|\.)imdb\.com$/, 'IMDb', GL.film],
    [/(^|\.)letterboxd\.com$/, 'Letterboxd', GL.film],
    [/(^|\.)themoviedb\.org$/, 'TMDB', GL.film],
    [/(^|\.)(shikimori\.(one|me|io)|myanimelist\.net|anilist\.co)$/, 'Anime', GL.film],
    [/(^|\.)(steampowered|steamcommunity)\.com$/, 'Steam', GL.game, 'steam'],
    [/(^|\.)epicgames\.com$/, 'Epic Games', GL.game],
    [/(^|\.)gog\.com$/, 'GOG', GL.game],
    [/(^|\.)itch\.io$/, 'itch.io', GL.game],
    [/(^|\.)playstation\.com$/, 'PlayStation', GL.game],
    [/(^|\.)xbox\.com$/, 'Xbox', GL.game],
    [/(^|\.)nintendo\.(com|co\.jp)$/, 'Nintendo', GL.game],
    [/(^|\.)roblox\.com$/, 'Roblox', GL.game],
    [/(^|\.)twitch\.tv$/, 'Twitch', GL.video],
    [/(^|\.)tiktok\.com$/, 'TikTok', GL.video],
    [/(^|\.)rutube\.ru$/, 'Rutube', GL.video],
    [/(^|\.)dailymotion\.com$|^dai\.ly$/, 'Dailymotion', GL.video],
    [/(^|\.)bilibili\.(com|tv)$|^b23\.tv$/, 'Bilibili', GL.video],
    [/(^|\.)nicovideo\.jp$/, 'Niconico', GL.video],
    [/(^|\.)kick\.com$/, 'Kick', GL.video],
    [/(^|\.)vimeo\.com$/, 'Vimeo', GL.video, 'vimeo'],
    [/(^|\.)pinterest\.[a-z.]+$|^pin\.it$/, 'Pinterest', GL.globe, 'pinterest', 'photo'],
    [/(^|\.)instagram\.com$/, 'Instagram', GL.photo, '', 'photo'],
    [/(^|\.)pixiv\.net$/, 'Pixiv', GL.photo, '', 'photo'],
    [/(^|\.)deviantart\.com$/, 'DeviantArt', GL.photo, '', 'photo'],
    [/(^|\.)artstation\.com$/, 'ArtStation', GL.photo, '', 'photo'],
    [/(^|\.)behance\.net$/, 'Behance', GL.photo, '', 'photo'],
    [/(^|\.)flickr\.com$|^flic\.kr$/, 'Flickr', GL.photo, '', 'photo'],
    [/(^|\.)unsplash\.com$/, 'Unsplash', GL.photo, '', 'photo'],
    [/(^|\.)imgur\.com$/, 'Imgur', GL.photo, '', 'photo'],
    [/(^|\.)wikipedia\.org$/, 'Wikipedia', GL.globe],
    [/(^|\.)(goodreads\.com|livelib\.ru)$/, 'Books', GL.book],
  ];

  function linkInfo(url) {
    let host = '';
    try { host = new URL(url).hostname.replace(/^www\./, ''); } catch (e) {  }
    const s = SERVICES.find(([re]) => re.test(host));
    return { host, service: s ? s[1] : (host || 'link'), icon: s ? s[2] : GL.link, id: (s && s[3]) || 'web' };
  }

  function linkAction(url) {
    let u = null;
    try { u = new URL(url); } catch (e) { return ''; }
    const path = u.pathname, host = u.hostname.replace(/^www\./, ''), s = SERVICES.find(([re]) => re.test(host));

    if (/\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(path)) return 'photo';
    if (/\.(mp3|ogg|oga|flac|wav|m4a)$/i.test(path)) return 'listen';
    if (/\.(mp4|webm|mov|mkv)$/i.test(path)) return 'watch';
    if (!s) return '';

    if (s[1] === 'VK') return /^\/(audio|music|podcast)/.test(path) ? 'listen' : /^\/(video|clip)/.test(path) ? 'watch' : /^\/(photo|album)/.test(path) ? 'photo' : '';
    if (s[1] === 'Instagram' && /^\/(reels?|tv)\//.test(path)) return 'watch';
    return s[4] || (s[2] === GL.music ? 'listen' : s[2] === GL.video ? 'watch' : '');
  }

  const linkServices = () => SERVICES.filter(s => s[3]).map(s => ({ id: s[3], name: s[1] }));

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

    if (!/^https?:\/\/(?:[\w-]+\.)*(?:youtube(?:-nocookie)?\.com|youtu\.be)\//i.test(url || '')) return null;
    const m = /(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/.exec(url);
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

  const ANDROID_MAX = 3 * 1024 * 1024 - 1;

  async function shrinkPicture(blob, max) {
    const img = await createImageBitmap(blob);
    try {
      for (const [k, q] of [[1, 0.92], [1, 0.8], [0.75, 0.85], [0.6, 0.8], [0.45, 0.8]]) {
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * k));
        c.height = Math.max(1, Math.round(img.height * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const out = await canvasBlob(c, 'image/jpeg', q);
        if (out && out.size <= max) return out;
      }
    } finally { img.close(); }
    return null;
  }

  async function download(name, blob) {
    const tg = document.documentElement.classList.contains('in-telegram') ? String(window.Telegram.WebApp.platform || '') : '', android = tg.startsWith('android');

    if (tg && navigator.canShare) {
      if (android && blob.size > ANDROID_MAX) {
        const small = /^image\//.test(blob.type) ? await shrinkPicture(blob, ANDROID_MAX).catch(() => null) : null;
        if (!small) {
          UI.toast(/^image\//.test(blob.type) ? 'Telegram did not let the file be saved. Update Telegram or reopen the Mini App'
            : 'The file is over 3 MB: Telegram on Android cannot pass files that big. Export the boards one by one, or sign in with Google and they will appear on your computer too', { type: 'error', timeout: 12000 });
          return;
        }
        blob = small;
        name = name.replace(/\.\w+$/, '') + '.jpg';
      }

      const variants = [new File([blob], name, { type: blob.type || 'application/octet-stream' })];
      if (/json/.test(blob.type)) variants.push(new File([blob], name.replace(/\.json$/i, '') + '.txt', { type: 'text/plain' }));
      const file = variants.find(f => { try { return navigator.canShare({ files: [f] }); } catch (e) { return false; } });
      if (file) {
        const share = () => navigator.share({ files: [file], title: name });
        try { await share(); return; } catch (e) {
          if (e && e.name === 'AbortError') return;

          if (e && e.name === 'NotAllowedError') { UI.gesture('The file is ready', 'Share', () => share().catch(() => {})); return; }
        }
      }
    }

    if (android) { UI.toast('Telegram did not let the file be saved. Update Telegram or reopen the Mini App', { type: 'error', timeout: 8000 }); return; }
    if (tg === 'tdesktop') { UI.toast('Telegram on a computer does not save files from Mini Apps. Do it on your phone or in the EasyTierLister program', { type: 'error', timeout: 10000 }); return; }

    if (typeof Sync !== 'undefined' && Sync.Native.available) {
      try {
        const data = (await blobToDataURL(blob)).split(',')[1] || '';
        const path = await Sync.Native.call('saveDownload', { name, data });
        if (path) {
          UI.toast(I18n.tr('Saved: ') + path.split(/[\\/]/).pop(), { action: { label: I18n.tr('Show|now'), fn: () => Sync.Native.call('showDownload', { path }).catch(() => {}) } });
          return;
        }
      } catch (e) {  }
    }
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  const fileName = title => (title || 'tierlist').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60);

  function pickFiles(accept = 'image/*', multiple = true) {
    return new Promise(res => {
      const inp = h('input', { type: 'file', accept, multiple, style: 'display:none' });
      inp.addEventListener('change', () => { res([...inp.files]); inp.remove(); });
      inp.addEventListener('cancel', () => { res([]); inp.remove(); });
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

  const longWord = s => Math.max(1, ...String(s || '').split(/[\s\/\-]+/).filter(w => !/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(w)).map(w => [...w].length));

  const phVars = s => ({ '--lw': longWord(s), '--sq': Math.sqrt(Math.max(1, [...String(s || '')].reduce((n, c) => n + (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(c) ? 1.8 : 1), 0))).toFixed(2) });
  const canvasBlob = (c, type, quality) => new Promise(res => {
    let on = true;
    const beat = () => { if (on) requestAnimationFrame(beat); };
    beat();
    c.toBlob(b => { on = false; res(b); }, type, quality);
  });

  const curLang = () => (typeof I18n !== 'undefined' ? I18n.lang : 'ru');

  function fmtBytes(n) {
    const u = ['ru', 'uk', 'kk'].includes(curLang()) ? ['\u0411', '\u041a\u0411', '\u041c\u0411', '\u0413\u0411'] : ['B', 'KB', 'MB', 'GB'];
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

  const HEX = /^#[\da-f]{6}$/i;
  const hexToRgb = hex => { const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(hex || ''); return m ? [m[1], m[2], m[3]].map(x => parseInt(x, 16)) : null; };

  const rgba = (hex, a) => `rgba(${(hexToRgb(hex) || [0, 0, 0]).join(',')},${Math.round(a * 100) / 100})`;
  const rgbToHex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');

  const mix = (a, b, k) => { const x = hexToRgb(a), y = hexToRgb(b); return x && y ? rgbToHex(x.map((v, i) => v * k + y[i] * (1 - k))) : (x ? a : b); };

  const luminance = rgb => {
    const [r, g, b] = rgb.map(x => { const v = x / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

  const ink = (rgb, dark) => rgb.map(v => (dark ? v * 0.2 : v + (255 - v) * 0.88));

  function inkFor(colors) {
    const rgbs = colors.map(hexToRgb);
    const contrast = (rgb, dark) => ratio(luminance(rgb), luminance(ink(rgb, dark)));
    const known = rgbs.filter(Boolean);
    const worst = dark => (known.length ? Math.min(...known.map(rgb => contrast(rgb, dark))) : 21);
    const d = worst(true), w = worst(false);
    const shared = d >= 3 || w >= 3 ? d >= w : null;
    return rgbs.map(rgb => {
      if (!rgb) return shared === false ? '#ffffff' : '#15161c';
      return rgbToHex(ink(rgb, shared != null ? shared : contrast(rgb, true) >= contrast(rgb, false)));
    });
  }

  function legible(hex, light) {
    let c = hexToRgb(hex);
    if (!c) return hex;
    for (let i = 0; i < 30 && (light ? luminance(c) > 0.18 : luminance(c) < 0.24); i++) c = c.map(v => (light ? v * 0.93 : v + (255 - v) * 0.07));
    return rgbToHex(c);
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return; } catch (e) {  }
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (!ok) throw new Error('copy');
  }

  const G = {
    add: '', close: '', more: '', settings: '', search: '', del: '', edit: '', link: '', tag: '', cloud: '',
    sync: '', help: '', back: '', fwd: '', up: '', down: '', pic: '', theme: '', undo: '', copy: '',
    download: '', upload: '', folder: '', check: '', star: '', starFill: '', menu: '', color: '', bolt: '',
    filter: '', merge: '', pane: '', paneOpen: '', trophy: '', list: '', globe: '', pin: '', unpin: '',
    calendar: '', sort: '', eye: '', speed: '', info: '', person: '', restart: '', keyboard: '', lock: '',
    motion: '', play: '', pause: '', shuffle: '', chart: '', history: '', full: '', dropper: '', eyeOff: '',
  };

  const isRtl = () => document.documentElement.dir === 'rtl';
  const arrow = () => (isRtl() ? ' ← ' : ' → ');
  const ic = (glyph, cls = '') => h('span', { class: 'ic' + (glyph === G.back || glyph === G.fwd ? ' dir' : '') + (cls ? ' ' + cls : ''), 'aria-hidden': 'true' }, glyph);

  const frame = (() => {
    const STEP = 1000 / 24;
    let on = false, raf = 0, tick = 0, pending = null;
    const tracked = new Map();
    function loop(t) {
      raf = 0;

      for (const a of document.getAnimations()) {
        if (a.playState !== 'running' || tracked.has(a)) continue;
        tracked.set(a, t - (a.currentTime || 0));
        a.pause();
      }
      if (!tick || t - tick >= STEP - 0.5) {
        tick = tick && t - tick < STEP * 2 ? tick + STEP : t;
        tracked.forEach((t0, a) => {
          if (a.playState !== 'paused') { tracked.delete(a); return; }
          let end = Infinity;
          try { end = a.effect.getComputedTiming().endTime; } catch (e) {  }
          const ct = Math.floor((t - t0) / STEP) * STEP;
          if (ct >= end) { tracked.delete(a); a.finish(); return; }
          a.currentTime = ct;
        });
        flush();
      }
      if (tracked.size || pending) wake(); else tick = 0;
    }
    const wake = () => { if (on && !raf) raf = requestAnimationFrame(loop); };
    function flush() { if (pending) { const f = pending; pending = null; f(); } }

    ['animationstart', 'transitionrun'].forEach(ev => document.addEventListener(ev, wake, true));
    if (typeof Element !== 'undefined' && Element.prototype.animate) {
      const animate = Element.prototype.animate;
      Element.prototype.animate = function () { const a = animate.apply(this, arguments); wake(); return a; };
    }
    function set(v) {
      if (v === on || typeof document.getAnimations !== 'function') return;
      on = v;
      if (on) { wake(); return; }
      cancelAnimationFrame(raf); raf = 0; tick = 0;
      tracked.forEach((t0, a) => { try { if (a.playState === 'paused') a.play(); } catch (e) {  } });
      tracked.clear();
      flush();
    }

    const gate = fn => { if (on) { pending = fn; wake(); } else fn(); };
    return { set, gate, flush };
  })();

  const isTyping = el =>!!(el && el.closest && el.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'));

  return {
    h, append, raw, setTip, tagText, uid, safeUrl, validImgId, shuffle, pickRandom, motion, isActivation, logoMark, norm, clamp, inTurn, mapLimit, retry, debounce, longWord, phVars, linkInfo, linkAction, linkServices, youtubeId, isUrl, isImageUrl, titleFromUrl,
    parseDate, validDate, fmtDate, dateYear, roman,
    levenshtein, download, fileName, pickFiles, blobToDataURL, dataURLToBlob, canvasBlob, fmtBytes, fmtTime, plural, hashHue,
    HEX, hexToRgb, rgba, rgbToHex, mix, frame, luminance, inkFor, legible, copyText, isTyping, G, ic, isRtl, arrow, BOARD_ICONS, boardIcon, boardIconKey,
  };
})();

