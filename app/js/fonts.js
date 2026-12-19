'use strict';
const Fonts = (() => {
  const LAT = 'Hamburgefonstiv 123', CYR = '\u0421\u044a\u0435\u0448\u044c \u0436\u0435 \u0435\u0449\u0451 \u043c\u044f\u0433\u043a\u0438\u0445';

  const REF = { text: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif', head: '"Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif' };
  const q = n => '"' + n + '"';
  const local = names => names.map(n => 'local(' + q(n) + ')').join(', ');
  const pct = v => (v * 100).toFixed(1) + '%';

  let g = null;
  const ctx = () => {
    if (!g) { const cv = document.createElement('canvas'); cv.width = 360; cv.height = 64; g = cv.getContext('2d', { willReadFrequently: true }); }
    return g;
  };
  const width = (font, text) => { const c = ctx(); c.font = font; return c.measureText(text).width; };

  function print(font, text) {
    const c = ctx(), w = Math.min(360, Math.ceil(width(font, text)) + 4);
    c.clearRect(0, 0, 360, 64); c.fillStyle = '#000'; c.fillText(text, 2, 46);
    const d = c.getImageData(0, 0, w, 64).data;
    let n = 0, hsh = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 40) { n++; hsh = (hsh * 31 + i) >>> 0; }
    return w + ':' + n + ':' + hsh;
  }

  const same = (a, b) => Math.abs(a - b) < 0.01;
  const covers = (fam, text) => same(width('40px ' + fam + ', serif', text), width('40px ' + fam + ', monospace', text));

  const SYM_A = 'ABC abc', SYM_B = '\uF041\uF042\uF043 \uF061\uF062\uF063';
  const symbols = fam => same(width('40px ' + fam, SYM_A), width('40px ' + fam, SYM_B)) && print('40px ' + fam, SYM_A) === print('40px ' + fam, SYM_B);
  function metrics(fam, sample) {
    const c = ctx();
    c.font = '100px ' + fam;
    const x = c.measureText('x'), cap = c.measureText('H'), s = c.measureText(sample);
    return { xh: x.actualBoundingBoxAscent / 100, cap: cap.actualBoundingBoxAscent / 100, asc: s.fontBoundingBoxAscent / 100, desc: s.fontBoundingBoxDescent / 100, w: s.width / 100 };
  }
  let seq = 0;
  async function face(family, src, desc) {
    const f = new FontFace(family, src, desc || {});
    try { await f.load(); return f; } catch (e) { return null; }
  }

  const info = new Map();
  function check(name) {
    if (!info.has(name)) info.set(name, (async () => {
      let fam = q(name), lat = covers(fam, LAT), cyr = covers(fam, CYR);
      if (!lat && !cyr) {

        const f = await face('etl-probe-' + (++seq), local([name, name + ' Regular']));
        if (f) { document.fonts.add(f); fam = q(f.family); lat = covers(fam, LAT); cyr = covers(fam, CYR); }
        if (!lat && !cyr) { if (f) document.fonts.delete(f); info.delete(name); return { ok: false }; }
      }
      if (symbols(fam)) return { ok: false };

      const wide = lat && cyr && (metrics(fam, CYR).w / ref('text', CYR).w) / (metrics(fam, LAT).w / ref('text', LAT).w) > 1.35;
      return { ok: true, lat, cyr: cyr && !wide, css: fam };
    })());
    return info.get(name);
  }

  const refCache = {};
  const ref = (slot, sample) => refCache[slot + sample] || (refCache[slot + sample] = metrics(REF[slot], sample));
  function fit(fam, slot, c) {
    const r = ref(slot, c.lat ? LAT : CYR), m = metrics(fam, c.lat ? LAT : CYR);
    if (!(m.xh > 0.05) || !(m.cap > 0.05) || !(r.w > 0)) return null;
    let wide = m.w / r.w;
    if (c.lat && c.cyr) wide = Math.max(wide, metrics(fam, CYR).w / ref(slot, CYR).w);
    let s = Math.sqrt((r.xh / m.xh) * (r.cap / m.cap));
    const w = wide * s;

    if (w > 1.2) s *= 1.2 / w;
    else if (w < 0.82) s = Math.min(s * Math.min(1.15, 0.82 / w), r.xh * 1.2 / m.xh);
    s = Math.min(2, Math.max(0.6, s));

    return { sizeAdjust: pct(s), ascentOverride: pct(r.asc / s), descentOverride: pct(r.desc / s), lineGapOverride: '0%' };
  }

  const WEIGHTS = [[300, ['Light']], [400, ['', 'Regular']], [600, ['Semibold', 'SemiBold', 'Demibold', 'DemiBold']], [700, ['Bold']]];
  async function build(slot, name) {
    const c = await check(name);
    if (!c.ok) return null;
    const family = 'etl-' + slot + '-' + (++seq);
    const desc = fit(c.css, slot, c);
    if (!desc) return null;
    const list = (await Promise.all(WEIGHTS.map(([wt, sfx]) =>

      face(family, local(sfx.map(x => (x ? name + ' ' + x : name))), Object.assign({ weight: String(wt) }, desc,
        c.cyr ? {} : { unicodeRange: 'U+0000-03FF, U+0500-10FFFF' }))))).filter(Boolean);

    if (!list.some(f => f.weight === '400')) return null;
    return { family, list };
  }

  const slots = { text: { name: '', set: null, job: 0 }, head: { name: '', set: null, job: 0 } };
  const VARS = { text: { v: '--font', base: '--font-base' }, head: { v: '--display', base: '--display-base' } };
  function setVar(slot, value) {
    const root = document.documentElement, v = VARS[slot].v;
    if (root.style.getPropertyValue(v) === value) return;
    if (value) root.style.setProperty(v, value); else root.style.removeProperty(v);
  }

  const built = new Map();
  const remember = (key, slot, name) => {
    const p = built.get(key) || build(slot, name);
    built.delete(key); built.set(key, p);
    if (built.size > 8) built.delete(built.keys().next().value);
    return p;
  };
  function apply(slot, name) {
    const st = slots[slot];
    if (st.name === name) return Promise.resolve();
    st.name = name;
    const job = ++st.job;
    const old = st.set;
    const drop = () => { if (old) old.list.forEach(f => document.fonts.delete(f)); };

    document.documentElement.toggleAttribute('data-own-' + slot, !!name);
    if (!name) { st.set = null; drop(); setVar(slot, ''); return Promise.resolve(); }
    setVar(slot, q(name) + ', var(' + VARS[slot].base + ')');

    return remember(slot + '|' + name, slot, name).then(set => {
      if (job !== st.job) return;
      if (set !== st.set) {
        drop();
        st.set = set;
        if (set) set.list.forEach(f => document.fonts.add(f));
      }
      if (!set) return;

      setVar(slot, q(set.family) + ', var(' + VARS[slot].base + ')');
    });
  }

  const sample = (name, c) => (name ? (c && c.css ? c.css : q(name)) + ', ' : '') + 'var(--font-base)';

  return { check, apply, sample };
})();

