'use strict';

const Color = (() => {
  const { h, ic, G } = U;
  const KEEP = 20;

  const valid = c => typeof c === 'string' && U.HEX.test(c);
  const uniq = list => [...new Set(list.filter(valid).map(c => c.toLowerCase()))];
  const memory = () => {
    const m = Store.get().settings.colors || {};
    return { list: uniq(Array.isArray(m.list) ? m.list : []), last: Object.assign({}, m.last) };
  };
  const last = kind => { const c = memory().last[kind]; return valid(c) ? c.toLowerCase() : null; };
  const isPicked = c => valid(c) && memory().list.includes(c.toLowerCase());
  function remember(color, kind) {
    if (!valid(color)) return;
    const m = memory(), c = color.toLowerCase();
    Store.setSetting('colors', { list: uniq([c, ...m.list]).slice(0, KEEP), last: kind ? Object.assign(m.last, { [kind]: c }) : m.last });
  }

  function recent(n = KEEP, skip = []) {
    const b = Store.board(), boards = [b, ...Store.get().boards.filter(x => x !== b)];
    return uniq([...memory().list, ...boards.flatMap(x => x.tiers.flatMap(t => [t.color, t.grad]))]).filter(c => !skip.includes(c)).slice(0, n);
  }

  function toHsv(hex) {
    const [r, g, b] = U.hexToRgb(hex).map(v => v / 255), max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    const hue = !d ? 0 : max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [hue * 60, max ? d / max : 0, max];
  }
  function toHex([hue, s, v]) {
    const part = n => { const k = (n + hue / 60) % 6; return (v - v * s * U.clamp(Math.min(k, 4 - k), 0, 1)) * 255; };
    return U.rgbToHex([part(5), part(3), part(1)]);
  }
  const toHsl = ([hue, s, v]) => { const l = v * (1 - s / 2), m = Math.min(l, 1 - l); return [hue, m ? (v - l) / m : 0, l]; };
  const fromHsl = ([hue, s, l]) => { const v = l + s * Math.min(l, 1 - l); return [hue, v ? 2 * (1 - l / v) : 0, v]; };

  const whole = ([hue, a, b]) => [Math.round(hue) % 360, Math.round(a * 100), Math.round(b * 100)], parts = ([hue, a, b]) => [hue % 360, a / 100, b / 100];
  const TYPES = {
    rgb: { names: ['Red', 'Green', 'Blue'], max: [255, 255, 255], read: (hsv, hex) => U.hexToRgb(hex), make: n => toHsv(U.rgbToHex(n)) },
    hsl: { names: ['Hue', 'Saturation', 'Lightness'], max: [360, 100, 100], read: hsv => whole(toHsl(hsv)), make: n => fromHsl(parts(n)) },
    hsv: { names: ['Hue', 'Saturation', 'Brightness'], max: [360, 100, 100], read: whole, make: parts },
  };

  function parse(text, short = true) {
    const t = String(text).trim(), full = /^#?([\da-f]{6})$/i.exec(t), three = short && /^#?([\da-f])([\da-f])([\da-f])$/i.exec(t);
    const hs = /^hs([lvb])a?\s*\(?\s*([\d.]+)(?:deg|°)?[\s,]+([\d.]+)%?[\s,]+([\d.]+)%?/i.exec(t);
    if (hs) { const n = hs.slice(2).map(Number); return n.every(v => v >= 0) && n[1] <= 100 && n[2] <= 100 ? toHex(TYPES[hs[1].toLowerCase() === 'l' ? 'hsl' : 'hsv'].make(n)) : null; }
    if (full) return '#' + full[1].toLowerCase();
    if (three) return '#' + three.slice(1).map(x => x + x).join('').toLowerCase();
    const n = (/^(?:rgba?\s*\()?\s*(\d{1,3})[\s,;]+(\d{1,3})[\s,;]+(\d{1,3})(?:[\s,;/]+[\d.]+%?)?\s*\)?$/i.exec(t) || []).slice(1).map(Number);
    return n.length && n.every(v => v <= 255) ? U.rgbToHex(n) : null;
  }

  function pick(anchor, { was = '', shown = was, start = null, kind = null, onInput, onDone }) {
    if (UI.justShut(anchor)) return;
    UI.closePopover();
    const from = valid(shown) ? shown.toLowerCase() : '#888888', at = Store.step();
    let hex = from, hsv = toHsv(from), value = was, raf = 0;
    const put = v => { if (v !== value) { value = v; onInput(v); } };

    const flush = () => { cancelAnimationFrame(raf); raf = 0; put(hex); };
    const send = () => { if (!raf) raf = requestAnimationFrame(flush); };

    const knob = h('i'), area = h('div', { class: 'cp-area', tabindex: '0', role: 'slider', 'aria-label': 'Saturation and brightness' }, knob);
    const hue = h('input', { type: 'range', class: 'cp-hue', min: 0, max: 359, step: 1, 'aria-label': 'Hue', onInput: () => move([+hue.value, hsv[1], hsv[2]]) });
    const old = h('button', { type: 'button', class: 'cp-old', title: 'Back to the previous color', style: { background: from }, onClick: () => { show(from); cancelAnimationFrame(raf); raf = 0; put(was); } });
    const code = h('input', { class: 'input cp-code', spellcheck: 'false', autocomplete: 'off', maxlength: '32', title: 'Color code', 'aria-label': 'Color code',
      onFocus: () => code.select(),
      onInput: () => { const c = parse(code.value, false); if (c) { show(c, 'code'); send(); } },
      onChange: () => { const c = parse(code.value); if (c) { show(c); send(); } else show(hex); },
      onKeydown: e => { if (e.key === 'Enter') { e.preventDefault(); const c = parse(code.value); if (c) { show(c); flush(); UI.closePopover(); } else code.select(); } } });
    const dropper = window.EyeDropper ? h('button', { type: 'button', class: 'btn icon cp-drop', title: 'Pick a color from the screen', onClick: async () => {
      try { const c = parse((await new EyeDropper().open()).sRGBHex); if (c) { show(c); send(); } } catch (e) {  }
    } }, ic(G.dropper)) : null;

    let type = Store.get().settings.colorType;
    if (!Object.keys(TYPES).includes(type)) type = 'rgb';
    const nums = [0, 1, 2].map(i => h('input', { class: 'input cp-num', inputmode: 'numeric', spellcheck: 'false', autocomplete: 'off', maxlength: '3',
      onFocus: e => e.target.select(),
      onInput: () => typed(),
      onChange: () => { const n = typed(); if (n) n.forEach((v, k) => { nums[k].value = String(v); }); else fill(); },
      onPaste: e => { const c = parse(e.clipboardData ? e.clipboardData.getData('text') : '', false); if (c) { e.preventDefault(); show(c); send(); } },
      onKeydown: e => {
        const d = { ArrowUp: 1, ArrowDown: -1 }[e.key];
        if (d) { e.preventDefault(); e.target.value = String(U.clamp((parseInt(e.target.value, 10) || 0) + d * (e.shiftKey ? 10 : 1), 0, TYPES[type].max[i])); typed(); }
        if (e.key === 'Enter') { e.preventDefault(); typed(); if (raf) flush(); UI.closePopover(); }
      } }));

    function typed() {
      const n = nums.map((x, i) => Math.min(parseInt(x.value.replace(/\D/g, ''), 10), TYPES[type].max[i]));
      if (n.some(Number.isNaN)) return null;
      if (n.join() !== TYPES[type].read(hsv, hex).join()) {
        const v = TYPES[type].make(n);
        hsv = v[1] && v[2] || type !== 'rgb' ? v : [hsv[0], v[2] ? v[1] : hsv[1], v[2]];
        hex = type === 'rgb' ? U.rgbToHex(n) : toHex(v);
        paint('nums'); send();
      }
      return n;
    }
    const fill = () => TYPES[type].read(hsv, hex).forEach((v, i) => { nums[i].value = String(v); });
    const names = () => nums.forEach((x, i) => { U.setTip(x, TYPES[type].names[i]); x.setAttribute('aria-label', I18n.tr(TYPES[type].names[i])); });
    const kinds = UI.seg([['rgb', 'RGB'], ['hsl', 'HSL'], ['hsv', 'HSV']], type, v => { type = v; Store.setSetting('colorType', v); names(); fill(); });
    names();

    const chips = recent().map(c => h('button', { type: 'button', class: 'sw', dataset: { c }, title: c.toUpperCase(), style: { background: c }, onClick: () => { show(c); send(); } }));

    function show(c, from) {
      const v = toHsv(c);
      hsv = v[1] && v[2] ? v : [hsv[0], v[2] ? v[1] : hsv[1], v[2]];
      hex = c;
      paint(from);
    }
    function move(v) { hsv = v; hex = toHex(v); paint(); send(); }
    function paint(from) {
      box.style.setProperty('--h', hsv[0].toFixed(1));
      box.style.setProperty('--c', hex);
      knob.style.left = hsv[1] * 100 + '%'; knob.style.top = (1 - hsv[2]) * 100 + '%';
      hue.value = String(Math.round(hsv[0]));
      if (from !== 'code') code.value = hex.toUpperCase();
      if (from !== 'nums') fill();
      area.setAttribute('aria-valuetext', hex);
      chips.forEach(x => x.classList.toggle('on', x.dataset.c === hex));
    }
    const point = e => { const r = area.getBoundingClientRect(); move([hsv[0], U.clamp((e.clientX - r.left) / r.width, 0, 1), 1 - U.clamp((e.clientY - r.top) / r.height, 0, 1)]); };
    let held = false;
    area.addEventListener('pointerdown', e => { if (e.button !== 0) return; held = true; try { area.setPointerCapture(e.pointerId); } catch (err) {  } point(e); });
    area.addEventListener('pointermove', e => { if (held) point(e); });
    ['pointerup', 'pointercancel'].forEach(n => area.addEventListener(n, () => { held = false; }));
    area.addEventListener('keydown', e => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (!d) return;
      e.preventDefault();
      const k = e.shiftKey ? 0.1 : 0.01;
      move([hsv[0], U.clamp(hsv[1] + d[0] * k, 0, 1), U.clamp(hsv[2] + d[1] * k, 0, 1)]);
    });

    const box = h('div', { class: 'cp' }, area, hue,
      h('div', { class: 'cp-row' }, h('div', { class: 'cp-pair' }, old, h('i')), code, dropper),
      h('div', { class: 'cp-types' }, kinds, h('div', { class: 'cp-nums' }, nums)),
      chips.length ? h('div', { class: 'cp-recent' }, h('div', { class: 'menu-header' }, 'Recent colors'), h('div', { class: 'swatches' }, chips)) : null,
      h('div', { class: 'cp-foot' },
        h('button', { type: 'button', class: 'btn small ghost', onClick: () => UI.closePopover('cancel') }, 'Cancel'),
        h('button', { type: 'button', class: 'btn small primary', onClick: () => UI.closePopover('ok') }, 'Done')));

    box.addEventListener('keydown', e => {
      if (e.key === 'Escape' || e.key === 'Tab') return;
      e.stopPropagation();
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && e.target !== code && !nums.includes(e.target)) { e.preventDefault(); old.click(); }
      if (e.key === 'Enter' && (e.target === area || e.target === hue)) { e.preventDefault(); UI.closePopover('ok'); }
    });

    Store.hold(true);
    UI.popover(anchor, box, {
      onClose: how => {
        if (how === 'cancel') { cancelAnimationFrame(raf); raf = 0; put(was); } else if (raf) flush();
        Store.hold(false);
        if (value === was) { if (Store.step() === at + 1) Store.forgetLast(at + 1); } else remember(value, kind);
        if (onDone) onDone(how === 'cancel' ? null : value, how);
      },
    });
    show(from);
    if (valid(start) && start.toLowerCase() !== from) { show(start.toLowerCase()); flush(); }
    area.focus({ preventScroll: true });
  }

  function dot(value, onInput, { title = 'Click to pick a color', cls = '', onDone } = {}) {
    let cur = '';
    const el = h('button', { type: 'button', class: 'color-dot' + (cls ? ' ' + cls : ''), title, onClick: e => {
      e.preventDefault();
      pick(el, { was: cur, onInput: c => { el.set(c); onInput(c); }, onDone });
    } });
    el.set = c => { cur = c; el.style.setProperty('--c', c); };
    el.set(value);
    return el;
  }

  return { pick, dot, recent, remember, last, isPicked, parse, toHsv, toHex };
})();

