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
      if (pop && pop.owner === box) closePopover();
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
    m.body.addEventListener('scroll', () => box.classList.toggle('scrolled', m.body.scrollTop > 4), { passive: true });
    box.appendChild(m.body);
    if (footer) { m.foot = h('div', { class: 'modal-foot' }, footer); box.appendChild(m.foot); }
    overlay.appendChild(box);
    if (same) { if (onClose) queueMicrotask(onClose); return m; }
    let downOnOverlay = false;
    overlay.addEventListener('mousedown', e => { downOnOverlay = e.target === overlay && Date.now() - layerAt > 60; });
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

  function placeAt(el, anchor, { align = 'left', beside = false } = {}) {
    const r = anchor.getBoundingClientRect(), w = el.offsetWidth, ht = el.offsetHeight;
    let x = align === 'right' ? r.right - w : r.left, y = r.bottom + 6;
    if (beside) { x = U.isRtl() ? r.left - w - 8 : r.right + 8; y = r.top; }
    else if (y + ht > innerHeight - 8) y = r.top - ht - 6;
    el.style.left = U.clamp(x, 8, innerWidth - w - 8) + 'px';
    el.style.top = U.clamp(y, 8, innerHeight - ht - 8) + 'px';
  }

  function fade(el) {
    if (U.motion() === 'off') { el.remove(); return; }
    el.classList.add('closing'); el.style.pointerEvents = 'none'; setTimeout(() => el.remove(), 120);
  }
  let layerAt = 0;

  let menuAnchor = null, closedAnchor = null, closedAt = 0;

  let press = 0, byTouch = false, menuPress = 0;
  document.addEventListener('pointerdown', e => { press++; byTouch = e.pointerType !== 'mouse'; }, true);
  const isEcho = (e, at) => byTouch && at === press && e.detail > 0;
  const echo = e => isEcho(e, menuPress);
  function menu(anchor, items, place) {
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
    el.addEventListener('click', e => { if (echo(e)) { e.preventDefault(); e.stopPropagation(); } }, true);
    document.body.appendChild(el);
    placeAt(el, anchor, place);
    openMenu = el;
    menuAnchor = anchor;
    menuPress = press;
    setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
    return el;
  }
  function outside(e) {
    if (!openMenu || echo(e) || openMenu.contains(e.target) || (pop && pop.el.contains(e.target))) return;

    if (e.button === 0 && menuAnchor && menuAnchor.contains && menuAnchor.contains(e.target)) { closedAnchor = menuAnchor; closedAt = Date.now(); }
    layerAt = Date.now();
    closeMenu();
  }
  function closeMenu() {
    document.removeEventListener('mousedown', outside, true);
    if (!openMenu) return;
    const el = openMenu, from = menuAnchor, now = document.activeElement;
    openMenu = null; menuAnchor = null;
    if (el.contains(now) && now.matches(':focus-visible') && from.matches && from.matches('button')) from.focus({ preventScroll: true });
    if (pop && pop.owner === el) closePopover();
    fade(el);
  }

  let pop = null, shutAnchor = null;
  function popover(anchor, content, { onClose } = {}) {
    closePopover();
    const el = h('div', { class: 'menu popover' }, content), p = pop = { el, anchor, onClose, owner: anchor.closest('.menu, .modal') };
    document.body.appendChild(el);
    placeAt(el, anchor, { align: U.isRtl() ? 'right' : 'left' });
    setTimeout(() => { if (pop === p) document.addEventListener('mousedown', outsidePop, true); }, 0);
  }
  function outsidePop(e) {
    if (!pop || pop.el.contains(e.target)) return;
    layerAt = Date.now();
    shutAnchor = pop.anchor.contains(e.target) ? pop.anchor : null;
    closePopover();
  }
  function closePopover(how) {
    document.removeEventListener('mousedown', outsidePop, true);
    if (!pop) return;
    const p = pop;
    pop = null;
    if (p.el.contains(document.activeElement) && p.anchor.isConnected) p.anchor.focus({ preventScroll: true });
    fade(p.el);
    if (p.onClose) p.onClose(how);
  }

  const justShut = anchor => { const yes = shutAnchor === anchor && Date.now() - layerAt < 500; shutAnchor = null; return yes; };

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
  const color = (label, value, fn) => h('label', { class: 'range' }, h('span', null, label), Color.dot(value, fn));
  const check = (label, on, onChange) => h('label', { class: 'show-row' }, h('input', { type: 'checkbox', checked: on, onChange: e => onChange(e.target.checked) }), h('span', null, label));

  const tierPill = (b, t, cls = '') => h('span', b.tierNames === false
    ? { class: 'pill-dot ' + cls, style: { '--c': t.color }, ownTitle: t.label }
    : { class: 'pill-badge ' + cls, style: { '--c': t.color }, own: t.label });

  function placeBadge(b, id) {
    const loc = Store.locate(b, id);
    if (loc && loc.tier && Store.isBlind(b)) return h('span', { class: 'pill-badge muted-b' }, 'sorted');
    return loc && loc.tier ? tierPill(b, loc.tier) : h('span', { class: 'pill-badge muted-b' }, 'unsorted');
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

  const CONTROLS = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]';
  const reachable = x => x.tabIndex >= 0 && (x.type !== 'radio' || x.checked) && (x.checkVisibility ? x.checkVisibility({ checkVisibilityCSS: true, visibilityProperty: true }) : x.getClientRects().length > 0);
  function moveFocus(e) {
    const t = top(), box = pop ? pop.el : openMenu || (t && t.box), arrow = e.key === 'ArrowUp' || e.key === 'ArrowDown';
    if (!box || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
    if (arrow && (box !== openMenu || (e.target.matches && e.target.matches('input, select, textarea')))) return;
    const list = [...box.querySelectorAll(arrow ? '.menu-item:not(:disabled)' : CONTROLS)].filter(reachable), n = list.length;
    const back = arrow ? e.key === 'ArrowUp' : e.shiftKey, now = document.activeElement, i = list.indexOf(now), edge = back ? 0 : n - 1;
    if (!arrow && n && box.contains(now) && i !== edge) return;
    e.preventDefault();
    if (n) list[arrow && i >= 0 && i !== edge ? i + (back ? -1 : 1) : n - 1 - edge].focus();
  }
  document.addEventListener('keydown', e => {
    if (e.key === 'Tab' || e.key === 'ArrowUp' || e.key === 'ArrowDown') { moveFocus(e); return; }
    if (e.key !== 'Escape') return;

    if (pop || openMenu) { if (pop) closePopover('cancel'); else closeMenu(); e.preventDefault(); e.stopImmediatePropagation(); return; }
    const t = top();
    if (t) { e.preventDefault(); e.stopImmediatePropagation(); t.close(); }
  });

  return { pressId: () => press, isEcho, modal, top, closeAll, confirm, choose, prompt, menu, closeMenu, popover, closePopover, justShut, toast, undo, progress, gesture, seg, toggle, range, select, color, check, tierPill, placeBadge, cardTile, showTip, hideTip, isMenuOpen: () => !!(openMenu || pop) };
})();

