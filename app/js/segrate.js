'use strict';

const Seg = (() => {
  const { h, ic, G } = U;
  const STEPS = [2, 5, 10, 15, 30];

  const DEF_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'];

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

  const cfg = () => Object.assign({ step: 5, media: true, countdown: true, rating: false, whole: false, wholeW: 0.5, keys: [] }, Store.get().settings.segRate || {});
  const wholeWeight = () => U.clamp(+cfg().wholeW || 0.5, 0.1, 0.9);
  const saveCfg = patch => Store.setSetting('segRate', Object.assign(cfg(), patch));

  const K = 48;
  const newRating = (r, avg) => Math.round(r + K * (avg - 1 / (1 + Math.pow(10, (1000 - r) / 400))));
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
    return b.tiers.map((t, i) => ({ id: t.id, color: t.color, ink: t.textColor || inks[i], text: t.label, value: n > 1 ? 1 - i / (n - 1) : 1 }));
  }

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
  const rateBtn = (x, fn, cls = '') => h('button', { class: 'seg-rate' + cls, style: { '--c': x.color, '--fg': x.ink }, title: x.text, tabindex: fn ? null : '-1', onClick: fn || null }, x.text);

  const spotifyId = url => { const m = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?track\/([A-Za-z0-9]{10,40})/.exec(url || ''); return m ? m[1] : null; };
  const trackLink = it => (it.links || []).find(l => spotifyId(l.url)) || (it.links || [])[0] || null;
  const winMedia = () => Sync.Native.platform === 'windows';
  const playPause = () => Sync.Native.call('mediaPlayPause').catch(() => {});
  async function openTrack(url) {
    const id = spotifyId(url);

    if (id && winMedia()) { try { if (await Sync.Native.call('openSpotify', { uri: 'spotify:track:' + id })) return; } catch (e) {  } }
    Sync.openExternal(url);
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
    + ' · ' + fmt(data.dur) + ' · ' + I18n.tr('Segment length') + ': ' + fmt(data.step);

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

    let queue = [], qi = 0, curId = null, saved = 0, stage = 'setup', run = null, track = null, waitKey = null, raf = 0, timers = [];

    const main = h('div', { class: 'seg-main' });
    const listHead = h('div', { class: 'side-head' });
    const listBox = h('div', { class: 'seg-list' });
    const search = h('input', { class: 'input seg-search', type: 'search', placeholder: I18n.tr('Search by title'), onInput: () => filterList() });
    const side = h('aside', { class: 'seg-side' }, listHead, search, listBox);
    const dockTiers = h('div', { class: 'seg-dock-tiers' });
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
      dockTiers.innerHTML = ''; if (tiers) U.append(dockTiers, tiers);
      dockCtl.innerHTML = ''; if (ctl) U.append(dockCtl, ctl);
      dock.classList.toggle('hidden', !tiers && !ctl);
      markList();
    }
    const check = (on, onChange, label) => h('label', { class: 'show-row' }, h('input', { type: 'checkbox', checked: on, onChange: e => onChange(e.target.checked) }), h('span', null, label));

    const segControlLite = (opts, value, onPick) => h('div', { class: 'segment small seg-choice' }, opts.map(([v, label]) =>
      h('button', { class: v === value ? 'on' : '', onClick: e => { e.currentTarget.parentNode.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === e.currentTarget)); onPick(v); } }, label)));
    const opt = (label, ...kids) => h('div', { class: 'seg-opt' }, h('div', { class: 'field-label' }, label), kids);

    let rows = [], listSig = '';
    function drawList() {
      const b = B();
      listSig = queue.join(',');
      listBox.innerHTML = '';
      rows = b ? queue.map((id, i) => {
        const it = b.items[id];
        const th = h('span', { class: 'seg-li-thumb' });
        if (it && (it.image || it.imageUrl)) { const im = h('img', { alt: '', loading: 'lazy' }); Img.attach(im, it.image, it.imageUrl); th.appendChild(im); }
        const badge = h('span', { class: 'seg-li-badge hidden' });
        const title = h('span', { class: 'seg-li-title', textContent: (it && it.title) || I18n.tr('Untitled') });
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
      const zone = {};
      b.tiers.forEach(t => t.items.forEach(id => { zone[id] = t; }));
      let done = 0;
      rows.forEach((r, i) => {
        const it = b.items[r.id], s = it && it.segments;
        const t = zone[r.id];
        r.where.textContent = t ? I18n.tr('Tier') + ' ' + t.label : I18n.tr('Unsorted|many');
        if (it) r.title.textContent = it.title || I18n.tr('Untitled');
        r.row.classList.toggle('on', r.id === curId && stage !== 'done');
        r.badge.classList.toggle('hidden', !s);
        if (!s) return;
        done++;
        const ti = s.mix ? nearestTier(b, s.mix) : tierIndex(b, s.avg);
        r.badge.textContent = s.mix ? (ti >= 0 ? b.tiers[ti].label : '●') : s.avg + '%';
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
      const stepSec = () => (step === 'all' ? track.dur : Math.min(Math.max(0.5, +step), track.dur || Infinity));

      const playBtn = h('button', { class: 'seg-hero-play', title: I18n.tr('Start'), onClick: () => start() }, h('span', null, ic(G.play)));
      const cover = h('div', { class: 'seg-hero-cover' });
      if (it.image || it.imageUrl) { const im = h('img', { alt: '' }); Img.attach(im, it.image, it.imageUrl); cover.appendChild(im); } else cover.appendChild(h('div', { class: 'seg-hero-ph' }, ic(G.play)));
      cover.appendChild(playBtn);
      const zone = b.tiers.find(t => t.items.includes(it.id));
      const durInp = h('input', { class: 'input seg-dur', inputmode: 'decimal', placeholder: '3:25', value: track.dur ? fmt(track.dur) : '', onInput: () => { track.dur = parseDur(durInp.value); update(); } });
      const durNote = h('span', { class: 'muted small' });
      const custom = h('input', { class: 'input seg-custom', type: 'number', min: '0.5', step: '0.5', inputmode: 'decimal', placeholder: I18n.tr('Custom length'),
        value: step === 'all' || STEPS.includes(+step) ? '' : String(step),
        onInput: () => { const v = parseFloat(custom.value); if (v > 0) { step = v; markSteps(); update(); } } });
      const chips = h('div', { class: 'seg-steps' }, [...STEPS.map(s => [s, String(s)]), ['all', 'Whole track']].map(([v, label]) =>
        h('button', { class: 'chip-btn', dataset: { v: String(v) }, onClick: () => { step = v; custom.value = ''; markSteps(); update(); } }, label)));
      const markSteps = () => chips.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.v === String(step)));
      const count = h('span', { class: 'muted small seg-count' });
      const startBtn = h('button', { class: 'btn primary big', onClick: () => start() }, ic(G.play), ' ', h('span', null, 'Start'));
      function update() {
        const n = track.dur > 0 ? Math.ceil(track.dur / stepSec() - 1e-9) : 0;
        count.textContent = n ? I18n.tr('Segments') + ': ' + n + (n > MAX_SEGS ? ' · ' + I18n.tr('too many, make the segment longer') : '') : '';
        count.classList.toggle('bad', n > MAX_SEGS);
        const noTiers = !B().tiers.length;
        if (noTiers) { count.textContent = I18n.tr('The board has no tiers: add at least one'); count.classList.add('bad'); }
        startBtn.disabled = !n || n > MAX_SEGS || noTiers;
        playBtn.disabled = startBtn.disabled;
      }

      function drawKeys() {
        waitKey = null;
        const bs = tierBtns(B()), ks = keysFor(bs.length);
        dockTiers.innerHTML = '';
        U.append(dockTiers, bs.map((x, i) => h('div', { class: 'seg-key' }, rateBtn(x, null),
          h('button', { class: 'kbd', title: I18n.tr('Assign another key'), onClick: e => rebind(i, e.currentTarget) }, keyName(ks[i]) || '-'))));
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
      const resetKeys = h('button', { class: 'link-btn', onClick: () => { saveCfg({ keys: [] }); drawKeys(); } }, 'Restore defaults');

      const wOut = h('span', { class: 'rv' }, Math.round(wholeWeight() * 100) + '%');
      const wRow = h('label', { class: 'range' + (c.whole ? '' : ' hidden') }, h('span', null, 'Weight of the overall rating'),
        h('input', { type: 'range', min: '0.1', max: '0.9', step: '0.1', value: String(wholeWeight()), onInput: e => { wOut.textContent = Math.round(+e.target.value * 100) + '%'; saveCfg({ wholeW: +e.target.value }); } }), wOut);
      const media = winMedia();
      const stepEl = (k, text) => h('div', { class: 'seg-how-step' }, h('b', null, String(k)), h('span', null, text));
      show([
        h('div', { class: 'seg-hero' }, cover, h('div', { class: 'seg-head-text' },
          h('div', { class: 'seg-title big', textContent: it.title || I18n.tr('Untitled') }),
          h('div', { class: 'muted' }, (zone ? I18n.tr('Tier') + ' ' + zone.label : I18n.tr('Unsorted|many')) + (it.segments ? ' · ' + I18n.tr('Average rating') + ': ' + it.segments.avg + '%' : '')),
          queue.length > 1 ? h('div', { class: 'muted small' }, I18n.tr('Track') + ' ' + (qi + 1) + '/' + queue.length) : null,
          link ? h('button', { class: 'link-btn', onClick: () => openTrack(link.url) }, ic(G.link), ' ', h('span', null, spotifyId(link.url) ? 'Open in Spotify' : 'Open the link')) : null,
          h('div', { class: 'seg-how' },
            stepEl(1, media ? 'Open the track in Spotify and pause it at the very start' : 'Open the track in Spotify'),
            stepEl(2, media ? 'Press Start or Enter: the track and the timer go together' : 'Press Start and play the track on the 3, 2, 1 count'),
            stepEl(3, 'While the track plays, press a tier below or its key')))),
        h('div', { class: 'seg-opts' },
          opt('Track length', h('div', { class: 'row gap wrap' }, durInp, durNote)),
          opt('Segment length, seconds', h('div', { class: 'row gap wrap' }, chips, custom), count),
          opt('Starting the track',
            media ? check(c.media, v => saveCfg({ media: v }), 'Press “Play” in Windows') : check(c.countdown, v => saveCfg({ countdown: v }), 'Count down 3, 2, 1 before the start')),
          B().mix === true || B().tierNames === false ? opt('Total',
            segControlLite([['mix', 'Mix the colors'], ['avg', 'By average']], isMix(B()) ? 'mix' : 'avg', v => Store.updateBoard({ mix: v === 'mix' })),
            h('p', { class: 'muted small' }, 'Mix the colors: the colors you press blend like paint, and the track goes to the tier with the closest color. For example, green twice and red twice make brown.')) : null,
          opt('Whole and in parts',
            check(c.whole, v => { saveCfg({ whole: v }); wRow.classList.toggle('hidden', !v); }, 'Also rate the whole track'),
            wRow,
            h('p', { class: 'muted small' }, 'After listening, one overall rating with a tier. The total combines it with the segment average.')),
          opt('Ranking',
            check(c.rating, v => saveCfg({ rating: v }), 'Affect the card rating'),
            h('p', { class: 'muted small' }, 'The average rating of the track changes its rating like a battle: a high one raises it, a low one lowers it. You can see it in the Rating mode.'))),
        h('p', { class: 'muted small' }, h('span', null, 'The tiers for rating are at the bottom. Click the key under a tier to assign another one. Enter starts.'), ' ', resetKeys),
      ], [], [queue.length > 1 ? h('button', { class: 'btn ghost', onClick: () => next() }, 'Skip track') : null, startBtn]);
      drawKeys();
      markSteps();
      update();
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
        saveCfg({ step });
        const c2 = cfg();
        begin({ step: stepSec(), dur: track.dur, media: media && c2.media, countdown: !media && c2.countdown });
      }
    }

    const now = () => performance.now() / 1000;
    const clock = () => (!run.started ? 0 : run.pausedAt != null ? run.pausedAt : Math.max(0, now() - run.t0 + run.offset));

    function disc(it) {
      const inner = h('div', { class: 'seg-disc-in' });
      if (it && (it.image || it.imageUrl)) { const im = h('img', { alt: '' }); Img.attach(im, it.image, it.imageUrl); inner.appendChild(im); } else inner.appendChild(ic(G.play));
      return h('div', { class: 'seg-disc' }, inner);
    }
    function begin(o) {
      stage = 'run';
      stopLoop();
      waitKey = null;
      const b = B();
      const bs = tierBtns(b), ks = keysFor(bs.length);
      const n = Math.ceil(o.dur / o.step - 1e-9);
      run = Object.assign({}, o, { bs, ks, n, scores: Array(n).fill(null), pick: Array(n).fill(null),
        t0: 0, offset: 0, pausedAt: null, started: false, done: false, cur: 0, target: null, projTi: -2, mix: isMix(b) });
      const cur = b.items[track.id];
      const time = h('span', { class: 'seg-time' }, '0:00');
      const segNum = h('div', { class: 'muted seg-num' });
      const head = h('div', { class: 'seg-playhead' });
      const cols = graphCols(n, o.step, o.dur, i => setTarget(i));
      const fill = h('div', { class: 'seg-fill' });
      const graphEl = h('div', { class: 'seg-graph live' + (n > 150 ? ' dense' : '') }, cols, head);
      const projChip = h('div', { class: 'seg-big seg-proj-chip' });
      const projNote = h('div', { class: 'muted small seg-proj-note' });
      const discEl = disc(cur);
      const rateEls = bs.map((x, i) => rateBtn(x, () => rate(i)));
      const pauseBtn = h('button', { class: 'btn big', onClick: () => togglePause() });
      const cd = h('div', { class: 'seg-countdown hidden' });
      const glow = h('div', { class: 'seg-glow' });
      const rib = h('div', { class: 'seg-ribbon' });
      run.el = { time, segNum, head, cols, fill, graphEl, projChip, projNote, discEl, rateEls, pauseBtn, cd, glow, rib };
      show(h('div', { class: 'seg-run' }, glow, cd,
        h('div', { class: 'seg-stage-top' }, discEl,
          h('div', { class: 'seg-now' },
            h('div', { class: 'seg-title', textContent: (cur && cur.title) || I18n.tr('Untitled') }),
            h('div', { class: 'seg-clock' }, time, h('span', { class: 'muted' }, ' / ' + fmt(o.dur))),
            segNum),
          h('div', { class: 'seg-proj' }, h('div', { class: 'field-label' }, 'Heading for'), projChip, projNote)),
        graphEl, rib,
        h('p', { class: 'muted small' }, 'Space pauses, ← and → pick a segment, [ and ] shift the timer, Esc finishes.')),
      rateEls.map((x, i) => h('div', { class: 'seg-key' }, x, h('span', { class: 'kbd' }, keyName(ks[i])))),
      [h('button', { class: 'btn ghost', title: I18n.tr('Move the timer half a second earlier'), onClick: () => nudge(-0.5) }, '-0.5'),
        pauseBtn,
        h('button', { class: 'btn ghost', title: I18n.tr('Move the timer half a second later'), onClick: () => nudge(0.5) }, '+0.5'),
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
      e.head.style.setProperty('--p', p);
      e.discEl.style.setProperty('--p', p);
      const frac = U.clamp((t - run.cur * run.step) / run.step, 0, 1);
      e.fill.style.setProperty('--t', frac);

      e.cols[run.cur].classList.toggle('urge', run.started && run.scores[run.cur] == null && frac > 0.65 && run.step >= 1.5);
    }
    function tick() {
      if (!run || stage !== 'run' || run.done) return;
      const t = clock();
      if (t >= run.dur) { finish(true); return; }
      syncCur();
      paintTime(t);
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
      e.cols[run.cur].appendChild(e.fill);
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
      e.glow.style.background = bg;
      e.glow.classList.toggle('on', !!bg);
      const counts = {};
      run.pick.forEach(p => { if (p != null) counts[p] = (counts[p] || 0) + 1; });
      const m = run.mix ? pickMix(null) : mixColors(Object.entries(counts).map(([p, k]) => [run.bs[p].color, k]));
      if (m) e.discEl.style.setProperty('--ring', m); else e.discEl.style.removeProperty('--ring');
    }

    function paintProj() {
      paintMix();
      const e = run.el, rated = run.scores.filter(v => v != null), chip = e.projChip;
      if (!rated.length) {
        chip.textContent = '?';
        chip.className = 'seg-big seg-proj-chip none';
        chip.style.removeProperty('--c');
        e.projNote.textContent = I18n.tr('Rate the first segment');
        run.projTi = -2;
        return;
      }
      const avg = rated.reduce((a, x) => a + x, 0) / rated.length;
      const n = run.bs.length;

      const mixed = run.mix ? pickMix(null) : null;
      const ti = mixed ? Math.max(0, nearestTier({ tiers: run.bs.map(b2 => ({ color: b2.color })) }, mixed)) : U.clamp(Math.round((1 - avg) * (n - 1)), 0, n - 1), x = run.bs[ti];
      chip.textContent = x.text;
      chip.className = 'seg-big seg-proj-chip' + (x.text.length > 3 ? ' long' : '');
      chip.style.setProperty('--c', mixed || x.color);
      chip.style.setProperty('--fg', mixed ? U.inkFor([mixed])[0] : x.ink);
      e.projNote.textContent = (mixed ? I18n.tr('Color blend') + ' · ' : Math.round(avg * 100) + '% · ') + I18n.tr('Segments rated') + ': ' + rated.length + '/' + run.n;
      if (ti !== run.projTi && run.projTi !== -2) { chip.classList.remove('bump'); void chip.offsetWidth; chip.classList.add('bump'); }
      run.projTi = ti;
    }

    function pop(i, k) {
      if (U.motion() === 'off') return;
      const x = run.bs[k];
      const el = h('div', { class: 'seg-pop', style: { left: 'calc(10px + (100% - 20px) * ' + ((i + 0.5) / run.n).toFixed(4) + ')', '--c': x.color, '--fg': x.ink } }, x.text);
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
      run.el.pauseBtn.replaceChildren(ic(paused ? G.play : G.pause), ' ', h('span', null, paused ? 'Resume' : 'Pause'));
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
        h('div', { class: 'seg-title big', textContent: (it && it.title) || I18n.tr('Untitled') }),
        h('div', { class: 'seg-whole-q' }, 'How is the track as a whole?'),
        h('div', { class: 'muted' }, r.mix ? I18n.tr('Color blend') + ': ' + r.bs[r.segTi].text : I18n.tr('Segment rating') + ': ' + Math.round(segAvg * 100) + '% · ' + r.bs[si].text),
        h('div', { class: 'seg-graph mini' + (r.n > 150 ? ' dense' : '') }, cols),
        h('p', { class: 'muted small' }, 'Pick a tier below or press its key. Enter keeps the segment result, Esc skips the overall rating.')),
      r.bs.map((x, i) => h('div', { class: 'seg-key' }, rateBtn(x, () => pickWhole(i), i === r.segTi ? ' on' : ''), h('span', { class: 'kbd' }, keyName(r.ks[i])))),
      [h('button', { class: 'btn ghost', onClick: () => pickWhole(null) }, 'Skip the overall rating')]);
    }
    function pickWhole(k) {
      if (stage !== 'whole' || !run) return;
      run.whole = k == null ? null : run.bs[k].value;
      run.wholeK = k;
      result();
    }

    function result() {
      stage = 'result';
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
      if (hasWhole) Object.assign(data, { whole: Math.round(r.whole * 100), seg: Math.round(segAvg * 100) });

      const mixed = r.mix ? pickMix(hasWhole ? r.wholeK : null) : null;
      if (mixed) data.mix = mixed;
      const ti = mixed ? nearestTier(b, mixed) : tiers.length ? U.clamp(Math.round((1 - avg) * (tiers.length - 1)), 0, tiers.length - 1) : -1;
      let best = -1, worst = -1;
      r.scores.forEach((v, i) => { if (v == null) return; if (best < 0 || v > r.scores[best]) best = i; if (worst < 0 || v < r.scores[worst]) worst = i; });
      const span = i => fmt(i * r.step) + ' - ' + fmt(Math.min(r.dur, (i + 1) * r.step));
      const inks = U.inkFor(tiers.map(t => t.color));
      const rateOn = cfg().rating && !mixed;
      const r1 = rateOn ? newRating(it.rating, avg) : it.rating;
      const save = r.saveTo = tierId => {
        Store.updateItem(track.id, rateOn ? { segments: data, rating: r1 } : { segments: data });

        if (tierId) { const b2 = B(); Store.moveItem(track.id, tierId, b2 && !mixed ? placeIndex(b2, tierId, track.id, avg) : null); }
        saved++;
        UI.toast('Ratings saved');
        next();
      };
      const t = tiers[ti];
      r.best = t ? t.id : null;

      const cols = graphCols(r.n, r.step, r.dur, null);
      fillCols(cols, data.scores, b, !!mixed);
      const per = Math.min(30, 900 / r.n);
      cols.forEach((c, i) => c.style.setProperty('--d', Math.round(i * per) + 'ms'));
      const mark = (i, cls, sym) => cols[i].appendChild(h('span', { class: 'seg-mark ' + cls, style: { '--v': data.scores[i] / 100 } }, sym));

      if (!mixed) { mark(best, 'best', '★'); if (worst !== best) mark(worst, 'worst', '▼'); }
      const big = t ? h('div', { class: 'seg-big seg-stamp' + (t.label.length > 3 ? ' long' : ''), style: { '--c': mixed || t.color, '--fg': mixed ? U.inkFor([mixed])[0] : t.textColor || inks[ti], '--delay': Math.round(r.n * per + 200) + 'ms' }, title: t.label }, t.label)
        : h('div', { class: 'seg-big seg-stamp', style: { '--c': valueColor(avg), '--fg': '#111111' } }, data.avg + '%');

      const parts = [];
      tiers.forEach((x, i) => { const k = data.scores.filter(v => v != null && tierIndex(b, v) === i).length; if (k) parts.push({ k, color: x.color, label: x.label, ink: x.textColor || inks[i] }); });
      const blend = mixed || mixColors(parts.map(p => [p.color, p.k])) || valueColor(avg);
      const delay = Math.round(r.n * per + 500) + 'ms';
      const colorsEl = parts.length ? h('div', { class: 'seg-colors', style: { '--delay': delay } },
        h('div', { class: 'seg-donut', style: { background: donutBg(parts) } },
          h('div', { class: 'seg-donut-hole', style: { '--mix': blend, '--fg': U.inkFor([blend])[0] } }, mixed ? '' : data.avg + '%')),
        h('div', { class: 'seg-legend' },
          h('div', { class: 'field-label' }, 'Track colors'),
          parts.map(p => h('div', { class: 'seg-leg' },
            h('span', { class: 'seg-leg-chip', style: { '--c': p.color, '--fg': p.ink }, title: p.label }, p.label),
            h('span', { class: 'seg-leg-bar' }, h('i', { style: { '--c': p.color, '--w': p.k / rated.length } })),
            h('span', { class: 'muted small seg-leg-n' }, p.k + ' · ' + Math.round(p.k / rated.length * 100) + '%'))),
          h('div', { class: 'field-label' }, 'How the track changed'),
          h('div', { class: 'seg-ribbon', style: { background: ribbon(data.scores.map(v => (v == null ? null : colorOf(b, v)))) } }))) : null;
      const tile = (label, value, cls = '') => h('div', { class: 'seg-tile ' + cls }, h('span', { class: 'muted small' }, label), h('b', { textContent: value }));
      show([
        h('div', { class: 'seg-glow on', style: { background: ribbon(data.scores.map(v => (v == null ? null : colorOf(b, v)))) } }),
        h('div', { class: 'seg-res-top' }, big,
          h('div', { class: 'seg-head-text' },
            h('div', { class: 'seg-title big', textContent: it.title || I18n.tr('Untitled') }),
            h('div', { class: 'muted' }, I18n.tr(hasWhole ? 'Total' : 'Average rating') + ': ' + data.avg + '%'
              + (hasWhole ? ' · ' + I18n.tr('by segments') + ' ' + data.seg + '%, ' + I18n.tr('whole') + ' ' + data.whole + '%' : '')))),
        h('div', { class: 'seg-graph seg-growing' + (r.n > 150 ? ' dense' : '') }, cols),
        colorsEl,
        h('div', { class: 'seg-tiles' },
          mixed ? tile(I18n.tr('Color blend'), mixed, 'mix') : tile(I18n.tr(hasWhole ? 'Total' : 'Average rating'), data.avg + '%'),
          hasWhole ? tile(I18n.tr('Segment rating'), data.seg + '%') : null,
          hasWhole ? tile(I18n.tr('Overall'), data.whole + '%') : null,
          tile(I18n.tr('Segments rated'), rated.length + '/' + r.n),
          mixed ? null : tile('★ ' + I18n.tr('Best moment'), span(best), 'best'),
          mixed ? null : tile('▼ ' + I18n.tr('Worst moment'), span(worst), 'worst'),
          rateOn ? tile(I18n.tr('Ranking'), it.rating + ' → ' + r1) : null),
        tiers.length ? h('p', { class: 'muted small' }, 'Pick a tier below and the track moves there. The tier that matches the average is highlighted, Enter puts the track there.') : null,
      ], tiers.map((x, i) => h('div', { class: 'seg-key' }, rateBtn({ color: x.color, ink: x.textColor || inks[i], text: x.label }, () => save(x.id), i === ti ? ' on' : ''))),
      [h('button', { class: 'btn ghost', onClick: () => setup() }, 'Rate again'),
        qi < queue.length - 1 ? h('button', { class: 'btn ghost', onClick: () => next() }, 'Skip track') : null,
        h('button', { class: 'btn big', onClick: () => save(null) }, 'Save without moving')]);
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
      if (stage === 'whole' && run && !U.isTyping(e.target)) {
        if (k === 'Escape') { pickWhole(null); return true; }
        if (k === 'Enter' && !e.repeat) { pickWhole(run.segTi); return true; }
        const wi = run.ks.indexOf(code);
        if (wi >= 0) { if (!e.repeat) pickWhole(wi); return true; }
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
      onKey, setIds, sync, suspend,
      info: () => ({ saved, pos: Math.min(qi, queue.length), total: queue.length }),
      destroy: () => { halt(); container.innerHTML = ''; },
    };
  }

  return { mount, strip, summary, valueColor, parseDur, fmt, paintBlend, nearestTier };
})();

