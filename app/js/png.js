'use strict';

const Png = (() => {
  const { h, ic, G, HEX, rgba } = U;
  const KEY = 'etl-png';

  const DEF = { size: 1, bg: '', head: true, captions: true, pool: false, date: true };
  function saved() {
    let v = null;
    try { v = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {  }
    return Object.assign({}, DEF, v && typeof v === 'object' ? v : {});
  }
  const keep = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {  } };
  const crtOn = () => document.documentElement.dataset.theme === 'crt';

  const bgMode = o => o.bg || (crtOn() ? 'board' : 'dark');

  const MAX_SIDE = 16000, MAX_AREA = 64e6;
  const W = 1600, PAD = 24;

  function palette(mode) {
    const css = getComputedStyle(document.documentElement), cssVar = (v, def) => css.getPropertyValue(v).trim() || def;
    const sys = 'system-ui, Segoe UI, sans-serif', HF = cssVar('--display', sys), TF = cssVar('--font', sys);

    if (mode === 'board' && crtOn()) return { bg: '#121614', row: 'rgba(21,26,23,.92)', text: '#EDEDE6', light: false, r: 3, label: 48, capW: '700', tone: true, HF, TF, LF: cssVar('--crt-tall', HF) };
    const light = mode === 'light' || (mode === 'board' && document.documentElement.dataset.theme === 'light');
    return Object.assign(light ? { bg: '#EEEFF1', row: '#FBFBFC', text: '#17191D' } : { bg: '#121319', row: '#1b1c25', text: '#ffffff' },
      { light, r: 10, label: 40, capW: '600', tone: false, HF, TF, LF: HF });
  }

  function roundRect(g, x, y, w, hh, r) {
    r = Math.min(r, w / 2, hh / 2);
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + hh, r); g.arcTo(x + w, y + hh, x, y + hh, r);
    g.arcTo(x, y + hh, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function wrapText(g, text, x, y, maxW, lh, maxLines) {
    const words = text.split(/\s+/);
    let line = '', n = 0;
    for (let i = 0; i < words.length; i++) {
      const test = line ? line + ' ' + words[i] : words[i];
      if (g.measureText(test).width > maxW && line) {
        g.fillText(line, x, y + n * lh); n++; line = words[i];
        if (n >= maxLines - 1) { const rest = words.slice(i).join(' '); let r = rest; while (g.measureText(r + '…').width > maxW && r.length) r = r.slice(0, -1); g.fillText(r + (r === rest ? '' : '…'), x, y + n * lh); return; }
      } else line = test;
    }
    if (line) g.fillText(line, x, y + n * lh);
  }

  function labelText(g, text, x, y, w, hh, font, max) {
    const words = String(text).split(/\s+/).filter(Boolean);
    let lines = [], fs = max;
    for (; fs >= 12; fs -= 2) {
      g.font = `700 ${fs}px ${font}`;
      lines = [];
      for (const word of words) {
        const last = lines[lines.length - 1];
        if (last && g.measureText(last + ' ' + word).width <= w) lines[lines.length - 1] = last + ' ' + word; else lines.push(word);
      }
      if (lines.length * fs * 1.08 <= hh && lines.every(l => g.measureText(l).width <= w)) break;
    }
    fs = Math.max(fs, 12);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach((l, i) => g.fillText(l, x + w / 2, y + hh / 2 + (i - (lines.length - 1) / 2) * fs * 1.08, w));
    g.textAlign = 'left'; g.textBaseline = 'top';
  }

  function paintLabel(g, x, y, w, hh, t, ink, b, P) {
    const off = b.tierNames === false;
    let style = b.labelStyle || 'solid';
    if (off && (style === 'line' || style === 'soft')) style = 'solid';
    const g2 = HEX.test(t.grad || '') ? t.grad : style === 'gradient' && !P.tone ? (HEX.test(b.gradColor || '') ? b.gradColor : U.mix(t.color, '#000000', 0.62)) : null;
    const fill = (c, r = P.r) => { g.fillStyle = c; roundRect(g, x, y, w, hh, r); g.fill(); };
    if (g2) {
      const lg = g.createLinearGradient(x, y, x + w, y + hh);
      lg.addColorStop(0, t.color); lg.addColorStop(1, g2);
      fill(lg);
      return ink;
    }

    if (P.tone && !off) { fill(U.mix(t.color, P.bg, 0.2)); return U.mix(t.color, '#ffffff', 0.7); }
    const ring = c => { g.strokeStyle = c; g.lineWidth = 3; roundRect(g, x + 1.5, y + 1.5, w - 3, hh - 3, P.r); g.stroke(); };
    switch (style) {
      case 'soft': fill(U.mix(t.color, P.light ? '#FBFBFC' : '#1b1c25', P.light ? 0.24 : 0.16)); return U.legible(t.color, P.light);
      case 'line': fill(P.light ? '#EEEFF1' : '#24252f'); g.save(); roundRect(g, x, y, w, hh, P.r); g.clip(); g.fillStyle = t.color; g.fillRect(x, y, 5, hh); g.restore(); return P.text;
      case 'outline': ring(U.legible(t.color, P.light)); return U.legible(t.color, P.light);
      case 'neon': fill(U.mix(t.color, '#0b0b10', 0.12)); g.save(); g.shadowColor = t.color; g.shadowBlur = 16; ring(t.color); g.restore(); return U.mix(t.color, '#ffffff', 0.55);
      case 'pill': fill(t.color, 999); return ink;
      case 'tag': {
        const n = Math.min(20, w * 0.45);
        g.fillStyle = t.color; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w - n, y); g.lineTo(x + w, y + hh / 2); g.lineTo(x + w - n, y + hh); g.lineTo(x, y + hh); g.closePath(); g.fill();
        return ink;
      }
      default:
        fill(t.color); g.strokeStyle = P.light ? 'rgba(0,0,0,.14)' : 'rgba(255,255,255,.14)'; g.lineWidth = 1; roundRect(g, x + 0.5, y + 0.5, w - 1, hh - 1, P.r); g.stroke(); return ink;
    }
  }

  function paintBg(g, bg, im, H, P) {
    if (HEX.test(bg.color || '')) { g.fillStyle = bg.color; g.fillRect(0, 0, W, H); }
    if (im) {
      const { posX, posY, zoom, blur, dim } = bg, px = W * posX / 100, py = H * posY / 100, z = zoom * (blur ? 1.06 : 1);
      g.save();
      if (blur && 'filter' in g) g.filter = `blur(${blur}px)`;
      g.translate(px, py); g.scale(z, z); g.translate(-px, -py);
      Img.drawCover(g, im, 0, 0, W, H, posY / 100, posX / 100);
      g.restore();
      g.fillStyle = rgba(HEX.test(bg.color || '') ? bg.color : P.bg, dim); g.fillRect(0, 0, W, H);
      return;
    }
    const grad = (lg, stops) => { stops.forEach(([at, c]) => lg.addColorStop(at, c)); g.fillStyle = lg; g.fillRect(0, 0, W, H); };
    if (bg.wash) grad(g.createLinearGradient(0, 0, 0, 760), [[0, `rgba(${bg.wash},.30)`], [420 / 760, `rgba(${bg.wash},.10)`], [1, `rgba(${bg.wash},0)`]]);
    const c = bg.custom;
    if (c && c.kind === 'radial') {
      g.save(); g.translate(W / 2, 0); g.scale(W * 1.3, H);
      const rg = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      [[0, rgba(c.c1, c.strength)], [0.7, rgba(c.c2, c.strength * 0.5)], [1, rgba(c.c2, 0)]].forEach(([at, col]) => rg.addColorStop(at, col));
      g.fillStyle = rg; g.fillRect(-1, 0, 2, 1); g.restore();
    } else if (c) {
      const a = c.angle * Math.PI / 180, len = (Math.abs(W * Math.sin(a)) + Math.abs(H * Math.cos(a))) / 2, dx = Math.sin(a) * len, dy = -Math.cos(a) * len;
      grad(g.createLinearGradient(W / 2 - dx, H / 2 - dy, W / 2 + dx, H / 2 + dy), [[0, rgba(c.c1, c.strength)], [1, rgba(c.c2, c.strength)]]);
    }
    if (bg.grid) { g.fillStyle = 'rgba(127,127,127,.12)'; for (let x = 0; x < W; x += 32) g.fillRect(x, 0, 1, H); for (let y = 0; y < H; y += 32) g.fillRect(0, y, W, 1); }
  }

  async function loadAll(srcs, cache) {
    const need = [...new Set(srcs.filter(Boolean))].filter(s => !cache.has(s));
    await U.mapLimit(need, 16, async s => { cache.set(s, await Img.load(s, { cors: true, timeout: 10000 }).catch(() => null)); });
  }

  async function draw(b, o, env, cache = new Map(), needed = () => true) {
    const mode = bgMode(o), P = palette(mode);
    const hides = k => !!(b.hide && b.hide[k]);

    const fonts = Promise.all(['700 40px ' + P.HF, '700 40px ' + P.LF, '400 24px ' + P.TF, '600 14px ' + P.TF].map(f => document.fonts.load(f)))
      .then(() => document.fonts.ready).catch(() => {  });

    const shape = b.cardShape, cw = shape === 'wide' ? 192 : 120, ch = shape === 'portrait' ? 168 : 120, cr = shape === 'circle' ? 60 : shape === 'rounded' ? 22 : 8;
    const gap = Math.round(Store.lookNum(b, 'cardGap') * 0.75), tgap = Math.round(Store.lookNum(b, 'tierGap') * 0.4);
    const lw = b.tierNames === false ? Math.round(Store.lookNum(b, 'stripWidth') * 1.25) : Math.max(110, Math.round(Store.lookNum(b, 'labelWidth') * 1.2));
    const srcOf = it => (hides('image') ? '' : Img.urlSync(it.image) || U.safeUrl(it.imageUrl) || '');
    const fit = w => Math.max(1, Math.floor((w - gap) / (cw + gap)));
    const perRow = fit(W - PAD * 2 - lw), poolRow = fit(W - PAD * 2);
    const rowsH = (n, per) => Math.max(1, Math.ceil(n / per)) * (ch + gap) + gap;
    const pool = o.pool ? b.pool.filter(id => b.items[id]) : [];
    const headH = !o.head ? 0 : b.subtitle ? 120 : 96;
    const lists = b.tiers.map(t => t.items.filter(id => b.items[id]));
    const poolH = pool.length ? 52 + rowsH(pool.length, poolRow) : 0;
    const H = PAD + headH + lists.reduce((a, l) => a + rowsH(l.length, perRow) + tgap, 0) + poolH + PAD + (o.date ? 24 : 0);
    const k = Math.min(o.size, MAX_SIDE / H, MAX_SIDE / W, Math.sqrt(MAX_AREA / (W * H)));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(W * k)); c.height = Math.max(1, Math.round(H * k));
    const g = c.getContext('2d');
    g.scale(k, k);
    g.imageSmoothingQuality = 'high';
    g.textBaseline = 'top';

    const bg = mode === 'board' ? env.bg(b) : null, coverUrl = o.head ? Img.urlSync(b.cover) : null;
    await Promise.all([fonts, loadAll([coverUrl, bg && bg.url, ...lists.flat().concat(pool).map(id => srcOf(b.items[id]))], cache)]);
    const pic = src => (src ? cache.get(src) || null : null);

    g.fillStyle = P.bg; g.fillRect(0, 0, W, H);
    if (P.tone) {
      g.fillStyle = 'rgba(255,255,255,.035)'; for (let x = 0; x < W; x += 5) g.fillRect(x, 0, 1, H);
      g.fillStyle = 'rgba(0,0,0,.16)'; for (let x = 1; x < W; x += 5) g.fillRect(x, 0, 2, H);
    }
    if (bg) paintBg(g, bg, pic(bg.url), H, P);
    const cover = pic(coverUrl);
    if (cover) {
      const hh = PAD + headH, num = k => Store.picNum(b, k);
      Img.drawCover(g, cover, 0, 0, W, hh, num('coverPos') / 100, num('coverPosX') / 100);
      g.fillStyle = `rgba(0,0,0,${num('coverDim')})`; g.fillRect(0, 0, W, hh);
      const gr = g.createLinearGradient(0, 0, 0, hh);
      gr.addColorStop(0, rgba(P.bg, 0.2)); gr.addColorStop(1, rgba(P.bg, 0.92));
      g.fillStyle = gr; g.fillRect(0, 0, W, hh);
    }
    if (o.head) {
      g.fillStyle = P.text; g.font = '700 44px ' + P.LF;
      g.fillText(b.title, PAD, PAD + 8, W - PAD * 2);
      if (b.subtitle) { g.fillStyle = rgba(P.text, 0.7); g.font = '400 24px ' + P.TF; g.fillText(b.subtitle, PAD, PAD + 66, W - PAD * 2); }
    }

    let n = 0;
    const card = (it, x, y, place) => {
      const im = pic(srcOf(it));
      g.save(); roundRect(g, x, y, cw, ch, cr); g.clip();
      if (im) Img.drawCover(g, im, x, y, cw, ch);
      else { g.fillStyle = `hsl(${U.hashHue(it.title || it.id)} 45% ${P.light ? 84 : 32}%)`; g.fillRect(x, y, cw, ch); }
      const cap = !im || (o.captions && b.captions !== 'none');
      const date = cap && !hides('date') ? Store.dateText(it) : '';
      const title = cap ? it.title || (im ? '' : I18n.tr('Untitled')) : '';
      if (title || date) {
        const top = im && date && title ? 14 : 0;
        if (im && P.tone) { g.fillStyle = 'rgba(12,14,13,.92)'; g.fillRect(x, y + ch - 46 - top, cw, 46 + top); }
        else if (im) { const y0 = y + ch * 0.5 - top, gr = g.createLinearGradient(0, y0, 0, y + ch); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.88)'); g.fillStyle = gr; g.fillRect(x, y0, cw, y + ch - y0); }
        const mid = shape === 'circle', tx = mid ? x + cw / 2 : x + 6, tw = mid ? cw * 0.66 : cw - 12;
        let ty = im ? y + ch - (mid ? 44 : 38) - top : y + (mid ? 38 : 8);
        g.fillStyle = im ? '#ffffff' : P.text;
        g.textAlign = mid ? 'center' : 'left';
        if (date && !mid) { g.font = '600 12px ' + P.TF; g.globalAlpha = 0.8; g.fillText(date, tx, title || !im ? ty : ty + 18, tw); g.globalAlpha = 1; ty += 14; }
        g.font = P.capW + ' 14px ' + P.TF;
        if (title) wrapText(g, title, tx, ty, tw, 17, im ? 2 : mid ? 3 : ch > 120 ? 9 : 6);
        g.textAlign = 'left';
      }
      if (place) {

        g.font = '700 14px ' + P.TF;
        const s = String(place), w = Math.max(24, g.measureText(s).width + 12);
        const [dx, dy, r] = shape === 'circle' ? [(cw - w) / 2, 7, 6] : shape === 'rounded' ? [9, 8, 6] : [0, 0, 5];
        g.fillStyle = 'rgba(17,17,19,.84)'; roundRect(g, x + dx, y + dy, w, 21, r); g.fill();
        g.fillStyle = '#F4F4F5'; g.textAlign = 'center'; g.fillText(s, x + dx + w / 2, y + dy + 3); g.textAlign = 'left';
      }
      g.restore();
    };

    let t0 = performance.now();
    async function grid(ids, x, y, per, places) {
      for (let i = 0; i < ids.length; i++) {
        card(b.items[ids[i]], x + gap + (i % per) * (cw + gap), y + gap + Math.floor(i / per) * (ch + gap), places ? ++n : 0);
        if (performance.now() - t0 < 12) continue;
        await new Promise(r => setTimeout(r));
        if (!needed()) throw new Error('stale');
        t0 = performance.now();
      }
    }

    let y = PAD + headH;
    const inks = U.inkFor(b.tiers.map(t => t.color));
    for (const [ti, t] of b.tiers.entries()) {
      const rh = rowsH(lists[ti].length, perRow);
      g.fillStyle = P.row; roundRect(g, PAD, y, W - PAD * 2, rh, P.r); g.fill();
      const fg = paintLabel(g, PAD, y, lw, rh, t, inks[ti], b, P);
      if (b.tierNames !== false) { g.fillStyle = HEX.test(t.textColor || '') ? t.textColor : fg; labelText(g, t.label, PAD + 8, y + 4, lw - 16 - (b.labelStyle === 'tag' ? 14 : 0), rh - 8, P.LF, P.label); }
      await grid(lists[ti], PAD + lw, y, perRow, b.numbers === true);
      y += rh + tgap;
    }
    if (pool.length) {
      g.fillStyle = rgba(P.text, 0.75); g.font = '600 24px ' + P.HF;
      g.fillText(I18n.tr('Unsorted|section'), PAD, y + 14);
      await grid(pool, PAD - gap, y + 52 - gap, poolRow, false);
    }
    if (o.date) {
      g.fillStyle = rgba(P.text, 0.4); g.font = '400 14px ' + P.TF; g.textAlign = 'right';
      g.fillText(new Date().toLocaleDateString(I18n.locale()), W - PAD, H - PAD - 4);
    }
    return c;
  }

  const failed = e => { console.error(e); UI.toast('Could not process the image', { type: 'error' }); };

  function open(b, env) {
    const o = saved(), cache = new Map();
    let blob = null, url = '', job = 0;
    const img = h('img', { alt: '' }), size = h('span', { class: 'muted small png-size' });
    const view = h('div', { class: 'png-view busy' }, img);
    const copyBtn = typeof ClipboardItem === 'function' && navigator.clipboard && navigator.clipboard.write
      ? h('button', { class: 'btn', disabled: true, onClick: async () => {
        try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); UI.toast('Picture copied: paste it into a chat with Ctrl+V'); }
        catch (e) { console.warn(e); UI.toast('Could not copy the picture. Download it as a file', { type: 'error' }); }
      } }, ic(G.copy), ' Copy') : null;
    const saveBtn = h('button', { class: 'btn primary', disabled: true, onClick: () => U.download(U.fileName(b.title) + '.png', blob) }, ic(G.download), ' Download');
    const busy = on => { view.classList.toggle('busy', on); [copyBtn, saveBtn].forEach(x => { if (x) x.disabled = on || !blob; }); };

    async function paint() {
      const my = ++job;
      busy(true);
      try {

        const needed = () => my === job;
        const c = await env.fonts(b, () => draw(b, o, env, cache, needed), needed);
        if (!c || !needed()) return;
        const out = await U.canvasBlob(c, 'image/png');
        if (!needed()) return;
        if (!out) throw new Error('canvas');
        blob = out;
        if (url) URL.revokeObjectURL(url);
        img.src = url = URL.createObjectURL(out);
        size.textContent = c.width + ' × ' + c.height + ' · ' + U.fmtBytes(out.size);
      } catch (e) { if (my === job) failed(e); }
      if (my === job) busy(false);
    }
    const set = (k, v) => { o[k] = v; keep(o); paint(); };
    const check = (k, label) => UI.check(label, !!o[k], on => set(k, on));
    const m = UI.modal({
      title: 'Board picture', cls: 'png-modal', wide: true,
      onClose: () => { job++; if (url) setTimeout(() => URL.revokeObjectURL(url), 1000); },
      body: [view,
        h('div', { class: 'png-opts' },
          h('div', { class: 'png-opt' }, h('div', { class: 'field-label' }, 'Background'), UI.seg([['dark', 'Dark|background'], ['light', 'Light|background'], ['board', 'As on the board']], bgMode(o), v => set('bg', v))),
          h('div', { class: 'png-opt' }, h('div', { class: 'field-label' }, 'Size'), UI.seg([[1, 'Normal|size'], [2, 'Large']], o.size, v => set('size', v)))),
        h('div', { class: 'png-checks' }, check('head', 'Title and cover'), check('captions', 'Card captions'), check('pool', 'Unsorted|section'), check('date', 'Date at the bottom'))],
      footer: [size, h('div', { class: 'spacer' }), copyBtn, saveBtn],
    });
    if (!m.closed) paint();
  }

  return { open, draw };
})();

