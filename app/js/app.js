'use strict';
/* Основной интерфейс приложения. */
const App = (() => {
  const { h, ic, G } = U;
  const $ = s => document.querySelector(s);

  const APP_VERSION = '1.84';
  const BOT_URL = 'https://t.me/EasyTierLister_bot';
  const RELEASES_URL = Privacy.REPO + '/releases/latest';

  // Внешняя ссылка: в Telegram открываем средствами Telegram, иначе в браузере
  function extLink(href, text) {
    return h('a', { href, target: '_blank', rel: 'noopener noreferrer', onClick: e => {
      const w = Sync.Tg.available && Sync.Tg.webApp;
      if (w) { e.preventDefault(); if (/^https:\/\/t\.me\//.test(href)) w.openTelegramLink(href); else w.openLink(href); }
    } }, text);
  }
  // «Добавить новое из облака» для провайдера p
  const addNewBtn = (p, label) => h('button', { class: 'btn', title: Sync.ADD_NEW_HINT, onClick: () => Sync.addNew(p) }, ic(G.download), ' ' + label);
  // Выйти из Google; ошибку выхода на сервере показываем
  const signOut = Gd => Gd.disconnect().catch(e => UI.toast(e.message, { type: 'error' }));
  let view = 'board';           // 'board' | 'battle'
  let battleCtl = null;
  let battleOpts = {};
  let filterQ = '';
  let matchSet = null;
  let hoverZone = 'pool';
  let renderQueued = false;
  let pendingReasons = new Set();
  let lastBoardId = null;
  let suggestState = { items: [], index: -1, token: '' };

  // Кэши для плавной перерисовки: карточки и тиры создаются один раз и потом только переставляются
  const cardCache = new Map();   // itemId -> { sig, el }
  const tierCache = new Map();   // tierId -> { el, zone, ... }
  const sigs = {};               // подписи блоков: если не изменились - блок не перерисовывается
  let viewSeg = null, addTierBtn = null, poolEmpty = null;
  let abLast = { key: '', value: 0 };

  const motion = U.motion;
  const mqDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  const BG_PRESETS = {
    none: { name: 'Нет', css: 'none' },
    aurora: { name: 'Аврора', css: 'radial-gradient(1100px 700px at 0% 0%, rgba(124,92,255,.38), transparent 60%), radial-gradient(900px 650px at 100% 0%, rgba(0,200,190,.22), transparent 60%), radial-gradient(900px 700px at 50% 110%, rgba(255,80,160,.16), transparent 60%)' },
    sunset: { name: 'Закат', css: 'radial-gradient(1000px 700px at 20% -10%, rgba(255,120,80,.40), transparent 60%), radial-gradient(900px 600px at 100% 30%, rgba(255,60,120,.25), transparent 60%), linear-gradient(180deg, rgba(60,20,60,.35), transparent)' },
    ocean: { name: 'Океан', css: 'radial-gradient(1200px 800px at 80% -20%, rgba(0,150,255,.35), transparent 60%), radial-gradient(900px 700px at 0% 100%, rgba(0,220,200,.20), transparent 60%)' },
    forest: { name: 'Лес', css: 'radial-gradient(1100px 700px at 10% 0%, rgba(60,200,120,.30), transparent 60%), radial-gradient(800px 600px at 100% 80%, rgba(180,220,60,.15), transparent 60%)' },
    candy: { name: 'Конфета', css: 'radial-gradient(900px 600px at 0% 0%, rgba(255,120,200,.35), transparent 60%), radial-gradient(900px 600px at 100% 0%, rgba(120,180,255,.35), transparent 60%), radial-gradient(900px 600px at 50% 100%, rgba(255,230,120,.18), transparent 60%)' },
    ember: { name: 'Угли', css: 'radial-gradient(1000px 600px at 50% 120%, rgba(255,90,30,.35), transparent 60%), radial-gradient(800px 500px at 0% 0%, rgba(255,180,60,.12), transparent 60%)' },
    grid: { name: 'Сетка', css: 'linear-gradient(rgba(140,130,255,.10) 1px, transparent 1px), linear-gradient(90deg, rgba(140,130,255,.10) 1px, transparent 1px), radial-gradient(900px 600px at 50% 0%, rgba(124,92,255,.25), transparent 70%)', size: '32px 32px, 32px 32px, auto' },
    dots: { name: 'Точки', css: 'radial-gradient(rgba(255,255,255,.10) 1.2px, transparent 1.4px), radial-gradient(1000px 700px at 100% 0%, rgba(255,100,150,.2), transparent 60%)', size: '18px 18px, auto' },
    custom: { name: 'Свой', css: 'none' },
  };
  // Свой фон: вид, два цвета, угол, яркость и узор. Цвета проверяются: в CSS попадает только #rrggbb
  const CUSTOM_BG = { kind: 'glow', c1: '#7c5cff', c2: '#00c8be', angle: 135, strength: 0.6, pattern: 'none' };
  const rgba = (hex, a) => `rgba(${U.hexToRgb(hex).join(',')},${Math.round(a * 100) / 100})`;
  function customBg(cu) {
    const c = Object.assign({}, CUSTOM_BG, cu || {});
    const c1 = U.HEX.test(c.c1) ? c.c1 : CUSTOM_BG.c1, c2 = U.HEX.test(c.c2) ? c.c2 : CUSTOM_BG.c2;
    const k = U.clamp(+c.strength || CUSTOM_BG.strength, 0.1, 1), ang = Math.round(+c.angle || 0) % 360;
    const layers = [], sizes = [];
    if (c.pattern === 'grid') { layers.push('linear-gradient(rgba(127,127,127,.13) 1px, transparent 1px)', 'linear-gradient(90deg, rgba(127,127,127,.13) 1px, transparent 1px)'); sizes.push('32px 32px', '32px 32px'); }
    else if (c.pattern === 'dots') { layers.push('radial-gradient(rgba(127,127,127,.25) 1.2px, transparent 1.4px)'); sizes.push('18px 18px'); }
    if (c.kind === 'linear') layers.push(`linear-gradient(${ang}deg, ${rgba(c1, k)}, ${rgba(c2, k)})`);
    else if (c.kind === 'radial') layers.push(`radial-gradient(130% 100% at 50% 0%, ${rgba(c1, k)}, ${rgba(c2, k * 0.5)} 70%, transparent)`);
    else layers.push(`radial-gradient(1100px 700px at 0% 0%, ${rgba(c1, k * 0.75)}, transparent 60%)`, `radial-gradient(1000px 700px at 100% 100%, ${rgba(c2, k * 0.6)}, transparent 60%)`);
    while (sizes.length < layers.length) sizes.push('auto');
    return { css: layers.join(', '), size: sizes.join(', ') };
  }
  const bgLayer = bg => (bg.preset === 'custom' ? customBg(bg.custom) : (BG_PRESETS[bg.preset] || BG_PRESETS.none));

  /* ================= Рендер ================= */
  // Пока открыт редактор карточки, доска за ним не перерисовывается (картинки не мигают при наборе текста):
  // изменения появятся разом, когда окно закроют
  let holdRender = 0;
  function holdBoard() {
    holdRender++;
    return () => { holdRender = Math.max(0, holdRender - 1); if (!holdRender && pendingReasons.size) scheduleRender(); };
  }

  function scheduleRender(reason) {
    pendingReasons.add(reason || 'update');
    if (holdRender || renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => {
      renderQueued = false;
      const rs = pendingReasons;
      pendingReasons = new Set();
      render(rs);
    });
  }

  function applyTheme() {
    const t = Store.get().settings.theme || 'dark';
    const resolved = t === 'system' ? (mqDark && !mqDark.matches ? 'light' : 'dark') : t;
    if (document.documentElement.dataset.theme === resolved && themePainted) return; // тема не менялась
    document.documentElement.dataset.theme = resolved;
    themePainted = true;
    Sync.Tg.paint();
  }
  let themePainted = false;

  /* ---------- плавные перемещения (FLIP) ---------- */
  const FLIP_SEL = '#tiers > .tier, #tiers > .add-tier, #pool-wrap, #tiers .card, #pool-items > .card';
  const hostOf = el => el.closest('.tier, #pool-wrap');
  function snapshot() {
    const els = document.querySelectorAll(FLIP_SEL);
    if (els.length > 700) return null;
    const m = new Map();
    els.forEach(el => {
      if (el.offsetParent === null) return;
      const v = { rect: el.getBoundingClientRect(), host: hostOf(el) };
      m.set(el, v);
      if (el.dataset.id) m.set('id:' + el.dataset.id, v); // карточку могли пересоздать (сменили название)
    });
    return m;
  }
  // Призрак карточки на старом месте: тает, пока сама карточка появляется в новом тире
  function fadeGhost(el, r) {
    const g = el.cloneNode(true);
    Object.assign(g.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: '0', pointerEvents: 'none', zIndex: '5' });
    ($('#main') || document.body).appendChild(g);
    g.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.92)' }], { duration: 200, easing: 'ease-out' }).onfinish = () => g.remove();
  }
  function playFlip(before, reasons) {
    const popNew = before.size > 0 && !reasons.has('replace') && !reasons.has('active');
    const deltas = new Map();
    const ease = 'cubic-bezier(.2,.8,.2,1)';
    document.querySelectorAll('#tiers > .tier, #tiers > .add-tier, #pool-wrap').forEach(el => {
      const r0 = before.has(el) ? before.get(el).rect : null;
      if (!r0) return;
      const r1 = el.getBoundingClientRect();
      const dx = r0.left - r1.left, dy = r0.top - r1.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      deltas.set(el, [dx, dy]);
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }], { duration: 300, easing: ease });
    });
    document.querySelectorAll('#tiers .card, #pool-items > .card').forEach(el => {
      if (el.offsetParent === null) return;
      const was = before.get(el) || before.get('id:' + el.dataset.id);
      if (!was) {
        if (popNew) el.animate([{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 260, easing: 'cubic-bezier(.2,.9,.3,1.25)' });
        return;
      }
      const r0 = was.rect, host = hostOf(el);
      if (was.host !== host) {
        // другой тир: без перелёта через экран - тает там и проявляется здесь
        fadeGhost(el, r0);
        el.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 240, delay: 60, easing: 'ease-out', fill: 'backwards' });
        return;
      }
      const r1 = el.getBoundingClientRect();
      const pd = (host && deltas.get(host)) || [0, 0];
      const dx = r0.left - r1.left - pd[0], dy = r0.top - r1.top - pd[1];
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }], { duration: 320, easing: ease });
    });
  }
  function animateIn(...sels) {
    if (motion() === 'off') return;
    sels.forEach(s => {
      const el = typeof s === 'string' ? $(s) : s;
      if (!el) return;
      el.classList.remove('anim-in');
      void el.offsetWidth;
      el.classList.add('anim-in');
    });
  }
  function countTo(el, from, to) {
    if (motion() !== 'full' || from === to) { el.textContent = String(to); return; }
    const t0 = performance.now(), dur = 450;
    el.textContent = String(from);
    const step = now => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = String(Math.round(from + (to - from) * e));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function reconcile(container, nodes) {
    const want = new Set(nodes);
    for (const ch of [...container.children]) if (!want.has(ch)) ch.remove();
    nodes.forEach((n, i) => { const cur = container.children[i]; if (cur !== n) container.insertBefore(n, cur || null); });
  }

  function render(reasons = new Set(['init'])) {
    const s = Store.get();
    const b = Store.board();
    applyTheme();
    document.body.classList.toggle('sidebar-hidden', !s.settings.sidebar);
    const first = lastBoardId === null;
    const boardChanged = !first && lastBoardId !== b.id;
    if (lastBoardId !== b.id) { cardCache.clear(); tierCache.clear(); }
    lastBoardId = b.id;
    const before = (!first && !boardChanged && view === 'board' && motion() === 'full' && !reasons.has('init')) ? snapshot() : null;
    const main = $('#main');
    main.style.setProperty('--accent', b.accent || '#6EDC9C');
    main.style.setProperty('--card', (b.cardSize || 96) + 'px');
    main.style.setProperty('--label-w', (b.labelWidth || 96) + 'px');
    main.dataset.captions = b.captions || 'always';
    main.dataset.labels = b.labelStyle || 'soft';
    renderSidebar(s);
    renderBg(b);
    renderHeader(b);
    renderTiers(b);
    renderPool(b);
    renderChips(b);
    renderSyncState();
    applyFilter();
    const fm = s.settings.filterMode || 'dim';
    const fmSeg = $('#filter-mode');
    fmSeg.style.setProperty('--seg-i', fm === 'hide' ? 1 : 0);
    fmSeg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.mode === fm));
    if (view === 'battle' && (!battleCtl || battleCtl.boardId !== b.id) && !Durak.online()) { if (battleCtl) battleOpts = {}; mountBattle(); }
    else if (view === 'battle' && battleCtl) battleCtl.refresh(); // карточку на поле могли удалить (отмена, другое устройство)
    $('#view-board').classList.toggle('hidden', view !== 'board');
    $('#view-battle').classList.toggle('hidden', view !== 'battle');
    renderActionBar();
    document.title = b.title + ' · EasyTierLister';
    if (before) playFlip(before, reasons);
    if (boardChanged) animateIn('#board-header', view === 'board' ? '#view-board' : '#view-battle');
  }

  /* ---------- вкладки «Тирлист | Битва» и нижняя панель ---------- */
  // Идёт игра с другом: уход с «Битвы» (или пересборка её) закончит партию у обоих - сначала спросить
  function leaveGameThen(fn) {
    if (!(view === 'battle' && Durak.online())) { fn(); return; }
    Durak.confirmLeave().then(ok => { if (ok) fn(); });
  }

  const setView = (v, opts = {}) => leaveGameThen(() => applyView(v, opts));
  function applyView(v, opts) {
    const changed = v !== view;
    view = v;
    if (v === 'battle') { battleOpts = opts; mountBattle(); }
    else if (battleCtl) { battleCtl.destroy(); battleCtl = null; }
    $('#board-scroll').scrollTo({ top: 0, behavior: motion() === 'full' ? 'smooth' : 'auto' });
    render();
    if (changed) animateIn(v === 'board' ? '#view-board' : '#view-battle');
  }

  function updateViewSeg() {
    if (!viewSeg) {
      viewSeg = h('div', { class: 'segment slide', style: { '--seg-n': 2 } },
        h('button', { dataset: { v: 'board' }, onClick: () => setView('board') }, 'Тирлист'),
        h('button', { dataset: { v: 'battle' }, onClick: () => openBattle() }, 'Битва'));
    }
    viewSeg.style.setProperty('--seg-i', view === 'battle' ? 1 : 0);
    viewSeg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.v === view));
    return viewSeg;
  }

  function openBattle(scopeIds, scopeLabel) { setView('battle', scopeIds ? { scopeIds, scopeLabel } : {}); }

  function mountBattle() {
    if (battleCtl) battleCtl.destroy();
    battleCtl = Battle.mount($('#view-battle'), Object.assign({}, battleOpts, {
      onChange: () => renderActionBar(),
      onDone: () => setView('board'),
    }));
  }

  function renderActionBar() {
    const bar = $('#action-bar');
    const b = Store.board();
    const battle = view === 'battle' && battleCtl;
    const st = battle ? battleCtl.stats() : null;
    bar.classList.toggle('hidden', !!(battle && st.game));
    if (battle && st.game) { sigs.ab = null; return; } // в «Дураке» панель спрятана
    const total = Object.keys(b.items).length;
    const value = battle ? st.total : total - b.pool.length;
    const sig = JSON.stringify([view, b.id, value, battle ? st.target : total, battle && st.exact]);
    if (sigs.ab === sig) return;
    sigs.ab = sig;
    const key = view + ':' + b.id;
    const num = h('b', { class: 'ab-num' });
    if (abLast.key === key) countTo(num, abLast.value, value); else num.textContent = String(value);
    abLast = { key, value };
    bar.innerHTML = '';
    if (battle) {
      bar.append(
        h('div', { class: 'ab-stat' }, h('div', { class: 'ab-label' }, 'Сыграно боёв'), h('div', { class: 'ab-value' }, num, h('span', null, ` из ${st.exact ? '' : '~'}${st.target}`))),
        h('div', { class: 'spacer' }),
        h('button', { class: 'btn big', onClick: () => battleCtl.reset() }, 'Сбросить рейтинг'),
        h('button', { class: 'btn big', onClick: () => setView('board') }, 'К тирлисту'),
        h('button', { class: 'btn primary big', onClick: () => battleCtl.distribute() }, ic(G.list), ' Разложить по тирам'));
      return;
    }
    bar.append(
      h('div', { class: 'ab-stat' }, h('div', { class: 'ab-label' }, 'Разобрано'), h('div', { class: 'ab-value' }, num, h('span', null, ` из ${total}`))),
      h('div', { class: 'spacer' }),
      h('button', { class: 'btn big', title: 'Добавить картинки с диска', onClick: async () => { const files = await U.pickFiles('image/*', true); if (files.length) addImages(files, 'pool'); } }, ic(G.pic), ' Картинки'),
      h('button', { class: 'btn big', title: 'Новая карточка (N)', onClick: () => addEmptyCard() }, ic(G.add), ' Карточка'),
      h('button', { class: 'btn primary big', title: 'Битва карточек (B)', onClick: () => openBattle(matchSet && matchSet.size >= 2 ? [...matchSet] : null, 'По фильтру') }, ic(G.bolt), ' Битва'));
  }

  function renderSidebar(s) {
    const sig = JSON.stringify([s.activeId, s.boards.map(b => [b.id, b.title, b.icon, b.cover, Object.keys(b.items).length])]);
    if (sigs.sidebar === sig) return;
    sigs.sidebar = sig;
    const list = $('#board-list');
    list.innerHTML = '';
    s.boards.forEach(b => {
      const cnt = Object.keys(b.items).length;
      const cov = Img.urlSync(b.cover);
      list.appendChild(h('button', {
        class: 'board-link' + (b.id === s.activeId ? ' active' : ''), title: b.title, dataset: { board: b.id },
        onClick: () => leaveGameThen(() => { Store.setActive(b.id); document.body.classList.remove('sidebar-open'); }),
      },
        h('span', { class: 'bl-thumb', style: cov ? { backgroundImage: `url("${cov}")` } : null }, cov ? null : ic(U.boardIcon(b))),
        h('span', { class: 'bl-text' },
          h('span', { class: 'bl-title', textContent: b.title || I18n.tr('Без названия') }),
          h('span', { class: 'bl-sub' }, cnt + ' ' + U.plural(cnt, 'карточка', 'карточки', 'карточек')))));
    });
  }

  function iconPicker(anchor, current, onPick) {
    UI.menu(anchor, [
      { header: 'Выберите значок' },
      { el: h('div', { class: 'icon-grid' }, Object.entries(U.BOARD_ICONS).map(([k, g]) =>
        h('button', { class: 'icon-pick' + (k === current ? ' on' : ''), title: k, onClick: () => { onPick(k); UI.closeMenu(); } }, ic(g)))) },
    ]);
  }

  function renderBg(b) {
    const bg = b.bg || {};
    const imgEl = $('#bg-img'), shade = $('#bg-shade');
    const url = Img.urlSync(bg.image);
    $('#board-bg').style.backgroundColor = bg.color || '';
    if (url) {
      imgEl.style.backgroundImage = `url("${url}")`;
      imgEl.style.backgroundSize = 'cover';
      imgEl.style.backgroundPosition = 'center';
      imgEl.style.filter = bg.blur ? `blur(${bg.blur}px)` : '';
      imgEl.style.transform = bg.blur ? 'scale(1.06)' : '';
      shade.style.opacity = String(bg.dim == null ? 0.6 : bg.dim);
    } else {
      const p = bgLayer(bg);
      imgEl.style.backgroundImage = p.css;
      imgEl.style.backgroundSize = p.size || '';
      imgEl.style.backgroundPosition = '';
      imgEl.style.filter = ''; imgEl.style.transform = '';
      shade.style.opacity = '0';
    }
  }

  function editable(text, { cls, placeholder, onCommit, tag = 'div', multiline = false }) {
    const el = h(tag, { class: cls, contenteditable: 'plaintext-only', spellcheck: 'false', 'data-ph': placeholder || '', textContent: text || '' });
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter' && (!multiline || !e.shiftKey)) { e.preventDefault(); el.blur(); }
      if (e.key === 'Escape') { el.textContent = text || ''; el.blur(); e.stopPropagation(); }
    });
    el.addEventListener('blur', () => {
      const v = el.textContent.replace(/\s+$/, '');
      if (v !== (text || '')) onCommit(v);
    });
    el.addEventListener('paste', e => {
      // вставляем только текст
      const t = e.clipboardData.getData('text/plain');
      if (!t) return;
      e.preventDefault();
      document.execCommand('insertText', false, multiline ? t : t.replace(/\s+/g, ' '));
    });
    return el;
  }

  function renderHeader(b) {
    const el = $('#board-header');
    el.classList.add('board-header');
    el.classList.toggle('compact', view === 'battle');
    updateViewSeg();
    const coverUrl = Img.urlSync(b.cover);
    const count = Object.keys(b.items).length;
    const rated = Object.values(b.items).filter(i => i.battles > 0).length;
    const sig = JSON.stringify([b.id, b.title, b.subtitle, b.icon, b.cover, !!coverUrl, b.coverPos, b.coverHeight, b.description, count, b.tiers.length, rated]);
    if (sigs.header === sig) return;
    // не мешаем, пока пользователь редактирует заголовок этой же доски
    const ae = document.activeElement;
    if (sigs.headerBoard === b.id && ae && ae.isContentEditable && el.contains(ae)) return;
    sigs.header = sig;
    sigs.headerBoard = b.id;
    el.innerHTML = '';
    if (coverUrl) {
      el.appendChild(h('div', { class: 'cover-card h-' + (b.coverHeight || 'm'), style: { backgroundImage: `url("${coverUrl}")`, backgroundPosition: `center ${b.coverPos == null ? 50 : b.coverPos}%` } },
        h('button', { class: 'btn small glass cover-edit', onClick: () => openDesign() }, ic(G.edit), ' Обложка')));
    }
    el.appendChild(h('div', { class: 'hero' },
      h('div', { class: 'hero-text' },
        h('div', { class: 'eyebrow' },
          h('button', { class: 'menu-toggle icon-btn sm', title: 'Доски', onClick: () => document.body.classList.toggle('sidebar-open') }, ic(G.menu)),
          h('button', { class: 'emoji-chip', title: 'Сменить значок', onClick: e => iconPicker(e.currentTarget, U.boardIconKey(b), k => Store.updateBoard({ icon: k })) }, ic(U.boardIcon(b))),
          h('span', null, `${count} ${U.plural(count, 'карточка', 'карточки', 'карточек')} · ${b.tiers.length} ${U.plural(b.tiers.length, 'тир', 'тира', 'тиров')}` + (rated ? ` · ${rated} в рейтинге` : ''))),
        editable(b.title, { cls: 'board-title', placeholder: 'Название тирлиста', tag: 'h1', onCommit: v => Store.updateBoard({ title: v.trim() || 'Без названия' }) }),
        editable(b.subtitle, { cls: 'board-subtitle', placeholder: 'Добавить подзаголовок', onCommit: v => Store.updateBoard({ subtitle: v.trim() }) }),
        b.description ? h('p', { class: 'board-desc' }, b.description) : null),
      h('div', { class: 'hero-side' },
        h('div', { class: 'hero-actions' },
          h('button', { class: 'icon-btn', title: 'Оформление: обложка, фон, цвета', onClick: () => openDesign() }, ic(G.color)),
          h('button', { class: 'icon-btn', title: 'Ещё', onClick: e => boardMenu(e.currentTarget, Store.board()) }, ic(G.more))),
        updateViewSeg())));
  }

  function boardMenu(anchor, b, align = 'right') {
    UI.menu(anchor, [
      { icon: G.color, label: 'Оформление, обложка и фон', onClick: openDesign },
      { icon: G.copy, label: 'Дублировать доску', onClick: () => { Store.duplicateBoard(b.id); UI.toast('Доска продублирована'); } },
      { icon: G.merge, label: 'Объединить с другими…', onClick: () => openMerge([b.id]) },
      'sep',
      { icon: G.pic, label: 'Скачать как PNG', onClick: () => exportPng(b) },
      { icon: G.download, label: 'Экспорт доски (.json)', onClick: () => Sync.exportFile([b.id]) },
      'sep',
      { icon: G.up, label: 'Переместить выше в списке', onClick: () => Store.moveBoard(b.id, -1) },
      { icon: G.down, label: 'Переместить ниже в списке', onClick: () => Store.moveBoard(b.id, 1) },
      'sep',
      { icon: G.del, label: 'Удалить доску', danger: true, onClick: async () => {
        if (await UI.confirm(`Удалить доску «${b.title}» со всеми карточками? Это можно отменить через Ctrl+Z.`, { ok: 'Удалить', danger: true })) {
          Store.deleteBoard(b.id);
          UI.toast('Доска удалена', { action: { label: 'Отменить', fn: () => Store.undo() } });
        }
      } },
    ], { align });
  }

  /* ---------- тиры: строки создаются один раз и только обновляются ---------- */
  function ensureTierRow(t) {
    let c = tierCache.get(t.id);
    if (c) return c;
    const tid = t.id;
    c = { label: null, labelText: null, color: null };
    c.count = h('span', { class: 'tl-count' });
    c.labelBox = h('div', { class: 'tier-label', title: 'Перетащите, чтобы поменять тиры местами' }, c.count);
    c.zone = h('div', { class: 'tier-items dropzone', dataset: { zone: tid } });
    const menuBtn = h('button', { class: 'icon-btn sm', title: 'Настройки тира', onClick: e => { const x = Store.board().tiers.find(q => q.id === tid); if (x) tierMenu(e.currentTarget, x); } }, ic(G.more));
    // ручка: зажать и тянуть вверх или вниз (пальцем - сразу, без удержания); с клавиатуры - стрелки вверх и вниз
    const grip = h('span', { class: 'tier-grip', tabindex: '0', role: 'button', title: 'Перетащите, чтобы поменять тиры местами', 'aria-label': 'Перетащите, чтобы поменять тиры местами',
      onKeydown: e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); Store.moveTier(tid, e.key === 'ArrowUp' ? -1 : 1); requestAnimationFrame(() => { const g = tierCache.get(tid); if (g) g.el.querySelector('.tier-grip').focus(); }); } } });
    c.el = h('div', { class: 'tier', dataset: { tier: tid } }, c.labelBox, c.zone, h('div', { class: 'tier-tools', title: 'Перетащите, чтобы поменять тиры местами' }, grip, menuBtn));
    tierCache.set(tid, c);
    return c;
  }

  function updateTierRow(c, t, ink) {
    if (c.color !== t.color || c.ink !== ink) {
      c.el.style.setProperty('--tc', t.color);
      c.el.style.setProperty('--tfg', ink);
      c.color = t.color;
      c.ink = ink;
    }
    if (c.labelText !== t.label && !(c.label && c.label === document.activeElement)) {
      const tid = t.id;
      const nl = editable(t.label, { cls: 'tl-text', placeholder: '?', onCommit: v => Store.updateTier(tid, { label: v.trim() || '?' }) });
      if (c.label) c.label.replaceWith(nl); else c.labelBox.insertBefore(nl, c.count);
      c.label = nl;
      c.labelText = t.label;
    }
    c.count.textContent = t.items.length ? String(t.items.length) : '';
  }

  function renderTiers(b) {
    const wrap = $('#tiers');
    if (!addTierBtn) addTierBtn = h('button', { class: 'add-tier', onClick: () => Store.addTier() }, ic(G.add), ' Добавить тир');
    const inks = U.inkFor(b.tiers.map(t => t.color));
    const rows = b.tiers.map((t, i) => {
      const c = ensureTierRow(t);
      updateTierRow(c, t, inks[i]);
      reconcile(c.zone, t.items.filter(id => b.items[id]).map(id => getCard(b.items[id])));
      return c.el;
    });
    for (const id of [...tierCache.keys()]) if (!b.tiers.some(t => t.id === id)) tierCache.delete(id);
    reconcile(wrap, [...rows, addTierBtn]);
  }

  function tierMenu(anchor, t) {
    const pal = Store.TIER_PALETTES.classic.colors.concat(Store.TIER_PALETTES.neon.colors.slice(0, 5), Store.TIER_PALETTES.mono.colors.slice(0, 5));
    const colorInp = h('input', { type: 'color', value: /^#[\da-f]{6}$/i.test(t.color) ? t.color : '#888888', onInput: e => Store.updateTier(t.id, { color: e.target.value }, 'tiercolor:' + t.id) });
    UI.menu(anchor, [
      { header: 'Цвет тира' },
      { el: h('div', { class: 'swatches' }, pal.map(c => h('button', { class: 'sw' + (c === t.color ? ' on' : ''), style: { background: c }, onClick: () => { Store.updateTier(t.id, { color: c }); UI.closeMenu(); } })), h('label', { class: 'sw custom', title: 'Свой цвет' }, colorInp, '…')) },
      'sep',
      { icon: G.edit, label: 'Переименовать', onClick: async () => { const v = await UI.prompt('Название тира', t.label, { title: 'Тир' }); if (v != null) Store.updateTier(t.id, { label: v.trim() || '?' }); } },
      { icon: G.add, label: 'Вставить тир ниже', onClick: () => Store.addTier(I18n.t('Новый'), t.id) },
      { icon: G.up, label: 'Выше', disabled: Store.board().tiers[0] === t, onClick: () => Store.moveTier(t.id, -1) },
      { icon: G.down, label: 'Ниже', disabled: Store.board().tiers[Store.board().tiers.length - 1] === t, onClick: () => Store.moveTier(t.id, 1) },
      { icon: G.bolt, label: 'Битва внутри тира', disabled: t.items.length < 2, onClick: () => openBattle(t.items.slice(), 'Тир ' + t.label) },
      { icon: G.download, label: 'Вернуть карточки в неразобранное', disabled: !t.items.length, onClick: () => Store.clearTier(t.id) },
      'sep',
      { icon: G.del, label: 'Удалить тир', danger: true, onClick: () => { Store.deleteTier(t.id); UI.toast('Тир удалён, карточки перенесены в неразобранное', { action: { label: 'Отменить', fn: () => Store.undo() } }); } },
    ]);
  }

  // Кнопки «в какой тир»: тиры доски и «Не разобрано», текущее место отмечено; onPick(зона)
  function tierPickButtons(b, id, onPick) {
    const loc = Store.locate(b, id);
    const inks = U.inkFor(b.tiers.map(t => t.color));
    return [
      ...b.tiers.map((t, ti) => h('button', { class: 'tp' + (loc && loc.zone === t.id ? ' on' : ''), style: { '--c': t.color, '--fg': inks[ti] }, textContent: t.label, onClick: () => onPick(t.id) })),
      h('button', { class: 'tp pool' + (loc && loc.zone === 'pool' ? ' on' : ''), onClick: () => onPick('pool') }, 'Не разобрано'),
    ];
  }

  function cardMenu(anchor, id) {
    const b = Store.board();
    if (!b.items[id]) return;
    UI.menu(anchor, [
      { icon: G.edit, label: 'Открыть', onClick: () => openItem(id) },
      { header: 'Переместить' },
      { el: h('div', { class: 'tier-pick menu-tiers' }, tierPickButtons(b, id, zone => { UI.closeMenu(); Store.moveItem(id, zone, null); })) },
      'sep',
      { icon: G.copy, label: 'Дублировать', onClick: () => Store.duplicateItem(id) },
      { icon: G.del, label: 'Удалить карточку', danger: true, onClick: () => { Store.deleteItems([id]); UI.toast('Карточка удалена', { action: { label: 'Отменить', fn: () => Store.undo() } }); } },
    ]);
  }

  // Меню по правой кнопке: на карточке - её действия, на тире - то же, что «⋯», на доске в списке и в заголовке - меню доски.
  // Системное меню браузера («Назад», «Обновить», «Печать») не показываем: только в полях ввода и на выделенном тексте
  function setupContextMenus() {
    document.addEventListener('contextmenu', e => {
      const t = e.target;
      const editing = U.isTyping(t);
      const selected = window.getSelection && String(window.getSelection()).trim();
      if (!editing && !selected) e.preventDefault();
      if (tierDragBusy() || UI.top() || editing || !t.closest) return;
      const at = { getBoundingClientRect: () => ({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }) };
      const bl = t.closest('#board-list [data-board]');
      if (bl) { const b = Store.get().boards.find(x => x.id === bl.dataset.board); if (b) boardMenu(at, b, 'left'); return; }
      if (t.closest('#board-header')) { boardMenu(at, Store.board(), 'left'); return; }
      if (!t.closest('#tiers, #pool-wrap')) return;
      const card = t.closest('.card[data-id]');
      if (card) { e.preventDefault(); cardMenu(at, card.dataset.id); return; }
      const row = t.closest('#tiers > .tier');
      if (row) {
        const x = Store.board().tiers.find(q => q.id === row.dataset.tier);
        if (x) { e.preventDefault(); tierMenu(at, x); }
      }
    });
  }

  /* ---------- плавная перестановка в вертикальном списке (тиры, тиры в окне новой доски) ---------- */
  // Перетаскиваемый элемент идёт за пальцем, соседи плавно разъезжаются, белая линия показывает, куда он встанет.
  // Место считается по середине перетаскиваемого элемента, а не по курсору: схватил за край - всё равно честно.
  // scroller - прокручиваемый контейнер (координаты считаются с учётом прокрутки)
  const SORT_MS = () => (U.motion() === 'off' ? 0 : U.motion() === 'reduced' ? 90 : 180);
  let sortLine = null;
  function verticalSort(rows, el, scroller) {
    const sc = () => (scroller ? scroller.scrollTop : 0);
    const s0 = sc();
    const ms = SORT_MS();
    const ease = 'cubic-bezier(.2, .7, .3, 1)';
    const boxes = rows.map(r => { const b = r.getBoundingClientRect(); return { r, top: b.top + s0, h: b.height, left: b.left, w: b.width }; });
    const from = rows.indexOf(el), me = boxes[from];
    const gap = boxes.length > 1 ? Math.max(0, boxes[1].top - (boxes[0].top + boxes[0].h)) : 8;
    rows.forEach(r => { r.style.transition = r === el || !ms ? 'none' : `transform ${ms}ms ${ease}`; });
    if (!sortLine) { sortLine = h('div', { class: 'tier-drop-line' }); document.body.appendChild(sortLine); }
    let to = from;
    // сдвиг соседа j и сдвиг самого элемента до его будущего места
    const shiftOf = j => { const k = j < from ? j : j - 1; return j > from && k < to ? -(me.h + gap) : j < from && k >= to ? me.h + gap : 0; };
    // будущее место элемента: на сколько он уходит вниз или вверх - сумма высот соседей, которых он обошёл
    const slotOffset = () => boxes.reduce((a, b, j) => { if (b.r === el) return a; const t = shiftOf(j); return t < 0 ? a + b.h + gap : t > 0 ? a - (b.h + gap) : a; }, 0);
    return {
      move(dy) {
        el.style.transform = `translateY(${dy}px)`;
        // сосед выше остаётся выше, пока верхний край элемента не зашёл за его середину; сосед ниже уходит наверх,
        // как только нижний край элемента прошёл его середину (перекрыл больше чем наполовину)
        const myTop = me.top + dy, myBottom = myTop + me.h;
        to = boxes.filter((b, j) => b.r !== el && (j < from ? myTop >= b.top + b.h / 2 : myBottom > b.top + b.h / 2)).length;
        boxes.forEach((b, j) => { if (b.r !== el) { const t = shiftOf(j); b.r.style.transform = t ? `translateY(${t}px)` : ''; } });
        // линия - над будущим местом элемента
        const y = me.top + slotOffset() - gap / 2 - sc();
        Object.assign(sortLine.style, { left: Math.round(me.left) + 'px', width: Math.round(me.w) + 'px', top: Math.round(y - 1) + 'px' });
        sortLine.classList.add('on');
      },
      // commit = false - вернуть как было. done(from, to) вызывается, когда элемент доехал до места
      end(commit, done) {
        sortLine.classList.remove('on');
        if (!commit) { to = from; boxes.forEach(b => { if (b.r !== el) b.r.style.transform = ''; }); }
        const off = slotOffset();
        el.style.transition = ms ? `transform ${ms}ms ${ease}` : 'none';
        el.style.transform = off ? `translateY(${off}px)` : ''; // элемент едет вместе с прокруткой: сдвиг считаем в координатах списка
        setTimeout(() => {
          done(from, to);
          // после перестановки (её рисует следующий кадр) снимаем сдвиги без анимации - ничего не прыгает
          requestAnimationFrame(() => {
            rows.forEach(r => { r.style.transition = 'none'; r.style.transform = ''; });
            void el.offsetWidth; // одна раскладка на все строки
            rows.forEach(r => { r.style.transition = ''; });
          });
        }, ms);
      },
    };
  }

  /* ---------- перетаскивание тиров: за ручку справа (пальцем сразу) или за плашку (пальцем - после короткого удержания) ---------- */
  let tierDrag = null;
  const tierDragBusy = () => !!tierDrag;
  function setupTierDrag() {
    const tierRows = () => [...document.querySelectorAll('#tiers > .tier')];
    let scrollRaf = 0, lastY = 0;
    const noScroll = e => e.preventDefault(); // пока тащим тир пальцем, доска не прокручивается
    function start() {
      const d = tierDrag;
      d.active = true;
      const ae = document.activeElement;
      if (ae && d.el.contains(ae)) ae.blur();
      if (window.getSelection) window.getSelection().removeAllRanges();
      d.el.classList.add('tier-lifted');
      document.body.classList.add('tier-dragging');
      UI.hideTip();
      d.sort = verticalSort(tierRows(), d.el, $('#board-scroll'));
      document.addEventListener('touchmove', noScroll, { passive: false });
      autoScroll();
    }
    function place(y) {
      const d = tierDrag;
      lastY = y;
      d.sort.move(y - d.startY + ($('#board-scroll').scrollTop - d.startScroll));
    }
    // у верхнего и нижнего края доска сама прокручивается
    function autoScroll() {
      cancelAnimationFrame(scrollRaf);
      const step = () => {
        if (!tierDrag || !tierDrag.active) return;
        const sc = $('#board-scroll'), r = sc.getBoundingClientRect();
        const v = lastY < r.top + 60 ? -12 : lastY > r.bottom - 60 ? 12 : 0;
        if (v) { sc.scrollTop += v; place(lastY); }
        scrollRaf = requestAnimationFrame(step);
      };
      scrollRaf = requestAnimationFrame(step);
    }
    function finish(commit) {
      const d = tierDrag;
      if (!d) return;
      clearTimeout(d.timer);
      cancelAnimationFrame(scrollRaf);
      if (!d.active) { tierDrag = null; return; }
      document.removeEventListener('touchmove', noScroll, { passive: false });
      document.body.classList.remove('tier-dragging');
      d.active = false; d.settling = true; // доезжает до места: новые нажатия ждут, пока tierDrag не освободится
      d.sort.end(commit, (from, to) => {
        d.el.classList.remove('tier-lifted');
        tierDrag = null;
        if (commit && to !== from) Store.moveTierTo(d.tier, to);
      });
    }
    document.addEventListener('pointerdown', e => {
      if (e.button !== 0 || tierDrag || UI.top()) return;
      const grip = e.target.closest && e.target.closest('#tiers > .tier > .tier-label, #tiers > .tier > .tier-tools');
      if (!grip || e.target.closest('button, .tl-text, [contenteditable]')) return;
      const el = grip.parentElement;
      const handle = !!e.target.closest('.tier-grip'); // за ручку тир берётся сразу, в том числе пальцем
      tierDrag = { tier: el.dataset.tier, el, startY: e.clientY, startX: e.clientX, startScroll: $('#board-scroll').scrollTop, active: false, touch: e.pointerType !== 'mouse' && !handle };
      lastY = e.clientY;
      if (handle && e.pointerType !== 'mouse') { e.preventDefault(); start(); place(lastY); return; }
      // пальцем за плашку: удержание ~0.3 с, чтобы обычная прокрутка доски не превращалась в перетаскивание
      if (tierDrag.touch) tierDrag.timer = setTimeout(() => { if (tierDrag && !tierDrag.active && !tierDrag.settling) { start(); place(lastY); if (navigator.vibrate) navigator.vibrate(10); } }, 300);
    });
    document.addEventListener('pointermove', e => {
      const d = tierDrag;
      if (!d || d.settling) return;
      lastY = e.clientY;
      if (!d.active) {
        const moved = Math.abs(e.clientY - d.startY) > 6 || Math.abs(e.clientX - d.startX) > 6;
        if (!moved) return;
        if (d.touch) { finish(false); return; } // палец сдвинулся раньше - это прокрутка
        start();
      }
      e.preventDefault();
      place(e.clientY);
    });
    document.addEventListener('pointerup', () => { if (tierDrag && !tierDrag.settling) finish(true); });
    document.addEventListener('pointercancel', () => { if (tierDrag && !tierDrag.settling) finish(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && tierDrag && tierDrag.active) finish(false); }, true);
    // после перетаскивания мышью отпускание не должно ставить курсор в название тира
    document.addEventListener('selectstart', e => { if (tierDrag && tierDrag.active) e.preventDefault(); });
  }

  function renderPool(b) {
    $('#pool-count').textContent = b.pool.length ? String(b.pool.length) : '';
    const zone = $('#pool-items');
    if (!poolEmpty) poolEmpty = h('div', { class: 'pool-empty' }, h('b', null, 'Ctrl+V'), ': вставить картинку или ссылку. Можно перетащить файлы сюда или вписать название выше');
    const ids = b.pool.filter(id => b.items[id]);
    reconcile(zone, ids.length ? ids.map(id => getCard(b.items[id])) : [poolEmpty]);
    for (const id of [...cardCache.keys()]) if (!b.items[id]) cardCache.delete(id);
  }

  // Карточка пересоздаётся, только если изменилось то, что на ней видно
  function cardSig(it) {
    return [it.title, it.image, it.imageUrl, (it.note || '').trim() ? 1 : 0, it.links[0] ? it.links[0].url : '',
      it.tags.map(id => { const t = Store.tag(id); return t ? t.color : ''; }).join(',')].join('\u0001');
  }
  function getCard(it) {
    const sig = cardSig(it);
    const c = cardCache.get(it.id);
    if (c && c.sig === sig) return c.el;
    const el = cardEl(it);
    cardCache.set(it.id, { sig, el });
    return el;
  }

  function cardEl(it) {
    const hasImg = !!(it.image || it.imageUrl);
    const el = h('div', {
      class: 'card' + (hasImg ? ' has-img' : ' text-only'), draggable: 'true', tabindex: '0', dataset: { id: it.id },
      style: hasImg ? null : { '--hue': U.hashHue(it.title || it.id) },
    });
    if (hasImg) {
      const img = h('img', { alt: it.title || '', draggable: 'false', loading: 'lazy', decoding: 'async' });
      img.addEventListener('error', () => el.classList.add('img-broken'));
      Img.attach(img, it.image, it.imageUrl);
      el.appendChild(img);
    }
    const title = it.title || (hasImg ? '' : I18n.tr('Без названия'));
    if (title) el.appendChild(h('div', { class: 'cap', textContent: title }));
    const badges = [];
    if (it.note && it.note.trim()) badges.push(h('span', { class: 'bdg', title: 'Есть описание' }, ic(G.edit)));
    if (it.links.length) {
      const li = U.linkInfo(it.links[0].url);
      badges.push(h('a', { class: 'bdg link', href: U.safeUrl(it.links[0].url), target: '_blank', rel: 'noopener noreferrer', draggable: 'false', title: li.service + ': ' + it.links[0].url, onClick: e => e.stopPropagation() }, ic(li.icon)));
    }
    if (badges.length) el.appendChild(h('div', { class: 'badges' }, badges));
    const tags = it.tags.map(id => Store.tag(id)).filter(Boolean);
    if (tags.length) el.appendChild(h('div', { class: 'tag-dots' }, tags.slice(0, 6).map(t => h('i', { style: { background: t.color } }))));
    return el;
  }

  function tipContent(it) {
    const b = Store.board();
    const loc = Store.locate(b, it.id);
    const tags = it.tags.map(id => Store.tag(id)).filter(Boolean);
    return h('div', { class: 'tip-inner' },
      h('div', { class: 'tip-title' }, it.title || 'Без названия'),
      h('div', { class: 'tip-meta' },
        loc && loc.tier ? h('span', { class: 'pill-badge', style: { '--c': loc.tier.color } }, loc.tier.label) : h('span', { class: 'pill-badge muted-b' }, 'не разобрано'),
        it.battles ? h('span', { class: 'muted' }, `рейтинг ${it.rating} · ${it.wins}-${it.losses}`) : null),
      tags.length ? h('div', { class: 'tip-tags' }, tags.map(t => h('span', { class: 'tag', style: { '--c': t.color } }, '#' + t.name))) : null,
      it.note ? h('div', { class: 'tip-note' }, it.note.length > 420 ? it.note.slice(0, 420) + '…' : it.note) : null,
      it.links.length ? h('div', { class: 'tip-links' }, it.links.slice(0, 4).map(l => { const li = U.linkInfo(l.url); return h('div', null, ic(li.icon), l.title ? h('span', { textContent: l.title }) : h('span', null, li.service)); })) : null,
      h('div', { class: 'tip-hint' }, 'Нажмите, чтобы открыть, или перетащите'));
  }

  function renderChips(b) {
    const wrap = $('#filter-chips');
    const s = Store.get();
    const counts = {};
    Object.values(b.items).forEach(it => it.tags.forEach(t => { counts[t] = (counts[t] || 0) + 1; }));
    const used = s.tags.filter(t => counts[t.id]).sort((a, c) => counts[c.id] - counts[a.id]);
    const sig = JSON.stringify([filterQ, s.savedFilters.map(f => [f.id, f.name, f.q]), used.map(t => [t.id, t.name, t.color, counts[t.id]])]);
    if (sigs.chips === sig) return;
    sigs.chips = sig;
    wrap.innerHTML = '';
    s.savedFilters.forEach(f => wrap.appendChild(h('span', { class: 'chip saved' + (filterQ.trim() === f.q.trim() ? ' on' : '') },
      h('button', { class: 'chip-main', title: f.q, onClick: () => setFilter(filterQ.trim() === f.q.trim() ? '' : f.q) }, ic(G.starFill), ' ', h('span', { textContent: f.name })),
      h('button', { class: 'chip-x', title: 'Удалить сохранённый фильтр', onClick: () => Store.deleteFilter(f.id) }, '×'))));
    used.forEach(t => {
      const tok = tagToken(t.name);
      const on = hasToken(filterQ, tok), off = hasToken(filterQ, '-' + tok);
      wrap.appendChild(h('button', {
        class: 'chip tagchip' + (on ? ' on' : '') + (off ? ' off' : ''), style: { '--c': t.color },
        title: 'Клик: показать с тегом. Shift+клик: скрыть с тегом',
        onClick: e => toggleToken(tok, e.shiftKey),
      }, '#' + t.name, h('span', { class: 'chip-n' }, counts[t.id])));
    });
  }

  const tagToken = name => /\s/.test(name) ? `#"${name}"` : '#' + name;
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const hasToken = (q, tok) => new RegExp('(^|\\s)' + escRe(tok) + '(?=\\s|$)', 'i').test(q);
  function toggleToken(tok, neg) {
    let q = filterQ;
    const pos = tok, ng = '-' + tok;
    const had = hasToken(q, neg ? ng : pos);
    q = q.replace(new RegExp('(^|\\s)-?' + escRe(tok) + '(?=\\s|$)', 'gi'), ' ').replace(/\s+/g, ' ').trim();
    if (!had) q = (q + ' ' + (neg ? ng : pos)).trim();
    setFilter(q);
  }

  /* ================= Фильтр ================= */
  function setFilter(q) {
    filterQ = q;
    const inp = $('#filter');
    if (inp.value !== q) inp.value = q;
    $('#filter-clear').classList.toggle('hidden', !q);
    applyFilter();
    renderChips(Store.board());
  }

  function applyFilter() {
    const b = Store.board();
    const parsed = Filter.parse(filterQ);
    matchSet = parsed.empty ? null : Filter.run(parsed, b);
    const mode = Store.get().settings.filterMode;
    document.querySelectorAll('#main .card').forEach(c => {
      const miss = matchSet && !matchSet.has(c.dataset.id);
      c.classList.toggle('f-dim', !!miss && mode !== 'hide');
      c.classList.toggle('f-hide', !!miss && mode === 'hide');
      c.classList.toggle('f-hit', !!matchSet && !miss);
    });
    document.querySelectorAll('#tiers .tier').forEach(row => {
      const any = !matchSet || row.querySelector('.card.f-hit');
      row.classList.toggle('f-empty', !any && mode === 'hide');
    });
    const info = $('#filter-info');
    info.innerHTML = '';
    if (!matchSet) return;
    const total = Object.keys(b.items).length;
    info.appendChild(h('span', null, `Найдено ${matchSet.size} из ${total}`));
    if (matchSet.size >= 2) info.appendChild(h('button', { class: 'link-btn', onClick: () => openBattle([...matchSet], 'По фильтру') }, ic(G.bolt), ' битва среди найденных'));
    const others = Store.get().boards.filter(x => x.id !== b.id).map(x => ({ x, n: Filter.run(parsed, x).size })).filter(o => o.n > 0);
    if (others.length) {
      info.appendChild(h('span', { class: 'muted' }, ' · ещё на досках:'));
      others.slice(0, 6).forEach(o => info.appendChild(h('button', { class: 'chip small', onClick: () => Store.setActive(o.x.id) }, ic(U.boardIcon(o.x)), h('span', { textContent: `${o.x.title} (${o.n})` }))));
    }
  }

  function renderSuggest() {
    const box = $('#filter-suggest');
    const inp = $('#filter');
    if (document.activeElement !== inp) { box.classList.add('hidden'); return; }
    const res = Filter.suggest(inp.value.slice(0, inp.selectionStart || inp.value.length), Store.board());
    suggestState = { items: res.items, index: -1, token: res.token };
    box.innerHTML = '';
    if (!res.items.length) { box.classList.add('hidden'); return; }
    res.items.forEach((it, i) => box.appendChild(h('button', {
      class: 'sg-item', dataset: { i: String(i) },
      onMouseDown: e => { e.preventDefault(); applySuggestion(i); },
    }, it.color ? h('i', { class: 'sg-dot', style: { background: it.color } }) : null, h('span', { class: 'sg-label' }, it.label), h('span', { class: 'sg-hint' }, it.hint || ''))));
    box.classList.remove('hidden');
  }

  function applySuggestion(i) {
    const it = suggestState.items[i];
    if (!it) return;
    const inp = $('#filter');
    const caret = inp.selectionStart || inp.value.length;
    const before = inp.value.slice(0, caret), after = inp.value.slice(caret);
    const nb = before.slice(0, before.length - suggestState.token.length) + it.insert + (it.partial ? '' : ' ');
    inp.value = nb + after.replace(/^\S*/, '');
    inp.setSelectionRange(nb.length, nb.length);
    setFilter(inp.value);
    renderSuggest();
  }

  function filterHelp() {
    const rows = [
      ['слово', 'ищет в названии, описании, тегах, ссылках и названии тира; прощает опечатки'],
      ['"точная фраза"', 'фраза целиком'],
      ['-слово  или  !слово', 'исключить'],
      ['#тег   tag:тег   #"тег с пробелом"', 'карточки с тегом (по началу названия)'],
      ['tier:S   tier:S,A   tier:none', 'в тире / в нескольких / неразобранные'],
      ['has:link  has:note  has:image  has:tag  has:battle', 'есть ссылка / описание / картинка / теги / битвы'],
      ['no:note   no:image', 'нет описания / картинки'],
      ['site:youtube   site:spotify   site:kinopoisk', 'ссылка на сайт или сервис'],
      ['rating>1100   wins>=3   losses<2   battles=0', 'по результатам битв'],
      ['title:слово   note:слово', 'искать только в названии / описании'],
      ['A | B    A OR B    A ИЛИ B', 'любое из условий'],
    ];
    UI.modal({
      title: 'Умный фильтр', wide: true,
      body: [
        h('p', { class: 'muted' }, 'Условия через пробел объединяются по «И». Русские ключи тоже работают: тир:, тег:, есть:, нет:, сайт:, рейтинг>, победы>…'),
        h('table', { class: 'help-table' }, rows.map(([a, c]) => h('tr', null, h('td', null, h('code', null, a)), h('td', null, c)))),
        h('p', { class: 'muted' }, 'Примеры: ', h('code', null, '#песни tier:S,A -#рэп'), ' · ', h('code', null, 'has:link no:note'), ' · ', h('code', null, '#фильмы | #сериалы rating>1050')),
        h('p', { class: 'muted' }, 'Кнопка «☆» сохраняет текущий фильтр как быстрый чип. Режим «Затемнять/Скрывать» переключает, как показываются неподходящие карточки.'),
      ],
    });
  }

  /* ================= Перетаскивание ================= */
  // Карточку тащат - её место сразу открывается в ряду (там остаётся бледная копия), соседи и тиры плавно разъезжаются,
  // белая линия показывает, куда она встанет. Файлы и ссылки извне - только линия
  let drag = null;
  let indicator = null;
  let dropAt = null; // { zone, before }

  // карточки зоны, кроме перетаскиваемой и скрытых фильтром
  const visibleCards = zone => [...zone.querySelectorAll(':scope > .card')].filter(c => !c.classList.contains('dragging') && c.offsetParent !== null);
  // в арабском карточки идут справа налево: начало и конец карточки меняются местами
  const isRtl = () => document.documentElement.dir === 'rtl';
  const edgeBefore = r => (isRtl() ? r.right + 3 : r.left - 5);
  const edgeAfter = r => (isRtl() ? r.left - 5 : r.right + 3);

  // Где элемент стоит по раскладке, без сдвигов анимации (иначе место «дрожит», пока соседи едут)
  function layoutRect(el, cache) {
    const op = el.offsetParent;
    if (!op) return el.getBoundingClientRect();
    let pr = cache && cache.get(op);
    if (!pr) { pr = op.getBoundingClientRect(); if (cache) cache.set(op, pr); }
    const left = pr.left + op.clientLeft + el.offsetLeft - op.scrollLeft, top = pr.top + op.clientTop + el.offsetTop - op.scrollTop;
    return { left, top, width: el.offsetWidth, height: el.offsetHeight, right: left + el.offsetWidth, bottom: top + el.offsetHeight };
  }
  // Плавно переставить: запоминаем, где всё было, меняем порядок, и каждая карточка и тир доезжают до нового места.
  // Сдвиг карточки считается относительно её тира, чтобы тир и карточка не сдвигались дважды
  // zones - ряды, где карточки меняются местами (остальные ряды двигаются только целиком)
  function flipMove(zones, mutate) {
    const ms = SORT_MS();
    if (!ms) { mutate(); return; }
    const rowsSel = '#tiers > .tier, #pool-wrap';
    const cards = [...new Set(zones)].flatMap(z => [...z.querySelectorAll(':scope > .card')]);
    const els = [...document.querySelectorAll(rowsSel), ...cards].filter(x => x.offsetParent !== null);
    const first = new Map(els.map(x => [x, x.getBoundingClientRect()]));
    mutate();
    els.forEach(x => x.getAnimations().forEach(a => a.cancel()));
    const last = new Map(els.map(x => [x, x.getBoundingClientRect()]));
    const delta = x => { const f = first.get(x), l = last.get(x); return f && l ? [f.left - l.left, f.top - l.top] : [0, 0]; };
    els.forEach(x => {
      let [dx, dy] = delta(x);
      const row = x.classList.contains('card') && x.closest(rowsSel);
      if (row && first.has(row)) { const [rx, ry] = delta(row); dx -= rx; dy -= ry; }
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      x.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }], { duration: ms, easing: 'cubic-bezier(.2, .7, .3, 1)' });
    });
  }
  // Перенести бледную копию карточки на новое место: перед before или в конец ряда (если она уже там - ничего не делаем)
  function moveSlot(zone, before) {
    const el = drag.el;
    const cards = [...zone.querySelectorAll(':scope > .card')].filter(c => c !== el);
    const anchor = before || (cards.length ? cards[cards.length - 1].nextSibling : zone.firstChild);
    if (el.parentNode === zone && (anchor === el || el.nextSibling === anchor)) return;
    flipMove([el.parentNode, zone], () => zone.insertBefore(el, anchor));
  }
  // Вернуть бледную копию туда, откуда карточку взяли (отпустили мимо или Esc)
  function returnHome() {
    const { el, home } = drag;
    if (el.parentNode === home.parent && el.nextSibling === home.next) return;
    flipMove([el.parentNode, home.parent], () => home.parent.insertBefore(el, home.next && home.next.parentNode === home.parent ? home.next : null));
  }
  // Белая вертикальная линия-указатель
  function drawIndicator(x, y, hh) {
    if (!indicator) { indicator = h('div', { class: 'drop-indicator' }); document.body.appendChild(indicator); }
    const first = !indicator.classList.contains('on');
    if (first) indicator.style.transition = 'none';
    indicator.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    indicator.style.height = Math.round(hh) + 'px';
    if (first) { void indicator.offsetWidth; indicator.style.transition = ''; }
    indicator.classList.add('on');
  }
  // Линия у бледной копии - там, куда встанет карточка
  const showSlotLine = () => { const r = layoutRect(drag.el); drawIndicator(edgeBefore(r), r.top, r.height); };

  function showIndicator(zone, before) {
    const cards = visibleCards(zone);
    let x, y, hh;
    if (before) { const r = before.getBoundingClientRect(); x = edgeBefore(r); y = r.top; hh = r.height; }
    else if (cards.length) { const r = cards[cards.length - 1].getBoundingClientRect(); x = edgeAfter(r); y = r.top; hh = r.height; }
    else { const r = zone.getBoundingClientRect(); x = isRtl() ? r.right - 8 : r.left + 6; y = r.top + 6; hh = Math.max(24, Math.min(r.height - 12, 120)); }
    drawIndicator(x, y, hh);
  }
  function hideIndicator() { if (indicator) indicator.classList.remove('on'); dropAt = null; }
  const removePlaceholder = hideIndicator;

  // Перед какой карточкой вставить: ряд ищем с запасом по высоте (промежуток между рядами относится к ряду выше),
  // в ряду - по середине карточки (в арабском начало справа). null - в конец
  function dropTarget(zone, x, y) {
    const rtl = isRtl();
    const rows = [];
    const parents = new Map();
    for (const c of visibleCards(zone)) {
      const r = layoutRect(c, parents);
      let row = rows.find(q => Math.abs(q.top - r.top) < 4);
      if (!row) { row = { top: r.top, bottom: r.bottom, cards: [] }; rows.push(row); }
      row.cards.push({ c, r });
    }
    const ri = rows.findIndex(q => y < q.bottom + 8);
    if (ri < 0) return null;
    // Когда тащим карточку доски, её место уже стоит в ряду: соседа она обгоняет, как только перекрыла его больше чем
    // наполовину (центр карточки зашёл за его ближний край). Файлы и ссылки извне - по середине карточки
    const slot = drag && drag.el.parentNode === zone ? drag.el : null;
    const isBefore = (c, r) => {
      if (!slot) return (x < r.left + r.width / 2) !== rtl;
      const afterSlot = !!(slot.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING);
      if (!rtl) return afterSlot ? x <= r.left : x < r.right;
      return afterSlot ? x >= r.right : x > r.left;
    };
    for (const { c, r } of rows[ri].cards) if (isBefore(c, r)) return c;
    return rows[ri + 1] ? rows[ri + 1].cards[0].c : null;
  }

  // Зона под курсором: сама зона, а если курсор на плашке тира, его кнопках или рамке - зона этого тира
  function zoneAt(target) {
    if (!target || !target.closest) return null;
    const z = target.closest('.dropzone');
    if (z) return z;
    const host = target.closest('#tiers > .tier, #pool-wrap');
    return host ? host.querySelector('.dropzone') : null;
  }

  // Точка для расчёта места: центр перетаскиваемой карточки (файлы и ссылки - просто курсор)
  const dragPoint = e => (drag && drag.dx != null ? [e.clientX - drag.dx, e.clientY - drag.dy] : [e.clientX, e.clientY]);

  function modelIndex(zoneId, beforeCard) {
    const list = Store.zoneList(Store.board(), zoneId);
    if (!beforeCard) return list.length;
    const i = list.indexOf(beforeCard.dataset.id);
    return i < 0 ? list.length : i;
  }

  function setupDnD() {
    document.addEventListener('dragstart', e => {
      const c = e.target.closest && e.target.closest('.card[draggable="true"]');
      if (!c || !c.closest('#main')) return;
      const cr = c.getBoundingClientRect();
      // где курсор относительно центра карточки: место считаем по её центру - как видит глаз
      drag = { id: c.dataset.id, dx: e.clientX - (cr.left + cr.width / 2), dy: e.clientY - (cr.top + cr.height / 2), el: c, home: { parent: c.parentNode, next: c.nextSibling } };
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/x-tier-item', c.dataset.id);
      UI.hideTip();
      requestAnimationFrame(() => c.classList.add('dragging'));
      document.body.classList.add('is-dragging');
    });
    document.addEventListener('dragend', () => {
      if (drag) returnHome(); // отпустили мимо (или Esc): бледная копия плавно возвращается на старое место
      document.querySelectorAll('.card.dragging').forEach(c => c.classList.remove('dragging'));
      document.querySelectorAll('.dropzone.over').forEach(z => z.classList.remove('over'));
      document.body.classList.remove('is-dragging');
      removePlaceholder();
      drag = null;
    });
    document.addEventListener('dragover', e => {
      if (UI.top()) { e.preventDefault(); e.dataTransfer.dropEffect = 'none'; return; }
      const zone = zoneAt(e.target);
      e.preventDefault();
      // в промежутке между тирами карточка не «отскакивает»: остаётся последнее показанное место
      if (!zone && drag && dropAt && e.target.closest && e.target.closest('#board-scroll')) { e.dataTransfer.dropEffect = 'move'; return; }
      document.querySelectorAll('.dropzone.over').forEach(z => { if (z !== zone) z.classList.remove('over'); });
      if (!zone) { removePlaceholder(); e.dataTransfer.dropEffect = drag ? 'none' : 'copy'; return; }
      zone.classList.add('over');
      e.dataTransfer.dropEffect = drag ? 'move' : 'copy';
      const before = dropTarget(zone, ...dragPoint(e));
      if (!dropAt || dropAt.zone !== zone || dropAt.before !== before) {
        dropAt = { zone, before };
        if (drag) { moveSlot(zone, before); showSlotLine(); }
        else showIndicator(zone, before);
      }
    });
    document.addEventListener('drop', async e => {
      if (UI.top()) { e.preventDefault(); return; }
      e.preventDefault();
      const zoneEl = zoneAt(e.target) || (drag && dropAt ? dropAt.zone : null);
      const zoneId = zoneEl ? zoneEl.dataset.zone : 'pool';
      const before = zoneEl ? (dropAt && dropAt.zone === zoneEl ? dropAt.before : dropTarget(zoneEl, ...dragPoint(e))) : null;
      const index = zoneEl ? modelIndex(zoneId, before) : null;
      removePlaceholder();
      document.querySelectorAll('.dropzone.over').forEach(z => z.classList.remove('over'));
      if (drag) { if (zoneEl) { Store.moveItem(drag.id, zoneId, index); drag = null; } return; } // мимо - домой вернёт dragend
      const dt = e.dataTransfer;
      const files = [...(dt.files || [])].filter(f => f.type.startsWith('image/'));
      if (files.length) { await addImages(files, zoneId, index); return; }
      if ([...(dt.files || [])].some(f => /\.json$/i.test(f.name))) { UI.toast('Чтобы импортировать файл, используйте «Хранилище → Импорт»'); return; }
      const uri = (dt.getData('text/uri-list') || '').split(/\r?\n/).filter(l => l && !l.startsWith('#'));
      const text = uri.length ? uri.join('\n') : dt.getData('text/plain');
      if (text) await addFromText(text, zoneId, index);
    });
  }

  /* ================= Добавление карточек ================= */
  function cleanName(name) {
    if (!name || /^(image|изображение|clipboard|untitled|unknown|blob)(\s*\(\d+\))?\.\w+$/i.test(name)) return '';
    return name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').trim();
  }

  async function addImages(files, zone = 'pool', index = null) {
    const items = [];
    for (const f of files) {
      try { items.push({ title: cleanName(f.name), image: await Img.save(f) }); }
      catch (e) { console.error(e); UI.toast('Не удалось обработать картинку ' + (f.name || ''), { type: 'error' }); }
    }
    if (!items.length) return [];
    const ids = Store.addItems(items, zone, index);
    flashZone(zone);
    UI.toast(`Добавлено: ${ids.length} ${U.plural(ids.length, 'карточка', 'карточки', 'карточек')}`, { action: { label: 'Отменить', fn: () => Store.undo() } });
    return ids;
  }

  async function fetchMeta(url) {
    const yt = U.youtubeId(url);
    let ep = null;
    const host = U.linkInfo(url).host; // имя сайта целиком: «spotify.com» где-то в пути адреса не считается
    if (yt) ep = 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + yt);
    else if (host === 'open.spotify.com') ep = 'https://open.spotify.com/oembed?url=' + encodeURIComponent(url);
    else if (/(^|\.)soundcloud\.com$/.test(host)) ep = 'https://soundcloud.com/oembed?format=json&url=' + encodeURIComponent(url);
    else if (/(^|\.)vimeo\.com$/.test(host)) ep = 'https://vimeo.com/api/oembed.json?url=' + encodeURIComponent(url);
    if (ep) {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 5000);
        const r = await fetch(ep, { signal: ctrl.signal, referrerPolicy: 'no-referrer' });
        clearTimeout(t);
        if (r.ok) { const j = await r.json(); return { title: j.title || '', thumb: j.thumbnail_url || (yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : '') }; }
      } catch (e) { /* нет сети или CORS */ }
    }
    return yt ? { title: '', thumb: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` } : null;
  }

  async function imageFromRemote(url) {
    const id = await Img.tryLocalize(url);
    return id ? { image: id, imageUrl: null } : { image: null, imageUrl: url };
  }

  async function itemFromLine(line) {
    if (U.isImageUrl(line)) return Object.assign({ title: U.titleFromUrl(line) }, await imageFromRemote(line));
    let title = '', url = null;
    if (U.isUrl(line)) url = line;
    else {
      const m = /^(.*?)\s*(?:\||\u2014|\u2013|\s-\s)\s*(https?:\/\/\S+)\s*$/.exec(line);
      if (m) { title = m[1].trim(); url = m[2]; }
    }
    const tags = [];
    if (!url) {
      title = line.replace(/(^|\s)#([\p{L}\p{N}_-]+)/gu, (_, sp, t) => { tags.push(t); return sp; }).replace(/\s+/g, ' ').trim();
      return { title, tagNames: tags };
    }
    const meta = await fetchMeta(url);
    const img = meta && meta.thumb ? await imageFromRemote(meta.thumb) : {};
    return Object.assign({ title: title || (meta && meta.title) || U.titleFromUrl(url), links: [{ url, title: '' }] }, img);
  }

  async function addFromText(text, zone = 'pool', index = null) {
    const lines = String(text).split(/\r?\n/).map(s => s.trim()).filter(Boolean).slice(0, 300);
    if (!lines.length) return [];
    const hasUrl = lines.some(U.isUrl);
    if (hasUrl) UI.toast('Получаю данные по ссылкам…', { timeout: 1500 });
    const items = await Promise.all(lines.map(itemFromLine));
    items.forEach(it => {
      if (it.tagNames) { it.tags = it.tagNames.map(n => Store.ensureTag(n)).filter(Boolean); delete it.tagNames; }
    });
    const ids = Store.addItems(items, zone, index);
    flashZone(zone);
    UI.toast(`Добавлено: ${ids.length} ${U.plural(ids.length, 'карточка', 'карточки', 'карточек')}`, { action: { label: 'Отменить', fn: () => Store.undo() } });
    return ids;
  }

  function flashZone(zone) {
    requestAnimationFrame(() => {
      const el = document.querySelector(`.dropzone[data-zone="${zone}"]`);
      if (el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
    });
  }

  function setupPaste() {
    document.addEventListener('mouseover', e => {
      const z = e.target.closest && e.target.closest('#main .dropzone');
      if (z) hoverZone = z.dataset.zone;
      else if (e.target.closest && e.target.closest('#main') && !e.target.closest('#tiers, #pool-wrap')) hoverZone = 'pool';
    });
    document.addEventListener('paste', async e => {
      const cd = e.clipboardData;
      if (!cd) return;
      const files = [...cd.items].filter(i => i.kind === 'file' && i.type.startsWith('image/')).map(i => i.getAsFile()).filter(Boolean);
      const top = UI.top();
      if (top) {
        if (files.length && top.onPasteImage) { e.preventDefault(); top.onPasteImage(files[0]); }
        return;
      }
      const typing = U.isTyping(e.target);
      if (files.length) { e.preventDefault(); await addImages(files, typing ? 'pool' : hoverZone); return; }
      if (typing) return;
      const text = cd.getData('text/plain');
      if (text && text.trim()) { e.preventDefault(); await addFromText(text, hoverZone); }
    });
  }

  /* ================= Карточка (подробно) ================= */
  function openItem(id) {
    const b = Store.board();
    if (!b.items[id]) return;
    const order = Store.orderedIds(b).filter(x => !matchSet || matchSet.has(x));
    const idx = order.indexOf(id);
    const get = () => Store.board().items[id];
    const it = get();

    const imgBox = h('div', { class: 'im-image', tabindex: '0', title: 'Кликните и нажмите Ctrl+V, или перетащите картинку' });
    const previewDots = h('div', { class: 'tag-dots im-dots' });
    function renderDots() {
      const cur = get();
      previewDots.innerHTML = '';
      if (cur) cur.tags.forEach(tid => { const t = Store.tag(tid); if (t) previewDots.appendChild(h('i', { style: { background: t.color }, title: '#' + t.name })); });
    }
    function renderImg() {
      imgBox.innerHTML = '';
      const cur = get();
      if (cur && (cur.image || cur.imageUrl)) { const img = h('img', { alt: '' }); Img.attach(img, cur.image, cur.imageUrl); imgBox.appendChild(img); }
      else imgBox.appendChild(h('div', { class: 'im-ph' }, h('div', { class: 'big' }, ic(G.pic)), h('div', null, h('b', null, 'Ctrl+V'), ': вставить картинку'), h('div', { class: 'muted small' }, 'или перетащите файл сюда')));
      renderDots();
      imgBox.appendChild(previewDots);
    }
    async function setImageFile(file) {
      try { const imgId = await Img.save(file); Store.updateItem(id, { image: imgId, imageUrl: null }); renderImg(); }
      catch (e) { UI.toast('Не удалось обработать картинку', { type: 'error' }); }
    }
    imgBox.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); imgBox.classList.add('over'); });
    imgBox.addEventListener('dragleave', () => imgBox.classList.remove('over'));
    imgBox.addEventListener('drop', async e => {
      e.preventDefault(); e.stopPropagation(); imgBox.classList.remove('over');
      const f = [...e.dataTransfer.files].find(x => x.type.startsWith('image/'));
      if (f) return setImageFile(f);
      const u = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain') || '').trim().split(/\s/)[0];
      if (U.isUrl(u)) { Store.updateItem(id, await imageFromRemote(u)); renderImg(); }
    });
    renderImg();

    const titleInp = h('input', { class: 'input title-input', value: it.title, placeholder: 'Название', onInput: e => Store.updateItem(id, { title: e.target.value }, 'title:' + id) });

    const tierRow = h('div', { class: 'tier-pick' });
    function renderTierRow() {
      tierRow.innerHTML = '';
      U.append(tierRow, tierPickButtons(Store.board(), id, zone => { Store.moveItem(id, zone, null); renderTierRow(); }));
    }
    renderTierRow();

    const tagsBox = h('div', { class: 'tag-pick' });
    const tagInp = h('input', { class: 'input tag-input', placeholder: '＋ тег (Enter)', list: 'tag-datalist' });
    tagInp.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ',') {
        e.preventDefault();
        const names = tagInp.value.split(',').map(s => s.trim().replace(/^#/, '')).filter(Boolean);
        names.forEach(n => { const tid = Store.ensureTag(n); if (tid && !get().tags.includes(tid)) Store.toggleItemTag(id, tid); });
        tagInp.value = '';
        renderTags();
      }
    });
    function renderTags() {
      tagsBox.innerHTML = '';
      const cur = get();
      const all = Store.get().tags.slice().sort((a, c) => (cur.tags.includes(c.id) - cur.tags.includes(a.id)) || a.name.localeCompare(c.name, 'ru'));
      all.forEach(t => tagsBox.appendChild(h('button', {
        class: 'tag toggle' + (cur.tags.includes(t.id) ? ' on' : ''), style: { '--c': t.color },
        onClick: () => { Store.toggleItemTag(id, t.id); renderTags(); },
      }, '#' + t.name)));
      tagsBox.appendChild(tagInp);
      renderDots();
    }
    renderTags();

    const note = h('textarea', { class: 'input note', rows: '7', placeholder: 'Почему это место? Что зацепило, что не понравилось, с чем сравнивать…', value: it.note,
      onInput: e => { Store.updateItem(id, { note: e.target.value }, 'note:' + id); autoGrow(e.target); } });
    setTimeout(() => autoGrow(note), 0);

    const linksBox = h('div', { class: 'links' });
    const linkUrl = h('input', { class: 'input', placeholder: 'https://… ссылка на фильм, трек, страницу' });
    const linkTitle = h('input', { class: 'input', placeholder: 'подпись (необязательно)' });
    // Ссылка добавляется сразу: с первого символа она уже в списке и меняется по мере ввода.
    // Enter или «Добавить» закрепляют её и освобождают поле под следующую; стёрли текст - черновика нет
    let draft = null, draftUrl = ''; // номер и адрес ссылки, которую сейчас печатают
    const fullUrl = v => (/^https?:\/\//i.test(v) ? v : 'https://' + v);
    function syncDraft() {
      const url = linkUrl.value.trim();
      const links = get().links.slice();
      // ссылку убрали отменой или список поменялся с другого устройства: прежний черновик не трогаем
      if (draft != null && (!links[draft] || links[draft].url !== draftUrl)) draft = null;
      if (!url) {
        if (draft == null) return;
        links.splice(draft, 1);
        draft = null;
      } else {
        const link = { url: fullUrl(url), title: linkTitle.value.trim() };
        if (draft == null) { links.push(link); draft = links.length - 1; } else links[draft] = link;
        draftUrl = link.url;
      }
      Store.updateItem(id, { links }, 'link:' + id + ':' + links.length); // правка одной ссылки - один шаг отмены
      renderLinks();
      clearTimeout(metaTimer);
      if (url) metaTimer = setTimeout(() => fillFromLink(fullUrl(url)), 900);
    }
    // Название и обложка по ссылке - когда адрес похож на настоящий и ввод затих (один раз на адрес)
    let metaTimer = 0, metaFor = '';
    async function fillFromLink(full) {
      if (full === metaFor || !/^https?:\/\/[^\s/]+\.[^\s/]{2,}/i.test(full)) return;
      const cur = get();
      if (!cur || (cur.title && (cur.image || cur.imageUrl))) return;
      metaFor = full;
      const meta = await fetchMeta(full);
      if (!meta || !get()) return;
      const patch = {};
      if (!get().title && meta.title) { patch.title = meta.title; titleInp.value = meta.title; }
      if (!(get().image || get().imageUrl) && meta.thumb) Object.assign(patch, await imageFromRemote(meta.thumb));
      if (Object.keys(patch).length) { Store.updateItem(id, patch); renderImg(); }
    }
    function addLink() {
      const url = linkUrl.value.trim();
      if (!url) return;
      if (draft == null) syncDraft();
      clearTimeout(metaTimer);
      fillFromLink(fullUrl(url));
      draft = null;
      linkUrl.value = ''; linkTitle.value = '';
      linkUrl.focus();
    }
    [linkUrl, linkTitle].forEach(i => {
      i.addEventListener('input', syncDraft);
      i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addLink(); } });
    });
    function renderLinks() {
      linksBox.innerHTML = '';
      get().links.forEach((l, i) => {
        const li = U.linkInfo(l.url);
        linksBox.appendChild(h('div', { class: 'link-row' },
          h('span', { class: 'link-ic' }, ic(li.icon)),
          h('a', { href: U.safeUrl(l.url), target: '_blank', rel: 'noopener noreferrer', title: l.url }, l.title || li.service, h('span', { class: 'muted small' }, ' ' + li.host)),
          h('button', { class: 'icon-btn sm', title: 'Удалить ссылку', onClick: () => {
            // удалили ту, что сейчас печатается, - поле очищается; удалили выше неё - номер черновика сдвигается
            if (draft === i) { draft = null; linkUrl.value = ''; linkTitle.value = ''; clearTimeout(metaTimer); } else if (draft != null && i < draft) draft--;
            Store.updateItem(id, cur => ({ links: cur.links.filter((_, j) => j !== i) }));
            renderLinks();
          } }, '✕')));
      });
    }
    renderLinks();

    const stats = h('div', { class: 'im-stats' },
      it.battles ? `★ ${it.rating} · побед ${it.wins} · поражений ${it.losses}${it.draws ? ' · ничьих ' + it.draws : ''}` : 'Ещё не участвовала в битвах',
      it.cups ? [' · ', h('span', null, 'Победы в турнирах'), ': ' + it.cups] : null,
      h('span', { class: 'muted' }, ' · добавлено ' + U.fmtTime(it.createdAt)));

    const go = d => { const nid = order[idx + d]; if (nid) { m.close(); openItem(nid); } };
    const release = holdBoard();
    const m = UI.modal({
      title: null, cls: 'item-modal', wide: true, onClose: release,
      body: h('div', { class: 'im-grid' },
        h('div', { class: 'im-left' },
          imgBox,
          h('div', { class: 'row gap' },
            h('button', { class: 'btn small', onClick: async () => { const [f] = await U.pickFiles('image/*', false); if (f) setImageFile(f); } }, 'Файл…'),
            h('button', { class: 'btn small', onClick: async () => { const u = await UI.prompt('Адрес картинки (https://…)', '', { title: 'Картинка по ссылке' }); if (u && U.isUrl(u.trim())) { Store.updateItem(id, await imageFromRemote(u.trim())); renderImg(); } } }, 'По ссылке…'),
            h('button', { class: 'btn small ghost', onClick: () => { Store.updateItem(id, { image: null, imageUrl: null }); renderImg(); } }, 'Убрать')),
          stats),
        h('div', { class: 'im-right' },
          titleInp,
          h('label', { class: 'field-label' }, 'Место'), tierRow,
          h('label', { class: 'field-label' }, 'Почему это место? (Описание)'), note,
          h('label', { class: 'field-label' }, 'Теги'), tagsBox,
          h('label', { class: 'field-label' }, 'Ссылки'), linksBox,
          h('div', { class: 'link-add' }, linkUrl, linkTitle, h('button', { class: 'btn small', onClick: addLink }, 'Добавить')))),
      footer: [
        h('button', { class: 'btn danger ghost', onClick: () => { m.close(); Store.deleteItems([id]); UI.toast('Карточка удалена', { action: { label: 'Отменить', fn: () => Store.undo() } }); } }, ic(G.del), ' Удалить'),
        h('button', { class: 'btn ghost', onClick: () => { const nid = Store.duplicateItem(id); m.close(); if (nid) openItem(nid); } }, ic(G.copy), ' Дублировать'),
        h('div', { class: 'spacer' }),
        h('span', { class: 'muted small' }, idx >= 0 ? `${idx + 1} / ${order.length}` : ''),
        h('button', { class: 'btn', disabled: idx <= 0, onClick: () => go(-1) }, '← Пред.'),
        h('button', { class: 'btn', disabled: idx < 0 || idx >= order.length - 1, onClick: () => go(1) }, 'След. →'),
        h('button', { class: 'btn primary', onClick: () => m.close() }, 'Готово'),
      ],
    });
    m.onPasteImage = setImageFile;
    m.onKey = e => {
      if (U.isTyping(e.target)) return false;
      if (e.key === 'ArrowLeft') { go(-1); return true; }
      if (e.key === 'ArrowRight') { go(1); return true; }
      return false;
    };
    if (!it.title) setTimeout(() => titleInp.focus(), 0);
  }

  function autoGrow(t) { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 2, 420) + 'px'; }

  async function addEmptyCard(zone = 'pool') {
    const [id] = Store.addItems([{ title: '' }], zone);
    openItem(id);
  }

  /* ================= Оформление доски ================= */
  function openDesign() {
    const b0 = Store.board();
    const bid = b0.id;
    const B = () => Store.board(bid);
    let pasteTarget = 'cover';

    const coverBox = h('div', { class: 'img-slot cover-slot', tabindex: '0', onFocus: () => { pasteTarget = 'cover'; }, onClick: () => { pasteTarget = 'cover'; } });
    const bgBox = h('div', { class: 'img-slot bg-slot', tabindex: '0', onFocus: () => { pasteTarget = 'bg'; }, onClick: () => { pasteTarget = 'bg'; } });

    function renderSlots() {
      const b = B();
      coverBox.innerHTML = '';
      const cu = Img.urlSync(b.cover);
      if (cu) { coverBox.style.backgroundImage = `url("${cu}")`; coverBox.style.backgroundPosition = `center ${b.coverPos}%`; }
      else { coverBox.style.backgroundImage = ''; coverBox.appendChild(h('span', null, 'Нажмите сюда и Ctrl+V, или перетащите картинку')); }
      bgBox.innerHTML = '';
      const bu = Img.urlSync(b.bg.image);
      if (bu) bgBox.style.backgroundImage = `url("${bu}")`;
      else { bgBox.style.backgroundImage = ''; bgBox.appendChild(h('span', null, 'Нажмите сюда и Ctrl+V, или перетащите картинку')); }
      presets.querySelectorAll('.preset').forEach(p => p.classList.toggle('on', !b.bg.image && p.dataset.p === b.bg.preset));
      const own = presets.querySelector('.preset[data-p="custom"]');
      if (own) { const cb = customBg(b.bg.custom); own.style.backgroundImage = cb.css; own.style.backgroundSize = cb.size; }
      renderBgOpts();
    }

    // Под фоном - только то, что к нему относится: затемнение и размытие - для картинки, цвета - для своего фона
    const bgOpts = h('div', { class: 'bg-opts' });
    const setCustom = (patch, key) => Store.updateBoard(x => ({ bg: Object.assign({}, x.bg, { custom: Object.assign({}, CUSTOM_BG, x.bg.custom, patch) }) }), key);
    const colorRow = (label, value, fn, extra) => h('label', { class: 'range' }, h('span', null, label),
      h('input', { type: 'color', value, onInput: e => fn(e.target.value), onChange: e => { e.target.blur(); renderSlots(); } }), extra || null);
    function renderBgOpts() {
      if (U.pickingColor(bgOpts)) return; // открыт выбор цвета - не пересоздаём его
      const b = B(), bg = b.bg, cu = Object.assign({}, CUSTOM_BG, bg.custom);
      bgOpts.innerHTML = '';
      U.append(bgOpts, [
        bg.image ? [
          range('Затемнение', 0, 0.95, 0.05, bg.dim, v => Store.updateBoard(x => ({ bg: Object.assign({}, x.bg, { dim: v }) }), 'bgdim'), v => Math.round(v * 100) + '%'),
          range('Размытие', 0, 30, 1, bg.blur, v => Store.updateBoard(x => ({ bg: Object.assign({}, x.bg, { blur: v }) }), 'bgblur'), v => v + ' px'),
        ] : null,
        !bg.image && bg.preset === 'custom' ? [
          sel('Вид', [['glow', 'Свечение по углам'], ['linear', 'Плавный переход'], ['radial', 'Сияние сверху']], cu.kind, v => { setCustom({ kind: v }); renderSlots(); }),
          colorRow('Цвет 1', cu.c1, v => setCustom({ c1: v }, 'bgc1')),
          colorRow('Цвет 2', cu.c2, v => setCustom({ c2: v }, 'bgc2')),
          cu.kind === 'linear' ? range('Угол', 0, 360, 5, cu.angle, v => setCustom({ angle: v }, 'bgang'), v => v + '°') : null,
          range('Яркость', 0.1, 1, 0.05, cu.strength, v => setCustom({ strength: v }, 'bgstr'), v => Math.round(v * 100) + '%'),
          sel('Узор', [['none', 'Нет'], ['grid', 'Сетка'], ['dots', 'Точки']], cu.pattern, v => { setCustom({ pattern: v }); renderSlots(); }),
        ] : null,
        colorRow('Цвет основы', bg.color || '#0f1016', v => Store.updateBoard(x => ({ bg: Object.assign({}, x.bg, { color: v }) }), 'bgcolor'),
          h('button', { class: 'btn small ghost', onClick: () => { Store.updateBoard(x => ({ bg: Object.assign({}, x.bg, { color: '' }) })); renderSlots(); } }, 'сброс')),
      ]);
    }

    async function setImage(kind, file) {
      try {
        const id = await Img.save(file, { maxSize: 1920, quality: 0.85 });
        if (kind === 'cover') Store.updateBoard({ cover: id });
        else Store.updateBoard(b => ({ bg: Object.assign({}, b.bg, { image: id }) }));
        renderSlots();
      } catch (e) { UI.toast('Не удалось обработать картинку', { type: 'error' }); }
    }
    [[coverBox, 'cover'], [bgBox, 'bg']].forEach(([box, kind]) => {
      box.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); box.classList.add('over'); });
      box.addEventListener('dragleave', () => box.classList.remove('over'));
      box.addEventListener('drop', e => {
        e.preventDefault(); e.stopPropagation(); box.classList.remove('over');
        const f = [...e.dataTransfer.files].find(x => x.type.startsWith('image/'));
        if (f) setImage(kind, f);
      });
    });

    const palBox = h('div', { class: 'palettes' });
    function renderPalettes() {
      palBox.innerHTML = '';
      Object.entries(Store.palettes()).forEach(([k, p]) => palBox.appendChild(h('div', { class: 'palette-wrap' },
        paletteButton(p, { title: p.custom ? '' : p.name, onClick: () => Store.applyPalette(k) }),
        p.custom ? h('button', { class: 'icon-btn sm palette-del', title: 'Удалить палитру', onClick: () => { Store.deletePalette(k); renderPalettes(); } }, '✕') : null)));
      palBox.appendChild(h('button', { class: 'palette palette-add', onClick: async () => {
        const name = await UI.prompt('Название палитры', '', { title: 'Своя палитра', placeholder: 'Например: Моя', ok: 'Сохранить' });
        if (name && name.trim()) { Store.savePalette(name, B().tiers.map(t => t.color)); renderPalettes(); UI.toast('Палитра сохранена'); }
      } }, ic(G.add), h('span', null, 'Сохранить цвета тиров')));
    }

    const presets = h('div', { class: 'presets' }, Object.entries(BG_PRESETS).map(([k, p]) => h('button', {
      class: 'preset', dataset: { p: k }, title: p.name,
      style: { backgroundImage: p.css === 'none' ? '' : p.css, backgroundSize: p.size || '' },
      onClick: () => { Store.updateBoard(b => ({ bg: Object.assign({}, b.bg, { preset: k, image: null }, k === 'custom' ? { custom: Object.assign({}, CUSTOM_BG, b.bg.custom) } : null) })); renderSlots(); },
    }, h('span', null, p.name))));

    const b = B();
    const sel = (label, opts, val, fn) => h('label', { class: 'range' }, h('span', null, label),
      h('select', { class: 'input select', value: val, onChange: e => fn(e.target.value) }, opts.map(([v, l]) => h('option', { value: v }, l))));

    const m = UI.modal({
      title: 'Оформление доски', wide: true, cls: 'design-modal',
      body: h('div', { class: 'design-grid' },
        h('section', null,
          h('h3', null, 'Заголовок'),
          h('div', { class: 'row gap' },
            h('button', { class: 'btn icon-chip', title: 'Значок доски', onClick: e => { const btn = e.currentTarget; iconPicker(btn, U.boardIconKey(B()), k => { Store.updateBoard({ icon: k }); btn.firstChild.textContent = U.BOARD_ICONS[k]; }); } }, ic(U.boardIcon(b))),
            h('input', { class: 'input grow', value: b.title, placeholder: 'Название', onInput: e => Store.updateBoard({ title: e.target.value }, 'btitle') })),
          h('input', { class: 'input', value: b.subtitle, placeholder: 'Подзаголовок', onInput: e => Store.updateBoard({ subtitle: e.target.value }, 'bsub') }),
          h('textarea', { class: 'input', rows: '3', value: b.description, placeholder: 'Описание доски (критерии оценки, правила…)', onInput: e => Store.updateBoard({ description: e.target.value }, 'bdesc') }),
          h('h3', null, 'Верхняя обложка'),
          coverBox,
          h('div', { class: 'row gap' },
            h('button', { class: 'btn small', onClick: async () => { const [f] = await U.pickFiles('image/*', false); if (f) setImage('cover', f); } }, 'Загрузить…'),
            h('button', { class: 'btn small ghost', onClick: () => { Store.updateBoard({ cover: null }); renderSlots(); } }, 'Убрать')),
          sel('Высота', [['s', 'Низкая'], ['m', 'Средняя'], ['l', 'Высокая']], b.coverHeight, v => Store.updateBoard({ coverHeight: v })),
          range('Позиция', 0, 100, 1, b.coverPos, v => { Store.updateBoard({ coverPos: v }, 'coverpos'); coverBox.style.backgroundPosition = `center ${v}%`; }, v => v + '%')),
        h('section', null,
          h('h3', null, 'Фон доски'),
          presets,
          bgBox,
          h('div', { class: 'row gap' },
            h('button', { class: 'btn small', onClick: async () => { const [f] = await U.pickFiles('image/*', false); if (f) setImage('bg', f); } }, 'Фоновая картинка…'),
            h('button', { class: 'btn small ghost', onClick: () => { Store.updateBoard(x => ({ bg: Object.assign({}, x.bg, { image: null }) })); renderSlots(); } }, 'Убрать картинку')),
          bgOpts,
          h('h3', null, 'Карточки и тиры'),
          range('Размер карточек', 56, 180, 4, b.cardSize, v => Store.updateBoard({ cardSize: v }, 'csize'), v => v + ' px'),
          range('Ширина подписи тира', 60, 240, 5, b.labelWidth, v => Store.updateBoard({ labelWidth: v }, 'lw'), v => v + ' px'),
          sel('Подписи карточек', [['always', 'Всегда'], ['hover', 'При наведении'], ['none', 'Скрыть']], b.captions, v => Store.updateBoard({ captions: v })),
          sel('Плашки тиров', [['soft', 'Мягкие'], ['solid', 'Залитые цветом'], ['line', 'Цветная полоска']], b.labelStyle || 'soft', v => Store.updateBoard({ labelStyle: v })),
          h('label', { class: 'range' }, h('span', null, 'Подсветка найденных карточек'), h('input', { type: 'color', value: b.accent || '#8b7bff', onInput: e => Store.updateBoard({ accent: e.target.value }, 'accent') })),
          h('div', { class: 'field-label' }, 'Палитра тиров'),
          h('p', { class: 'muted small' }, 'Цвет отдельного тира меняется в его меню «⋯». Удачное сочетание можно сохранить как свою палитру.'),
          palBox)),
      footer: [h('div', { class: 'spacer' }), h('button', { class: 'btn primary', onClick: () => m.close() }, 'Готово')],
    });
    m.onPasteImage = file => setImage(pasteTarget, file);
    renderSlots();
    renderPalettes();
  }

  // Кнопка палитры: шесть цветов и название (название своей палитры не переводится)
  const paletteButton = (p, attrs) => h('button', Object.assign({ class: 'palette' }, attrs),
    p.colors.slice(0, 6).map(c => h('i', { style: { background: c } })), p.custom ? h('span', { textContent: p.name }) : h('span', null, p.name));

  // Ползунок с подписью и значением (оформление доски, новая доска)
  const range = (label, min, max, step, val, fn, fmt = v => v) => {
    const out = h('span', { class: 'rv' }, fmt(val));
    return h('label', { class: 'range' }, h('span', null, label), h('input', { type: 'range', min, max, step, value: String(val), onInput: e => { out.textContent = fmt(+e.target.value); fn(+e.target.value); } }), out);
  };

  /* ================= Новая доска ================= */
  // Расширенные настройки: свои тиры (порядок, названия, сколько), подписи карточек, плашки тиров и размер карточек
  function openNewBoard() {
    let tpl = 'classic', pal = 'classic';
    let tiers = null; // свои тиры сверху вниз; null - как в шаблоне
    const look = { captions: 'always', labelStyle: 'soft', cardSize: 96 };
    const title = h('input', { class: 'input', placeholder: 'Например: Лучшие песни 2026', value: '' });
    const tplBox = h('div', { class: 'tpl-grid' });
    const palBox = h('div', { class: 'palettes' });
    const advBox = h('div', { class: 'nb-adv hidden' });
    const tplLabels = () => Store.TEMPLATES[tpl].tiers.map(I18n.t);
    const advOpen = () => !advBox.classList.contains('hidden');
    function renderOpts() {
      tplBox.innerHTML = '';
      Object.entries(Store.TEMPLATES).forEach(([k, t]) => tplBox.appendChild(h('button', { class: 'tpl' + (k === tpl ? ' on' : ''), onClick: () => { tpl = k; if (advOpen()) tiers = tplLabels(); renderOpts(); } },
        h('b', null, t.name), h('span', { class: 'muted small' }, t.tiers.slice(0, 6).map(I18n.t).join(' · ') + (t.tiers.length > 6 ? ' …' : '')))));
      palBox.innerHTML = '';
      Object.entries(Store.palettes()).forEach(([k, p]) => palBox.appendChild(paletteButton(p, { class: 'palette' + (k === pal ? ' on' : ''), onClick: () => { pal = k; renderOpts(); } })));
      renderAdv();
    }
    // Список тиров: ручка (тянуть вверх-вниз), цвет по месту, название, удалить
    function renderAdv() {
      if (!advOpen()) return;
      const colors = (Store.palettes()[pal] || Store.palettes().classic).colors;
      const list = h('div', { class: 'nb-tiers' });
      const swap = (a, b) => { [tiers[a], tiers[b]] = [tiers[b], tiers[a]]; renderAdv(); };
      tiers.forEach((label, i) => list.appendChild(h('div', { class: 'nb-tier', dataset: { i: String(i) } },
        h('span', { class: 'tier-grip nb-grip', title: 'Перетащите, чтобы поменять порядок', onPointerdown: e => dragRow(e, list) }),
        h('span', { class: 'nb-dot', style: { background: colors[i % colors.length] } }),
        h('input', { class: 'input', value: label, placeholder: 'Название тира', maxlength: '40', onInput: e => { tiers[i] = e.target.value; } }),
        h('button', { class: 'icon-btn sm', title: 'Выше', disabled: i === 0, onClick: () => swap(i - 1, i) }, ic(G.up)),
        h('button', { class: 'icon-btn sm', title: 'Ниже', disabled: i === tiers.length - 1, onClick: () => swap(i, i + 1) }, ic(G.down)),
        h('button', { class: 'icon-btn sm', title: 'Удалить тир', disabled: tiers.length < 2, onClick: () => { tiers.splice(i, 1); renderAdv(); } }, ic(G.close)))));
      const seg = (opts, key) => segControl(opts, look[key], v => { look[key] = v; });
      advBox.innerHTML = '';
      advBox.append(
        h('div', { class: 'field-label' }, 'Тиры сверху вниз'), list,
        h('div', { class: 'row gap wrap' },
          h('button', { class: 'btn small', disabled: tiers.length >= 20, onClick: () => { tiers.push(I18n.t('Новый')); renderAdv(); } }, ic(G.add), ' Добавить тир'),
          h('button', { class: 'btn small', onClick: () => { tiers.reverse(); renderAdv(); } }, ic(G.sync), ' Перевернуть порядок')),
        h('div', { class: 'muted small' }, 'Цвета идут сверху вниз по палитре. Порядок и названия тиров можно поменять и потом, в самой доске.'),
        h('div', { class: 'field-label' }, 'Подписи карточек'), seg([['always', 'Всегда'], ['hover', 'При наведении'], ['none', 'Скрыть']], 'captions'),
        h('div', { class: 'field-label' }, 'Плашки тиров'), seg([['soft', 'Мягкие'], ['solid', 'Залитые цветом'], ['line', 'Цветная полоска']], 'labelStyle'),
        range('Размер карточек', 56, 180, 4, look.cardSize, v => { look.cardSize = v; }, v => v + ' px'));
    }
    // перетаскивание строки тира в списке за ручку: соседи плавно разъезжаются, линия показывает место
    function dragRow(e, list) {
      if (e.button !== 0) return;
      e.preventDefault();
      const row = e.target.closest('.nb-tier');
      const scroller = list.closest('.modal-body');
      const y0 = e.clientY, s0 = scroller ? scroller.scrollTop : 0;
      row.classList.add('dragging');
      const sort = verticalSort([...list.children], row, scroller);
      const move = ev => sort.move(ev.clientY - y0 + ((scroller ? scroller.scrollTop : 0) - s0));
      const end = ev => {
        window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end);
        sort.end(ev.type === 'pointerup', (from, to) => {
          if (to !== from) { const [x] = tiers.splice(from, 1); tiers.splice(to, 0, x); }
          renderAdv();
        });
      };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
    }
    const advBtn = h('button', { class: 'btn ghost small nb-adv-toggle', onClick: () => {
      advBox.classList.toggle('hidden');
      if (advOpen() && !tiers) tiers = tplLabels();
      renderAdv();
    } }, ic(G.settings), ' Расширенные настройки');
    renderOpts();
    const create = () => {
      const custom = advOpen() ? Object.assign({ tiers: tiers.map(x => x.trim() || '?') }, look) : null;
      Store.createBoard(title.value.trim() || I18n.t('Новый тирлист'), tpl, pal, custom);
      m.close();
    };
    title.addEventListener('keydown', e => { if (e.key === 'Enter') create(); });
    const m = UI.modal({
      title: 'Новая доска',
      body: [h('label', { class: 'field-label' }, 'Название'), title, h('label', { class: 'field-label' }, 'Шаблон тиров'), tplBox, h('label', { class: 'field-label' }, 'Палитра'), palBox, advBtn, advBox],
      footer: [h('button', { class: 'btn', onClick: () => m.close() }, 'Отмена'), h('button', { class: 'btn primary', onClick: create }, 'Создать')],
    });
    setTimeout(() => title.focus(), 0);
  }

  /* ================= Объединение ================= */
  function openMerge(preselect = []) {
    const s = Store.get();
    if (s.boards.length < 2) { UI.toast('Нужно хотя бы две доски'); return; }
    const chosen = new Set(preselect.length ? preselect : [s.activeId]);
    let target = 'new', tierMode = 'label', dup = 'best';
    const list = h('div', { class: 'merge-list' }, s.boards.map(b => {
      const n = Object.keys(b.items).length;
      const cb = h('input', { type: 'checkbox', checked: chosen.has(b.id), onChange: e => { e.target.checked ? chosen.add(b.id) : chosen.delete(b.id); } });
      return h('label', { class: 'merge-row' }, cb, h('span', { class: 'merge-name' }, ic(U.boardIcon(b)), h('span', { textContent: b.title })), h('span', { class: 'muted small' }, n + ' ' + U.plural(n, 'карточка', 'карточки', 'карточек') + ' · ' + b.tiers.map(t => t.label).join(' ')));
    }));
    const radio = (name, opts, get, set) => h('div', { class: 'radio-group' }, opts.map(([v, l, hint]) => h('label', { class: 'radio' },
      h('input', { type: 'radio', name, checked: get() === v, onChange: () => set(v) }), h('span', null, h('b', null, l), hint ? h('span', { class: 'muted small' }, ': ' + hint) : null))));
    const titleInp = h('input', { class: 'input', placeholder: 'Название новой доски', value: I18n.t('Объединённый тирлист') });
    const m = UI.modal({
      title: 'Объединить тирлисты', wide: true,
      body: [
        h('p', { class: 'muted' }, 'Исходные доски не изменятся, карточки просто копируются.'),
        h('label', { class: 'field-label' }, 'Какие доски'), list,
        h('label', { class: 'field-label' }, 'Куда'),
        radio('mt', [['new', 'В новую доску'], ['current', 'В текущую доску', '«' + Store.board().title + '»']], () => target, v => { target = v; titleInp.disabled = v !== 'new'; }),
        titleInp,
        h('label', { class: 'field-label' }, 'Сопоставление тиров'),
        radio('mm', [['label', 'По названию', 'S → S, A → A; новые тиры добавятся'], ['index', 'По порядку', '1-й → 1-й, 2-й → 2-й']], () => tierMode, v => { tierMode = v; }),
        h('label', { class: 'field-label' }, 'Одинаковые карточки (совпадает название или ссылка)'),
        radio('md', [['best', 'Объединить, взять лучшее место', 'теги, ссылки и описания сольются'], ['avg', 'Объединить, среднее место'], ['keep', 'Оставить все копии']], () => dup, v => { dup = v; }),
      ],
      footer: [h('button', { class: 'btn', onClick: () => m.close() }, 'Отмена'), h('button', { class: 'btn primary', onClick: () => {
        const sources = [...chosen];
        if (target === 'new' && sources.length < 1) { UI.toast('Выберите доски'); return; }
        if (target === 'current' && !sources.filter(id => id !== Store.get().activeId).length) { UI.toast('Выберите хотя бы одну другую доску'); return; }
        if (target === 'new' && sources.length < 2) { UI.toast('Для новой доски выберите минимум две'); return; }
        const r = Store.mergeBoards({ sources, target, title: titleInp.value.trim(), tierMode, dup });
        m.close();
        UI.toast(`Готово: ${r.count} ${U.plural(r.count, 'карточка', 'карточки', 'карточек')}${r.merged ? `, объединено дублей: ${r.merged}` : ''}`, { action: { label: 'Отменить', fn: () => Store.undo() } });
      } }, 'Объединить')],
    });
  }

  /* ================= Хранилище ================= */
  function openStorage() {
    const body = h('div', { class: 'storage' });
    const m = UI.modal({ title: 'Хранилище и синхронизация', wide: true, body, onClose: () => off() });
    const off = Sync.onStatus(() => draw());

    async function draw() {
      const s = Store.get();
      const items = s.boards.reduce((a, b) => a + Object.keys(b.items).length, 0);
      let est = null;
      try { est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null; } catch (e) { est = null; }
      const F = Sync.Folder, G = Sync.GDrive;
      body.innerHTML = '';
      body.append(
        h('section', { class: 'st-card' },
          h('h3', null, U.ic(U.G.folder, 'tile'), 'Локально', h('span', { class: 'badge ok' }, 'всегда включено')),
          h('p', null, `Досок: ${s.boards.length} · карточек: ${items} · картинок: ${Store.referencedImages().size}` + (est ? ` · занято ${U.fmtBytes(est.usage || 0)}` : '')),
          h('p', { class: 'muted small' }, 'Данные хранятся в браузере (IndexedDB) на этом компьютере и сохраняются автоматически. Для резервной копии и работы с нескольких устройств подключите облачную папку ниже.'),
          h('div', { class: 'row gap wrap' },
            h('button', { class: 'btn', onClick: () => Sync.exportFile() }, ic(U.G.download), ' Экспорт всего (.json)'),
            h('button', { class: 'btn', onClick: () => Sync.exportFile([Store.board().id]) }, ic(U.G.download), ' Экспорт текущей доски'),
            h('button', { class: 'btn', onClick: () => Sync.importFile() }, ic(U.G.upload), ' Импорт…'))),

        Sync.Native.available ? diskSection(Sync.Disk, m) : Sync.Tg.available ? null : h('section', { class: 'st-card' },
          h('h3', null, U.ic(U.G.cloud, 'tile'), 'Облачная папка', statusBadge(F)),
          h('p', { class: 'muted small' }, 'Выберите папку внутри Google Drive для компьютера, OneDrive, Яндекс Диска или Dropbox. Приложение будет сохранять туда tierlists-state.json и картинки, а облачный клиент сам синхронизирует их между устройствами. Работает в Chrome и Edge.'),
          !F.supported ? h('p', { class: 'warn' }, 'Этот браузер не поддерживает доступ к папкам. Откройте приложение в Chrome или Edge.') :
            h('div', { class: 'row gap wrap' },
              F.handle ? h('span', { class: 'pill' }, '📂 ' + F.label) : null,
              F.status === 'needs-permission' ? h('button', { class: 'btn primary', onClick: () => F.reauth() }, 'Разрешить доступ к папке') : null,
              h('button', { class: 'btn' + (F.handle ? '' : ' primary'), onClick: () => F.connect().catch(e => { if (e.name !== 'AbortError') UI.toast(e.message, { type: 'error' }); }) }, F.handle ? 'Выбрать другую папку' : 'Подключить папку…'),
              F.handle && F.status !== 'needs-permission' ? h('button', { class: 'btn', onClick: () => Sync.sync(F) }, ic(U.G.sync), ' Синхронизировать') : null,
              F.handle ? h('button', { class: 'btn ghost', onClick: () => F.disconnect() }, 'Отключить') : null),
          F.handle ? h('p', { class: 'muted small' }, 'Последняя синхронизация: ' + U.fmtTime(F.lastSync) + (F.message ? ' · ' + F.message : '')) : null),

        G.native ? googleSection(G) : h('section', { class: 'st-card' },
          h('h3', null, U.ic(U.G.sync, 'tile'), 'Google Drive напрямую', statusBadge(G)),
          !G.supported
            ? h('div', null,
                h('p', { class: 'warn' }, 'Для прямого подключения к Google Drive приложение нужно открыть через локальный сервер: запустите start-server.bat, откроется http://localhost:8765.'),
                h('p', { class: 'muted small' }, 'Проще всего установить «Google Drive для компьютера» и подключить его папку выше, ничего настраивать не нужно.'))
            : h('div', null,
                h('p', { class: 'muted small' }, 'Данные хранятся в вашем Google Drive в папке «EasyTierLister». Нужен собственный OAuth Client ID (бесплатно, 5 минут):'),
                h('ol', { class: 'muted small steps' },
                  h('li', null, 'console.cloud.google.com → создайте проект → APIs & Services → Library → включите Google Drive API.'),
                  h('li', null, 'OAuth consent screen → External → добавьте себя в Test users.'),
                  h('li', null, 'Credentials → Create credentials → OAuth client ID → Web application → Authorized JavaScript origins: ' + location.origin),
                  h('li', null, 'Скопируйте Client ID сюда.')),
                h('div', { class: 'row gap wrap' },
                  h('input', { class: 'input grow', placeholder: 'xxxxxxxx.apps.googleusercontent.com', value: G.clientId, onChange: e => G.setClientId(e.target.value) }),
                  G.status === 'ok'
                    ? h('button', { class: 'btn', onClick: () => Sync.sync(G) }, ic(U.G.sync), ' Синхронизировать')
                    : h('button', { class: 'btn primary', onClick: () => G.login().catch(e => UI.toast(e.message, { type: 'error' })) }, 'Войти в Google'),
                  G.status !== 'off' ? h('button', { class: 'btn ghost', onClick: () => signOut(G) }, 'Отключить') : null),
                h('label', { class: 'radio' }, h('input', { type: 'checkbox', checked: G.auto, onChange: e => G.setAuto(e.target.checked) }), h('span', null, 'Синхронизировать автоматически после изменений')),
                G.status !== 'off' ? h('p', { class: 'muted small' }, 'Последняя синхронизация: ' + U.fmtTime(G.lastSync) + (G.message ? ' · ' + G.message : '')) : null)),

        h('section', { class: 'st-card' },
          h('h3', null, U.ic(U.G.settings, 'tile'), 'Обслуживание'),
          h('div', { class: 'row gap wrap' },
            h('button', { class: 'btn', onClick: async () => { const n = await Img.gc(Store.referencedImages()); UI.toast(n ? `Удалено неиспользуемых картинок: ${n}` : 'Лишних картинок нет'); draw(); } }, 'Очистить неиспользуемые картинки'))));
    }
    draw();
    return m;
  }

  /* ---------- Выбор места хранения (приложение .exe) ---------- */
  async function openStorageSetup(first = false) {
    const D = Sync.Disk;
    const tg = Sync.Tg.available;
    let info = { documents: '', suggestions: [] };
    if (!tg) { try { info = await Sync.Native.call('info'); } catch (e) { UI.toast(e.message, { type: 'error' }); } }
    const opts = [];
    if (Sync.GDrive.native) opts.push({ kind: 'google', title: 'Google Диск (вход через аккаунт)', hint: 'Доски, описания и картинки синхронизируются между всеми вашими устройствами через Google Диск.', badge: ['все устройства', 'ok'] });
    if (info.documents) opts.push({ kind: 'local', title: 'На этом компьютере', path: Sync.join(info.documents, 'EasyTierLister'), hint: 'Папка «Документы\\EasyTierLister» создастся автоматически.', badge: ['рекомендуется', 'ok'] });
    (info.suggestions || []).forEach(s => opts.push({ kind: s.kind, title: s.name, path: Sync.join(s.path, 'EasyTierLister'), hint: 'Облако само синхронизирует папку между устройствами.', badge: ['облако', 'ok'] }));
    if (!tg) opts.push({ kind: 'pick', title: 'Выбрать папку…', hint: 'Любая папка: другой диск, флешка, облако. Внутри создастся папка «EasyTierLister».' });
    opts.push({ kind: 'none', title: 'Только внутри приложения', hint: 'Без файлов на диске. Для резервной копии используйте экспорт.', badge: ['без папки', ''] });

    const iconOf = k => (k === 'local' || k === 'pick') ? G.folder : k === 'none' ? G.list : G.cloud;
    const m = UI.modal({
      title: first ? 'Где хранить тирлисты?' : 'Место хранения', wide: true, cls: 'setup-modal',
      body: [
        h('p', { class: 'confirm-text' }, 'Тирлисты всегда хранятся в приложении, а копия сохраняется туда, куда вы выберете. С Google они будут одинаковыми на всех устройствах, а папка на диске хранит их обычными файлами.'),
        h('div', { class: 'opt-list' }, opts.map(o => h('button', { class: 'opt-row' + (D.path && o.path && o.path.toLowerCase() === D.path.toLowerCase() ? ' on' : ''), onClick: () => choose(o) },
          ic(iconOf(o.kind), 'tile'),
          h('div', { class: 'opt-text' },
            h('div', { class: 'opt-title' }, o.title),
            o.path ? h('div', { class: 'opt-path' }, o.path) : null,
            h('div', { class: 'opt-hint' }, o.hint)),
          o.badge ? h('span', { class: 'badge ' + o.badge[1] }, o.badge[0]) : null,
          ic(G.fwd, 'opt-go')))),
      ],
      footer: first ? [h('span', { class: 'muted small' }, 'Место можно поменять позже: «Хранилище» в левой панели.'), h('div', { class: 'spacer' }),
        h('button', { class: 'btn ghost', onClick: () => choose(opts[opts.length - 1]) }, 'Пропустить')] : null,
    });

    async function choose(o) {
      try {
        if (o.kind === 'google') {
          m.close();
          await DB.put('kv', 'storage:chosen', true);
          googleLogin();
          return;
        }
        if (o.kind === 'none') {
          if (D.path) await D.disconnect();
          await DB.put('kv', 'storage:chosen', true);
          m.close();
          UI.toast('Данные хранятся внутри приложения');
          return;
        }
        let path = o.path;
        if (o.kind === 'pick') {
          const picked = await Sync.Native.call('pickFolder', { initial: info.documents, title: I18n.tr('Выберите папку для тирлистов') });
          if (!picked) return;
          const ours = /(^|\\)(EasyTierLister|EasyTierLister)$/i.test(picked) || await Sync.Native.call('exists', { path: Sync.join(picked, 'tierlists-state.json') });
          path = ours ? picked : Sync.join(picked, 'EasyTierLister');
        }
        m.close();
        await DB.put('kv', 'storage:chosen', true);
        const r = await D.connectPath(path);
        if (r !== 'error' && r !== 'conflict') UI.toast('Данные сохраняются в ' + path);
      } catch (e) { UI.toast(e.message, { type: 'error' }); }
    }
  }

  /* ---------- Google Диск: вход через аккаунт (в EasyTierLister.exe) ---------- */
  async function googleLogin() {
    const Gd = Sync.GDrive;
    if (Sync.Tg.available) {
      if (!Gd.configured) { UI.toast('Вход через Google ещё не настроен на сервере', { type: 'error' }); return; }
      UI.toast('Сейчас откроется браузер. Войдите в Google и вернитесь в Telegram', { timeout: 8000 });
    } else {
      if (!Gd.configured) { openGoogleKeySetup(); return; }
      UI.toast('Сейчас откроется браузер. Войдите в Google и вернитесь в приложение', { timeout: 6000 });
    }
    try {
      const r = await Gd.login();
      if (r !== 'error') UI.toast('Google Диск подключён' + (Gd.email ? ': ' + Gd.email : ''));
    } catch (e) { UI.toast(e.message, { type: 'error' }); }
  }

  function openGoogleKeySetup() {
    const steps = [
      ['Откройте Google Cloud и создайте проект', 'Любое название, например «EasyTierLister».'],
      ['Включите Google Drive API', 'Меню ☰ → APIs & Services → Library → найдите «Google Drive API» → Enable.'],
      ['Google Auth Platform → Get started', 'Раньше это называлось «OAuth consent screen». В мастере: App information: название и почта. Audience: External. Contact information: почта → Create.'],
      ['Clients → Create client', 'Application type: Desktop app → Create → Download JSON. Это и есть ключ.'],
      ['Audience → Publish app', 'Иначе Google будет требовать вход заново каждые 7 дней. Проверка Google не нужна, приложение видит только свои файлы.'],
      ['Выберите скачанный файл ниже', 'Файл называется примерно client_secret_….json.'],
    ];
    const m = UI.modal({
      title: 'Подключение Google', wide: true,
      body: [
        h('p', { class: 'confirm-text' }, 'Google требует, чтобы каждое приложение было зарегистрировано владельцем. Это нужно сделать один раз, дальше все будут входить обычной кнопкой «Войти через Google».'),
        h('ol', { class: 'g-steps' }, steps.map(([t, d]) => h('li', null, h('b', null, t), h('span', null, d)))),
        h('p', { class: 'muted small' }, 'Нет пункта External? Значит, вы вошли рабочим аккаунтом Google Workspace. Войдите обычной почтой Gmail (или выберите Internal: тогда входить смогут только аккаунты вашей организации).'),
      ],
      footer: [
        h('a', { class: 'btn', href: 'https://console.cloud.google.com/auth/overview', target: '_blank', rel: 'noopener' }, U.ic(U.G.cloud), ' Открыть Google Cloud'),
        h('div', { class: 'spacer' }),
        h('button', { class: 'btn primary', onClick: async () => {
          const [f] = await U.pickFiles('.json,application/json', false);
          if (!f) return;
          try {
            await Sync.GDrive.configure(await f.text());
            m.close();
            UI.toast('Ключ сохранён');
            googleLogin();
          } catch (e) { UI.toast(e.message, { type: 'error' }); }
        } }, 'Выбрать файл ключа…'),
      ],
    });
  }

  function googleSection(Gd) {
    const signed = Gd.signedIn;
    return h('section', { class: 'st-card' },
      h('h3', null, U.ic(U.G.cloud, 'tile'), 'Google Диск', statusBadge(Gd)),
      h('p', { class: 'muted small' }, 'Доски, описания, теги, рейтинги и картинки синхронизируются через ваш Google Диск, в папку «EasyTierLister». Тирлисты будут на всех ваших компьютерах и на телефоне. Приложение видит на Диске только свои файлы.'),
      Sync.Native.available ? h('p', { class: 'muted small' }, h('span', null, 'Те же тирлисты можно открыть в Telegram, если войти там в этот же аккаунт Google:'), ' ', extLink(BOT_URL, '@EasyTierLister_bot')) : null,
      Sync.Tg.available ? h('p', { class: 'muted small' }, h('span', null, 'Есть программа для Windows. Если войти в ней в этот же аккаунт Google, тирлисты будут одинаковыми:'), ' ', extLink(RELEASES_URL, 'EasyTierLister.exe')) : null,
      !Gd.configured && Sync.Tg.available
        ? h('div', { class: 'row gap wrap' }, h('span', { class: 'muted' }, 'Не удалось связаться с сервером входа'),
            h('button', { class: 'btn', onClick: () => Gd.refreshStatus() }, U.ic(U.G.restart), ' Повторить'))
      : !Gd.configured
        ? h('div', { class: 'row gap wrap' }, h('button', { class: 'btn primary', onClick: () => openGoogleKeySetup() }, 'Подключить Google…'))
        : h('div', { class: 'row gap wrap' },
            signed && Gd.email ? h('span', { class: 'pill' }, Gd.email) : null,
            signed
              ? h('button', { class: 'btn', onClick: () => Sync.sync(Gd) }, U.ic(U.G.sync), ' Синхронизировать')
              : h('button', { class: 'btn primary', onClick: () => googleLogin() }, 'Войти через Google'),
            signed ? addNewBtn(Gd, 'Добавить новое из облака') : null,
            signed ? h('button', { class: 'btn ghost', onClick: () => signOut(Gd) }, 'Выйти') : null),
      Gd.configured && signed ? h('label', { class: 'radio' }, h('input', { type: 'checkbox', checked: Gd.auto, onChange: e => Gd.setAuto(e.target.checked) }), h('span', null, 'Синхронизировать автоматически после изменений')) : null,
      Gd.configured && signed ? policyRow(Gd) : null,
      Gd.configured && signed ? h('p', { class: 'muted small' }, 'Последняя синхронизация: ' + U.fmtTime(Gd.lastSync) + (Gd.message ? ' · ' + Gd.message : '')) : null,
      Gd.configured && !signed && !Sync.Tg.available ? h('p', null, h('button', { class: 'link-btn', onClick: () => openGoogleKeySetup() }, 'Заменить ключ приложения…')) : null);
  }

  function diskSection(D, m) {
    return h('section', { class: 'st-card' },
      h('h3', null, U.ic(U.G.folder, 'tile'), 'Папка на диске', statusBadge(D)),
      h('p', { class: 'muted small' }, D.path
        ? 'Доски, описания и картинки сохраняются в эту папку. Если положить её в облако, тирлисты будут на всех устройствах.'
        : 'Сейчас данные хранятся только внутри приложения. Выберите папку, она создастся сама.'),
      D.path ? h('p', null, h('span', { class: 'pill' }, D.path)) : null,
      h('div', { class: 'row gap wrap' },
        h('button', { class: 'btn' + (D.path ? '' : ' primary'), onClick: () => { m.close(); openStorageSetup(false); } }, D.path ? 'Изменить место' : 'Выбрать место…'),
        D.path ? h('button', { class: 'btn', onClick: () => Sync.sync(D) }, U.ic(U.G.sync), ' Синхронизировать') : null,
        D.path ? addNewBtn(D, 'Добавить новое') : null,
        D.path ? h('button', { class: 'btn', onClick: () => D.openInExplorer() }, U.ic(U.G.folder), ' Открыть папку') : null,
        D.path ? h('button', { class: 'btn ghost', onClick: () => D.disconnect() }, 'Отключить') : null),
      D.path ? policyRow(D) : null,
      D.path ? h('p', { class: 'muted small' }, 'Последняя синхронизация: ' + U.fmtTime(D.lastSync) + (D.message ? ' · ' + D.message : '')) : null);
  }

  // Что делать, если данные изменились и здесь, и в облаке
  function policyRow(p) {
    const sel = h('select', { class: 'input select', onChange: e => Sync.setPolicy(p, e.target.value) },
      [['', 'Спрашивать'], ...Sync.POLICIES].map(([v, label]) => h('option', { value: v }, label)));
    sel.value = p.policy || '';
    return h('label', { class: 'policy-row' }, h('span', { class: 'muted small' }, 'Если данные изменились и здесь, и в облаке'), sel);
  }

  function statusBadge(p) {
    const map = {
      off: ['off', 'не подключено'], ok: ['ok', 'подключено'], 'needs-permission': ['warn', 'нужно разрешение'],
      'needs-login': ['warn', 'нужно войти'], conflict: ['warn', 'конфликт'], error: ['err', 'ошибка'],
    };
    const [cls, label] = p.busy ? ['busy', 'синхронизация…'] : (map[p.status] || ['off', p.status]);
    return h('span', { class: 'badge ' + cls }, label);
  }

  // Кнопка аккаунта Google внизу боковой панели
  function renderAccount() {
    const el = $('#account');
    el.innerHTML = '';
    const Gd = Sync.GDrive;
    if (!Gd.native) return;
    const signed = Gd.signedIn;
    let sub = 'Синхронизация на всех устройствах';
    if (Gd.status === 'needs-login') sub = 'Нужно войти снова';
    else if (signed) {
      sub = Gd.busy ? 'Синхронизация…'
        : Gd.status === 'conflict' ? 'Конфликт: нажмите, чтобы решить'
        : Gd.status === 'error' ? 'Ошибка синхронизации'
        : 'Синхронизировано ' + U.fmtTime(Gd.lastSync);
    }
    el.appendChild(h('button', {
      class: 'account-btn' + (signed ? ' on' : ''), title: signed ? 'Google Диск: настройки синхронизации' : 'Войти через Google',
      onClick: () => {
        if (!signed) googleLogin();
        else if (Gd.status === 'conflict') Sync.sync(Gd);
        else openStorage();
      },
    },
      h('span', { class: 'acc-avatar' }, signed && Gd.email ? Gd.email[0].toUpperCase() : ic(G.cloud)),
      h('span', { class: 'acc-text' },
        h('span', { class: 'acc-title' }, signed ? (Gd.email || 'Google Диск') : 'Войти через Google'),
        h('span', { class: 'acc-sub' + (Gd.status === 'error' || Gd.status === 'conflict' || Gd.status === 'needs-login' ? ' warn' : '') }, sub))));
  }

  function renderSyncState() {
    renderAccount();
    const st = Sync.overallStatus();
    const dot = $('#sync-dot');
    dot.className = 'dot ' + st;
    dot.title = { local: 'Только локально', ok: 'Синхронизировано', busy: 'Синхронизация…', warn: 'Требует внимания' }[st];
    const banner = $('#sync-banner');
    banner.innerHTML = '';
    const p = Sync.providers.find(x => ['conflict', 'needs-permission', 'needs-login'].includes(x.status));
    if (!p) { bannerClosed = ''; banner.classList.add('hidden'); return; }
    if (bannerClosed === p.key + ':' + p.status) { banner.classList.add('hidden'); return; }
    banner.classList.remove('hidden');
    const text = { conflict: `${p.name}: данные изменились и здесь, и в облаке.`, 'needs-permission': `${p.name}: браузер просит снова разрешить доступ к папке.`, 'needs-login': `${p.name}: нужно снова войти.` }[p.status];
    const act = { conflict: ['Разобраться', () => Sync.sync(p)], 'needs-permission': ['Разрешить', () => p.reauth()], 'needs-login': ['Войти', () => googleLogin()] }[p.status];
    banner.append(U.ic(U.G.cloud), h('span', null, text), h('button', { class: 'btn small primary', onClick: act[1] }, act[0]), h('button', { class: 'icon-btn sm', title: 'Скрыть', onClick: () => { bannerClosed = p.key + ':' + p.status; banner.classList.add('hidden'); } }, '✕'));
  }
  let bannerClosed = ''; // какую плашку закрыли крестиком (провайдер и состояние)

  /* ================= Теги ================= */
  function openTags() {
    const body = h('div', { class: 'tags-manager' });
    const m = UI.modal({ title: 'Теги', body, onClose: () => off() });
    const off = Store.on(() => draw());
    const newInp = h('input', { class: 'input grow', placeholder: 'Новый тег, например: песни' });
    newInp.addEventListener('keydown', e => { if (e.key === 'Enter') { Store.ensureTag(newInp.value); newInp.value = ''; } });
    function draw() {
      if (U.pickingColor(body)) return; // перерисуем, когда выбор цвета закроют
      const s = Store.get();
      const counts = {};
      s.boards.forEach(b => Object.values(b.items).forEach(it => it.tags.forEach(t => { counts[t] = (counts[t] || 0) + 1; })));
      const focusedId = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.tagname;
      body.innerHTML = '';
      body.append(
        h('p', { class: 'muted small' }, 'Теги общие для всех досок, по ним удобно объединять тирлисты и фильтровать: #песни, #фильмы, #2026… Тег можно добавить в окне карточки или строкой «Название #тег» при быстром добавлении.'),
        h('div', { class: 'row gap' }, newInp, h('button', { class: 'btn primary', onClick: () => { Store.ensureTag(newInp.value); newInp.value = ''; } }, 'Добавить')),
        h('div', { class: 'tag-rows' }, s.tags.map(t => h('div', { class: 'tag-row' },
          h('input', { type: 'color', value: t.color, onInput: e => Store.updateTag(t.id, { color: e.target.value }), onChange: e => { e.target.blur(); draw(); } }),
          h('input', { class: 'input grow', value: t.name, dataset: { tagname: t.id }, onChange: e => { const v = e.target.value.trim().replace(/^#/, ''); if (v) Store.updateTag(t.id, { name: v }); } }),
          h('span', { class: 'muted small' }, (counts[t.id] || 0) + ' шт.'),
          h('button', { class: 'icon-btn', title: 'Фильтровать по тегу', onClick: () => { m.close(); setFilter(tagToken(t.name)); } }, ic(G.search)),
          h('button', { class: 'icon-btn', title: 'Удалить тег', onClick: async () => { if (await UI.confirm(`Удалить тег «${t.name}»? Он снимется со всех карточек.`, { ok: 'Удалить', danger: true })) Store.deleteTag(t.id); } }, ic(G.del))))));
      if (focusedId) { const el = body.querySelector(`[data-tagname="${focusedId}"]`); if (el) el.focus(); }
    }
    draw();
  }

  function updateTagDatalist() {
    const dl = $('#tag-datalist');
    dl.innerHTML = '';
    Store.get().tags.forEach(t => dl.appendChild(h('option', { value: t.name })));
  }

  /* ================= Настройки ================= */
  let nativeInfo = null;   // { gpu, dataDir } из EasyTierLister.exe
  let gpuPending = null;   // выбранное значение аппаратного ускорения до перезапуска

  /* ---------- масштаб интерфейса: на этом устройстве, Ctrl+колесо и Ctrl+плюс/минус/0 ---------- */
  // Пока масштаб не меняли вручную, он подбирается под экран: до 1920 логических точек - 100%,
  // на экранах больше интерфейс плавно крупнее (до 150%), чтобы не выглядел мелким. Ctrl 0 - снова автоматический
  const ZOOMS = [0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
  let zoomVal = null; // проценты в открытых настройках
  let autoZoomValue = 1; // считается при запуске, пока масштаб окна ещё 100%
  function savedZoom() {
    try { const z = parseFloat(localStorage.getItem('etl-zoom')); return z >= 0.5 && z <= 2 ? z : null; } catch (e) { return null; }
  }
  const getZoom = () => savedZoom() || autoZoomValue;
  const zoomLabel = z => (savedZoom() ? '' : I18n.tr('Авто') + ' · ') + Math.round(z * 100) + '%';
  // z = null - вернуть автоматический
  function applyZoom(z, save = true) {
    if (!Sync.Native.available) return 1;
    if (z == null) { try { localStorage.removeItem('etl-zoom'); } catch (e) { /* ignore */ } z = autoZoomValue; save = false; }
    z = Math.round(U.clamp(+z || 1, 0.5, 2) * 100) / 100;
    if (save) { try { localStorage.setItem('etl-zoom', String(z)); } catch (e) { /* ignore */ } }
    Sync.Native.call('setZoom', { value: z }).catch(() => {});
    if (zoomVal && zoomVal.isConnected) zoomVal.textContent = zoomLabel(z);
    return z;
  }
  function stepZoom(dir) {
    const cur = getZoom();
    let i = ZOOMS.findIndex(x => x >= cur - 0.001);
    if (i < 0) i = ZOOMS.length - 1;
    const next = dir === 0 ? null : dir > 0 ? ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS[i] > cur + 0.001 ? i : i + 1)] : ZOOMS[Math.max(0, i - 1)];
    const z = applyZoom(next);
    UI.toast(h('span', null, h('span', null, 'Масштаб'), ': ' + zoomLabel(z)), { timeout: 1200 });
  }
  function setupZoom() {
    if (!Sync.Native.available) return;
    autoZoomValue = Math.round(U.clamp((screen.width || 1920) / 1920, 1, 1.5) * 20) / 20; // шаг 5%
    applyZoom(getZoom(), false);
    let acc = 0;
    // встроенный масштаб окна выключен, поэтому событие можно не отменять - прокрутку не тормозим
    window.addEventListener('wheel', e => {
      if (!e.ctrlKey) return;
      acc += e.deltaY;
      if (Math.abs(acc) >= 60) { stepZoom(acc < 0 ? 1 : -1); acc = 0; }
    }, { passive: true });
    document.addEventListener('keydown', e => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const dir = e.key === '=' || e.key === '+' || e.code === 'NumpadAdd' ? 1 : e.key === '-' || e.code === 'NumpadSubtract' ? -1 : e.key === '0' || e.code === 'Numpad0' ? 0 : null;
      if (dir == null) return;
      e.preventDefault();
      stepZoom(dir);
    }, true);
  }
  function zoomControl() {
    zoomVal = h('button', { class: 'btn zoom-val', title: 'Вернуть автоматический (Ctrl 0)', onClick: () => stepZoom(0), textContent: zoomLabel(getZoom()) });
    return h('div', { class: 'zoom-ctl' },
      h('button', { class: 'btn', title: 'Мельче (Ctrl -)', onClick: () => stepZoom(-1) }, '−'), zoomVal,
      h('button', { class: 'btn', title: 'Крупнее (Ctrl +)', onClick: () => stepZoom(1) }, '+'));
  }

  const cleanNick = v => Online.cleanName(v);
  function nicknameInput() {
    return h('input', { class: 'input nick-input', maxLength: String(Online.NAME_MAX), placeholder: 'Например: Ника', value: Store.get().settings.nickname || '',
      onChange: e => { const v = cleanNick(e.target.value); e.target.value = v; Store.setSyncedSetting('nickname', v); } });
  }
  // Никнейм для игры с другом: если не задан - спросить один раз
  async function askNickname() {
    const cur = cleanNick(Store.get().settings.nickname);
    if (cur) return cur;
    const v = cleanNick(await UI.prompt('Как вас будут видеть другие игроки?', '', { title: 'Никнейм', placeholder: 'Например: Ника', ok: 'Сохранить' }));
    if (v) Store.setSyncedSetting('nickname', v);
    return v;
  }

  function setMotion(v) {
    try { localStorage.setItem('etl-motion', v); } catch (e) { /* ignore */ }
    document.documentElement.dataset.motion = v;
  }

  function segControl(options, value, onPick) {
    const idx = Math.max(0, options.findIndex(o => o[0] === value));
    const seg = h('div', { class: 'segment slide', style: { '--seg-n': options.length, '--seg-i': idx } },
      options.map(([v, label], i) => h('button', { class: i === idx ? 'on' : '', onClick: () => {
        seg.style.setProperty('--seg-i', i);
        seg.querySelectorAll('button').forEach((x, j) => x.classList.toggle('on', j === i));
        onPick(v);
      } }, label)));
    return seg;
  }

  function toggleSwitch(on, onChange) {
    const sw = h('button', { class: 'switch' + (on ? ' on' : ''), role: 'switch', 'aria-checked': on ? 'true' : 'false', onClick: () => {
      const v = !sw.classList.contains('on');
      sw.classList.toggle('on', v);
      sw.setAttribute('aria-checked', v ? 'true' : 'false');
      onChange(v);
    } }, h('i'));
    return sw;
  }

  function openSettings() {
    const body = h('div', { class: 'settings' });
    const m = UI.modal({ title: 'Настройки', wide: true, cls: 'settings-modal', body, onClose: () => off() });
    const off = Sync.onStatus(() => drawAccount());
    const row = (icon, title, desc, ...ctl) => h('div', { class: 'set-row' }, ic(icon, 'tile'),
      h('div', { class: 'set-text' }, h('div', { class: 'set-title' }, title), desc ? h('div', { class: 'set-desc' }, desc) : null),
      h('div', { class: 'set-ctl' }, ctl));
    const group = (title, ...rows) => h('section', { class: 'set-group' }, h('div', { class: 'set-group-title' }, title), h('div', { class: 'set-card' }, rows));
    const s = Store.get();

    const langSel = h('select', { class: 'input select', value: I18n.lang, onChange: e => I18n.setLang(e.target.value) },
      I18n.LANGS.map(l => h('option', { value: l.code, textContent: l.name })));

    // Аппаратное ускорение (только в EasyTierLister.exe)
    let perf = null;
    if (Sync.Native.available) {
      const gpuNote = h('div', { class: 'set-note hidden' }, ic(G.info), h('span', null, 'Нужен перезапуск приложения'), h('div', { class: 'spacer' }),
        h('button', { class: 'btn small primary', onClick: () => Sync.Native.call('restart').catch(e => UI.toast(e.message, { type: 'error' })) }, ic(G.restart), ' Перезапустить'));
      const cur = gpuPending != null ? gpuPending : (nativeInfo ? (nativeInfo.gpuSaved != null ? nativeInfo.gpuSaved : nativeInfo.gpu) : true);
      if (nativeInfo && cur !== nativeInfo.gpu) gpuNote.classList.remove('hidden');
      perf = group('Производительность',
        row(G.speed, 'Аппаратное ускорение', 'Интерфейс рисует видеокарта, так плавнее. Выключите, если окно мерцает, тормозит или видеокарта слабая.',
          toggleSwitch(cur, async v => {
            try {
              await Sync.Native.call('setNative', { gpu: v });
              gpuPending = v;
              gpuNote.classList.toggle('hidden', !!nativeInfo && v === nativeInfo.gpu);
            } catch (e) { UI.toast(e.message, { type: 'error' }); }
          })),
        gpuNote);
    }

    const accountBox = h('div', { class: 'set-slot' });
    function drawAccount() {
      const Gd = Sync.GDrive;
      if (!Gd.native) return;
      const signed = Gd.signedIn;
      accountBox.innerHTML = '';
      accountBox.appendChild(row(G.cloud, 'Аккаунт Google',
        signed ? (Gd.email || 'Google Диск') : (Gd.status === 'needs-login' ? 'Нужно войти снова' : 'не выполнен вход'),
        signed ? h('button', { class: 'btn', onClick: () => Sync.sync(Gd) }, ic(G.sync), ' Синхронизировать') : null,
        signed ? addNewBtn(Gd, 'Добавить новое') : null,
        signed ? h('button', { class: 'btn ghost', onClick: () => signOut(Gd) }, 'Выйти')
          : h('button', { class: 'btn primary', onClick: () => googleLogin() }, 'Войти через Google')));
    }
    drawAccount();

    U.append(body, [
      group('Внешний вид',
        row(G.globe, 'Язык интерфейса', 'Окно перезагрузится, данные не пострадают.', langSel),
        row(G.theme, 'Тема', null, segControl([['dark', 'Тёмная'], ['light', 'Светлая'], ['system', 'Как в системе']], s.settings.theme || 'dark', v => Store.setSetting('theme', v))),
        row(G.motion, 'Анимации', 'Чем меньше анимаций, тем меньше нагрузка на компьютер.', segControl([['full', 'Плавные'], ['reduced', 'Минимум'], ['off', 'Выкл.']], motion(), setMotion)),
        Sync.Native.available ? row(G.search, 'Масштаб', 'Размер всего интерфейса на этом устройстве. Сам подбирается под экран, пока его не меняли. Также Ctrl и колёсико мыши, Ctrl + и Ctrl -.', zoomControl()) : null),
      perf,
      group('Данные и аккаунт',
        Sync.GDrive.native ? accountBox : null,
        row(G.person, 'Никнейм', 'Так вас видят другие игроки, например в «Дураке» с другом. Сохраняется вместе с тирлистами и приходит на другие устройства через Google.', nicknameInput()),
        row(G.folder, 'Хранилище', 'Хранилище, синхронизация, экспорт и импорт', h('button', { class: 'btn', onClick: () => { m.close(); openStorage(); } }, 'Открыть')),
        row(G.tag, 'Теги', null, h('button', { class: 'btn', onClick: () => { m.close(); openTags(); } }, 'Открыть')),
        row(G.del, 'Удалить все данные', Sync.Native.available ? 'Тирлисты, файлы на Google Диске, вход в Google и сама программа' : 'Тирлисты, файлы на Google Диске и вход в Google',
          h('button', { class: 'btn danger', onClick: () => { m.close(); openWipe(); } }, 'Удалить…'))),
      group('О программе',
        row(G.keyboard, 'Горячие клавиши и подсказки', null, h('button', { class: 'btn', onClick: () => { m.close(); openHelp(); } }, 'Открыть')),
        row(G.lock, 'Конфиденциальность', 'Какие данные хранит приложение и где', h('button', { class: 'btn', onClick: () => openPrivacy() }, 'Открыть')),
        h('div', { class: 'set-about' },
          U.logoMark(),
          h('div', { class: 'set-text' },
            h('div', { class: 'set-title' }, 'EasyTierLister'),
            h('div', { class: 'set-desc' }, 'Лёгкое приложение для тирлистов. Работает без интернета, данные остаются у вас.'),
            h('div', { class: 'set-desc' }, h('span', null, 'Версия'), ' ' + APP_VERSION)),
          nativeInfo && nativeInfo.dataDir ? h('button', { class: 'btn', onClick: () => Sync.Native.call('openFolder', { path: nativeInfo.dataDir }) }, ic(G.folder), ' Папка данных приложения') : null))]);
  }

  /* ================= Полное удаление данных ================= */
  function openWipe() {
    const Gd = Sync.GDrive, native = Sync.Native.available, tg = Sync.Tg.available;
    const gOn = Gd.status !== 'off';
    const gReady = Gd.signedIn;
    const folderPath = native ? Sync.Disk.path : (Sync.Folder.handle ? Sync.Folder.label : '');
    const opt = { drive: gReady, google: gOn, folder: !!folderPath, exe: false };
    // locked: пункт всегда удаляется (галочку снять нельзя)
    const check = (key, title, desc, locked) => {
      const lock = !key || !!locked;
      return h('label', { class: 'wipe-opt' + (lock ? ' locked' : '') },
        h('input', { type: 'checkbox', checked: lock ? true : opt[key], disabled: lock, onChange: e => { opt[key] = e.target.checked; } }),
        h('span', null, h('b', null, title), desc ? h('span', { class: 'muted small' }, desc) : null));
    };
    const m = UI.modal({
      title: 'Удалить все данные', cls: 'wipe-modal',
      body: [
        h('p', null, 'Здесь можно удалить всё, что EasyTierLister хранит о вас. Отменить это будет нельзя.'),
        h('p', { class: 'muted small' }, h('span', null, 'Если хотите оставить себе копию, сначала сохраните её:'), ' ',
          h('button', { class: 'link-btn', onClick: () => Sync.exportFile() }, 'Экспорт всего (.json)')),
        check(null, 'Тирлисты, картинки и настройки в приложении', null),
        gReady ? check('drive', 'Файлы на Google Диске', 'Папка «EasyTierLister» со всем содержимым') : null,
        // в exe ключ входа лежит в папке данных, которая удаляется целиком, поэтому выход из Google обязателен
        gOn ? check('google', tg ? 'Вход в Google и привязка в боте' : 'Вход в Google', 'Выйти и отозвать доступ приложения к аккаунту', native) : null,
        folderPath ? check('folder', 'Файлы в папке на диске', folderPath) : null,
        native ? check('exe', 'Сам файл EasyTierLister.exe', 'Программа закроется и удалит себя') : null,
        gReady ? h('p', { class: 'muted small' }, 'Если вы вошли в этот аккаунт Google на другом устройстве, удалите данные и там. Иначе оно снова загрузит свою копию на Диск.') : null,
      ],
      footer: [
        h('button', { class: 'btn', onClick: () => m.close() }, 'Отмена'),
        h('button', { class: 'btn danger', onClick: () => run() }, 'Удалить…'),
      ],
    });
    async function run() {
      const ok = await UI.confirm('Вы действительно хотите всё удалить? Восстановить данные будет нельзя.', { ok: 'Да, удалить всё', danger: true, title: 'Удалить все данные?' });
      if (!ok) return;
      m.close();
      const wait = UI.modal({ title: null, cls: 'small', body: h('p', { class: 'confirm-text' }, 'Удаление…') });
      const errors = await Sync.wipe(opt);
      wait.close();
      if (errors.length) await UI.confirm('Не всё удалось удалить: ' + errors.join('; '), { ok: 'Продолжить', cancel: null, title: 'Удаление' });
      if (native) {
        try { if ((await Sync.Native.call('wipeAndExit', { exe: opt.exe })) === 'test') { window.__wiped = errors; return; } } catch (e) { UI.toast(e.message, { type: 'error' }); }
        return;
      }
      UI.toast('Все данные удалены');
      setTimeout(() => location.reload(), 1200);
    }
  }

  /* ================= Политика конфиденциальности ================= */
  function openPrivacy() {
    const P = Privacy.get();
    // ссылки в тексте делаем кликабельными
    const para = text => h('p', { 'data-no-i18n': '' }, text.split(/(https:\/\/\S+?)(?=[\s.,]*(?:\s|$))/).map((part, i) =>
      i % 2 ? extLink(part, part.replace(/^https:\/\//, '')) : part));
    UI.modal({
      title: P.title, wide: true, cls: 'privacy-modal',
      body: [
        h('p', { class: 'muted small' }, P.updated),
        ...P.s.map(([head, text]) => h('section', { class: 'privacy-sec' }, h('h3', null, head), para(text))),
      ],
    });
  }

  /* ================= Справка ================= */
  function openHelp() {
    const rows = [
      ['Ctrl+V', 'вставить картинку / ссылки / список названий (в тир под курсором или в неразобранное)'],
      ['Перетаскивание', 'карточки между тирами; файлы и ссылки из браузера прямо на доску'],
      ['Клик по карточке', 'открыть: описание «почему это место», теги, ссылки, картинка'],
      ['Ctrl+Z / Ctrl+Shift+Z', 'отменить / повторить'],
      ['Ctrl+F или /', 'фильтр'],
      ['N', 'новая карточка'],
      ['B', 'битва карточек'],
      ['← →', 'предыдущая / следующая карточка в её окне'],
      ['Delete', 'удалить карточку под фокусом'],
      ['Esc', 'закрыть окно'],
    ];
    UI.modal({
      title: 'Подсказки', wide: true,
      body: [
        h('table', { class: 'help-table' }, rows.map(([a, c]) => h('tr', null, h('td', null, h('kbd', null, a)), h('td', null, c)))),
        h('p', { class: 'muted small' }, 'Быстрое добавление понимает строки вида «Название #тег #тег2» и «Название | https://ссылка». Для ссылок YouTube, Spotify, SoundCloud и Vimeo название и обложка подтягиваются автоматически.'),
        h('p', null, h('button', { class: 'link-btn', onClick: filterHelp }, 'Синтаксис умного фильтра →')),
      ],
    });
  }

  /* ================= PNG ================= */
  async function exportPng(b) {
    UI.toast('Готовлю картинку…', { timeout: 1500 });
    const W = 1600, pad = 24, gap = 6, cs = 120;
    const lw = Math.max(110, Math.round((b.labelWidth || 110) * 1.2));
    const perRow = Math.max(1, Math.floor((W - pad * 2 - lw - gap) / (cs + gap)));
    const headH = b.subtitle ? 120 : 96;
    const rows = b.tiers.map(t => Math.max(1, Math.ceil(t.items.length / perRow)));
    const H = pad + headH + rows.reduce((a, r) => a + r * (cs + gap) + gap + 4, 0) + pad + 24;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#121319'; g.fillRect(0, 0, W, H);

    const load = src => (src ? Img.load(src, { cors: true }).catch(() => null) : Promise.resolve(null));
    const cover = await load(Img.urlSync(b.cover));
    if (cover) {
      const ch = pad + headH;
      Img.drawCover(g, cover, 0, 0, W, ch, (b.coverPos == null ? 50 : b.coverPos) / 100);
      const gr = g.createLinearGradient(0, 0, 0, ch);
      gr.addColorStop(0, 'rgba(18,19,25,.2)'); gr.addColorStop(1, 'rgba(18,19,25,.92)');
      g.fillStyle = gr; g.fillRect(0, 0, W, ch);
    }
    g.fillStyle = '#fff'; g.font = '700 44px system-ui, Segoe UI, sans-serif'; g.textBaseline = 'top';
    g.fillText(b.title, pad, pad + 8, W - pad * 2);
    if (b.subtitle) { g.fillStyle = 'rgba(255,255,255,.7)'; g.font = '400 24px system-ui, Segoe UI, sans-serif'; g.fillText(b.subtitle, pad, pad + 66, W - pad * 2); }

    let y = pad + headH;
    const inks = U.inkFor(b.tiers.map(t => t.color));
    for (let ti = 0; ti < b.tiers.length; ti++) {
      const t = b.tiers[ti];
      const rh = rows[ti] * (cs + gap) + gap;
      g.fillStyle = '#1b1c25'; roundRect(g, pad, y, W - pad * 2, rh, 10); g.fill();
      g.fillStyle = t.color; roundRect(g, pad, y, lw, rh, 10); g.fill();
      g.fillStyle = inks[ti]; g.textAlign = 'center'; g.textBaseline = 'middle';
      let fs = 40; g.font = `700 ${fs}px system-ui, Segoe UI, sans-serif`;
      while (g.measureText(t.label).width > lw - 16 && fs > 12) { fs -= 2; g.font = `700 ${fs}px system-ui, Segoe UI, sans-serif`; }
      g.fillText(t.label, pad + lw / 2, y + rh / 2);
      g.textAlign = 'left'; g.textBaseline = 'top';
      for (let i = 0; i < t.items.length; i++) {
        const it = b.items[t.items[i]];
        const x = pad + lw + gap + (i % perRow) * (cs + gap);
        const yy = y + gap + Math.floor(i / perRow) * (cs + gap);
        const im = await load(Img.urlSync(it.image) || it.imageUrl);
        g.save(); roundRect(g, x, yy, cs, cs, 8); g.clip();
        if (im) Img.drawCover(g, im, x, yy, cs, cs);
        else { g.fillStyle = `hsl(${U.hashHue(it.title || it.id)} 45% 32%)`; g.fillRect(x, yy, cs, cs); }
        if (it.title && (!im || b.captions !== 'none')) {
          if (im) { const gr = g.createLinearGradient(0, yy + cs * 0.55, 0, yy + cs); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.85)'); g.fillStyle = gr; g.fillRect(x, yy + cs * 0.5, cs, cs * 0.5); }
          g.fillStyle = '#fff'; g.font = '600 14px system-ui, Segoe UI, sans-serif';
          wrapText(g, it.title, x + 6, im ? yy + cs - 38 : yy + 8, cs - 12, 17, im ? 2 : 6);
        }
        g.restore();
      }
      y += rh + 4;
    }
    g.fillStyle = 'rgba(255,255,255,.35)'; g.font = '400 14px system-ui, sans-serif'; g.textAlign = 'right';
    g.fillText(new Date().toLocaleDateString(I18n.locale()), W - pad, H - pad - 4);
    c.toBlob(blob => { if (blob) U.download((b.title || 'tierlist').replace(/[\\/:*?"<>|]+/g, '_') + '.png', blob); }, 'image/png');
  }
  function roundRect(g, x, y, w, hh, r) {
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

  /* ================= Инициализация ================= */
  function setupStatic() {
    $('#btn-new-board').addEventListener('click', openNewBoard);
    $('#btn-merge').addEventListener('click', () => openMerge());
    $('#btn-storage').addEventListener('click', openStorage);
    $('#btn-tags').addEventListener('click', openTags);
    $('#btn-settings').addEventListener('click', openSettings);
    if (mqDark && mqDark.addEventListener) mqDark.addEventListener('change', () => { if (Store.get().settings.theme === 'system') applyTheme(); });
    $('#btn-collapse').addEventListener('click', () => Store.setSetting('sidebar', !Store.get().settings.sidebar));
    $('#btn-expand').addEventListener('click', () => Store.setSetting('sidebar', true));
    $('#sidebar-backdrop').addEventListener('click', () => document.body.classList.remove('sidebar-open'));
    $('#filter-mode').addEventListener('click', e => { const bt = e.target.closest('button'); if (bt) Store.setSetting('filterMode', bt.dataset.mode); });
    $('#filter-help').addEventListener('click', filterHelp);
    $('#filter-clear').addEventListener('click', () => { setFilter(''); $('#filter').focus(); });
    $('#filter-save').addEventListener('click', async () => {
      if (!filterQ.trim()) { UI.toast('Сначала введите фильтр'); return; }
      const name = await UI.prompt('Название для быстрого фильтра', filterQ.trim().slice(0, 24), { title: 'Сохранить фильтр' });
      if (name && name.trim()) Store.saveFilter(name.trim(), filterQ.trim());
    });

    const quick = $('#quick-add');
    quick.addEventListener('keydown', async e => {
      if (e.key === 'Enter' && quick.value.trim()) { const v = quick.value; quick.value = ''; await addFromText(v, 'pool'); }
    });

    const inp = $('#filter');
    const onInput = U.debounce(() => { setFilter(inp.value); }, 90);
    inp.addEventListener('input', () => { $('#filter-clear').classList.toggle('hidden', !inp.value); onInput(); renderSuggest(); });
    inp.addEventListener('focus', renderSuggest);
    inp.addEventListener('click', renderSuggest);
    inp.addEventListener('blur', () => setTimeout(() => $('#filter-suggest').classList.add('hidden'), 120));
    inp.addEventListener('keydown', e => {
      const box = $('#filter-suggest');
      const open = !box.classList.contains('hidden') && suggestState.items.length;
      if (open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        const n = suggestState.items.length;
        suggestState.index = (suggestState.index + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
        box.querySelectorAll('.sg-item').forEach((el, i) => el.classList.toggle('active', i === suggestState.index));
      } else if (open && (e.key === 'Enter' || e.key === 'Tab') && suggestState.index >= 0) {
        e.preventDefault(); applySuggestion(suggestState.index);
      } else if (e.key === 'Enter') {
        onInput.flush(); box.classList.add('hidden');
      } else if (e.key === 'Escape') {
        e.stopPropagation();
        if (open) box.classList.add('hidden'); else { setFilter(''); inp.blur(); }
      }
    });

    // клики по карточкам и подсказки
    const main = $('#main');
    main.addEventListener('click', e => {
      if (e.target.closest('a')) return;
      const c = e.target.closest('.card');
      if (c) openItem(c.dataset.id);
    });
    main.addEventListener('mouseover', e => {
      const c = e.target.closest('.card');
      if (!c || document.body.classList.contains('is-dragging')) return;
      if (e.relatedTarget && c.contains(e.relatedTarget)) return;
      const it = Store.board().items[c.dataset.id];
      if (it) UI.showTip(c, tipContent(it));
    });
    main.addEventListener('mouseout', e => {
      const c = e.target.closest('.card');
      if (c && !(e.relatedTarget && c.contains(e.relatedTarget))) UI.hideTip();
    });
    main.addEventListener('keydown', e => {
      const c = e.target.closest && e.target.closest('.card');
      if (!c) return;
      if (e.key === 'Enter') { e.preventDefault(); openItem(c.dataset.id); }
      if (e.key === 'Delete') { e.preventDefault(); Store.deleteItems([c.dataset.id]); UI.toast('Карточка удалена', { action: { label: 'Отменить', fn: () => Store.undo() } }); }
    });
    $('#board-scroll').addEventListener('scroll', () => UI.hideTip(), { passive: true });

    document.addEventListener('keydown', e => {
      const t = UI.top();
      if (t && t.onKey && t.onKey(e)) { e.preventDefault(); return; }
      if (t || UI.isMenuOpen()) return;
      if (U.isActivation(e)) return;
      const typing = U.isTyping(e.target);
      const mod = e.ctrlKey || e.metaKey;
      if (view === 'battle' && battleCtl && !mod && battleCtl.onKey(e)) { e.preventDefault(); return; }
      if (view === 'battle' && e.key === 'Escape') { setView('board'); return; }
      if (mod && e.code === 'KeyZ' && !typing) { e.preventDefault(); if (e.shiftKey ? Store.redo() : Store.undo()) UI.toast(e.shiftKey ? 'Повторено' : 'Отменено', { timeout: 1200 }); }
      else if (mod && e.code === 'KeyY' && !typing) { e.preventDefault(); if (Store.redo()) UI.toast('Повторено', { timeout: 1200 }); }
      else if (mod && e.code === 'KeyF') { e.preventDefault(); $('#filter').focus(); $('#filter').select(); }
      else if (!typing && !mod && !e.altKey) {
        if (e.key === '/') { e.preventDefault(); $('#filter').focus(); }
        else if (e.code === 'KeyN') { e.preventDefault(); addEmptyCard(hoverZone); }
        else if (e.code === 'KeyB') { e.preventDefault(); if (view === 'battle') setView('board'); else openBattle(matchSet && matchSet.size >= 2 ? [...matchSet] : null, 'По фильтру'); }
        else if (e.key === '?') { e.preventDefault(); openHelp(); }
      }
    });

    window.addEventListener('beforeunload', () => Store.flush());
    document.addEventListener('visibilitychange', () => { if (document.hidden) Store.flush(); });
  }

  async function init() {
    try {
      await Img.preloadAll();
      await Store.load();
    } catch (e) {
      console.error(e);
      document.body.appendChild(h('div', { class: 'fatal' }, 'Не удалось открыть хранилище браузера: ' + e.message));
      throw e;
    }
    I18n.translateStatic();
    setupStatic();
    setupDnD();
    setupPaste();
    setupTierDrag();
    setupContextMenus();
    setupZoom();
    Store.on(reason => { scheduleRender(reason); if (reason !== 'active') updateTagDatalist(); });
    Sync.onStatus(renderSyncState);
    render();
    if (Sync.Native.available) {
      Sync.Native.call('getNative').then(info => {
        nativeInfo = info;
        document.documentElement.dataset.gpu = info && info.gpu === false ? 'off' : 'on';
      }).catch(() => {});
    }
    updateTagDatalist();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    Img.gc(Store.referencedImages()).catch(() => {});
    Sync.init().then(async () => {
      if (Sync.Native.available && !Sync.Disk.path && !(await DB.get('kv', 'storage:chosen'))) openStorageSetup(true);
      else if (Sync.Tg.available && Sync.GDrive.status === 'off' && !(await DB.get('kv', 'storage:chosen'))) openStorageSetup(true);
    }).catch(e => console.error(e));
    window.__ready = true;
  }

  return { askNickname, applyZoom, getZoom, init, openItem, setFilter, addFromText, addImages, render, exportPng, openStorage, openStorageSetup, openGoogleKeySetup, openSettings, openPrivacy, openWipe };
})();

App.init();
