'use strict';
/* UI-примитивы: модальные окна, подтверждение, выбор, ввод, меню, тосты, всплывающая подсказка. */
const UI = (() => {
  const { h } = U;
  const stack = [];
  let openMenu = null;

  function modal({ title, body, footer, wide, cls, onClose }) {
    // ov-small: маленькое окно по центру; ov-full: на узком телефоне окно на весь экран
    const overlay = h('div', { class: 'overlay ' + (/\bsmall\b/.test(cls || '') ? 'ov-small' : 'ov-full') });
    const box = h('div', { class: 'modal' + (wide ? ' wide' : '') + (cls ? ' ' + cls : ''), role: 'dialog', 'aria-modal': 'true' });
    const m = { overlay, box, onPasteImage: null, onKey: null, closed: false };
    m.close = () => {
      if (m.closed) return;
      m.closed = true;
      const i = stack.indexOf(m);
      if (i >= 0) stack.splice(i, 1);
      if (onClose) onClose();
      // плавное закрытие: сначала анимация, потом удаление из DOM
      const motion = U.motion();
      if (motion === 'off') { overlay.remove(); return; }
      overlay.classList.add('closing');
      overlay.style.pointerEvents = 'none';
      setTimeout(() => overlay.remove(), motion === 'reduced' ? 90 : 170);
    };
    if (title != null) {
      box.appendChild(h('div', { class: 'modal-head' },
        h('h2', null, title),
        h('button', { class: 'icon-btn', title: 'Закрыть (Esc)', onClick: m.close }, '✕')));
    }
    m.body = h('div', { class: 'modal-body' }, body);
    box.appendChild(m.body);
    if (footer) { m.foot = h('div', { class: 'modal-foot' }, footer); box.appendChild(m.foot); }
    overlay.appendChild(box);
    let downOnOverlay = false;
    overlay.addEventListener('mousedown', e => { downOnOverlay = e.target === overlay; });
    overlay.addEventListener('click', e => { if (e.target === overlay && downOnOverlay) m.close(); });
    document.getElementById('modal-root').appendChild(overlay);
    stack.push(m);
    hideTip();
    return m;
  }

  const top = () => stack[stack.length - 1] || null;
  const closeAll = () => { while (stack.length) stack[stack.length - 1].close(); };

  // cancel: null - окно-уведомление с одной кнопкой
  function confirm(text, { ok = 'OK', cancel = 'Отмена', danger = false, title = 'Подтверждение' } = {}) {
    return new Promise(res => {
      let done = false;
      const fin = v => { if (done) return; done = true; m.close(); res(v); };
      const okBtn = h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), onClick: () => fin(true) }, ok);
      const m = modal({
        title, cls: 'small',
        body: h('p', { class: 'confirm-text' }, text),
        footer: [cancel === null ? null : h('button', { class: 'btn', onClick: () => fin(false) }, cancel), okBtn],
        onClose: () => { if (!done) { done = true; res(false); } },
      });
      setTimeout(() => okBtn.focus(), 0);
    });
  }

  // options: [{label, value, cls, hint}]; check: {label, checked} - галочка под вариантами,
  // тогда результат - { value, checked } (или null, если окно закрыли)
  function choose(text, options, { title = 'Выберите действие', check = null } = {}) {
    return new Promise(res => {
      let done = false;
      const box = check ? h('input', { type: 'checkbox', checked: !!check.checked }) : null;
      const fin = v => { if (done) return; done = true; m.close(); res(check ? { value: v, checked: box.checked } : v); };
      const m = modal({
        title, cls: 'small',
        body: [h('p', { class: 'confirm-text' }, text),
          h('div', { class: 'choice-list' }, options.map(o => h('button', { class: 'choice ' + (o.cls || ''), onClick: () => fin(o.value) },
            h('b', null, o.label), o.hint ? h('span', null, o.hint) : null))),
          check ? h('label', { class: 'radio choose-check' }, box, h('span', null, check.label)) : null],
        onClose: () => { if (!done) { done = true; res(null); } },
      });
    });
  }

  function prompt(text, value = '', { title = 'Ввод', ok = 'OK', placeholder = '' } = {}) {
    return new Promise(res => {
      let done = false;
      const inp = h('input', { class: 'input', value, placeholder });
      const fin = v => { if (done) return; done = true; m.close(); res(v); };
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); fin(inp.value); } });
      const m = modal({
        title, cls: 'small',
        body: [text ? h('p', { class: 'confirm-text' }, text) : null, inp],
        footer: [h('button', { class: 'btn', onClick: () => fin(null) }, 'Отмена'), h('button', { class: 'btn primary', onClick: () => fin(inp.value) }, ok)],
        onClose: () => { if (!done) { done = true; res(null); } },
      });
      setTimeout(() => { inp.focus(); inp.select(); }, 0);
    });
  }

  // items: [{label, icon, onClick, danger, disabled} | 'sep' | {el: Node}]
  function menu(anchor, items, { align = 'left' } = {}) {
    closeMenu();
    const el = h('div', { class: 'menu', role: 'menu' }, items.map(it => {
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
    x = U.clamp(x, 8, innerWidth - mw - 8);
    el.style.left = x + 'px'; el.style.top = y + 'px';
    openMenu = el;
    setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
    return el;
  }
  function outside(e) { if (openMenu && !openMenu.contains(e.target)) closeMenu(); }
  function closeMenu() {
    if (openMenu) {
      const el = openMenu;
      openMenu = null;
      if (U.motion() === 'off') el.remove();
      else { el.classList.add('closing'); el.style.pointerEvents = 'none'; setTimeout(() => el.remove(), 120); }
    }
    document.removeEventListener('mousedown', outside, true);
  }

  function toast(msg, { action, timeout = 3500, type = '' } = {}) {
    const root = document.getElementById('toast-root');
    const el = h('div', { class: 'toast ' + type }, h('span', null, msg),
      action ? h('button', { class: 'toast-act', onClick: () => { action.fn(); el.remove(); } }, action.label) : null);
    root.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, action ? Math.max(timeout, 6000) : timeout);
  }

  // Браузер разрешает некоторое (поделиться, открыть ссылку) только сразу по нажатию.
  // Если подготовка заняла время, просим нажать ещё раз - кнопкой в уведомлении.
  function gesture(msg, label, fn) { toast(msg, { timeout: 15000, action: { label, fn } }); }

  /* всплывающая подсказка у карточки */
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
    if (openMenu) { closeMenu(); e.preventDefault(); return; }
    const t = top();
    if (t) { e.preventDefault(); t.close(); }
  });

  return { modal, top, closeAll, confirm, choose, prompt, menu, closeMenu, toast, gesture, showTip, hideTip, isMenuOpen: () => !!openMenu };
})();
