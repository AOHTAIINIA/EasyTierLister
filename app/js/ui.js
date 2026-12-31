'use strict';

const UI = (() => {
  const { h, ic, G } = U;
  const stack = [];
  let openMenu = null;

  function modal({ title, body, footer, wide, cls, onClose, dup }) {

    const same = !dup && typeof title === 'string' && stack.some(x => !x.closed && x.title === title);
    const small = /\bsmall\b/.test(cls || '');
    const parent = small ? null : [...stack].reverse().find(x => !x.small && !x.closed) || null;

    const overlay = h('div', { class: 'overlay ' + (small ? 'ov-small' : 'ov-full') + (parent ? ' nested' : '') });
    const box = h('div', { class: 'modal' + (wide ? ' wide' : '') + (cls ? ' ' + cls : ''), role: 'dialog', 'aria-modal': 'true' });
    const m = { overlay, box, small, title, onPasteImage: null, onKey: null, closed: same };
    m.close = () => {
      if (m.closed) return;
      m.closed = true;
      const i = stack.indexOf(m);
      if (i >= 0) stack.splice(i, 1);
      if (parent && !parent.closed && !closingAll) parent.overlay.classList.remove('covered');
      if (onClose) onClose();

      const motion = U.motion();
      if (motion === 'off') { overlay.remove(); return; }
      overlay.classList.add('closing');
      overlay.style.pointerEvents = 'none';
      setTimeout(() => overlay.remove(), motion === 'reduced' ? 90 : 170);
    };
    if (title != null) {
      box.appendChild(h('div', { class: 'modal-head' + (parent ? ' has-back' : '') },
        parent ? h('button', { class: 'icon-btn modal-back', title: 'Back (Esc)', onClick: m.close }, ic(G.back)) : null,
        h('h2', null, title),
        parent ? h('button', { class: 'icon-btn', title: 'Close all windows', onClick: closeAll }, '✕')
          : h('button', { class: 'icon-btn', title: 'Close (Esc)', onClick: m.close }, '✕')));
    }
    m.body = h('div', { class: 'modal-body' }, body);
    box.appendChild(m.body);
    if (footer) { m.foot = h('div', { class: 'modal-foot' }, footer); box.appendChild(m.foot); }
    overlay.appendChild(box);
    if (same) { if (onClose) queueMicrotask(onClose); return m; }
    let downOnOverlay = false;
    overlay.addEventListener('mousedown', e => { downOnOverlay = e.target === overlay; });
    overlay.addEventListener('click', e => { if (e.target === overlay && downOnOverlay) m.close(); });
    document.getElementById('modal-root').appendChild(overlay);
    if (parent) parent.overlay.classList.add('covered');
    stack.push(m);
    hideTip();
    return m;
  }

  const top = () => stack[stack.length - 1] || null;
  let closingAll = false;
  const closeAll = () => { closingAll = true; try { while (stack.length) stack[stack.length - 1].close(); } finally { closingAll = false; } };

  function confirm(text, { ok = 'OK', cancel = 'Cancel', danger = false, title = 'Confirmation' } = {}) {
    return new Promise(res => {
      let done = false;
      const fin = v => { if (done) return; done = true; m.close(); res(v); };
      const okBtn = h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), onClick: () => fin(true) }, ok);
      const m = modal({ dup: true,
        title, cls: danger ? 'small danger-modal' : 'small',
        body: h('p', { class: 'confirm-text' }, text),
        footer: [cancel === null ? null : h('button', { class: 'btn', onClick: () => fin(false) }, cancel), okBtn],
        onClose: () => { if (!done) { done = true; res(false); } },
      });
      setTimeout(() => okBtn.focus(), 0);
    });
  }

  function choose(text, options, { title = 'Choose an action', check = null } = {}) {
    return new Promise(res => {
      let done = false;
      const box = check ? h('input', { type: 'checkbox', checked: !!check.checked }) : null;
      const fin = v => { if (done) return; done = true; m.close(); res(check ? { value: v, checked: box.checked } : v); };
      const m = modal({ dup: true,
        title, cls: 'small',
        body: [h('p', { class: 'confirm-text' }, text),
          h('div', { class: 'choice-list' }, options.map(o => h('button', { class: 'choice ' + (o.cls || ''), onClick: () => fin(o.value) },
            h('b', null, o.label), o.hint ? h('span', null, o.hint) : null))),
          check ? h('label', { class: 'radio choose-check' }, box, h('span', null, check.label)) : null],
        onClose: () => { if (!done) { done = true; res(null); } },
      });
    });
  }

  function prompt(text, value = '', { title = 'Input', ok = 'OK', placeholder = '', extra = null } = {}) {
    return new Promise(res => {
      let done = false;
      const inp = h('input', { class: 'input', value, placeholder });
      const fin = v => { if (done) return; done = true; m.close(); res(v); };
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); fin(inp.value); } });
      const m = modal({ dup: true,
        title, cls: 'small',
        body: [text ? h('p', { class: 'confirm-text' }, text) : null, extra ? h('div', { class: 'prompt-extra' }, extra) : null, inp],
        footer: [h('button', { class: 'btn', onClick: () => fin(null) }, 'Cancel'), h('button', { class: 'btn primary', onClick: () => fin(inp.value) }, ok)],
        onClose: () => { if (!done) { done = true; res(null); } },
      });
      setTimeout(() => { inp.focus(); inp.select(); }, 0);
    });
  }

  let menuAnchor = null, closedAnchor = null, closedAt = 0;
  function menu(anchor, items, { align = 'left' } = {}) {
    if (openMenu && menuAnchor === anchor) { closeMenu(); return null; }
    if (anchor === closedAnchor && Date.now() - closedAt < 500) { closedAnchor = null; return null; }
    closeMenu();

    const touch = matchMedia('(hover: none)').matches;
    const el = h('div', { class: 'menu', role: 'menu' },
      touch ? h('div', { class: 'menu-close-row' }, h('button', { class: 'icon-btn sm menu-close', title: 'Close', 'aria-label': 'Close', onClick: e => { e.stopPropagation(); closeMenu(); } }, ic(G.close))) : null,
      items.filter(Boolean).map(it => {
      if (it === 'sep') return h('div', { class: 'menu-sep' });
      if (it.el) return h('div', { class: 'menu-custom' }, it.el);
      if (it.header) return h('div', { class: 'menu-header' }, it.header);
      return h('button', {
        class: 'menu-item' + (it.danger ? ' danger' : ''), disabled: !!it.disabled,
        onClick: e => { e.stopPropagation(); closeMenu(); it.onClick && it.onClick(); },
      }, h('span', { class: 'mi-icon' }, it.icon || ''), h('span', null, it.label), it.hint ? h('span', { class: 'mi-hint' }, it.hint) : null);
    }));
    document.body.appendChild(el);
    const r = anchor.getBoundingClientRect();
    const mw = el.offsetWidth, mh = el.offsetHeight;
    let x = align === 'right' ? r.right - mw : r.left;
    let y = r.bottom + 6;
    if (y + mh > innerHeight - 8) y = Math.max(8, r.top - mh - 6);
    y = U.clamp(y, 8, innerHeight - 8 - mh);
    x = U.clamp(x, 8, innerWidth - mw - 8);
    el.style.left = x + 'px'; el.style.top = y + 'px';
    openMenu = el;
    menuAnchor = anchor;
    setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
    return el;
  }
  function outside(e) {
    if (!openMenu || openMenu.contains(e.target)) return;

    if (e.button === 0 && menuAnchor && menuAnchor.contains && menuAnchor.contains(e.target)) { closedAnchor = menuAnchor; closedAt = Date.now(); }
    closeMenu();
  }
  function closeMenu() {
    if (openMenu) {
      const el = openMenu;
      openMenu = null; menuAnchor = null;
      if (U.motion() === 'off') el.remove();
      else { el.classList.add('closing'); el.style.pointerEvents = 'none'; setTimeout(() => el.remove(), 120); }
    }
    document.removeEventListener('mousedown', outside, true);
  }

  function undo() {
    const at = Store.step();
    return { label: 'Undo', live: () => Store.step() === at, fn: () => Store.undo() };
  }

  function toast(msg, { action, timeout = 3500, type = '' } = {}) {
    const root = document.getElementById('toast-root');

    const key = type + '|' + (typeof msg === 'string' ? I18n.tr(msg) : (msg && msg.textContent) || '');
    const same = !action && [...root.children].find(x => x.__key === key && !x.__gone);
    let off = null;
    const gone = el => { if (off) off(); el.__gone = true; clearTimeout(el.__timer); el.classList.remove('show'); setTimeout(() => el.remove(), 300); };
    const hide = el => { clearTimeout(el.__timer); el.__timer = setTimeout(() => gone(el), action ? Math.max(timeout, 6000) : timeout); };
    if (same) { hide(same); return; }
    const el = h('div', { class: 'toast ' + type }, h('span', null, msg),
      action ? h('button', { class: 'toast-act', onClick: () => { if (off) off(); if (!action.live || action.live()) action.fn(); el.remove(); } }, action.label) : null);
    if (!action) el.__key = key;
    if (action && action.live) off = Store.on(() => { if (!action.live()) gone(el); });
    root.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    hide(el);
  }

  function progress(msg) {
    const root = document.getElementById('toast-root');
    const text = h('span', null, msg);
    const el = h('div', { class: 'toast progress' }, h('span', { class: 'spin' }), text);
    root.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    return {
      set: m => { text.textContent = I18n.tr(m); },
      done: () => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); },
    };
  }

  function gesture(msg, label, fn) { toast(msg, { timeout: 15000, action: { label, fn } }); }

  function seg(options, value, onPick) {
    const idx = Math.max(0, options.findIndex(o => o[0] === value));
    const el = h('div', { class: 'segment slide', style: { '--seg-n': options.length, '--seg-i': idx } },
      options.map(([v, label], i) => h('button', { type: 'button', class: i === idx ? 'on' : '', onClick: () => {
        el.style.setProperty('--seg-i', i);
        el.querySelectorAll('button').forEach((x, j) => x.classList.toggle('on', j === i));
        onPick(v);
      } }, label)));
    return el;
  }
  function toggle(on, onChange) {
    const sw = h('button', { type: 'button', class: 'switch' + (on ? ' on' : ''), role: 'switch', 'aria-checked': on ? 'true' : 'false', onClick: () => {
      const v = !sw.classList.contains('on');
      sw.classList.toggle('on', v);
      sw.setAttribute('aria-checked', v ? 'true' : 'false');
      onChange(v);
    } }, h('i'));
    return sw;
  }

  function range(label, min, max, step, val, fn, fmt = v => v, def = null) {
    const out = h('span', { class: 'rv' }, String(fmt(val)));
    const inp = h('input', { type: 'range', min, max, step, value: String(val), title: def == null ? null : 'Double-click to reset', onInput: () => put(+inp.value) });
    const put = v => { out.textContent = fmt(v); fn(v); };
    if (def != null) inp.addEventListener('dblclick', () => { inp.value = String(def); put(def); });
    return h('label', { class: 'range' }, h('span', null, label), inp, out);
  }

  const select = (label, options, value, fn) => h('label', { class: 'range' }, h('span', null, label),
    h('select', { class: 'input select', value, onChange: e => fn(e.target.value) }, options.map(([v, l]) => h('option', { value: v }, l))));
  const color = (label, value, fn) => h('label', { class: 'range' }, h('span', null, label), h('input', { type: 'color', value, onInput: e => fn(e.target.value) }));
  const check = (label, on, onChange) => h('label', { class: 'show-row' }, h('input', { type: 'checkbox', checked: on, onChange: e => onChange(e.target.checked) }), h('span', null, label));

  function placeBadge(b, id) {
    const loc = Store.locate(b, id);
    return loc && loc.tier ? h('span', { class: 'pill-badge', style: { '--c': loc.tier.color }, own: loc.tier.label }) : h('span', { class: 'pill-badge muted-b' }, 'unsorted');
  }

  function cardTile(b, id, onClick, { image = true, note = null } = {}) {
    const it = b.items[id], img = image ? Img.forItem(it) : null;
    return h('button', { class: 'gr-card', ownTitle: it.title || '', onClick },
      h('span', { class: 'gr-thumb' + (img ? '' : ' empty'), style: img ? null : { '--hue': U.hashHue(it.title || it.id) } }, img),
      h('span', { class: 'gr-title', own: it.title || I18n.tr('Untitled') }), placeBadge(b, id), note);
  }

  let tipEl = null, tipTimer = null;
  function showTip(anchor, content) {
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => {
      hideTip();
      tipEl = h('div', { class: 'tip' }, content);
      document.body.appendChild(tipEl);
      const r = anchor.getBoundingClientRect();
      const w = tipEl.offsetWidth, ht = tipEl.offsetHeight;
      let x = r.left + r.width / 2 - w / 2, y = r.bottom + 8;
      if (y + ht > innerHeight - 8) y = r.top - ht - 8;
      tipEl.style.left = U.clamp(x, 8, innerWidth - w - 8) + 'px';
      tipEl.style.top = Math.max(8, y) + 'px';
    }, 450);
  }
  function hideTip() { clearTimeout(tipTimer); if (tipEl) { tipEl.remove(); tipEl = null; } }

  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;

    if (openMenu) { closeMenu(); e.preventDefault(); e.stopImmediatePropagation(); return; }
    const t = top();
    if (t) { e.preventDefault(); e.stopImmediatePropagation(); t.close(); }
  });

  return { modal, top, closeAll, confirm, choose, prompt, menu, closeMenu, toast, undo, progress, gesture, seg, toggle, range, select, color, check, placeBadge, cardTile, showTip, hideTip, isMenuOpen: () => !!openMenu };
})();

