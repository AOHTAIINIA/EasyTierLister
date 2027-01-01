'use strict';

const Seg = (() => {
  const { h, ic, G } = U;
  const STEPS = [2, 5, 10, 15, 30];

  const DEF_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal'];

  const usableKey = k => /^(Digit\d|Key[A-Z]|Minus|Equal|Semicolon|Quote|Comma|Period|Slash|Backslash|Backquote|IntlBackslash)$/.test(k || '');
  const SIGNS = { Minus: '-', Equal: '=', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backquote: '`', IntlBackslash: '\\' };

  const codeOf = e => { const m = /^Numpad(\d)$/.exec(e.code || ''); return m ? 'Digit' + m[1] : e.code || ''; };
  const MAX_SEGS = 2000;

  function fmt(s) {
    s = Math.max(0, Math.round(s * 10) / 10);
    const m = Math.floor(s / 60), r = Math.round((s - m * 60) * 10) / 10;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }

  function parseDur(v) {
    const m = /^\s*(?:(\d{1,3}):)?(\d{1,5}(?:[.,]\d+)?)\s*$/.exec(String(v || ''));
    if (!m) return 0;
    return (m[1] ? +m[1] * 60 : 0) + parseFloat(m[2].replace(',', '.'));
  }

  const PCTS = [10, 20, 25, 30, 50];
  const cfg = () => Object.assign({ step: 5, unit: 's', pct: 25, media: true, countdown: true, whole: false, wholeW: 0.5, keys: [] }, Store.get().settings.segRate || {});
  const wholeWeight = () => U.clamp(+cfg().wholeW || 0.5, 0.1, 0.9);
  const saveCfg = patch => Store.setSetting('segRate', Object.assign(cfg(), patch));
  const keyName = k => { if (!k) return ''; const m = /^(?:Digit|Key)(.)$/.exec(k); return m ? m[1] : SIGNS[k] || k; };

  function valueColor(v) {
    const R = [229, 83, 75], Y = [242, 207, 74], Gn = [46, 189, 107];
    const [a, b, t] = v < 0.5 ? [R, Y, v * 2] : [Y, Gn, (v - 0.5) * 2];
    const mix = i => Math.round(a[i] + (b[i] - a[i]) * t);
    return `rgb(${mix(0)}, ${mix(1)}, ${mix(2)})`;
  }

  const hexRgb = c => { const m = /^#([\da-f]{6})$/i.exec(c || ''); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const rgbHex = a => '#' + a.map(v => U.clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');

  function mixColors(list) {
    const acc = [0, 0, 0];
    let w = 0;
    list.forEach(([c, k]) => { const x = hexRgb(c); if (!x || !(k > 0)) return; x.forEach((v, i) => { acc[i] += v * v * k; }); w += k; });
    return w ? rgbHex(acc.map(v => Math.sqrt(v / w))) : null;
  }

  function ribbon(colors) {
    const n = colors.length, stops = [];
    for (let i = 0; i < n;) {
      if (!colors[i]) { i++; continue; }
      let j = i;
      while (j + 1 < n && colors[j + 1] === colors[i]) j++;
      stops.push(colors[i] + ' ' + (((i + j + 1) / 2) / n * 100).toFixed(2) + '%');
      i = j + 1;
    }
    if (!stops.length) return '';
    return stops.length === 1 ? stops[0].split(' ')[0] : 'linear-gradient(90deg, ' + stops.join(', ') + ')';
  }

  function donutBg(parts) {
    const total = parts.reduce((a, p) => a + p.k, 0);
    if (!total) return '';
    if (parts.length === 1) return parts[0].color;
    let a = 0;
    const stops = [];
    parts.forEach(p => {
      const d = p.k / total * 360, pad = Math.min(d * 0.3, 14);
      stops.push(p.color + ' ' + (a + pad).toFixed(1) + 'deg ' + (a + d - pad).toFixed(1) + 'deg');
      a += d;
    });
    const edge = mixColors([[parts[0].color, 1], [parts[parts.length - 1].color, 1]]);
    return 'conic-gradient(from -90deg, ' + edge + ' 0deg, ' + stops.join(', ') + ', ' + edge + ' 360deg)';
  }

  const toLin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const hsvHue = hex => {
    const [r, g, b] = hexRgb(hex).map(v => v / 255), mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
    if (!d) return null;
    const hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (hh * 60 + 360) % 360;
  };

  const HUES = [[0, 0], [30, 60], [60, 120], [120, 180], [180, 210], [240, 240], [300, 300], [360, 360]];
  function mapHue(v, from, to) {
    v = ((v % 360) + 360) % 360;
    for (let i = 0; i < HUES.length - 1; i++) {
      const a = HUES[i], b = HUES[i + 1];
      if (v <= b[from]) return a[to] + (b[to] - a[to]) * (v - a[from]) / (b[from] - a[from] || 1);
    }
    return v;
  }

  function labAngle(hue) {
    const f = n => { const k = (n + hue / 60) % 6; return 1 - Math.max(0, Math.min(k, 4 - k, 1)); };
    const l = toLab(rgbHex([f(5), f(3), f(1)].map(v => v * 255)));
    return Math.atan2(l[2], l[1]);
  }

  function labToHex([L, a, bb]) {
    const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - bb / 200;
    const inv = t => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787);
    const x = inv(fx) * 0.95047, y = inv(fy), z = inv(fz) * 1.08883;
    const lin = [x * 3.2406 - y * 1.5372 - z * 0.4986, -x * 0.9689 + y * 1.8758 + z * 0.0415, x * 0.0557 - y * 0.204 + z * 1.057];
    return rgbHex(lin.map(v => { v = U.clamp(v, 0, 1); return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055); }));
  }

  function paintBlend(list) {
    let L = 0, w = 0, cs = 0, vx = 0, vy = 0;
    list.forEach(([c, k]) => {
      if (!hexRgb(c) || !(k > 0)) return;
      const lab = toLab(c), C = Math.hypot(lab[1], lab[2]), hue = hsvHue(c);
      L += lab[0] * k; cs += C * k; w += k;
      if (hue != null && C > 3) { const r = mapHue(hue, 0, 1) * Math.PI / 180; vx += Math.cos(r) * C * k; vy += Math.sin(r) * C * k; }
    });
    if (!w) return null;
    L /= w;
    const avgC = cs / w;
    let C = Math.hypot(vx, vy) / w, ryb = Math.atan2(vy, vx) * 180 / Math.PI;
    const ratio = avgC > 0 ? C / avgC : 1;

    if (avgC > 20 && ratio < 0.25) { ryb = 50; C = Math.max(24, avgC * 0.45); L *= 0.82; }
    else C = avgC * (0.55 + 0.45 * ratio);
    if (C < 2) return labToHex([L, 0, 0]);
    const ang = labAngle(mapHue(ryb, 1, 0));
    return labToHex([L, C * Math.cos(ang), C * Math.sin(ang)]);
  }

  function toLab(hex) {
    const [r, g, b] = hexRgb(hex).map(toLin);
    const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047), y = f(r * 0.2126 + g * 0.7152 + b * 0.0722), z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  function nearestTier(b, hex) {
    if (!hexRgb(hex)) return -1;
    const m = toLab(hex);
    let best = -1, bd = Infinity;

    const mC = Math.hypot(m[1], m[2]);
    b.tiers.forEach((t, i) => {
      if (!hexRgb(t.color)) return;
      const l = toLab(t.color), C = Math.hypot(l[1], l[2]);
      const dE2 = (l[1] - m[1]) ** 2 + (l[2] - m[2]) ** 2, dH2 = Math.max(0, dE2 - (C - mC) ** 2);

      const kC = (C < 10) !== (mC < 10) && Math.max(C, mC) > 15 ? 1.2 : 0.6;
      const d = (l[0] - m[0]) ** 2 + ((C - mC) * kC) ** 2 + dH2;
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }

  const isMix = b => !!b && (b.mix === true || (b.mix !== false && b.tierNames === false));

  const tierIndex = (b, v) => { const n = b.tiers.length; return n ? U.clamp(Math.round((1 - v / 100) * (n - 1)), 0, n - 1) : -1; };

  function tierBtns(b) {
    const n = b.tiers.length, inks = U.inkFor(b.tiers.map(t => t.color));
    return b.tiers.map((t, i) => ({ id: t.id, color: t.color, ink: t.textColor || inks[i], text: t.label, bare: b.tierNames === false, value: n > 1 ? 1 - i / (n - 1) : 1 }));
  }

  const shownText = x => (x.bare ? '' : x.text);

  function keysFor(n) {
    const own = (Array.isArray(cfg().keys) ? cfg().keys : []).slice(0, n).map((k, i, a) => (usableKey(k) && a.indexOf(k) === i ? k : ''));
    const used = new Set(own.filter(Boolean));
    const free = () => DEF_KEYS.find(k => !used.has(k)) || '';
    return Array.from({ length: n }, (_, i) => {
      if (own[i]) return own[i];
      const k = DEF_KEYS[i] && !used.has(DEF_KEYS[i]) ? DEF_KEYS[i] : free();
      if (k) used.add(k);
      return k;
    });
  }
  const rateBtn = (x, fn, cls = '') => h('button', { class: 'seg-rate' + (shownText(x).length > 5 ? ' long' : '') + cls, style: { '--c': x.color, '--fg': x.ink }, ownTitle: x.text, tabindex: fn ? null : '-1', onClick: fn || null },
    h('span', { class: 'seg-rate-t', own: shownText(x) }));

  const initials = t => (String(t || '').match(/[\p{L}\p{N}]+/gu) || ['?']).slice(0, 2).map(w => w[0]).join('').toUpperCase();

  const spotifyId = url => { const m = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?track\/([A-Za-z0-9]{10,40})/.exec(url || ''); return m ? m[1] : null; };
  const trackLink = it => (it.links || []).find(l => spotifyId(l.url)) || (it.links || [])[0] || null;
  const winMedia = () => Sync.Native.platform === 'windows';
  const playPause = () => Sync.Native.call('mediaPlayPause').catch(() => {});

  async function openTrack(url) {
    const id = spotifyId(url);

    if (id && winMedia()) { try { if (await Sync.Native.call('openSpotify', { uri: 'spotify:track:' + id })) return true; } catch (e) {  } }
    Sync.openExternal(url);
    return false;
  }

  const colorOf = (b, v) => { const i = b ? tierIndex(b, v) : -1; return i >= 0 ? b.tiers[i].color : valueColor(v / 100); };
  function graphCols(n, step, dur, onPick) {
    return Array.from({ length: n }, (_, i) => {
      const bar = h('i', { class: 'seg-bar' });
      const col = h('div', { class: 'seg-col', title: fmt(i * step) + ' - ' + fmt(Math.min(dur, (i + 1) * step)), onClick: onPick ? () => onPick(i) : null }, bar);
      col.bar = bar;
      return col;
    });
  }

  function fillCols(cols, scores, b, full = false) {
    cols.forEach((c, i) => {
      const v = scores[i];
      c.classList.toggle('miss', v == null);
      c.classList.toggle('rated', v != null);
      if (v == null) return;
      c.bar.style.setProperty('--v', full ? 1 : v / 100);
      c.bar.style.background = colorOf(b, v);
      c.title += ' · ' + v + '%';
    });
  }

  function strip(data, b = Store.board()) {
    const n = data.scores.length;
    const cols = graphCols(n, data.step, data.dur, null);
    fillCols(cols, data.scores, b, !!data.mix);
    return h('div', { class: 'seg-mini' }, h('div', { class: 'seg-graph mini' + (n > 150 ? ' dense' : '') }, cols),
      h('div', { class: 'seg-ribbon thin', style: { background: ribbon(data.scores.map(v => (v == null ? null : colorOf(b, v)))) } }));
  }
  const summary = data => (data.mix ? I18n.tr('Color blend') + ': ' + data.mix + ' · ' : '') + I18n.tr('Average rating') + ': ' + data.avg + '%'
    + (data.whole != null ? ' (' + I18n.tr('by segments') + ' ' + data.seg + '%, ' + I18n.tr('whole') + ' ' + data.whole + '%)' : '')
    + ' · ' + fmt(data.dur) + ' · ' + I18n.tr('Segment length') + ': ' + (data.pct ? data.pct + '%' : fmt(data.step));

  function scoreCard() {
    const label = h('div', { class: 'seg-score-label' });
    const tier = h('span', { class: 'seg-score-tier' });
    const pct = h('b', { class: 'seg-score-pct' });
    const bar = h('i');
    const sub = h('div', { class: 'seg-score-sub' });
    const el = h('div', { class: 'seg-score' }, label, h('div', { class: 'seg-score-row' }, tier, pct), h('div', { class: 'seg-score-meter' }, bar), sub);
    el.set = ({ title, x, value, note, mix }) => {
      label.textContent = I18n.tr(title);
      el.classList.toggle('none', !x);
      tier.textContent = x ? shownText(x) : '?';
      tier.title = x ? x.text : '';
      tier.classList.toggle('long', !!x && shownText(x).length > 4);
      el.style.setProperty('--c', mix || (x ? x.color : 'transparent'));
      el.style.setProperty('--fg', mix ? U.inkFor([mix])[0] : x ? x.ink : 'inherit');
      pct.textContent = value == null ? '' : value + '%';
      bar.style.setProperty('--w', value != null ? value / 100 : mix ? 1 : 0);
      sub.textContent = note || '';
    };
    return el;
  }

  function placeIndex(b, tierId, id, score) {
    const ti = b.tiers.findIndex(t => t.id === tierId);
    if (ti < 0) return null;
    const items = b.tiers[ti].items.filter(x => x !== id && b.items[x]);
    const pct = Math.round(score * 100), segOf = x => b.items[x].segments;
    if (items.some(segOf)) {
      const j = items.findIndex(x => segOf(x) && segOf(x).avg < pct);
      if (j >= 0) return j;
      let last = -1;
      items.forEach((x, k) => { if (segOf(x)) last = k; });
      return last + 1;
    }
    const n = b.tiers.length;
    const frac = n > 1 ? U.clamp((1 - score) * (n - 1) - (ti - 0.5), 0, 1) : 1 - score;
    return Math.round(frac * items.length);
  }

  function mount(container, { ids = [], env = {}, onState } = {}) {
    const boardId = Store.board().id;
    const B = () => Store.board(boardId);

    let stageAt = 0;

    let relang = null;

    const onLang = () => { search.placeholder = I18n.tr('Search by title'); drawList(); markList(); if (relang) relang(); };
    window.addEventListener('etl-lang', onLang);
    let queue = [], qi = 0, curId = null, saved = 0, stage = 'setup', run = null, track = null, waitKey = null, raf = 0, timers = [];

    const main = h('div', { class: 'seg-main' });
    const listHead = h('div', { class: 'side-head' });
    const listBox = h('div', { class: 'seg-list' });
    const search = h('input', { class: 'input seg-search', type: 'search', placeholder: I18n.tr('Search by title'), onInput: () => filterList() });
    const side = h('aside', { class: 'seg-side' }, listHead, search, listBox);

    const dockTrack = h('div', { class: 'seg-tiers-track', onScroll: () => paintArrows() });

    const rtl = U.isRtl;
    const overflows = () => dockTrack.scrollWidth > dockTrack.clientWidth + 1;
    const slide = d => {
      const k = dockTrack.querySelector('.seg-key');
      const w = k ? k.getBoundingClientRect().width + 8 : 120;
      dockTrack.scrollBy({ left: d * w * (rtl() ? -1 : 1) * Math.max(1, Math.floor(dockTrack.clientWidth / w / 2)), behavior: U.motion() === 'off' ? 'auto' : 'smooth' });
    };
    const prevBtn = h('button', { class: 'seg-tiers-arrow prev', 'aria-label': I18n.tr('Previous tiers'), tabindex: '-1', onClick: () => slide(-1) }, ic(G.back));
    const nextBtn = h('button', { class: 'seg-tiers-arrow next', 'aria-label': I18n.tr('Next tiers'), tabindex: '-1', onClick: () => slide(1) }, ic(G.fwd));
    const dockTiers = h('div', { class: 'seg-dock-tiers' }, prevBtn, dockTrack, nextBtn);

    dockTrack.addEventListener('wheel', e => {
      if (!overflows() || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      dockTrack.scrollLeft += e.deltaY;
    }, { passive: false });
    let fade = '';
    function paintArrows() {

      const over = overflows(), x = Math.abs(dockTrack.scrollLeft), max = dockTrack.scrollWidth - dockTrack.clientWidth;
      const atStart = !over || x < 2, atEnd = !over || x > max - 2;
      dockTiers.classList.toggle('over', over);
      prevBtn.disabled = atStart;
      nextBtn.disabled = atEnd;

      const [l, r] = rtl() ? [atEnd, atStart] : [atStart, atEnd];
      const f = (l ? '0' : '1') + (r ? '0' : '1');
      if (f === fade) return;
      fade = f;
      dockTrack.style.setProperty('--fl', l ? '0px' : '22px');
      dockTrack.style.setProperty('--fr', r ? '0px' : '22px');
    }
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => paintArrows()) : null;
    if (ro) ro.observe(dockTrack);

    function showTier(el) {
      if (!el || !overflows()) return;
      const key = el.closest('.seg-key') || el;
      const a = key.getBoundingClientRect(), t = dockTrack.getBoundingClientRect();
      if (a.left < t.left) dockTrack.scrollLeft -= t.left - a.left + 4;
      else if (a.right > t.right) dockTrack.scrollLeft += a.right - t.right + 4;
    }
    const dockCtl = h('div', { class: 'seg-dock-ctl' });
    const dock = h('div', { class: 'seg-dock' }, dockTiers, dockCtl);
    container.innerHTML = '';
    container.append(h('div', { class: 'seg-layout' }, main, side), dock);

    container.addEventListener('click', e => { const b = e.target.closest && e.target.closest('button'); if (b && e.detail > 0) b.blur(); });
    const notify = () => { if (onState) onState(); };

    function halt() {
      stopLoop();
      if (run && run.media && run.started && run.pausedAt == null && !run.done) playPause();
      if (run) run.done = true;
    }
    function stopLoop() { cancelAnimationFrame(raf); raf = 0; timers.forEach(clearTimeout); timers = []; }

    function show(body, tiers, ctl) {
      main.innerHTML = ''; U.append(main, [].concat(body));
      setTiers(tiers);
      dockCtl.innerHTML = ''; if (ctl) U.append(dockCtl, ctl);
      dock.classList.toggle('hidden', !tiers && !ctl);
      markList();
    }
    function setTiers(tiers) {
      const x = dockTrack.scrollLeft;
      dockTrack.innerHTML = '';
      if (tiers) U.append(dockTrack, tiers);
      dockTiers.classList.toggle('hidden', !tiers || !dockTrack.children.length);
      dockTiers.classList.toggle('many', dockTrack.children.length > 10);
      dockTiers.classList.toggle('bare', !!B() && B().tierNames === false);
      dockTrack.scrollLeft = x;
      paintArrows();
    }

    const segControlLite = (opts, value, onPick) => h('div', { class: 'segment small seg-choice' }, opts.map(([v, label]) =>
      h('button', { class: v === value ? 'on' : '', onClick: e => { e.currentTarget.parentNode.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === e.currentTarget)); onPick(v); } }, label)));

    let rows = [], listSig = '';
    function drawList() {
      const b = B();
      listSig = queue.join(',');
      listBox.innerHTML = '';
      rows = b ? queue.map((id, i) => {
        const it = b.items[id];
        const th = h('span', { class: 'seg-li-thumb' });
        if (it && (it.image || it.imageUrl)) { const im = h('img', { alt: '', loading: 'lazy' }); Img.attach(im, it.image, it.imageUrl); th.appendChild(im); } else if (it) th.appendChild(Img.thumb(it));
        const badge = h('span', { class: 'seg-li-badge hidden' });
        const title = h('span', { class: 'seg-li-title', own: (it && it.title) || I18n.tr('Untitled') });
        const where = h('span', { class: 'seg-li-where muted' });
        const row = h('button', { class: 'seg-li', onClick: () => pick(i) }, th, h('span', { class: 'seg-li-text' }, title, where), badge);
        return { id, row, badge, title, where };
      }) : [];
      U.append(listBox, rows.map(r => r.row));
      filterList();
    }
    function filterList() {
      const q = U.norm(search.value || '');
      rows.forEach(r => r.row.classList.toggle('hidden', !!q && !U.norm(r.title.textContent).includes(q)));
    }
    function markList() {
      const b = B();
      if (!b) return;
      const inks = U.inkFor(b.tiers.map(t => t.color));
      const zone = {}, blind = Store.isBlind(b);
      b.tiers.forEach(t => t.items.forEach(id => { zone[id] = t; }));
      let done = 0;
      rows.forEach((r, i) => {
        const it = b.items[r.id], s = it && it.segments;
        const t = zone[r.id];
        if (blind) {
          r.where.textContent = I18n.tr(t ? 'sorted' : 'Unsorted|many');
          r.badge.textContent = '✓'; r.badge.title = ''; r.badge.style.setProperty('--c', 'var(--muted-soft)'); r.badge.style.setProperty('--fg', 'var(--text)');
        } else
        if (t && b.tierNames === false) r.where.replaceChildren(UI.tierPill(b, t)); else r.where.textContent = t ? I18n.tr('Tier') + ' ' + t.label : I18n.tr('Unsorted|many');
        if (it) r.title.textContent = it.title || I18n.tr('Untitled');
        r.row.classList.toggle('on', r.id === curId && stage !== 'done');
        r.badge.classList.toggle('hidden', !s);
        if (!s) return;
        done++;
        if (blind) return;
        const ti = s.mix ? nearestTier(b, s.mix) : tierIndex(b, s.avg);
        r.badge.textContent = s.mix ? (ti >= 0 && b.tierNames !== false ? b.tiers[ti].label : '●') : s.avg + '%';
        if (s.mix) { r.badge.title = s.mix; r.badge.style.setProperty('--c', s.mix); r.badge.style.setProperty('--fg', U.inkFor([s.mix])[0]); return; }
        r.badge.title = ti >= 0 ? b.tiers[ti].label : '';
        r.badge.style.setProperty('--c', ti >= 0 ? b.tiers[ti].color : valueColor(s.avg / 100));
        r.badge.style.setProperty('--fg', ti >= 0 ? (b.tiers[ti].textColor || inks[ti]) : '#111111');
      });
      listHead.innerHTML = '';
      U.append(listHead, [h('div', { class: 'side-title' }, 'Tracks'), h('div', { class: 'muted small' }, I18n.tr('Rated') + ': ' + done + '/' + queue.length)]);
    }

    function scrollList() {
      const r = rows[qi];
      if (!r) return;
      const top = r.row.offsetTop, bottom = top + r.row.offsetHeight;
      if (top < listBox.scrollTop) listBox.scrollTop = top;
      else if (bottom > listBox.scrollTop + listBox.clientHeight) listBox.scrollTop = bottom - listBox.clientHeight;
    }
    function pick(i) {
      if (queue[i] === curId && stage === 'setup') return;
      halt();
      qi = i;
      setup();
      notify();
    }

    function sync(list) {
      const b = B();
      if (!b) return;

      const live = list.filter(id => b.items[id]), inSet = new Set(live);
      const kept = queue.filter(id => inSet.has(id)), had = new Set(kept);
      queue = kept.concat(live.filter(id => !had.has(id)));
      if (queue.join(',') !== listSig) drawList();
      const i = queue.indexOf(curId);
      if (i >= 0) qi = i;
      else if (stage === 'setup' || stage === 'done') {

        if (stage === 'done' && qi < queue.length) { setup(); notify(); return; }
        if (stage === 'setup') { qi = Math.min(qi, queue.length); if (qi >= queue.length) allDone(); else setup(); notify(); return; }
      }

      markList();
      notify();
    }

    function reorder(list) {
      const b = B();
      if (!b) return;
      queue = list.filter(id => b.items[id]);
      const i = queue.indexOf(curId);
      if (i >= 0) qi = i;
      drawList(); markList(); scrollList();
      if (stage === 'setup') setup();
      notify();
    }

    function setup() {
      stage = 'setup';
      stopLoop();
      run = null;
      waitKey = null;
      const b = B();
      if (!b) return;
      if (!queue.length) {
        show(h('div', { class: 'seg-empty' }, h('div', { class: 'empty-title' }, 'This set has no cards'), h('p', { class: 'muted' }, 'Choose another set above or make your own list.')));
        return;
      }
      const it = b.items[queue[qi]];
      if (!it) { next(); return; }
      curId = it.id;
      const c = cfg();
      const link = trackLink(it);

      const known = track && track.id === it.id && track.dur;
      track = { id: it.id, url: link ? link.url : '', dur: known || (it.segments && it.segments.dur) || 0 };
      let step = c.step === 'all' || +c.step > 0 ? c.step : 5;
      let unit = c.unit === '%' ? '%' : 's', pct = U.clamp(+c.pct || 25, 1, 100);
      const stepSec = () => (unit === '%' ? Math.max(0.5, (track.dur || 0) * pct / 100)
        : step === 'all' ? track.dur : Math.min(Math.max(0.5, +step), track.dur || Infinity));

      const playBtn = h('button', { class: 'seg-hero-play', title: I18n.tr('Start'), onClick: () => start() }, h('span', null, ic(G.play)));

      const cover = h('div', { class: 'seg-hero-cover', dataset: { shape: b.cardShape || 'square' } });
      if (it.image || it.imageUrl) { const im = h('img', { alt: '' }); Img.attach(im, it.image, it.imageUrl); cover.appendChild(im); }
      else { cover.classList.add('empty'); cover.style.setProperty('--hue', U.hashHue(it.title || it.id)); cover.appendChild(h('div', { class: 'seg-hero-ph', own: initials(it.title) })); }
      cover.appendChild(playBtn);
      const blind = Store.isBlind(b), zone = b.tiers.find(t => t.items.includes(it.id));
      const durInp = h('input', { class: 'input seg-dur', inputmode: 'decimal', placeholder: '3:25', value: track.dur ? fmt(track.dur) : '', onInput: () => { track.dur = parseDur(durInp.value); update(); } });
      const durNote = h('span', { class: 'muted small' });

      const custom = h('input', { class: 'input seg-custom', type: 'number', inputmode: 'decimal', placeholder: I18n.tr('Custom length'),
        onInput: () => {
          const v = parseFloat(custom.value);
          if (!(v > 0)) return;
          if (unit !== '%' || v <= 100) setCur(v);
          markSteps(); update();
        } });
      const chips = h('div', { class: 'seg-steps' });

      const cur = () => (unit === '%' ? pct : step);
      const setCur = v => { if (unit === '%') pct = v; else step = v; };
      function drawChips() {
        const list = unit === '%' ? PCTS.map(s => [s, s + '%']) : [...STEPS.map(s => [s, String(s)]), ['all', 'Whole track']];
        chips.innerHTML = '';
        U.append(chips, list.map(([v, label]) => h('button', { class: 'chip-btn', dataset: { v: String(v) }, onClick: () => {
          setCur(v);
          custom.value = ''; markSteps(); update();
        } }, label)));
        Object.assign(custom, unit === '%' ? { min: '1', max: '100', step: '1' } : { min: '0.5', max: '', step: '0.5' });
        custom.value = list.some(x => String(x[0]) === String(cur())) ? '' : String(cur());
        custom.placeholder = I18n.tr(unit === '%' ? 'Own %' : 'Custom length');
        markSteps();
      }
      const markSteps = () => chips.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.v === String(cur())));
      const unitSeg = segControlLite([['s', 'sec'], ['%', '%']], unit, v => { unit = v; drawChips(); update(); });
      unitSeg.classList.add('seg-unit');
      [...unitSeg.children].forEach((x, i) => { x.title = I18n.tr(i ? 'Percent' : 'Seconds'); });
      const count = h('span', { class: 'muted small seg-count' });

      const preview = h('div', { class: 'seg-graph seg-preview' });
      let prevSig = '';

      const savedNote = h('span', { class: 'seg-saved-note hidden' });
      function savedFor(n) {
        const sv = blind ? null : it.segments;
        if (!sv || !Array.isArray(sv.scores) || sv.scores.length !== n || !(Math.abs((sv.dur || 0) - track.dur) < 0.6)) return null;
        const same = unit === '%' ? Math.abs((sv.pct || 0) - pct) < 0.01 : !sv.pct && Math.abs((sv.step || 0) - stepSec()) < 0.01;
        return same ? sv : null;
      }
      function drawPreview(n) {
        const sv = n && n <= MAX_SEGS ? savedFor(n) : null;
        const sig = n + ':' + stepSec() + ':' + track.dur + ':' + !!sv;
        savedNote.classList.toggle('hidden', !sv);
        if (sv) savedNote.textContent = I18n.tr('Already rated like this') + ': ' + sv.avg + '% · ' + I18n.tr('a new rating replaces it');
        if (sig === prevSig) return;
        prevSig = sig;
        preview.innerHTML = '';
        preview.classList.toggle('dense', n > 150);
        preview.classList.toggle('saved', !!sv);
        if (!n || n > MAX_SEGS) return;
        const st = stepSec();

        const cols = graphCols(sv ? n : Math.min(n, 300), st, track.dur, null);
        if (sv) fillCols(cols, sv.scores, B(), !!sv.mix);
        if (n <= 12) cols.forEach((c, i) => c.appendChild(h('span', { class: 'seg-col-time', textContent: fmt(i * st) })));
        U.append(preview, cols);
      }
      const startBtn = h('button', { class: 'btn primary big', onClick: () => start() }, ic(G.play), ' ', h('span', null, 'Start'));
      function update() {
        const n = track.dur > 0 ? Math.ceil(track.dur / stepSec() - 1e-9) : 0;
        count.textContent = n ? I18n.tr('Segments') + ': ' + n + ' · ' + I18n.tr('Segment length') + ': ' + fmt(stepSec())
          + (n > MAX_SEGS ? ' · ' + I18n.tr('too many, make the segment longer') : '') : I18n.tr('Enter the length, for example 3:25');
        drawPreview(n);
        count.classList.toggle('bad', n > MAX_SEGS);
        const noTiers = !B().tiers.length;
        if (noTiers) { count.textContent = I18n.tr('The board has no tiers: add at least one'); count.classList.add('bad'); }
        startBtn.disabled = !n || n > MAX_SEGS || noTiers;
        playBtn.disabled = startBtn.disabled;
      }

      function drawKeys() {
        waitKey = null;
        const bs = tierBtns(B()), ks = keysFor(bs.length);
        resetKeys.classList.toggle('hidden', !(Array.isArray(cfg().keys) && cfg().keys.some(Boolean)));
        setTiers(bs.map((x, i) => h('div', { class: 'seg-key' }, rateBtn(x, null),
          h('button', { class: 'kbd', title: I18n.tr('Assign another key'), onClick: e => rebind(i, e.currentTarget) }, keyName(ks[i]) || '·'))));
      }
      function rebind(i, el) {
        el.textContent = '…';
        el.classList.add('wait');
        waitKey = k => {
          waitKey = null;
          if (k && usableKey(k)) {
            const cur = keysFor(B().tiers.length);
            const j = cur.indexOf(k);
            if (j >= 0 && j !== i) cur[j] = cur[i];
            cur[i] = k;
            saveCfg({ keys: cur });
          } else if (k) UI.toast('This key can\'t be assigned, choose another one');
          drawKeys();
        };
      }

      const resetKeys = h('button', { class: 'btn ghost', title: I18n.tr('Reset tier keys'), onClick: () => { saveCfg({ keys: [] }); drawKeys(); } }, ic(G.undo), ' ', h('span', null, 'Keys'));

      const wOut = h('span', { class: 'rv' }, Math.round(wholeWeight() * 100) + '%');
      const wRow = h('label', { class: 'range seg-weight' + (c.whole ? '' : ' off') }, h('span', null, 'Weight of the overall rating'),
        h('input', { type: 'range', min: '0.1', max: '0.9', step: '0.1', value: String(wholeWeight()), onInput: e => { wOut.textContent = Math.round(+e.target.value * 100) + '%'; saveCfg({ wholeW: +e.target.value }); } }), wOut);
      const media = winMedia();
      const stepEl = (k, text) => h('div', { class: 'seg-how-step' }, h('b', null, String(k)), h('span', null, text));

      const cell = (label, ...kids) => h('div', { class: 'seg-cell' }, h('div', { class: 'seg-cell-label' }, label), h('div', { class: 'seg-cell-ctl' }, kids));
      const colorBoard = B().mix === true || B().tierNames === false;
      show([
        h('div', { class: 'seg-hero' }, cover, h('div', { class: 'seg-head-text' },
          h('div', { class: 'seg-title big', own: it.title || I18n.tr('Untitled') }),
          h('div', { class: 'muted seg-meta' }, zone && !blind && b.tierNames === false ? [UI.tierPill(b, zone), ' '] : null, [
            !zone ? I18n.tr('Unsorted|many') : blind ? I18n.tr('sorted') : b.tierNames === false ? '' : I18n.tr('Tier') + ' ' + zone.label,
            it.segments && !blind ? I18n.tr('Average rating') + ': ' + it.segments.avg + '%' : '',
            queue.length > 1 ? I18n.tr('Track') + ' ' + (qi + 1) + '/' + queue.length : ''].filter(Boolean).join(' · '),
            link ? h('button', { class: 'link-btn', onClick: () => openTrack(link.url) }, ic(G.link), ' ', h('span', null, spotifyId(link.url) ? 'Open in Spotify' : 'Open the link')) : null),
          h('div', { class: 'seg-how' },
            stepEl(1, media ? 'Open the track in Spotify and pause it at the very start' : 'Open the track in Spotify'),
            stepEl(2, media ? 'Press Start or Enter: the track and the timer go together' : 'Press Start and play the track on the 3, 2, 1 count'),
            stepEl(3, 'While the track plays, press a tier below or its key')))),
        h('div', { class: 'seg-opts' },
          cell('Segment length', unitSeg, chips, custom),
          cell('How to rate',
            segControlLite([[false, 'Segments only'], [true, 'Segments and whole track']], !!c.whole, v => { saveCfg({ whole: v }); wRow.classList.toggle('off', !v); }),
            wRow),
          cell('Track length', durInp, durNote,
            media ? UI.check('Press “Play” in Windows', c.media, v => saveCfg({ media: v })) : UI.check('Count down 3, 2, 1 before the start', c.countdown, v => saveCfg({ countdown: v }))),
          colorBoard ? cell('Total', segControlLite([['mix', 'Mix the colors'], ['avg', 'By average']], isMix(B()) ? 'mix' : 'avg', v => Store.updateBoard({ mix: v === 'mix' }))) : null),
        h('div', { class: 'seg-preview-wrap' },
          h('div', { class: 'seg-preview-head' }, h('span', { class: 'field-label' }, 'How the track is split'), savedNote, count),
          preview),
      ], [], [resetKeys, queue.length > 1 ? h('button', { class: 'btn ghost', onClick: () => next() }, 'Skip track') : null, startBtn]);
      drawKeys();
      drawChips();
      update();

      relang = () => { if (stage === 'setup') setup(); };
      scrollList();

      if (!track.dur && track.url && env.meta) {
        durNote.textContent = I18n.tr('Getting the length…');
        const want = track;
        Promise.resolve(env.meta(track.url)).catch(() => null).then(rec => {
          if (track !== want || stage !== 'setup') return;
          const d = parseDur(rec && rec.duration);
          if (d > 0 && !track.dur) { track.dur = d; durInp.value = fmt(d); }
          durNote.textContent = track.dur ? '' : I18n.tr('Could not find it: enter it, for example 3:25');
          update();
        });
      } else if (!track.dur) durNote.textContent = I18n.tr('Enter the length, for example 3:25');

      function start() {
        if (startBtn.disabled) return;
        saveCfg({ step, unit, pct });
        const c2 = cfg();
        begin({ step: stepSec(), pct: unit === '%' ? pct : null, dur: track.dur, media: media && c2.media, countdown: !media && c2.countdown });
      }
    }

    const now = () => performance.now() / 1000;
    const paintNow = () => { if (run && stage === 'run' && !run.done) paintTime(clock()); };
    const clock = () => (!run.started ? 0 : run.pausedAt != null ? run.pausedAt : Math.max(0, now() - run.t0 + run.offset));

    function disc(it) {
      const inner = h('div', { class: 'seg-disc-in' });
      if (it && (it.image || it.imageUrl)) { const im = h('img', { alt: '' }); Img.attach(im, it.image, it.imageUrl); inner.appendChild(im); }
      else { inner.classList.add('vinyl'); inner.style.setProperty('--hue', it ? U.hashHue(it.title || it.id) : 200); }
      return h('div', { class: 'seg-disc' }, inner);
    }

    function freshRun(b, o, extra) {
      const bs = tierBtns(b);
      return Object.assign({}, o, { bs, ks: keysFor(bs.length), t0: 0, offset: 0, pausedAt: null, cur: 0, target: null, projTi: -2, mix: isMix(b) }, extra);
    }
    function begin(o) {

      relang = () => { if (stage === 'run' && run && run.el) markCols(); };
      stage = 'run';
      stopLoop();
      waitKey = null;
      const b = B();
      const n = Math.ceil(o.dur / o.step - 1e-9);
      run = freshRun(b, o, { n, scores: Array(n).fill(null), pick: Array(n).fill(null), started: false, done: false });
      const { bs, ks } = run;
      const cur = b.items[track.id];
      const time = h('span', { class: 'seg-time' }, '0:00');
      const segNum = h('div', { class: 'muted seg-num' });
      const head = h('div', { class: 'seg-playhead' });
      const cols = graphCols(n, o.step, o.dur, i => setTarget(i));
      const fill = h('div', { class: 'seg-fill' });
      const graphEl = h('div', { class: 'seg-graph live' + (n > 150 ? ' dense' : '') }, cols);
      const score = scoreCard();
      const discEl = disc(cur);
      const rateEls = bs.map((x, i) => rateBtn(x, () => rate(i)));

      const pauseBtn = h('button', { class: 'btn big seg-pause', onClick: () => togglePause() },
        h('span', { class: 'seg-swap' },
          h('span', { class: 'when-run' }, ic(G.pause), ' ', h('span', null, 'Pause')),
          h('span', { class: 'when-paused' }, ic(G.play), ' ', h('span', null, 'Resume'))));
      const cd = h('div', { class: 'seg-countdown hidden' });
      const rib = h('div', { class: 'seg-ribbon' });
      run.el = { time, segNum, head, cols, fill, graphEl, score, discEl, rateEls, pauseBtn, cd, rib };
      show(h('div', { class: 'seg-run' }, cd,
        h('div', { class: 'seg-stage-top' }, discEl,
          h('div', { class: 'seg-now' },
            h('div', { class: 'seg-title', own: (cur && cur.title) || I18n.tr('Untitled') }),
            h('div', { class: 'seg-clock' }, time, h('span', { class: 'muted' }, ' / ' + fmt(o.dur))),
            segNum),
          score),
        graphEl, rib,
        h('p', { class: 'muted small seg-foot key-hint' }, 'Space pauses, ← and → pick a segment, [ and ] shift the timer, Esc finishes.')),
      rateEls.map((x, i) => h('div', { class: 'seg-key' }, x, h('span', { class: 'kbd' }, keyName(ks[i])))),

      [h('div', { class: 'seg-nudges' },
        h('button', { class: 'seg-nudge', title: I18n.tr('Move the timer half a second earlier'), onClick: () => nudge(-0.5) }, '−0.5'),
        h('span', { class: 'seg-nudge-label' }, h('span', null, 'Timer'), h('small', { textContent: '[  ]' })),
        h('button', { class: 'seg-nudge', title: I18n.tr('Move the timer half a second later'), onClick: () => nudge(0.5) }, '+0.5')),
        pauseBtn,
        h('button', { class: 'btn big', onClick: () => finish() }, 'Finish')]);
      paintPause();
      markCols();
      paintProj();
      if (o.countdown) countdown(3); else go();
    }
    function countdown(k) {
      const cd = run.el.cd;
      cd.classList.remove('hidden');
      cd.textContent = String(k);
      cd.classList.remove('tick');
      void cd.offsetWidth;
      cd.classList.add('tick');
      if (k <= 0) { cd.classList.add('hidden'); go(); return; }
      timers.push(setTimeout(() => countdown(k - 1), 1000));
    }
    function go() {
      if (!run || stage !== 'run') return;
      run.started = true;
      run.t0 = now();
      if (run.media) playPause();
      paintPause();
      tick();
    }

    function paintTime(t) {
      const e = run.el, p = Math.min(1, t / run.dur);
      e.time.textContent = fmt(Math.floor(t));
      e.discEl.style.setProperty('--p', p);

      const len = Math.max(0.01, Math.min(run.step, run.dur - run.cur * run.step));
      const frac = U.clamp((t - run.cur * run.step) / len, 0, 1);

      e.fill.style.setProperty('--t', frac);
      e.head.style.setProperty('--t', frac);

      e.cols[run.cur].classList.toggle('urge', run.started && run.scores[run.cur] == null && frac > 0.65 && run.step >= 1.5);
    }
    function tick() {
      if (!run || stage !== 'run' || run.done) return;
      const t = clock();
      if (t >= run.dur) { finish(true); return; }
      syncCur();

      U.frame.gate(paintNow);
      raf = requestAnimationFrame(tick);
    }
    function paintCol(i) {
      const c = run.el.cols[i], p = run.pick[i];
      c.classList.toggle('rated', p != null);
      c.bar.style.setProperty('--v', p == null ? 0 : run.mix ? 1 : run.bs[p].value);
      c.bar.style.background = p == null ? '' : run.bs[p].color;
    }
    function markCols() {
      const e = run.el;
      e.cols.forEach((c, i) => {
        c.classList.toggle('cur', i === run.cur);
        c.classList.toggle('tgt', i === run.target);
        c.classList.toggle('future', i > run.cur);
        c.classList.toggle('miss', i < run.cur && run.scores[i] == null);
        if (i !== run.cur) c.classList.remove('urge');
      });
      e.cols[run.cur].append(e.fill, e.head);
      e.segNum.textContent = I18n.tr('Segment') + ' ' + ((run.target != null ? run.target : run.cur) + 1) + '/' + run.n + (run.target != null ? ' ←' : '');
    }

    function pickMix(wholeK) {
      const counts = {};
      let total = 0;
      run.pick.forEach(p => { if (p != null) { counts[p] = (counts[p] || 0) + 1; total++; } });
      const list = Object.entries(counts).map(([p, k]) => [run.bs[p].color, wholeK != null ? k / total * (1 - wholeWeight()) : k]);
      if (wholeK != null) list.push([run.bs[wholeK].color, wholeWeight()]);
      return paintBlend(list);
    }

    function paintMix() {
      const e = run.el;
      const bg = ribbon(run.pick.map(p => (p == null ? null : run.bs[p].color)));
      e.rib.style.background = bg;
      const counts = {};
      run.pick.forEach(p => { if (p != null) counts[p] = (counts[p] || 0) + 1; });
      const m = run.mix ? pickMix(null) : mixColors(Object.entries(counts).map(([p, k]) => [run.bs[p].color, k]));
      if (m) e.discEl.style.setProperty('--ring', m); else e.discEl.style.removeProperty('--ring');
    }

    function paintProj() {
      paintMix();
      const e = run.el, rated = run.scores.filter(v => v != null), card = e.score;
      const note = I18n.tr('Segments rated') + ': ' + rated.length + '/' + run.n;
      if (!rated.length) {
        card.set({ title: 'Heading for', x: null, value: null, note: I18n.tr('Rate the first segment') });
        run.projTi = -2;
        return;
      }
      const avg = rated.reduce((a, x) => a + x, 0) / rated.length;
      const n = run.bs.length;

      const mixed = run.mix ? pickMix(null) : null;
      const ti = mixed ? Math.max(0, nearestTier({ tiers: run.bs.map(b2 => ({ color: b2.color })) }, mixed)) : U.clamp(Math.round((1 - avg) * (n - 1)), 0, n - 1), x = run.bs[ti];
      card.set({ title: 'Heading for', x, value: mixed ? null : Math.round(avg * 100), note: mixed ? I18n.tr('Color blend') + ' · ' + note : note, mix: mixed });
      if (ti !== run.projTi && run.projTi !== -2) { card.classList.remove('bump'); void card.offsetWidth; card.classList.add('bump'); }
      run.projTi = ti;
    }

    function pop(i, k) {
      if (U.motion() === 'off') return;
      const x = run.bs[k], col = run.el.cols[i];
      const el = h('div', { class: 'seg-pop', style: { left: (col.offsetLeft + col.offsetWidth / 2) + 'px', '--c': x.color, '--fg': x.ink }, own: shownText(x) || '●' });
      run.el.graphEl.appendChild(el);
      timers.push(setTimeout(() => el.remove(), 900));
    }

    function syncCur() {
      const cur = Math.min(run.n - 1, Math.floor(clock() / run.step));
      if (cur !== run.cur) { run.cur = cur; if (run.target != null && run.target >= cur) run.target = null; markCols(); }
    }
    function setTarget(i) {
      if (!run || stage !== 'run') return;
      if (run.started) syncCur();
      if (i > run.cur) return;
      run.target = i === run.cur ? null : i;
      markCols();
    }
    function rate(k) {
      if (!run || stage !== 'run' || !run.started || run.done) return;
      syncCur();
      const i = run.target != null ? run.target : run.cur;
      run.scores[i] = run.bs[k].value;
      run.pick[i] = k;
      paintCol(i);
      run.el.cols[i].classList.remove('urge', 'miss');
      run.target = null;
      markCols();
      paintProj();
      pop(i, k);
      const b = run.el.rateEls[k];
      showTier(b);
      b.classList.remove('hit');
      void b.offsetWidth;
      b.classList.add('hit');
    }
    function togglePause() {
      if (!run || !run.started || run.done) return;
      if (run.pausedAt == null) { run.pausedAt = clock(); cancelAnimationFrame(raf); }
      else { run.t0 = now() - run.pausedAt + run.offset; run.pausedAt = null; tick(); }
      if (run.media) playPause();
      paintPause();
    }
    function paintPause() {
      const paused = run.pausedAt != null;
      run.el.pauseBtn.classList.toggle('paused', paused);
      run.el.pauseBtn.disabled = !run.started;
      run.el.discEl.classList.toggle('spin', run.started && !paused);
    }

    function nudge(d) {
      if (!run || !run.started) return;
      if (run.pausedAt != null) { run.pausedAt = Math.max(0, run.pausedAt + d); syncCur(); paintTime(run.pausedAt); }
      else run.offset += d;
    }

    function finish(atEnd) {
      if (!run || stage !== 'run') return;
      if (!run.started) { stopLoop(); setup(); return; }
      stopLoop();

      if (!atEnd && run.media && run.pausedAt == null) playPause();
      run.done = true;
      if (cfg().whole && run.scores.some(v => v != null)) askWhole(); else result();
    }

    function askWhole() {
      stage = 'whole';
      stageAt = performance.now();
      const r = run, b = B();
      if (!b) return;
      const rated = r.scores.filter(v => v != null);
      const segAvg = rated.reduce((a, x) => a + x, 0) / rated.length;
      const n = r.bs.length, si = U.clamp(Math.round((1 - segAvg) * (n - 1)), 0, n - 1);
      r.segTi = r.mix ? Math.max(0, nearestTier(b, pickMix(null))) : si;
      const it = b.items[track.id];
      const cols = graphCols(r.n, r.step, r.dur, null);
      fillCols(cols, r.scores.map(v => (v == null ? null : Math.round(v * 100))), b, r.mix);
      show(h('div', { class: 'seg-whole' },
        h('div', { class: 'seg-title big', own: (it && it.title) || I18n.tr('Untitled') }),
        h('div', { class: 'seg-whole-q' }, 'How is the track as a whole?'),
        h('div', { class: 'muted' }, r.mix ? I18n.tr('Color blend') + ': ' + r.bs[r.segTi].text : I18n.tr('Segment rating') + ': ' + Math.round(segAvg * 100) + '% · ' + r.bs[si].text),
        h('div', { class: 'seg-graph mini' + (r.n > 150 ? ' dense' : '') }, cols),
        h('p', { class: 'muted small' }, 'Pick a tier below or press its key. Enter keeps the segment result, Esc skips the overall rating.')),
      r.bs.map((x, i) => h('div', { class: 'seg-key' }, rateBtn(x, () => pickWhole(i), i === r.segTi ? ' on' : ''), h('span', { class: 'kbd' }, keyName(r.ks[i])))),
      [h('button', { class: 'btn ghost', onClick: () => pickWhole(null) }, 'Skip the overall rating')]);
      showTier(dockTrack.querySelector('.seg-rate.on'));
    }
    function pickWhole(k) {
      if (stage !== 'whole' || !run) return;
      run.whole = k == null ? null : run.bs[k].value;
      run.wholeK = k;
      result();
    }

    const changing = () => !!(env.change && env.change());
    function result() {
      stage = 'result';
      relang = () => { if (stage === 'result' && run) result(); };
      stageAt = performance.now();
      const r = run, b = B();
      if (!b) return;
      const rated = r.scores.filter(v => v != null);
      const it = b.items[track.id];
      if (!rated.length || !it) {
        show(h('div', { class: 'seg-empty' }, h('div', { class: 'empty-title' }, 'No segment was rated.')), null,
          [h('button', { class: 'btn ghost', onClick: () => setup() }, 'Rate again'), h('button', { class: 'btn primary big', onClick: () => next() }, 'Resume')]);
        return;
      }
      const segAvg = rated.reduce((a, x) => a + x, 0) / rated.length;

      const hasWhole = r.whole != null;
      const w = wholeWeight();
      const avg = hasWhole ? segAvg * (1 - w) + r.whole * w : segAvg;
      const tiers = b.tiers;
      const data = { v: 1, step: r.step, dur: r.dur, scheme: 'tiers', scores: r.scores.map(v => (v == null ? null : Math.round(v * 100))), avg: Math.round(avg * 100), at: Date.now() };
      if (r.pct) data.pct = r.pct;
      if (hasWhole) Object.assign(data, { whole: Math.round(r.whole * 100), seg: Math.round(segAvg * 100) });

      const mixed = r.mix ? pickMix(hasWhole ? r.wholeK : null) : null;
      if (mixed) data.mix = mixed;
      const ti = mixed ? nearestTier(b, mixed) : tiers.length ? U.clamp(Math.round((1 - avg) * (tiers.length - 1)), 0, tiers.length - 1) : -1;
      const inks = U.inkFor(tiers.map(t => t.color));
      const change = changing();

      const save = r.saveTo = tierId => {
        Store.updateItem(track.id, { segments: data });

        if (tierId && changing()) { const b2 = B(); Store.moveItem(track.id, tierId, b2 && !mixed ? placeIndex(b2, tierId, track.id, avg) : null); }
        saved++;
        UI.toast('Ratings saved');
        next();
      };
      const t = tiers[ti], bare = b.tierNames === false;
      r.best = t ? t.id : null;

      const cols = graphCols(r.n, r.step, r.dur, null);
      fillCols(cols, data.scores, b, !!mixed);
      const per = Math.min(30, 900 / r.n);
      cols.forEach((c, i) => c.style.setProperty('--d', Math.round(i * per) + 'ms'));
      const delay = Math.round(r.n * per + 300) + 'ms';

      const score = scoreCard();
      score.style.setProperty('--delay', delay);
      score.classList.add('seg-score-final');
      score.set({ title: 'Total', x: t ? { text: t.label, bare, color: t.color, ink: t.textColor || inks[ti] } : null, value: mixed ? null : data.avg,
        note: mixed ? I18n.tr('Color blend') + ': ' + mixed : hasWhole ? I18n.tr('by segments') + ' ' + data.seg + '%, ' + I18n.tr('whole') + ' ' + data.whole + '%' : I18n.tr('Average of the segments'),
        mix: mixed });
      const discEl = disc(it);
      discEl.style.setProperty('--p', 1);

      const parts = [];
      tiers.forEach((x, i) => { const k = data.scores.filter(v => v != null && tierIndex(b, v) === i).length; if (k) parts.push({ k, color: x.color, label: x.label, ink: x.textColor || inks[i] }); });
      const blend = mixed || mixColors(parts.map(p => [p.color, p.k])) || valueColor(avg);
      discEl.style.setProperty('--ring', blend);
      const flow = ribbon(data.scores.map(v => (v == null ? null : colorOf(b, v))));

      const colorsEl = parts.length ? h('div', { class: 'seg-res-card seg-colors-v', style: { '--delay': delay } },
        h('div', { class: 'field-label' }, 'Track colors'),
        h('div', { class: 'seg-donut', style: { background: donutBg(parts) } },
          h('div', { class: 'seg-donut-hole', style: { '--mix': blend, '--fg': U.inkFor([blend])[0] } }, mixed ? '' : data.avg + '%')),
        h('div', { class: 'seg-legend' },
          h('div', { class: 'seg-legend-list' }, parts.map(p => h('div', { class: 'seg-leg' },
            h('span', { class: 'seg-leg-chip', style: { '--c': p.color, '--fg': p.ink }, ownTitle: p.label, own: bare ? '' : p.label }),
            h('span', { class: 'seg-leg-bar' }, h('i', { style: { '--c': p.color, '--w': p.k / rated.length } })),
            h('span', { class: 'muted small seg-leg-n' }, p.k + ' · ' + Math.round(p.k / rated.length * 100) + '%')))))) : null;
      const stat = (label, value) => h('div', { class: 'seg-stat' }, h('span', { class: 'muted small' }, label), h('b', { textContent: value }));
      show([
        h('div', { class: 'seg-stage-top' }, discEl,
          h('div', { class: 'seg-now' },
            h('div', { class: 'seg-title', own: it.title || I18n.tr('Untitled') }),
            h('div', { class: 'seg-stats' },
              stat(I18n.tr('Segments rated'), rated.length + '/' + r.n),
              stat(I18n.tr('Segment length'), data.pct ? data.pct + '%' : fmt(r.step)),
              hasWhole ? stat(I18n.tr('Overall'), data.whole + '%') : null)),
          score),
        h('div', { class: 'seg-res-body' },
          h('div', { class: 'seg-res-card seg-res-graph' },
            h('div', { class: 'field-label' }, 'Ratings by segment'),
            h('div', { class: 'seg-graph seg-growing' + (r.n > 150 ? ' dense' : '') }, cols),
            h('div', { class: 'seg-flow' }, h('span', { class: 'muted small' }, 'How the track changed'), h('div', { class: 'seg-ribbon', style: { background: flow } }))),
          colorsEl),
        h('p', { class: 'muted small seg-foot' }, change
          ? 'The track goes into the highlighted tier (Enter) or the one you pick below or with its key.'
          : 'The board does not change: the ratings are saved in the card. To have the track go into a tier, turn on "Sort into tiers" at the top.'),
      ], tiers.map((x, i) => h('div', { class: 'seg-key' + (change ? '' : ' still') },
        rateBtn({ color: x.color, ink: x.textColor || inks[i], text: x.label, bare }, change ? () => save(x.id) : null, i === ti ? ' on' : ''),
        h('span', { class: 'kbd' }, keyName(r.ks[i]) || '·'))),
      [h('button', { class: 'btn ghost', onClick: () => setup() }, 'Rate again'),
        qi < queue.length - 1 ? h('button', { class: 'btn ghost', onClick: () => next() }, 'Skip track') : null,
        h('button', { class: 'btn primary big', onClick: () => save(change ? r.best : null) }, change && t ? [I18n.tr('To tier') + ' ', bare ? UI.tierPill(b, t) : U.raw(t.label)] : 'Save')]);
      showTier(dockTrack.querySelector('.seg-rate.on'));
    }

    function changed() { if (stage === 'result' && run) result(); }

    function pending() {

      if (stage === 'run' && run && run.started && run.scores.some(v => v != null)) finish(false);
      if (!run || !track || (stage !== 'result' && stage !== 'whole')) return null;
      const r = run;
      return { id: track.id, stage, track: Object.assign({}, track),
        run: { scores: r.scores.slice(), pick: r.pick.slice(), whole: r.whole, wholeK: r.wholeK, dur: r.dur, step: r.step, pct: r.pct, media: r.media } };
    }

    function resume(p) {
      const b = B();
      if (!p || !b || !b.items[p.id]) return false;
      halt();
      let i = queue.indexOf(p.id);
      if (i < 0) { queue.unshift(p.id); i = 0; }
      qi = i; curId = p.id;
      track = Object.assign({}, p.track, { id: p.id });
      run = freshRun(b, p.run, { n: p.run.scores.length, started: true, done: true });
      drawList();
      if (p.stage === 'whole') askWhole(); else result();
      notify();
      return true;
    }

    function next() {
      const i = queue.indexOf(curId);
      qi = i >= 0 ? i + 1 : qi;
      notify();
      if (qi >= queue.length) { allDone(); return; }
      setup();
    }

    function allDone() {
      if (!queue.length) { curId = null; setup(); return; }
      stage = 'done';
      run = null;
      curId = null;
      show(h('div', { class: 'seg-empty' }, h('div', { class: 'empty-title' }, 'All done in this set'),
        h('p', { class: 'muted' }, I18n.tr('Tracks saved') + ': ' + saved + '/' + queue.length),
        h('button', { class: 'btn', onClick: () => { qi = 0; saved = 0; notify(); setup(); } }, 'Go through it again')));
    }

    function onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      const k = e.key, code = codeOf(e);

      if (stage === 'setup' && waitKey) {
        if (k === 'Escape') { waitKey(null); return true; }
        if (/^(Shift|Control|Alt|Meta|CapsLock|Tab)/.test(code) || k === 'Shift') return false;
        waitKey(code);
        return true;
      }
      if (k === 'Enter' && !e.repeat && e.target !== search && !(e.target && e.target.tagName === 'BUTTON')) {
        if (stage === 'setup') { const st = dockCtl.querySelector('.btn.primary'); if (st && !st.disabled) st.click(); return true; }
        if (stage === 'result' && run && run.best) { run.saveTo(run.best); return true; }
      }

      const fresh = performance.now() - stageAt < 700;

      if (stage === 'result' && run && run.saveTo && !U.isTyping(e.target) && changing()) {
        const ri = run.ks.indexOf(code), tt = B() && B().tiers[ri];
        if (ri >= 0 && tt) { if (!e.repeat && !fresh) run.saveTo(tt.id); return true; }
      }
      if (stage === 'whole' && run && !U.isTyping(e.target)) {
        if (k === 'Escape') { pickWhole(null); return true; }
        if (k === 'Enter' && !e.repeat) { pickWhole(run.segTi); return true; }
        const wi = run.ks.indexOf(code);
        if (wi >= 0) { if (!e.repeat && !fresh) pickWhole(wi); return true; }
        return k.length === 1;
      }
      if (stage !== 'run' || U.isTyping(e.target)) return false;
      if (k === 'Escape') { finish(false); return true; }
      if (k === ' ') { togglePause(); return true; }
      if (k === 'ArrowLeft') { setTarget(Math.max(0, (run.target != null ? run.target : run.cur) - 1)); return true; }
      if (k === 'ArrowRight') { if (run.target != null) setTarget(Math.min(run.cur, run.target + 1)); return true; }
      if (code === 'BracketLeft' || code === 'BracketRight') { nudge(code === 'BracketLeft' ? -0.5 : 0.5); return true; }
      const i = run.ks.indexOf(code);
      if (i >= 0) { if (!e.repeat) rate(i); return true; }

      return k.length === 1;
    }

    function setIds(list) {
      halt();
      const b = B();
      queue = b ? list.filter(id => b.items[id]) : [];
      qi = 0;
      curId = null;
      search.value = '';
      saved = 0;
      drawList();
      setup();
      notify();
    }
    setIds(ids);

    function suspend() {
      if (stage !== 'run' || !run) return;
      if (run.started) finish(false);
      else { stopLoop(); setup(); }
    }
    return {
      onKey, setIds, reorder, sync, suspend, changed, pending, resume,
      info: () => ({ saved, pos: Math.min(qi, queue.length), total: queue.length }),
      destroy: () => { halt(); if (ro) ro.disconnect(); window.removeEventListener('etl-lang', onLang); container.innerHTML = ''; },
    };
  }

  return { mount, strip, summary, valueColor, parseDur, fmt, paintBlend, nearestTier, spotifyId, winMedia, playPause, openTrack };
})();

