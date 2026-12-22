'use strict';

const App = (() => {
  const { h, ic, G } = U;
  const $ = s => document.querySelector(s);

  const APP_VERSION = '2.56';
  const BOT_URL = 'https://t.me/EasyTierLister_bot';
  const RELEASES_URL = Privacy.REPO + '/releases/latest';

  function extLink(href, text) {
    return h('a', { href, target: '_blank', rel: 'noopener noreferrer', onClick: e => {
      if (Sync.Tg.available) { e.preventDefault(); Sync.openExternal(href); }
    } }, text);
  }

  const addNewBtn = (p, label) => h('button', { class: 'btn', title: Sync.ADD_NEW_HINT, onClick: () => Sync.addNew(p) }, ic(G.download), ' ' + label);

  const signOut = Gd => Gd.disconnect().catch(e => UI.toast(e.message, { type: 'error' }));
  let view = 'board';
  let battleCtl = null;
  let battleOpts = {};
  let filterQ = '';
  let matchSet = null;
  let hoverZone = 'pool';
  let renderQueued = false;
  let pendingReasons = new Set();
  let lastBoardId = null;
  let suggestState = { items: [], index: -1, token: '' };

  const cardCache = new Map();
  const tierCache = new Map();
  const sigs = {};
  let viewSeg = null, addTierBtn = null, poolEmpty = null;
  let abLast = { key: '', value: 0 };

  const motion = U.motion;
  const mqDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  const wash = rgb => `linear-gradient(180deg, rgba(${rgb},.30), rgba(${rgb},.10) 420px, transparent 760px)`;
  const GRID = 'linear-gradient(rgba(127,127,127,.09) 1px, transparent 1px), linear-gradient(90deg, rgba(127,127,127,.09) 1px, transparent 1px)';
  const BG_PRESETS = {
    none: { name: 'No', css: 'none' },
    aurora: { name: 'Dusk', css: wash('72,92,140') },
    ocean: { name: 'Ocean', css: wash('38,104,150') },
    forest: { name: 'Forest', css: wash('46,118,84') },
    sunset: { name: 'Sunset', css: wash('176,92,58') },
    ember: { name: 'Embers', css: wash('150,60,40') },
    candy: { name: 'Berries', css: wash('150,60,96') },
    grid: { name: 'Grid', css: GRID, size: '32px 32px' },
    dots: { name: 'Grid', css: GRID, size: '32px 32px', hidden: true },
    custom: { name: 'Custom', css: 'none' },
  };

  const CUSTOM_BG = { kind: 'linear', c1: '#3f5a86', c2: '#2c6e63', angle: 180, strength: 0.5, pattern: 'none' };
  const rgba = (hex, a) => `rgba(${U.hexToRgb(hex).join(',')},${Math.round(a * 100) / 100})`;
  function customBg(cu) {
    const c = Object.assign({}, CUSTOM_BG, cu || {});
    const c1 = U.HEX.test(c.c1) ? c.c1 : CUSTOM_BG.c1, c2 = U.HEX.test(c.c2) ? c.c2 : CUSTOM_BG.c2;
    const k = U.clamp(+c.strength || CUSTOM_BG.strength, 0.1, 1), ang = Math.round(+c.angle || 0) % 360;
    const layers = [], sizes = [];
    if (c.pattern === 'grid' || c.pattern === 'dots') { layers.push('linear-gradient(rgba(127,127,127,.13) 1px, transparent 1px)', 'linear-gradient(90deg, rgba(127,127,127,.13) 1px, transparent 1px)'); sizes.push('32px 32px', '32px 32px'); }
    if (c.kind === 'linear' || c.kind === 'glow') layers.push(`linear-gradient(${ang}deg, ${rgba(c1, k)}, ${rgba(c2, k)})`);
    else if (c.kind === 'radial') layers.push(`radial-gradient(130% 100% at 50% 0%, ${rgba(c1, k)}, ${rgba(c2, k * 0.5)} 70%, transparent)`);
    while (sizes.length < layers.length) sizes.push('auto');
    return { css: layers.join(', '), size: sizes.join(', ') };
  }
  const bgLayer = bg => (bg.preset === 'custom' ? customBg(bg.custom) : (BG_PRESETS[bg.preset] || BG_PRESETS.none));

  let holdRender = 0, skipFlip = false;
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
    const root = document.documentElement;

    const fx = Store.get().settings.crtFx === 'min' ? 'min' : 'full';
    if (root.dataset.crtfx !== fx) root.dataset.crtfx = fx;

    const lock = resolved === 'crt' && Store.get().settings.crtFps !== 'native';
    if (lock) root.dataset.fps = '24'; else delete root.dataset.fps;
    U.frame.set(lock);
    if (root.dataset.theme === resolved && themePainted) return;
    root.dataset.theme = resolved;
    themePainted = true;
    Sync.Tg.paint();
  }
  let themePainted = false;

  const fontName = v => Store.cleanFont(v);

  const fontScope = () => (Sync.Tg.available ? 'none' : Store.get().settings.fontScope === 'board' ? 'board' : 'all');
  function applyFonts(b) {
    const sc = fontScope(), src = sc === 'board' ? b : sc === 'all' ? Store.get().settings : {};
    return Promise.all([Fonts.apply('text', fontName(src.font)), Fonts.apply('head', fontName(src.fontHead))]);
  }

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
      if (el.dataset.id) m.set('id:' + el.dataset.id, v);
    });
    return m;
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
      if (was.host !== host) return;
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
    if (reasons.has('images')) { sigs.sidebar = sigs.header = null; cardCache.clear(); }
    applyTheme();
    applyFonts(b);
    document.body.classList.toggle('sidebar-hidden', !s.settings.sidebar);
    const first = lastBoardId === null;
    const boardChanged = !first && lastBoardId !== b.id;
    if (lastBoardId !== b.id) { cardCache.clear(); tierCache.clear(); }
    lastBoardId = b.id;
    const before = (!first && !boardChanged && !skipFlip && view === 'board' && motion() === 'full' && !reasons.has('init')) ? snapshot() : null;
    skipFlip = false;
    const main = $('#main');
    main.style.setProperty('--accent', b.accent || '#6EDC9C');
    main.style.setProperty('--card', (b.cardSize || 96) + 'px');
    main.style.setProperty('--label-w', (b.labelWidth || 96) + 'px');
    main.dataset.captions = b.captions || 'always';
    main.dataset.labels = b.labelStyle || 'solid';
    main.dataset.names = b.tierNames === false ? 'off' : 'on';
    main.dataset.shape = ['rounded', 'circle', 'portrait', 'wide'].includes(b.cardShape) ? b.cardShape : 'square';
    document.body.dataset.shape = main.dataset.shape;

    if (/^#[\da-f]{6}$/i.test(b.gradColor || '')) main.style.setProperty('--grad', b.gradColor); else main.style.removeProperty('--grad');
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
    else if (view !== 'battle' && battleCtl && battleCtl.boardId !== b.id) { battleCtl.destroy(); battleCtl = null; }
    else if (view === 'battle' && battleCtl) battleCtl.refresh();
    $('#view-board').classList.toggle('hidden', view !== 'board');
    $('#view-battle').classList.toggle('hidden', view !== 'battle');
    renderActionBar();
    syncSelection();
    document.title = b.title + ' · EasyTierLister';
    if (before) playFlip(before, reasons);
    if (boardChanged) animateIn('#board-header', view === 'board' ? '#view-board' : '#view-battle');
  }

  function leaveGameThen(fn) {
    if (!(view === 'battle' && Durak.online())) { fn(); return; }
    Durak.confirmLeave().then(ok => { if (ok) fn(); });
  }

  const setView = (v, opts = {}) => leaveGameThen(() => applyView(v, opts));

  const sameScope = (a, b) => {
    const x = (a && a.scopeIds) || null, y = (b && b.scopeIds) || null;
    if (!x || !y) return !x && !y;
    if (x.length !== y.length) return false;
    const s = new Set(x);
    return y.every(id => s.has(id));
  };
  function applyView(v, opts) {
    const changed = v !== view;
    view = v;
    if (v === 'battle') {

      if (battleCtl && battleCtl.boardId === Store.board().id && (sameScope(battleOpts, opts) || !opts.scopeIds) && !opts.startMode) { battleCtl.refresh(); battleCtl.redraw(); }
      else { battleOpts = opts; mountBattle(); }
    } else if (battleCtl && battleCtl.stats().game) { battleCtl.destroy(); battleCtl = null; }
    else if (battleCtl) battleCtl.suspend();
    $('#board-scroll').scrollTo({ top: 0, behavior: motion() === 'full' ? 'smooth' : 'auto' });
    render();
    if (changed) animateIn(v === 'board' ? '#view-board' : '#view-battle');
  }

  function updateViewSeg() {
    if (!viewSeg) {
      viewSeg = h('div', { class: 'segment slide view-seg', style: { '--seg-n': 2 } },
        h('button', { dataset: { v: 'board' }, onClick: () => setView('board') }, 'Tier list'),
        h('button', { dataset: { v: 'battle' }, title: 'Card battle (B)', onClick: () => { if (view !== 'battle') openBattle(matchSet && matchSet.size >= 2 ? [...matchSet] : null, 'By filter'); } }, 'Battle'));
    }
    viewSeg.style.setProperty('--seg-i', view === 'battle' ? 1 : 0);
    viewSeg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.v === view));
    return viewSeg;
  }

  const segAvailable = () => !Sync.Tg.available;
  function openSegments(ids, label) { openBattle(ids, label, 'seg'); }

  function openBattle(scopeIds, scopeLabel, startMode) { setView('battle', scopeIds || startMode ? { scopeIds, scopeLabel, startMode } : {}); }

  function mountBattle() {
    if (battleCtl) battleCtl.destroy();
    battleCtl = Battle.mount($('#view-battle'), Object.assign({}, battleOpts, {
      onChange: () => renderActionBar(),
      onDone: () => setView('board'),
      segEnv: { meta: url => fetchMeta(url) },
    }));
  }

  function renderActionBar() {
    const bar = $('#action-bar');
    const b = Store.board();
    const battle = view === 'battle' && battleCtl;
    const st = battle ? battleCtl.stats() : null;
    const stat = (label, ...value) => h('div', { class: 'ab-stat' }, h('div', { class: 'ab-label' }, label), h('div', { class: 'ab-value' }, value));

    if (battle && st.seg) {
      const i = st.info || { saved: 0, pos: 0, total: 0 };
      const sig = JSON.stringify(['seg', b.id, i]);
      if (sigs.ab === sig) { updateViewSeg(); return; }
      sigs.ab = sig;
      bar.innerHTML = '';
      const n = v => h('b', { class: 'ab-num', textContent: String(v) });
      U.append(bar, [updateViewSeg(),
        stat('Track', n(Math.min(i.pos + 1, i.total)), h('span', null, ' / ' + i.total)),
        stat('Tracks saved', n(i.saved)),
        h('div', { class: 'spacer' })]);
      return;
    }

    if (battle && st.game) {
      const d = st.durak ? st.durak.info() : null;
      const sig = JSON.stringify(['durak', b.id, d]);
      if (sigs.ab === sig) { updateViewSeg(); return; }
      sigs.ab = sig;
      bar.innerHTML = '';
      const n = v => h('b', { class: 'ab-num', textContent: String(v) });
      U.append(bar, [updateViewSeg(),
        d ? stat('Games played', n(d.played)) : null,
        d ? stat('Wins', n(d.wins)) : null,
        h('div', { class: 'spacer' }),
        d && d.inGame ? h('button', { class: 'btn big', onClick: () => { const g = battleCtl && battleCtl.stats().durak; if (g) g.leave(); } }, d.online ? 'Leave the game' : 'New game') : null,
        d && d.canDeal ? h('button', { class: 'btn primary big', onClick: () => { const g = battleCtl && battleCtl.stats().durak; if (g) g.deal(); } }, 'Deal') : null]);
      return;
    }
    const total = Object.keys(b.items).length;
    const value = battle ? st.total : total - b.pool.length;
    const sig = JSON.stringify([view, b.id, value, battle ? st.target : total, battle && st.exact]);
    if (sigs.ab === sig) { updateViewSeg(); return; }
    sigs.ab = sig;
    const key = view + ':' + b.id;
    const num = h('b', { class: 'ab-num' });
    if (abLast.key === key) countTo(num, abLast.value, value); else num.textContent = String(value);
    abLast = { key, value };
    bar.innerHTML = '';
    if (battle) {
      bar.append(
        updateViewSeg(),
        stat('Battles played', num, h('span', null, ` of ${st.exact ? '' : '~'}${st.target}`)),
        h('div', { class: 'spacer' }),
        h('button', { class: 'btn big', onClick: () => battleCtl.reset() }, 'Reset rating'),
        h('button', { class: 'btn primary big', onClick: () => battleCtl.distribute() }, ic(G.list), ' Distribute into tiers'));
      return;
    }
    bar.append(
      updateViewSeg(),
      stat('Sorted', num, h('span', null, ` of ${total}`)),
      h('div', { class: 'spacer' }),
      h('button', { class: 'btn big', title: 'Add images from disk', onClick: async () => { const files = await U.pickFiles('image/*', true); if (files.length) addImages(files, 'pool'); } }, ic(G.pic), ' Images'),
      h('button', { class: 'btn big', title: 'New card (N)', onClick: () => (touchOnly() ? openQuickAdd() : addEmptyCard()) }, ic(G.add), ' Card'));
  }

  function renderSidebar(s) {
    const order = Store.boardOrder(s);
    const sig = JSON.stringify([s.activeId, order.map(b => [b.id, b.title, b.icon, b.iconImage, Object.keys(b.items).length, b.pinned])]);
    if (sigs.sidebar === sig || boardDrag) return;
    sigs.sidebar = sig;
    const list = $('#board-list');
    list.innerHTML = '';
    order.forEach(b => {
      const cnt = Object.keys(b.items).length;
      list.appendChild(h('button', {
        class: 'board-link' + (b.id === s.activeId ? ' active' : '') + (b.pinned ? ' pinned' : ''), ownTitle: b.title, dataset: { board: b.id },
        onClick: () => { if (Date.now() - boardClickGuard < 400) return; leaveGameThen(() => { Store.setActive(b.id); document.body.classList.remove('sidebar-open'); }); },
      },
        boardIconEl(b, 'bl-thumb'),
        h('span', { class: 'bl-text' },
          h('span', { class: 'bl-title', own: b.title || I18n.tr('Untitled') }),
          h('span', { class: 'bl-sub' }, cnt + ' ' + U.plural(cnt, 'card', 'cards', 'cards'))),
        b.pinned ? h('span', { class: 'bl-pin', title: 'Pinned' }, ic(G.pin)) : null));
    });
  }

  function boardIconEl(b, cls) {
    const url = Img.urlSync(b.iconImage);
    return url ? h('span', { class: (cls || '') + ' icon-img', style: { backgroundImage: `url("${url}")` } }) : h('span', { class: cls || '' }, ic(U.boardIcon(b)));
  }
  function iconPicker(anchor, b, after = null) {
    const set = patch => { Store.patchBoard(b.id, patch); if (after) after(); };
    const current = b.iconImage ? null : U.boardIconKey(b);
    const pickImage = async () => {
      UI.closeMenu();
      const [f] = await U.pickFiles('image/*', false);
      if (!f) return;
      try { set({ iconImage: await Img.save(f, { maxSize: 256, quality: 0.9 }) }); }
      catch (e) { UI.toast('Could not process the image', { type: 'error' }); }
    };
    UI.menu(anchor, [
      { header: 'Board icon' },
      { el: h('div', { class: 'icon-grid' }, Object.entries(U.BOARD_ICONS).map(([k, g]) =>
        h('button', { class: 'icon-pick' + (k === current ? ' on' : ''), title: k, onClick: () => { set({ icon: k, iconImage: null }); UI.closeMenu(); } }, ic(g)))) },
      'sep',
      { icon: G.pic, label: 'Own image…', onClick: pickImage },
      b.cover && b.cover !== b.iconImage ? { icon: G.pic, label: 'Use the board cover', onClick: () => set({ iconImage: b.cover }) } : null,
      b.iconImage ? { icon: G.close, label: 'Remove image', onClick: () => set({ iconImage: null }) } : null,
    ].filter(Boolean));
  }

  const picNum = (v, def, min, max) => (Number.isFinite(+v) && v !== null && v !== '' ? U.clamp(+v, min, max) : def);

  const coverStyle = (url, b) => {
    const d = picNum(b.coverDim, 0, 0, 0.9);
    return { backgroundImage: (d ? `linear-gradient(rgba(0,0,0,${d}), rgba(0,0,0,${d})), ` : '') + `url("${url}")`, backgroundPosition: `${picNum(b.coverPosX, 50, 0, 100)}% ${picNum(b.coverPos, 50, 0, 100)}%` };
  };

  const bgKey = () => Store.BG_KEYS[document.documentElement.dataset.theme] || 'color';
  function renderBg(b) {
    const bg = b.bg || {};
    const imgEl = $('#bg-img'), shade = $('#bg-shade');
    const url = Img.urlSync(bg.image);

    const key = bgKey(), col = bg[key + 'Off'] ? '' : bg[key];
    $('#board-bg').style.backgroundColor = U.HEX.test(col || '') ? col : '';
    if (url) {
      imgEl.style.backgroundImage = `url("${url}")`;

      const px = picNum(bg.posX, 50, 0, 100), py = picNum(bg.posY, 50, 0, 100), zoom = picNum(bg.zoom, 1, 1, 3);
      imgEl.style.backgroundSize = 'cover';
      imgEl.style.backgroundPosition = `${px}% ${py}%`;
      imgEl.style.filter = bg.blur ? `blur(${picNum(bg.blur, 0, 0, 30)}px)` : '';
      const sc = zoom * (bg.blur ? 1.06 : 1);
      imgEl.style.transform = sc !== 1 ? `scale(${sc})` : '';
      imgEl.style.transformOrigin = `${px}% ${py}%`;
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
    const sig = JSON.stringify([b.id, b.title, b.subtitle, b.icon, b.iconImage, b.cover, !!coverUrl, b.coverPos, b.coverPosX, b.coverDim, b.coverHeight, b.description, count, b.tiers.length, rated]);
    if (sigs.header === sig) return;

    const ae = document.activeElement;
    if (sigs.headerBoard === b.id && ae && ae.isContentEditable && el.contains(ae)) return;
    sigs.header = sig;
    sigs.headerBoard = b.id;
    el.innerHTML = '';

    const actions = cls => [
      h('button', { class: cls, title: 'Board icon', onClick: e => iconPicker(e.currentTarget, b) }, boardIconEl(b, 'bt-icon')),
      h('button', { class: cls, title: 'Design: cover, background, colors…', onClick: () => openDesign() }, ic(G.color)),
      h('button', { class: cls, title: 'What cards show', onClick: e => boardLook(e.currentTarget, b) }, ic(G.more))];
    $('#board-tools').replaceChildren(...actions('btn icon'));
    if (coverUrl) {
      el.appendChild(h('div', { class: 'cover-card h-' + (b.coverHeight || 'm'), style: coverStyle(coverUrl, b) },
        h('button', { class: 'btn small glass cover-edit', onClick: () => openDesign() }, ic(G.edit), ' Cover')));
    }
    el.appendChild(h('div', { class: 'hero' },
      h('div', { class: 'hero-text' },
        h('div', { class: 'eyebrow' },
          h('button', { class: 'menu-toggle icon-btn sm', title: 'Boards', onClick: () => document.body.classList.toggle('sidebar-open') }, ic(G.menu)),
          h('span', { class: 'hero-stats' }, `${count} ${U.plural(count, 'card', 'cards', 'cards')} · ${b.tiers.length} ${U.plural(b.tiers.length, 'tier', 'tiers', 'tiers')}` + (rated ? ` · ${rated} rated` : '')),
          h('div', { class: 'hero-actions' }, actions('icon-btn'))),
        editable(b.title, { cls: 'board-title', placeholder: 'Tier list title', tag: 'h1', onCommit: v => Store.updateBoard({ title: v.trim() || I18n.t('Untitled') }) }),
        editable(b.subtitle, { cls: 'board-subtitle', placeholder: 'Add a subtitle', onCommit: v => Store.updateBoard({ subtitle: v.trim() }) }),
        b.description ? h('p', { class: 'board-desc', own: b.description }) : null)));
  }

  const touchOnly = () => matchMedia('(hover: none)').matches;

  const LABEL_STYLES = [['soft', 'Soft'], ['solid', 'Solid color'], ['line', 'Color stripe'], ['gradient', 'Gradient'], ['outline', 'Outline'], ['neon', 'Neon'], ['pill', 'Pills'], ['tag', 'Tag']];

  const CARD_SHAPES = [['square', 'Square'], ['rounded', 'Rounded'], ['circle', 'Circle'], ['portrait', 'Poster'], ['wide', 'Wide']];

  const IMAGE_SHAPES = [['', 'Like the cards'], ...CARD_SHAPES];
  function shapePick(look) {
    const box = h('div', { class: 'shape-pick' });
    const draw = () => {
      box.innerHTML = '';
      U.append(box, CARD_SHAPES.map(([v, label]) => h('button', { class: 'shape-opt' + (look.cardShape === v ? ' on' : ''), dataset: { shape: v }, onClick: () => { look.cardShape = v; draw(); } }, h('i'), h('span', null, label))));
    };
    draw();
    return box;
  }
  function labelStylePick(look, onPick) {
    const box = h('div', { class: 'ls-pick' });
    const draw = () => {
      box.innerHTML = '';
      U.append(box, LABEL_STYLES.map(([v, label]) => h('button', { class: 'ls-opt' + (look.labelStyle === v ? ' on' : ''), dataset: { labels: v }, title: label, onClick: () => { look.labelStyle = v; draw(); if (onPick) onPick(v); } },
        h('span', { class: 'tier-label', style: { '--tc': '#ff7f7f', '--tfg': '#111111' } }, 'S'), h('span', { class: 'ls-name' }, label))));
    };
    draw();
    return box;
  }
  const BOARD_FIELDS = [['note', 'Description'], ['tags', 'Tags'], ['image', 'Images'], ['date', 'Dates'], ['links', 'Links']];

  const hidden = (b, k) => !!(b && b.hide && b.hide[k] === true);
  const offCard = (b, k) => !!(b && b.hide && b.hide[k]);
  function boardLook(anchor, b) {
    UI.menu(anchor, [
      { el: boardFieldsBox(b) },
      'sep',
      { el: boardSyncBox(b) },

      ...(touchOnly() ? ['sep', { icon: G.more, label: 'Board actions…', onClick: () => boardMenu(anchor, b) }] : []),
    ], { align: 'right' });
  }

  function boardFieldsBox(b) {
    const mode = k => { const v = (Store.board(b.id) || b).hide || {}; return v[k] === true ? 'off' : v[k] === 'card' ? 'inside' : 'card'; };
    const set = (k, m) => {
      const cur = Object.assign({}, (Store.board(b.id) || b).hide || {});
      if (m === 'card') delete cur[k]; else cur[k] = m === 'off' ? true : 'card';
      Store.patchBoard(b.id, { hide: cur });
    };
    return h('div', { class: 'show-list fields-modes' },
      h('div', { class: 'menu-header' }, 'What cards show'),
      BOARD_FIELDS.map(([k, label]) => h('div', { class: 'show-row' },
        h('span', { class: 'show-label' }, label),
        segControl([['card', 'On the card'], ['inside', 'Inside'], ['off', 'Hide']], mode(k), m => set(k, m)))),
      h('div', { class: 'muted small show-hint' }, '“Inside” means only in the card window and the popup hint'));
  }

  function boardSyncBox(b) {
    const hints = { all: 'Cards, tiers and the look are the same on all devices.', look: 'Cards and tiers are shared, while the background, cover, icon, fonts, sizes and what cards show are this device’s own.', off: 'The board exists only on this device and is not sent to the cloud.' };
    const hint = h('div', { class: 'muted small show-hint' }, hints[Sync.boardRule(b.id)]);
    return h('div', { class: 'show-list fields-modes' },
      h('div', { class: 'menu-header' }, 'Syncing this board'),
      segControl([['all', 'Everything'], ['look', 'Without the look'], ['off', 'Only here']], Sync.boardRule(b.id), v => { Sync.setBoardRule(b.id, v); hint.textContent = I18n.tr(hints[v]); }),
      hint,
      h('div', { class: 'muted small show-hint' }, 'This choice is kept on this device: the phone and the computer can have different settings. It works when sync with Google Drive or a folder is on.'));
  }
  function boardMenu(anchor, b, align = 'right') {
    UI.menu(anchor, [
      { icon: G.edit, label: 'Rename', onClick: async () => { const v = await UI.prompt('Board name', b.title, { title: 'Board' }); if (v != null && v.trim()) Store.patchBoard(b.id, { title: v.trim() }); } },
      { icon: b.pinned ? G.unpin : G.pin, label: b.pinned ? 'Unpin' : 'Pin to top', onClick: () => Store.setBoardPinned(b.id, !b.pinned) },
      { icon: G.copy, label: 'Duplicate board', onClick: () => { Store.duplicateBoard(b.id); UI.toast('Board duplicated'); } },
      { icon: G.merge, label: 'Merge with others…', onClick: () => openMerge([b.id]) },
      ...(b.id === Store.board().id ? [{ icon: G.sort, label: 'Sort all tiers by year', onClick: () => Store.sortByDate(null, false) }] : []),
      'sep',
      { icon: G.pic, label: 'Download as PNG', onClick: () => exportPng(b) },
      { icon: G.download, label: 'Export board (.json)', onClick: () => Sync.exportFile([b.id]) },
      'sep',
      { icon: G.del, label: 'Delete board', danger: true, onClick: async () => {
        if (await UI.confirm(`Delete the board “${b.title}” with all its cards? You can undo it with Ctrl+Z.`, { ok: 'Delete', danger: true })) {
          Store.deleteBoard(b.id);
          UI.toast('Board deleted', { action: { label: 'Undo', fn: () => Store.undo() } });
        }
      } },
    ], { align });
  }

  function ensureTierRow(t) {
    let c = tierCache.get(t.id);
    if (c) return c;
    const tid = t.id;
    c = { label: null, labelText: null, color: null };
    c.count = h('span', { class: 'tl-count' });
    c.labelBox = h('div', { class: 'tier-label', title: 'Drag to reorder tiers' }, c.count);
    c.zone = h('div', { class: 'tier-items dropzone', dataset: { zone: tid } });
    const menuBtn = h('button', { class: 'icon-btn sm', title: 'Tier settings', onClick: e => { const x = Store.board().tiers.find(q => q.id === tid); if (x) tierMenu(e.currentTarget, x); } }, ic(G.more));

    const grip = h('span', { class: 'tier-grip', tabindex: '0', role: 'button', title: 'Drag to reorder tiers', 'aria-label': 'Drag to reorder tiers',
      onKeydown: e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); Store.moveTier(tid, e.key === 'ArrowUp' ? -1 : 1); requestAnimationFrame(() => { const g = tierCache.get(tid); if (g) g.el.querySelector('.tier-grip').focus(); }); } } });
    c.el = h('div', { class: 'tier', dataset: { tier: tid } }, c.labelBox, c.zone, h('div', { class: 'tier-tools', title: 'Drag to reorder tiers' }, grip, menuBtn));
    tierCache.set(tid, c);
    return c;
  }

  function updateTierRow(c, t, ink) {
    const own = t.textColor || '';
    if (c.color !== t.color || c.ink !== ink || c.own !== own) {
      c.el.style.setProperty('--tc', t.color);
      c.el.style.setProperty('--tfg', own || ink);
      c.el.style.setProperty('--tt', own);
      c.labelBox.classList.toggle('own-ink', !!own);
      c.color = t.color; c.ink = ink; c.own = own;
    }

    const grad = /^#[\da-f]{6}$/i.test(t.grad || '') ? t.grad : '';
    if (c.grad !== grad) {
      if (grad) c.el.style.setProperty('--tg', grad); else c.el.style.removeProperty('--tg');
      c.labelBox.classList.toggle('has-grad', !!grad);
      c.grad = grad;
    }
    if (c.labelText !== t.label && !(c.label && c.label === document.activeElement)) {
      const tid = t.id;
      const nl = editable(t.label, { cls: 'tl-text', placeholder: '?', onCommit: v => Store.updateTier(tid, { label: v.trim() || '?' }) });
      if (c.label) c.label.replaceWith(nl); else c.labelBox.insertBefore(nl, c.count);
      c.label = nl;
      c.labelText = t.label;

      const ln = Math.max(0, ...String(t.label || '').split(/\s+/).map(w => w.length));
      c.labelBox.dataset.len = ln <= 2 ? 'short' : ln <= 5 ? 'mid' : ln <= 8 ? 'long' : 'xlong';
    }
    c.count.textContent = t.items.length ? String(t.items.length) : '';
  }

  function renderTiers(b) {
    const wrap = $('#tiers');
    if (!addTierBtn) addTierBtn = h('button', { class: 'add-tier', onClick: () => Store.addTier() }, ic(G.add), ' Add tier');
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

    const ink = t.textColor || '';
    const setInk = v => Store.updateTier(t.id, { textColor: v || undefined }, 'tierink:' + t.id);
    const inkInp = h('input', { type: 'color', value: ink || '#ffffff', onInput: e => setInk(e.target.value) });
    const inkBtn = (v, title, style, text) => h('button', { class: 'sw ink' + (ink === v ? ' on' : ''), title, style, onClick: () => { setInk(v); UI.closeMenu(); } }, text || null);

    const grad = /^#[\da-f]{6}$/i.test(t.grad || '') ? t.grad : '';
    const setGrad = v => Store.updateTier(t.id, { grad: v || undefined }, 'tiergrad:' + t.id);
    const gradInp = h('input', { type: 'color', value: grad || '#7b5cff', onInput: e => setGrad(e.target.value) });
    const GRADS = ['#7b5cff', '#2ec5ff', '#ff5ca8', '#ffb347', '#3ddc97', '#111111'];
    const gradBtn = c => h('button', { class: 'sw' + (grad === c ? ' on' : ''), style: { background: `linear-gradient(135deg, ${/^#[\da-f]{6}$/i.test(t.color) ? t.color : '#888888'}, ${c})` }, onClick: () => { setGrad(c); UI.closeMenu(); } });
    UI.menu(anchor, [
      { header: 'Tier color' },
      { el: h('div', { class: 'swatches' }, pal.map(c => h('button', { class: 'sw' + (c === t.color ? ' on' : ''), style: { background: c }, onClick: () => { Store.updateTier(t.id, { color: c }); UI.closeMenu(); } })), h('label', { class: 'sw custom', title: 'Custom color' }, colorInp, '…')) },
      { header: 'Text color' },
      { el: h('div', { class: 'swatches ink-row' },
        inkBtn('', I18n.tr('Auto'), { background: t.color, color: U.inkFor([t.color])[0] }, 'A'),
        inkBtn('#ffffff', null, { background: '#ffffff' }),
        inkBtn('#111111', null, { background: '#111111' }),
        h('label', { class: 'sw custom' + (ink && ink !== '#ffffff' && ink !== '#111111' ? ' on' : ''), title: 'Custom color' }, inkInp, '…')) },
      { header: 'Gradient' },
      { el: h('div', { class: 'swatches grad-row' },
        h('button', { class: 'sw none' + (grad ? '' : ' on'), title: I18n.tr('No gradient'), style: { background: /^#[\da-f]{6}$/i.test(t.color) ? t.color : '#888888' }, onClick: () => { setGrad(''); UI.closeMenu(); } }),
        GRADS.map(gradBtn),
        h('label', { class: 'sw custom' + (grad && !GRADS.includes(grad) ? ' on' : ''), title: 'Custom color' }, gradInp, '…')) },
      'sep',
      { icon: G.edit, label: 'Rename', onClick: async () => { const v = await UI.prompt('Tier name', t.label, { title: 'Tier' }); if (v != null) Store.updateTier(t.id, { label: v.trim() || '?' }); } },
      { icon: G.add, label: 'Insert tier below', onClick: () => Store.addTier(I18n.t('New'), t.id) },
      { icon: G.up, label: 'Up', disabled: Store.board().tiers[0] === t, onClick: () => Store.moveTier(t.id, -1) },
      { icon: G.down, label: 'Down', disabled: Store.board().tiers[Store.board().tiers.length - 1] === t, onClick: () => Store.moveTier(t.id, 1) },
      { icon: G.bolt, label: 'Battle within tier', disabled: t.items.length < 2, onClick: () => openBattle(t.items.slice(), 'Tier ' + t.label) },
      segAvailable() ? { icon: G.play, label: 'Rate the tier by segments', disabled: !t.items.length, onClick: () => openSegments(t.items.slice(), 'Tier ' + t.label) } : null,
      { icon: G.sort, label: 'By year: oldest first', disabled: t.items.length < 2, onClick: () => Store.sortByDate(t.id, false) },
      { icon: G.sort, label: 'By year: newest first', disabled: t.items.length < 2, onClick: () => Store.sortByDate(t.id, true) },
      { icon: G.download, label: 'Move cards back to unsorted', disabled: !t.items.length, onClick: () => Store.clearTier(t.id) },
      'sep',
      { icon: G.del, label: 'Delete tier', danger: true, onClick: () => { Store.deleteTier(t.id); UI.toast('Tier deleted, cards moved to unsorted', { action: { label: 'Undo', fn: () => Store.undo() } }); } },
    ]);
  }

  function tierPickButtons(b, id, onPick) {
    const loc = Store.locate(b, id);
    const inks = U.inkFor(b.tiers.map(t => t.color));
    return [
      ...b.tiers.map((t, ti) => h('button', { class: 'tp' + (loc && loc.zone === t.id ? ' on' : ''), style: { '--c': t.color, '--fg': t.textColor || inks[ti] }, own: t.label, onClick: () => onPick(t.id) })),
      h('button', { class: 'tp pool' + (loc && loc.zone === 'pool' ? ' on' : ''), onClick: () => onPick('pool') }, 'Unsorted'),
    ];
  }

  function setupContextMenus() {
    document.addEventListener('contextmenu', e => {
      const t = e.target;
      const editing = U.isTyping(t);
      const selected = window.getSelection && String(window.getSelection()).trim();
      if (!editing && !selected) e.preventDefault();
      if (tierDragBusy() || UI.top() || editing || !t.closest) return;
      const at = { getBoundingClientRect: () => ({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }) };
      const bl = t.closest('#board-list [data-board]');
      if (bl) { const b = Store.get().boards.find(x => x.id === bl.dataset.board); if (b && lastPointer === 'mouse') boardMenu(at, b, 'left'); return; }
      if (t.closest('#board-header')) { boardMenu(at, Store.board(), 'left'); return; }
      if (!t.closest('#tiers, #pool-wrap')) return;
      const card = t.closest('.card[data-id]');

      if (card) { e.preventDefault(); if (lastPointer === 'mouse' && !cardDrag) openItem(card.dataset.id); return; }
      const row = t.closest('#tiers > .tier');
      if (row) {
        const x = Store.board().tiers.find(q => q.id === row.dataset.tier);
        if (x) { e.preventDefault(); tierMenu(at, x); }
      }
    });
  }

  const SORT_MS = () => (U.motion() === 'off' ? 0 : U.motion() === 'reduced' ? 90 : 180);
  let sortLine = null;

  function verticalSort(rows, el, scroller, range) {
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

    const shiftOf = j => { const k = j < from ? j : j - 1; return j > from && k < to ? -(me.h + gap) : j < from && k >= to ? me.h + gap : 0; };

    const slotOffset = () => boxes.reduce((a, b, j) => { if (b.r === el) return a; const t = shiftOf(j); return t < 0 ? a + b.h + gap : t > 0 ? a - (b.h + gap) : a; }, 0);
    return {
      move(dy) {
        el.style.transform = `translateY(${dy}px)`;

        const myTop = me.top + dy, myBottom = myTop + me.h;
        const reach = b => Math.min(b.h, me.h) * 0.4;
        to = boxes.filter((b, j) => b.r !== el && (j < from ? myTop > b.top + b.h - reach(b) : myBottom > b.top + reach(b))).length;
        if (range) to = U.clamp(to, range[0], range[1]);
        boxes.forEach((b, j) => { if (b.r !== el) { const t = shiftOf(j); b.r.style.transform = t ? `translateY(${t}px)` : ''; } });

        const y = me.top + slotOffset() - gap / 2 - sc();
        Object.assign(sortLine.style, { left: Math.round(me.left) + 'px', width: Math.round(me.w) + 'px', top: Math.round(y - 1) + 'px' });
        sortLine.classList.add('on');
      },

      end(commit, done) {
        sortLine.classList.remove('on');
        if (!commit) { to = from; boxes.forEach(b => { if (b.r !== el) b.r.style.transform = ''; }); }
        const off = slotOffset();
        el.style.transition = ms ? `transform ${ms}ms ${ease}` : 'none';
        el.style.transform = off ? `translateY(${off}px)` : '';
        setTimeout(() => {

          rows.forEach(r => { r.style.transition = 'none'; r.style.transform = ''; });
          done(from, to);
          void el.offsetWidth;
          rows.forEach(r => { r.style.transition = ''; });
        }, ms);
      },
    };
  }

  let boardDrag = null, boardClickGuard = 0;
  function setupBoardDrag() {
    const list = $('#board-list');
    const noScroll = e => e.preventDefault();
    const stop = () => { if (boardDrag) clearTimeout(boardDrag.timer); document.removeEventListener('touchmove', noScroll, { passive: false }); };
    list.addEventListener('pointerdown', e => {
      if (e.button !== 0 || boardDrag) return;
      const el = e.target.closest('.board-link');
      if (!el) return;
      if (e.pointerType === 'mouse') e.preventDefault();
      const d = boardDrag = { el, id: el.dataset.board, pid: e.pointerId, x0: e.clientX, y0: e.clientY, s0: list.scrollTop, touch: e.pointerType !== 'mouse', active: false, held: false };
      if (d.touch) d.timer = setTimeout(() => {
        if (boardDrag !== d || d.active) return;
        d.held = true; el.classList.add('lift-ready');
        document.addEventListener('touchmove', noScroll, { passive: false });
        if (navigator.vibrate) navigator.vibrate(10);
      }, 350);
    });
    window.addEventListener('pointermove', e => {
      const d = boardDrag;
      if (!d || e.pointerId !== d.pid || d.settling) return;
      if (!d.active) {
        if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < (d.touch ? 10 : 6)) return;
        if (d.touch && !d.held) { stop(); boardDrag = null; return; }
        d.active = true;
        d.el.classList.remove('lift-ready');
        d.el.classList.add('dragging');

        const links = [...list.querySelectorAll('.board-link')];
        const pinned = links.filter(x => x.classList.contains('pinned')).length;
        d.sort = verticalSort(links, d.el, list, d.el.classList.contains('pinned') ? [0, pinned - 1] : [pinned, links.length - 1]);
        if (window.getSelection) window.getSelection().removeAllRanges();
        document.addEventListener('touchmove', noScroll, { passive: false });
      }
      e.preventDefault();
      d.sort.move(e.clientY - d.y0 + (list.scrollTop - d.s0));
    }, { passive: false });
    const up = commit => e => {
      const d = boardDrag;
      if (!d || e.pointerId !== d.pid || d.settling) return;
      stop();
      d.el.classList.remove('lift-ready');
      if (d.active) {
        boardClickGuard = Date.now();
        d.settling = true;
        d.sort.end(commit, (from, to) => {
          d.el.classList.remove('dragging');
          boardDrag = null;
          if (commit && from !== to) {
            const others = [...list.querySelectorAll('.board-link')].filter(x => x !== d.el);
            list.insertBefore(d.el, others[to] || null);
            Store.placeBoard(d.id, to);
          } else { sigs.sidebar = null; renderSidebar(Store.get()); }
        });
        return;
      }
      boardDrag = null;
      if (d.held && commit) {
        boardClickGuard = Date.now();
        const b = Store.get().boards.find(x => x.id === d.id);
        if (b) boardMenu(d.el, b, 'left');
      }
    };
    window.addEventListener('pointerup', up(true));
    window.addEventListener('pointercancel', up(false));
  }

  function edgeSpeed(y, sc) {
    const r = sc.getBoundingClientRect(), edge = 70;
    let top = r.top;
    const bar = document.getElementById('toolbar');
    if (bar && bar.offsetParent) { const b = bar.getBoundingClientRect(); if (b.top <= r.top + 16) top = Math.max(top, b.bottom); }
    const v = y < top + edge ? -Math.ceil((top + edge - y) / 5) : y > r.bottom - edge ? Math.ceil((y - (r.bottom - edge)) / 5) : 0;
    return U.clamp(v, -18, 18);
  }

  let tierDrag = null;
  const tierDragBusy = () => !!tierDrag;
  function setupTierDrag() {
    const tierRows = () => [...document.querySelectorAll('#tiers > .tier')];
    let scrollRaf = 0, lastY = 0;
    const noScroll = e => e.preventDefault();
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

    function autoScroll() {
      cancelAnimationFrame(scrollRaf);
      const step = () => {
        if (!tierDrag || !tierDrag.active) return;
        const sc = $('#board-scroll'), v = edgeSpeed(lastY, sc);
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
      d.active = false; d.settling = true;
      d.sort.end(commit, (from, to) => {
        d.el.classList.remove('tier-lifted');
        tierDrag = null;
        if (commit && to !== from) {
          const others = tierRows().filter(r => r !== d.el);
          $('#tiers').insertBefore(d.el, others[to] || addTierBtn);
          skipFlip = true;
          Store.moveTierTo(d.tier, to);
        }
      });
    }
    document.addEventListener('pointerdown', e => {
      if (e.button !== 0 || tierDrag || UI.top()) return;
      const grip = e.target.closest && e.target.closest('#tiers > .tier > .tier-label, #tiers > .tier > .tier-tools');
      if (!grip || e.target.closest('button, .tl-text, [contenteditable]')) return;
      const el = grip.parentElement;
      const handle = !!e.target.closest('.tier-grip');
      tierDrag = { tier: el.dataset.tier, el, startY: e.clientY, startX: e.clientX, startScroll: $('#board-scroll').scrollTop, active: false, touch: e.pointerType !== 'mouse' && !handle };
      lastY = e.clientY;
      if (handle && e.pointerType !== 'mouse') { e.preventDefault(); start(); place(lastY); return; }

      if (tierDrag.touch) tierDrag.timer = setTimeout(() => { if (tierDrag && !tierDrag.active && !tierDrag.settling) { start(); place(lastY); if (navigator.vibrate) navigator.vibrate(10); } }, 300);
    });
    document.addEventListener('pointermove', e => {
      const d = tierDrag;
      if (!d || d.settling) return;
      lastY = e.clientY;
      if (!d.active) {
        const moved = Math.abs(e.clientY - d.startY) > 6 || Math.abs(e.clientX - d.startX) > 6;
        if (!moved) return;
        if (d.touch) { finish(false); return; }
        start();
      }
      e.preventDefault();
      place(e.clientY);
    });
    document.addEventListener('pointerup', () => { if (tierDrag && !tierDrag.settling) finish(true); });
    document.addEventListener('pointercancel', () => { if (tierDrag && !tierDrag.settling) finish(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && tierDrag && tierDrag.active) finish(false); }, true);

    document.addEventListener('selectstart', e => { if (tierDrag && tierDrag.active) e.preventDefault(); });
  }

  function renderPool(b) {
    $('#pool-count').textContent = b.pool.length ? String(b.pool.length) : '';
    const zone = $('#pool-items');
    if (!poolEmpty) poolEmpty = h('div', { class: 'pool-empty' }, h('b', null, 'Ctrl+V'), ': paste an image or a link. You can also drop files here or type a name above');
    const ids = b.pool.filter(id => b.items[id]);
    const skel = [...pendingSkel].filter(p => p.boardId === b.id).flatMap(p => p.nodes);
    reconcile(zone, ids.length || skel.length ? ids.map(id => getCard(b.items[id])).concat(skel) : [poolEmpty]);
    for (const id of [...cardCache.keys()]) if (!b.items[id]) cardCache.delete(id);
  }

  const pendingSkel = new Set();

  function cardSig(it) {
    const b = Store.board(), st = Store.get().settings;
    return [it.title, it.image, it.imageUrl, it.links[0] ? it.links[0].url : '', it.date, st.dateFormat, st.dateRoman, JSON.stringify(b.hide || {}),
      it.tags.map(id => { const t = Store.tag(id); return t ? t.color : ''; }).join(',')].join('\u0001');
  }
  function getCard(it) {
    const sig = cardSig(it);
    const c = cardCache.get(it.id);
    if (c && c.sig === sig) return c.el;
    const el = cardEl(it);
    const oldImg = c && c.el.querySelector('img'), newImg = el.querySelector('img');
    if (oldImg && newImg && oldImg.src && oldImg.src === newImg.src && oldImg.complete && oldImg.naturalWidth) {
      oldImg.alt = newImg.alt;
      newImg.replaceWith(oldImg);
      el.classList.remove('img-loading');
    }
    cardCache.set(it.id, { sig, el });
    return el;
  }

  function cardEl(it) {
    const b = Store.board(), st = Store.get().settings;
    const hasImg = !offCard(b, 'image') && !!(it.image || it.imageUrl);
    const el = h('div', {
      class: 'card' + (hasImg ? ' has-img' : ' text-only'), draggable: 'false', tabindex: '0', dataset: { id: it.id },
      style: hasImg ? null : { '--hue': U.hashHue(it.title || it.id) },
    });
    if (hasImg) {
      const img = h('img', { alt: it.title || '', draggable: 'false', loading: 'lazy', decoding: 'async' });
      img.addEventListener('error', () => { el.classList.remove('img-loading'); el.classList.add('img-broken'); });
      img.addEventListener('load', () => el.classList.remove('img-loading'));
      Img.attach(img, it.image, it.imageUrl);
      if (!(img.complete && img.naturalWidth)) el.classList.add('img-loading');
      el.appendChild(img);
    }
    const title = it.title || (hasImg ? '' : I18n.tr('Untitled'));
    const date = !offCard(b, 'date') && it.date ? U.fmtDate(it.date, st.dateFormat || 'year', !!st.dateRoman) : '';
    if (title || date) el.appendChild(h('div', { class: 'cap' }, date ? h('span', { class: 'cap-date', textContent: date }) : null, title ? h('span', { own: title }) : null));
    const badges = [];
    if (!offCard(b, 'links') && it.links.length) {
      const li = U.linkInfo(it.links[0].url);
      badges.push(h('a', { class: 'bdg link', href: U.safeUrl(it.links[0].url), target: '_blank', rel: 'noopener noreferrer', draggable: 'false', title: I18n.tr(li.service) + ': ' + it.links[0].url, onClick: e => e.stopPropagation() }, ic(li.icon)));
    }
    if (badges.length) el.appendChild(h('div', { class: 'badges' }, badges));
    const tags = offCard(b, 'tags') ? [] : it.tags.map(id => Store.tag(id)).filter(Boolean);
    if (tags.length) el.appendChild(h('div', { class: 'tag-dots' }, tags.slice(0, 6).map(t => h('i', { style: { background: t.color } }))));
    return el;
  }

  function tipContent(it) {
    const b = Store.board(), st = Store.get().settings;
    const loc = Store.locate(b, it.id);
    const tags = hidden(b, 'tags') ? [] : it.tags.map(id => Store.tag(id)).filter(Boolean);
    const date = !hidden(b, 'date') && it.date ? U.fmtDate(it.date, st.dateFormat || 'year', !!st.dateRoman) : '';
    return h('div', { class: 'tip-inner' },
      h('div', { class: 'tip-title' }, it.title ? U.raw(it.title) : 'Untitled'),
      h('div', { class: 'tip-meta' },
        loc && loc.tier ? h('span', { class: 'pill-badge', style: { '--c': loc.tier.color }, own: loc.tier.label }) : h('span', { class: 'pill-badge muted-b' }, 'unsorted'),
        date ? h('span', { class: 'muted' }, date) : null,
        it.battles ? h('span', { class: 'muted' }, `rating ${it.rating} · ${it.wins}-${it.losses}`) : null),
      tags.length ? h('div', { class: 'tip-tags' }, tags.map(t => h('span', { class: 'tag', style: { '--c': t.color }, own: '#' + t.name }))) : null,
      !hidden(b, 'note') && it.note ? h('div', { class: 'tip-note', own: it.note.length > 420 ? it.note.slice(0, 420) + '…' : it.note }) : null,
      !hidden(b, 'links') && it.links.length ? h('div', { class: 'tip-links' }, it.links.slice(0, 4).map(l => { const li = U.linkInfo(l.url); return h('div', null, ic(li.icon), l.title ? h('span', { own: l.title }) : h('span', null, li.service)); })) : null,
      h('div', { class: 'tip-hint' }, 'Click to select, right-click to open, drag to move'));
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
      h('button', { class: 'chip-main', ownTitle: f.q, onClick: () => setFilter(filterQ.trim() === f.q.trim() ? '' : f.q) }, ic(G.starFill), ' ', h('span', { own: f.name })),
      h('button', { class: 'chip-x', title: 'Delete saved filter', onClick: () => Store.deleteFilter(f.id) }, '×'))));
    used.forEach(t => {
      const tok = tagToken(t.name);
      const on = hasToken(filterQ, tok), off = hasToken(filterQ, '-' + tok);
      wrap.appendChild(h('button', {
        class: 'chip tagchip' + (on ? ' on' : '') + (off ? ' off' : ''), style: { '--c': t.color },
        title: 'Click: show with this tag. Shift+click: hide it',
        onClick: e => toggleToken(tok, e.shiftKey),
      }, U.raw('#' + t.name), h('span', { class: 'chip-n' }, counts[t.id])));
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

  function setFilter(q) {
    filterQ = q;
    const inp = $('#filter');
    if (inp.value !== q) inp.value = q;
    $('#filter-clear').classList.toggle('hidden', !q);
    applyFilter();
    renderChips(Store.board());
  }

  let searchAll = false;
  function setSearchAll(on) {
    searchAll = !!on;
    $('#filter-scope').classList.toggle('on', searchAll);
    $('#view-board').classList.toggle('search-all', searchAll);
    const inp = $('#filter'), ph = searchAll ? 'Search all boards: text, #tag, year>2000, "phrase"' : 'Filter: text, #tag, tier:S, has:link, rating>1100, "phrase", -exclude, A | B';
    inp.__srcAttr = Object.assign(inp.__srcAttr || {}, { placeholder: ph });
    inp.placeholder = I18n.tr(ph);
    applyFilter();
    if (searchAll) $('#filter').focus();
  }
  function renderGlobalResults(parsed) {
    let box = $('#global-results');
    if (!box) { box = h('section', { id: 'global-results' }); $('#tiers').before(box); }
    box.innerHTML = '';
    if (!searchAll) return;
    if (parsed.empty) { box.appendChild(h('div', { class: 'gr-empty muted' }, 'Type a query: cards are found on all boards at once. For example #songs or year>2000')); return; }
    const st = Store.get();
    let total = 0;
    Store.boardOrder(st).forEach(b => {
      const ids = [...Filter.run(parsed, b)];
      if (!ids.length) return;
      total += ids.length;
      const found = new Set(ids), order = Store.orderedIds(b).filter(id => found.has(id));
      const cards = order.slice(0, 48).map(id => {
        const it = b.items[id], loc = Store.locate(b, id);
        const img = offCard(b, 'image') ? null : Img.forItem(it);
        return h('button', { class: 'gr-card', ownTitle: it.title || '', onClick: () => openFound(b.id, id) },
          h('span', { class: 'gr-thumb' + (img ? '' : ' empty'), style: img ? null : { '--hue': U.hashHue(it.title || it.id) } }, img),
          h('span', { class: 'gr-title', own: it.title || I18n.tr('Untitled') }),
          loc && loc.tier ? h('span', { class: 'pill-badge', style: { '--c': loc.tier.color }, own: loc.tier.label }) : h('span', { class: 'pill-badge muted-b' }, 'unsorted'));
      });
      box.appendChild(h('div', { class: 'gr-board card-box' },
        h('button', { class: 'gr-head', onClick: () => { setSearchAll(false); Store.setActive(b.id); } },
          ic(U.boardIcon(b)), h('b', { own: b.title || I18n.tr('Untitled') }), h('span', { class: 'muted' }, String(ids.length)), h('span', { class: 'spacer' }), h('span', { class: 'muted small' }, 'Open board')),
        h('div', { class: 'gr-cards' }, cards, order.length > 48 ? h('span', { class: 'muted small gr-more' }, '+' + (order.length - 48)) : null)));
    });
    if (!total) box.appendChild(h('div', { class: 'gr-empty muted' }, 'Nothing found on any board'));
  }
  function openFound(boardId, itemId) {
    setSearchAll(false);
    leaveGameThen(() => {
      Store.setActive(boardId);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (!Store.board().items[itemId]) return;
        const c = document.querySelector(`#main .card[data-id="${itemId}"]`);
        if (c) c.scrollIntoView({ block: 'center', behavior: motion() === 'full' ? 'smooth' : 'auto' });
        openItem(itemId);
      }));
    });
  }

  function applyFilter() {
    const b = Store.board();
    const parsed = Filter.parse(filterQ);
    renderGlobalResults(parsed);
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
    info.appendChild(h('span', null, `Found ${matchSet.size} of ${total}`));
    if (matchSet.size >= 2) info.appendChild(h('button', { class: 'link-btn', onClick: () => openBattle([...matchSet], 'By filter') }, ic(G.bolt), ' battle among results'));
    const others = Store.get().boards.filter(x => x.id !== b.id).map(x => ({ x, n: Filter.run(parsed, x).size })).filter(o => o.n > 0);
    if (others.length) {
      info.appendChild(h('span', { class: 'muted' }, ' · also on boards:'));
      others.slice(0, 6).forEach(o => info.appendChild(h('button', { class: 'chip small', onClick: () => Store.setActive(o.x.id) }, ic(U.boardIcon(o.x)), h('span', { own: `${o.x.title} (${o.n})` }))));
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
      ['word', 'searches titles, notes, tags, links and tier names; forgives typos'],
      ['"exact phrase"', 'the whole phrase'],
      ['-word  or  !word', 'exclude'],
      ['#tag   tag:tag   #"tag with spaces"', 'cards with the tag (matches the start of the name)'],
      ['tier:S   tier:S,A   tier:none', 'in a tier / in several / unsorted'],
      ['has:link  has:note  has:image  has:tag  has:battle', 'has link / description / image / tags / battles'],
      ['no:note   no:image', 'no description / image'],
      ['site:youtube   site:spotify   site:kinopoisk', 'link to a site or service'],
      ['rating>1100   wins>=3   losses<2   battles=0', 'by battle results'],
      ['title:word   note:word', 'search only in the title / description'],
      ['A | B    A OR B', 'any of the conditions'],
    ];
    UI.modal({
      title: 'Filter', wide: true,
      body: [
        h('p', { class: 'muted' }, 'Space-separated conditions are combined with AND. Russian keys work too: тир:, тег:, есть:, нет:, сайт:, рейтинг>, победы>…'),
        h('table', { class: 'help-table' }, rows.map(([a, c]) => h('tr', null, h('td', null, h('code', null, a)), h('td', null, c)))),
        h('p', { class: 'muted' }, 'Examples: ', h('code', null, '#songs tier:S,A -#rap'), ' · ', h('code', null, 'has:link no:note'), ' · ', h('code', null, '#movies | #series rating>1050')),
        h('p', { class: 'muted' }, 'The “☆” button saves the filter so you can turn it on with one click. “Dim” and “Hide” choose what happens to cards that don’t match.'),
      ],
    });
  }

  let drag = null;
  let indicator = null;
  let dropAt = null;

  const visibleCards = zone => [...zone.querySelectorAll(':scope > .card')].filter(c => !c.classList.contains('dragging') && c.offsetParent !== null);

  const isRtl = () => document.documentElement.dir === 'rtl';
  const edgeBefore = r => (isRtl() ? r.right + 3 : r.left - 5);
  const edgeAfter = r => (isRtl() ? r.left - 5 : r.right + 3);

  function layoutRect(el, cache) {
    const op = el.offsetParent;
    if (!op) return el.getBoundingClientRect();
    let pr = cache && cache.get(op);
    if (!pr) { pr = op.getBoundingClientRect(); if (cache) cache.set(op, pr); }
    const left = pr.left + op.clientLeft + el.offsetLeft - op.scrollLeft, top = pr.top + op.clientTop + el.offsetTop - op.scrollTop;
    return { left, top, width: el.offsetWidth, height: el.offsetHeight, right: left + el.offsetWidth, bottom: top + el.offsetHeight };
  }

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

    const M = 80;
    const seen = r => r.bottom > -M && r.top < innerHeight + M && r.right > -M && r.left < innerWidth + M;
    els.forEach(x => {
      if (!seen(first.get(x)) && !seen(last.get(x))) return;
      let [dx, dy] = delta(x);
      const row = x.classList.contains('card') && x.closest(rowsSel);
      if (row && first.has(row)) { const [rx, ry] = delta(row); dx -= rx; dy -= ry; }
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      x.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }], { duration: ms, easing: 'cubic-bezier(.2, .7, .3, 1)' });
    });
  }

  function moveSlot(zone, before) {
    const el = drag.el;
    const cards = [...zone.querySelectorAll(':scope > .card')].filter(c => c !== el);
    const anchor = before || (cards.length ? cards[cards.length - 1].nextSibling : zone.firstChild);
    if (el.parentNode === zone && (anchor === el || el.nextSibling === anchor)) return;
    flipMove([el.parentNode, zone], () => zone.insertBefore(el, anchor));
  }

  function returnHome() {
    const { el, home } = drag;
    if (el.parentNode === home.parent && el.nextSibling === home.next) return;
    flipMove([el.parentNode, home.parent], () => home.parent.insertBefore(el, home.next && home.next.parentNode === home.parent ? home.next : null));
  }

  function drawIndicator(x, y, hh) {
    if (!indicator) { indicator = h('div', { class: 'drop-indicator' }); document.body.appendChild(indicator); }
    const first = !indicator.classList.contains('on');
    if (first) indicator.style.transition = 'none';
    indicator.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    indicator.style.height = Math.round(hh) + 'px';
    if (first) { void indicator.offsetWidth; indicator.style.transition = ''; }
    indicator.classList.add('on');
  }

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

  function zoneAt(target) {
    if (!target || !target.closest) return null;
    const z = target.closest('.dropzone');
    if (z) return z;
    const host = target.closest('#tiers > .tier, #pool-wrap');
    return host ? host.querySelector('.dropzone') : null;
  }

  function modelIndex(zoneId, beforeCard) {
    const list = Store.zoneList(Store.board(), zoneId);
    if (!beforeCard) return list.length;
    const i = list.indexOf(beforeCard.dataset.id);
    return i < 0 ? list.length : i;
  }

  function setupDnD() {
    document.addEventListener('dragover', e => {
      if (UI.top()) { e.preventDefault(); e.dataTransfer.dropEffect = 'none'; return; }
      const zone = zoneAt(e.target);
      e.preventDefault();
      document.querySelectorAll('.dropzone.over').forEach(z => { if (z !== zone) z.classList.remove('over'); });
      if (!zone) { removePlaceholder(); e.dataTransfer.dropEffect = 'copy'; return; }
      zone.classList.add('over');
      e.dataTransfer.dropEffect = 'copy';
      const before = dropTarget(zone, e.clientX, e.clientY);
      if (!dropAt || dropAt.zone !== zone || dropAt.before !== before) { dropAt = { zone, before }; showIndicator(zone, before); }
    });
    document.addEventListener('dragleave', e => { if (!e.relatedTarget) { removePlaceholder(); document.querySelectorAll('.dropzone.over').forEach(z => z.classList.remove('over')); } });
    document.addEventListener('drop', async e => {
      if (UI.top()) { e.preventDefault(); return; }
      e.preventDefault();
      const zoneEl = zoneAt(e.target);
      const zoneId = zoneEl ? zoneEl.dataset.zone : 'pool';
      const before = zoneEl ? (dropAt && dropAt.zone === zoneEl ? dropAt.before : dropTarget(zoneEl, e.clientX, e.clientY)) : null;
      const index = zoneEl ? modelIndex(zoneId, before) : null;
      removePlaceholder();
      document.querySelectorAll('.dropzone.over').forEach(z => z.classList.remove('over'));
      const dt = e.dataTransfer;
      const files = [...(dt.files || [])].filter(f => f.type.startsWith('image/'));
      if (files.length) { await addImages(files, zoneId, index); return; }
      if ([...(dt.files || [])].some(f => /\.json$/i.test(f.name))) { UI.toast('To import a file, use “Storage → Import”'); return; }
      const uri = (dt.getData('text/uri-list') || '').split(/\r?\n/).filter(l => l && !l.startsWith('#'));
      const text = uri.length ? uri.join('\n') : dt.getData('text/plain');
      if (text) await addFromText(text, zoneId, index);
    });
  }

  function liveCounts() {

    const put = (el, n) => { const v = n ? String(n) : ''; if (el && el.textContent !== v) el.textContent = v; };
    document.querySelectorAll('#tiers > .tier').forEach(t => put(t.querySelector('.tl-count'), t.querySelectorAll('.dropzone > .card').length));
    put($('#pool-count'), document.querySelectorAll('#pool-items > .card').length);
  }

  let cardDrag = null;
  let lastPointer = 'mouse';
  let clickGuard = 0;
  function setupCardDrag() {
    const scroller = () => $('#board-scroll');
    const noScroll = e => e.preventDefault();
    let raf = 0;
    const cardSel = '#tiers .dropzone > .card[data-id], #pool-items > .card[data-id]';
    document.addEventListener('pointerdown', e => {
      lastPointer = e.pointerType || 'mouse';
      if (e.button !== 0 || cardDrag || UI.top() || tierDragBusy() || view !== 'board') return;
      const c = e.target.closest && e.target.closest(cardSel);
      if (!c || e.target.closest('a, button')) return;
      const touch = e.pointerType !== 'mouse';
      cardDrag = { c, id: c.dataset.id, pid: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, touch, active: false, held: false };
      if (touch) {
        cardDrag.timer = setTimeout(() => {
          const d = cardDrag;
          if (!d || d.active) return;
          d.held = true;
          c.classList.add('lift-ready');
          document.addEventListener('touchmove', noScroll, { passive: false });
          if (navigator.vibrate) navigator.vibrate(10);
        }, 280);
      }
    });
    document.addEventListener('pointermove', e => {
      const d = cardDrag;
      if (!d || e.pointerId !== d.pid) return;
      d.x = e.clientX; d.y = e.clientY;
      if (!d.active) {
        if (Math.hypot(d.x - d.x0, d.y - d.y0) < (d.touch ? 10 : 5)) return;
        if (d.touch && !d.held) { reset(); return; }
        start();
      }
      e.preventDefault();
      U.frame.gate(follow);
    }, { passive: false });
    document.addEventListener('pointerup', e => {
      const d = cardDrag;
      if (!d || e.pointerId !== d.pid) return;
      if (d.active) { finish(true); return; }
      const held = d.held;
      reset();

      if (held) { clickGuard = Date.now(); selectCard(d.id, { toggle: true }); }
    });
    document.addEventListener('pointercancel', () => { if (cardDrag) { if (cardDrag.active) finish(false); else reset(); } });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && cardDrag && cardDrag.active) { e.stopPropagation(); finish(false); } }, true);

    scroller().addEventListener('scroll', () => { if (cardDrag && cardDrag.active) U.frame.gate(follow); }, { passive: true });

    function reset() {
      const d = cardDrag;
      if (!d) return;
      clearTimeout(d.timer);
      d.c.classList.remove('lift-ready');
      document.removeEventListener('touchmove', noScroll, { passive: false });
      cardDrag = null;
    }
    function start() {
      const d = cardDrag;
      clearTimeout(d.timer);
      d.active = true;
      const r = d.c.getBoundingClientRect();
      d.dx = d.x0 - r.left; d.dy = d.y0 - r.top; d.w = r.width; d.h = r.height;

      d.ids = sel.has(d.id) && sel.size > 1 ? visibleOrder().filter(id => sel.has(id)) : [d.id];
      const g = d.c.cloneNode(true);
      g.classList.remove('selected', 'lift-ready', 'f-hit', 'f-dim');
      g.classList.add('card-ghost');
      g.removeAttribute('tabindex');
      Object.assign(g.style, { width: r.width + 'px', height: r.height + 'px', transform: `translate(${r.left}px, ${r.top}px)` });
      if (d.ids.length > 1) g.appendChild(h('span', { class: 'ghost-count' }, String(d.ids.length)));
      document.body.appendChild(g);
      d.ghost = g;
      d.release = holdBoard();
      drag = { id: d.id, el: d.c, home: { parent: d.c.parentNode, next: d.c.nextSibling } };
      d.c.classList.remove('lift-ready');
      d.c.classList.add('dragging');
      d.ids.forEach(id => { if (id !== d.id) { const x = document.querySelector(`#main .card[data-id="${id}"]`); if (x) x.classList.add('drag-also'); } });
      document.body.classList.add('is-dragging');
      UI.hideTip();
      if (window.getSelection) window.getSelection().removeAllRanges();
      if (d.touch) document.addEventListener('touchmove', noScroll, { passive: false });
      autoScroll();
    }

    function follow() {
      const d = cardDrag;
      const gx = d.x - d.dx, gy = d.y - d.dy;
      d.ghost.style.transform = `translate(${gx}px, ${gy}px) scale(1.04)`;
      const under = document.elementFromPoint(d.x, d.y);
      let zone = zoneAt(under);
      const inBoard = !!(under && under.closest && under.closest('#board-scroll'));

      if (!zone && inBoard && dropAt) zone = dropAt.zone;
      document.querySelectorAll('.dropzone.over').forEach(z => { if (z !== zone) z.classList.remove('over'); });
      if (!zone) {

        if (dropAt) { dropAt = null; returnHome(); liveCounts(); }
        if (indicator) indicator.classList.remove('on');
        return;
      }
      zone.classList.add('over');
      const before = dropTarget(zone, gx + d.w / 2, gy + d.h / 2);
      if (!dropAt || dropAt.zone !== zone || dropAt.before !== before) {
        dropAt = { zone, before };
        moveSlot(zone, before);
        liveCounts();
      }
      showSlotLine();
    }

    function autoScroll() {
      cancelAnimationFrame(raf);
      const step = () => {
        const d = cardDrag;
        if (!d || !d.active) return;
        const sc = scroller(), v = edgeSpeed(d.y, sc);
        if (v) sc.scrollTop += v;
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }
    function finish(commit) {
      U.frame.flush();
      const d = cardDrag;
      cancelAnimationFrame(raf);
      document.removeEventListener('touchmove', noScroll, { passive: false });
      const target = commit && dropAt ? dropAt.zone : null;
      hideIndicator();
      document.querySelectorAll('.dropzone.over').forEach(z => z.classList.remove('over'));
      document.body.classList.remove('is-dragging');
      clickGuard = Date.now();
      if (target) {

        let nx = d.c.nextElementSibling;
        while (nx && (!nx.classList.contains('card') || d.ids.includes(nx.dataset.id))) nx = nx.nextElementSibling;

        if (d.ids.length === 1) skipFlip = true;
        Store.moveItems(d.ids, target.dataset.zone, nx ? nx.dataset.id : null);
      } else returnHome();
      liveCounts();
      drag = null;
      cardDrag = null;
      d.release();

      const g = d.ghost, r = layoutRect(d.c);

      const done = () => {
        const shown = [d.c, ...document.querySelectorAll('#main .card.drag-also')];
        shown.forEach(x => { x.style.transition = 'none'; x.classList.remove('dragging', 'drag-also'); });
        void d.c.offsetWidth;
        g.remove();
        requestAnimationFrame(() => shown.forEach(x => { x.style.transition = ''; }));
      };
      const ms = SORT_MS();
      if (!ms) { done(); return; }
      g.classList.add('landing');
      g.style.transition = `transform ${ms}ms cubic-bezier(.2, .7, .3, 1), box-shadow ${ms}ms`;
      g.style.transform = `translate(${r.left}px, ${r.top}px)`;
      setTimeout(done, ms);
    }
  }

  const sel = new Set();
  let selAnchor = null, selBoardId = null, selBar = null;

  const visibleOrder = () => [...document.querySelectorAll('#tiers .dropzone > .card[data-id], #pool-items > .card[data-id]')]
    .filter(c => c.offsetParent !== null).map(c => c.dataset.id);
  function syncSelection() {
    const b = Store.board();
    if (!b || b.id !== selBoardId) { sel.clear(); selAnchor = null; selBoardId = b ? b.id : null; }
    for (const id of [...sel]) if (!b.items[id]) sel.delete(id);
    document.querySelectorAll('#main .card[data-id]').forEach(c => c.classList.toggle('selected', sel.has(c.dataset.id)));
    document.body.classList.toggle('has-selection', sel.size > 0);
    if (!sel.size) multiSel = false;
    renderSelBar();
  }
  function selectCard(id, { toggle = false, range = false } = {}) {
    if (range && selAnchor) {
      const order = visibleOrder(), a = order.indexOf(selAnchor), z = order.indexOf(id);
      if (a >= 0 && z >= 0) order.slice(Math.min(a, z), Math.max(a, z) + 1).forEach(x => sel.add(x));
      else sel.add(id);
    } else if (toggle) {
      if (sel.has(id)) sel.delete(id); else sel.add(id);
      selAnchor = id;
    } else {
      const only = sel.size === 1 && sel.has(id);
      sel.clear();
      if (!only) sel.add(id);
      selAnchor = id;
    }
    syncSelection();
  }
  let multiSel = false;
  const multiSelHint = () => UI.toast('Tap other cards to select them');
  function clearSelection() { if (!sel.size) return false; sel.clear(); selAnchor = null; syncSelection(); return true; }
  function selectAll() { visibleOrder().forEach(id => sel.add(id)); syncSelection(); }
  const selectedIds = () => visibleOrder().filter(id => sel.has(id)).concat([...sel].filter(id => !document.querySelector(`#main .card[data-id="${id}"]`)));

  function renderSelBar() {
    if (!selBar) { selBar = h('div', { class: 'sel-bar hidden', role: 'toolbar' }); $('#main').appendChild(selBar); }
    const n = sel.size;
    selBar.classList.toggle('hidden', !n || view !== 'board');
    if (!n) return;
    selBar.innerHTML = '';
    selBar.append(
      h('span', { class: 'sel-count' }, h('b', null, String(n)), ' ', U.plural(n, 'selected', 'selected', 'selected')),
      h('button', { class: 'btn small' + (multiSel ? ' on' : ''), title: 'Click cards to add them to the selection', 'aria-pressed': String(multiSel), onClick: () => {
        multiSel = !multiSel;
        renderSelBar();
        if (multiSel) multiSelHint();
      } }, ic(G.check), ' Select several'),
      h('button', { class: 'btn small', title: 'Add or remove tags on the selected cards', onClick: () => openSelTags() }, ic(G.tag), ' Tags'),
      h('button', { class: 'btn small', title: 'Move the selected cards', onClick: e => selMoveMenu(e.currentTarget) }, ic(G.list), ' To tier'),
      h('button', { class: 'btn small', title: 'Copy (Ctrl+C), paste with Ctrl+V', onClick: () => copySelected() }, ic(G.copy), ' Copy'),
      h('button', { class: 'btn small danger', title: 'Delete (Delete)', onClick: () => deleteSelected() }, ic(G.del), ' Delete'),
      h('button', { class: 'icon-btn sm', title: 'Clear selection (Esc)', onClick: () => clearSelection() }, ic(G.close)));
  }
  function deleteSelected() {
    const ids = selectedIds();
    if (!ids.length) return;
    Store.deleteItems(ids);
    clearSelection();
    UI.toast(ids.length === 1 ? 'Card deleted' : `Deleted: ${ids.length} ${U.plural(ids.length, 'card', 'cards', 'cards')}`, { action: { label: 'Undo', fn: () => Store.undo() } });
  }
  function selMoveMenu(anchor) {
    const b = Store.board(), ids = selectedIds();
    const inks = U.inkFor(b.tiers.map(t => t.color));
    const go = zone => { UI.closeMenu(); Store.moveItems(ids, zone, null); };
    UI.menu(anchor, [
      { header: 'Move to' },
      { el: h('div', { class: 'tier-pick menu-tiers' },
        b.tiers.map((t, ti) => h('button', { class: 'tp', style: { '--c': t.color, '--fg': t.textColor || inks[ti] }, own: t.label, onClick: () => go(t.id) })),
        h('button', { class: 'tp pool', onClick: () => go('pool') }, 'Unsorted')) },
    ]);
  }

  function openSelTags() {
    const ids = selectedIds();
    if (!ids.length) return;
    const list = h('div', { class: 'sel-tags' });
    const inp = h('input', { class: 'input', placeholder: 'New tag, then Enter', list: 'tag-datalist' });
    const draw = () => {
      const b = Store.board();
      list.innerHTML = '';
      Store.get().tags.forEach(t => {
        const have = ids.filter(id => b.items[id] && b.items[id].tags.includes(t.id)).length;
        const state = have === 0 ? '' : have === ids.length ? ' on' : ' some';
        list.appendChild(h('button', { class: 'tag sel-tag' + state, style: { '--c': t.color }, title: have && have < ids.length ? `On ${have} of ${ids.length}` : '',
          onClick: () => { Store.tagItems(ids, t.id, have !== ids.length); draw(); } }, U.raw('#' + t.name)));
      });
      if (!list.children.length) list.appendChild(h('div', { class: 'muted small' }, 'No tags yet. Type a new one below.'));
    };
    inp.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || !inp.value.trim()) return;
      e.preventDefault();
      inp.value.split(/[,\s]+/).map(x => x.replace(/^#/, '').trim()).filter(Boolean).forEach(name => { const tid = Store.ensureTag(name); if (tid) Store.tagItems(ids, tid, true); });
      inp.value = '';
      draw();
    });
    draw();
    const m = UI.modal({ title: `Tags for ${ids.length} ${U.plural(ids.length, 'card', 'cards', 'cards')}`, cls: 'small',
      body: h('div', { class: 'stack' }, h('div', { class: 'muted small' }, 'Click a tag to add it to all selected cards, click again to remove it.'), list, inp),
      footer: [h('div', { class: 'spacer' }), h('button', { class: 'btn primary', onClick: () => m.close() }, 'Done')] });
    setTimeout(() => inp.focus(), 50);
  }

  let cardClip = null;
  function copySelected() {
    const b = Store.board(), ids = selectedIds().filter(id => b.items[id]);
    if (!ids.length) return;
    const text = ids.map(id => b.items[id].title || I18n.tr('Untitled')).join('\n');
    cardClip = { text, items: ids.map(id => JSON.parse(JSON.stringify(b.items[id]))) };
    U.copyText(text).catch(() => {});
    UI.toast(`Copied: ${ids.length} ${U.plural(ids.length, 'card', 'cards', 'cards')}. Ctrl+V pastes them into “Unsorted”`, { timeout: 2200 });
  }
  function pasteCards() {
    const items = cardClip.items.map(it => Object.assign(JSON.parse(JSON.stringify(it)), { id: null, createdAt: Date.now() }));
    const ids = Store.addItems(items, 'pool');
    flashZone('pool');
    sel.clear(); ids.forEach(id => sel.add(id)); selAnchor = ids[ids.length - 1] || null;
    requestAnimationFrame(syncSelection);
    UI.toast(`Pasted: ${ids.length} ${U.plural(ids.length, 'card', 'cards', 'cards')}`, { action: { label: 'Undo', fn: () => Store.undo() } });
  }

  function cleanName(name) {
    if (!name || /^(image|\u0438\u0437\u043e\u0431\u0440\u0430\u0436\u0435\u043d\u0438\u0435|clipboard|untitled|unknown|blob)(\s*\(\d+\))?\.\w+$/i.test(name)) return '';
    return name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').trim();
  }

  function addToBoard(boardId, items, zone, index) {
    if (!Store.get().boards.some(x => x.id === boardId)) boardId = Store.board().id;
    const here = Store.board().id === boardId;
    const target = Store.get().boards.find(x => x.id === boardId);
    const ids = Store.addItems(items, zone, index, boardId);
    if (here) flashZone(zone);
    const msg = `Added: ${ids.length} ${U.plural(ids.length, 'card', 'cards', 'cards')}`;
    UI.toast(here ? msg : [h('span', null, msg), ' → ', h('span', { own: target.title || I18n.tr('Untitled') })], { action: { label: 'Undo', fn: () => Store.undo() } });
    return ids;
  }

  async function addImages(files, zone = 'pool', index = null) {
    const boardId = Store.board().id;
    const items = [];
    for (const f of files) {
      try { items.push({ title: cleanName(f.name), image: await Img.save(f) }); }
      catch (e) { console.error(e); UI.toast('Could not process the image ' + (f.name || ''), { type: 'error' }); }
    }
    if (!items.length) return [];
    return addToBoard(boardId, items, zone, index);
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const langCollator = new Intl.Collator('en');

  async function bridgeCall(name, args, tries = 3) {
    const bridge = Sync.Native.available ? Sync.Native : Sync.Tg.available ? Sync.Tg : null;
    if (!bridge) return null;
    for (let attempt = 0; attempt < tries; attempt++) {
      let r = null;
      try { r = await Promise.race([bridge.call(name, args), sleep(25000).then(() => null)]); } catch (e) { return null; }
      if (r && r.status === 200) return r;
      if (!r || r.status !== 429) return null;
      await sleep(2000 * (attempt + 1));
    }
    return null;
  }

  async function spotifyPage(url) {
    const r = await bridgeCall('spotifyMeta', { url }, 4);
    return r && r.title ? r : null;
  }

  function fromSpotifyPage(r) {
    const parts = (r.description || '').split(' · ').map(x => x.trim()).filter(Boolean);
    const year = /^\d{4}/.test(r.date || '') ? r.date.slice(0, 4) : (parts.find(x => /^\d{4}$/.test(x)) || '');
    const rec = { title: r.title || '', cover: r.image || '', date: Links.normDate(r.date) || year };
    const sec = parseInt(r.duration, 10);
    if (sec > 0) rec.duration = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
    const kind = parts.length >= 3 ? parts[parts.length - 2] : '';
    if (kind === 'Song' && parts.length >= 4) { rec.artist = parts[0]; rec.album = parts.slice(1, -2).join(' · '); }
    else if (/\/album\//.test(r.url || '') || /^Album$/i.test(parts[1] || '')) rec.artist = parts[0] || '';
    return rec;
  }

  function spotifyLocal(s) {
    const m = /^(?:https:\/\/open\.spotify\.com\/local\/([^/]*)\/([^/]*)\/([^/]*)\/(\d*)|spotify:local:([^:]*):([^:]*):([^:]*):(\d*))\/?$/i.exec(String(s || '').trim());
    if (!m) return null;
    const raw = m[1] != null ? m.slice(1, 5) : m.slice(5, 9);
    const dec = x => { const v = (x || '').replace(/\+/g, ' '); try { return decodeURIComponent(v).trim(); } catch (e) { return v.trim(); } };
    const [artist, album, track] = raw.map(dec);
    return { url: 'https://open.spotify.com/local/' + raw.join('/'), rec: { title: track || '', artist, album } };
  }

  const STEAM_RE = /^https?:\/\/store\.steampowered\.com\/app\/(\d{1,10})(?:\/([^/?#]*))?/i;
  async function steamMeta(url) {
    const m = STEAM_RE.exec(url);
    if (!m) return null;
    let slug = m[2] || '';
    try { slug = decodeURIComponent(slug); } catch (e) {  }
    const out = { title: slug.replace(/_/g, ' ').trim(), cover: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${m[1]}/library_600x900.jpg` };
    const r = await bridgeCall('steamMeta', { id: m[1] });
    if (r) {
      if (r.name) out.title = r.name;
      if (r.image) out.cover = r.image;
      Object.assign(out, { date: Links.normDate(r.date), artist: r.developer, label: r.publisher, genre: r.genres, description: r.description });
    }
    return out;
  }

  async function fetchMeta(url) {
    const local = spotifyLocal(url);
    if (local) return local.rec;
    if (STEAM_RE.test(url)) return steamMeta(url);
    const svc = Links.service(url).id;
    const yt = U.youtubeId(url);
    const openSpotify = U.linkInfo(url).host === 'open.spotify.com';
    if (openSpotify) {
      const page = await spotifyPage(url);
      if (page) return fromSpotifyPage(Object.assign({ url }, page));
    }
    let ep = null;
    if (yt) ep = 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + yt);
    else if (openSpotify) ep = 'https://open.spotify.com/oembed?url=' + encodeURIComponent(url);
    else if (svc === 'soundcloud') ep = 'https://soundcloud.com/oembed?format=json&url=' + encodeURIComponent(url);
    else if (svc === 'vimeo') ep = 'https://vimeo.com/api/oembed.json?url=' + encodeURIComponent(url);
    if (ep) {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 6000);
          const r = await fetch(ep, { signal: ctrl.signal, referrerPolicy: 'no-referrer' });
          clearTimeout(t);
          if (r.status === 429) { await sleep(2000 * (attempt + 1)); continue; }
          if (r.ok) return Links.fromOembed(await r.json(), svc, yt);
        } catch (e) {  }
        break;
      }
    }
    if (svc === 'apple-music') { const r = await Links.apple(url); if (r) return r; }

    if (openSpotify) return null;

    const page = await bridgeCall('pageMeta', { url });
    if (page) return Links.fromPage(url, page, svc);
    return yt ? Links.fromOembed({}, svc, yt) : null;
  }

  async function imageFromRemote(url) {
    const id = await Img.tryLocalize(url);
    return id ? { image: id, imageUrl: null } : { image: null, imageUrl: url };
  }

  async function readLine(line) {
    if (U.isImageUrl(line)) return Object.assign({ title: U.titleFromUrl(line) }, await imageFromRemote(line));
    let title = '', url = null;
    const loc = /^\s*spotify:local:/i.test(line) && spotifyLocal(line);
    if (loc) line = loc.url;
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
    return { url, title, rec: await fetchMeta(url) };
  }

  async function cardFromLink(x, choice, svc) {
    const c = x.rec ? Links.toCard(x.rec, choice) : {};
    const img = c.thumb ? await imageFromRemote(c.thumb) : {};
    const out = { title: x.title || c.title || U.titleFromUrl(x.url), links: [{ url: x.url, title: '' }] };
    if (c.note) out.note = c.note;
    if (c.date) out.date = c.date;
    return Object.assign(out, img);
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

  const PASTE_MAX = 100;
  async function addFromText(text, zone = 'pool', index = null) {
    const all = String(text).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const lines = all.slice(0, PASTE_MAX);
    if (!lines.length) return [];
    const boardId = Store.board().id;
    if (all.length > PASTE_MAX) UI.toast(`You can add up to ${PASTE_MAX} cards at once: adding the first ${PASTE_MAX}, paste the rest next time`, { timeout: 6000 });
    const urls = lines.filter(U.isUrl).length;
    const prog = urls ? UI.progress(`Fetching link details: 0 of ${urls}`) : null;

    const skel = { boardId, nodes: urls && zone === 'pool' && index == null ? Array.from({ length: Math.min(urls, 12) }, () => h('div', { class: 'skeleton', 'aria-hidden': 'true' })) : [] };
    if (skel.nodes.length) { pendingSkel.add(skel); renderPool(Store.board()); }
    let doneUrls = 0, items;
    try {
      items = await mapLimit(lines, 3, async line => {
        const it = await readLine(line);
        if (prog && U.isUrl(line)) prog.set(`Fetching link details: ${++doneUrls} of ${urls}`);
        return it;
      });
    } finally {
      if (prog) prog.done();
      pendingSkel.delete(skel); skel.nodes.forEach(n => n.remove());
    }

    const choices = new Map();
    for (const it of items) {
      if (!it || !it.url || !it.rec) continue;
      const svc = Links.service(it.url);
      if (!choices.has(svc.id)) choices.set(svc.id, await Links.resolveChoice(svc, it.rec));
    }
    items = await mapLimit(items, 4, it => { if (!it || !it.url) return it; const id = Links.service(it.url).id; return cardFromLink(it, choices.get(id) || Links.choiceFor(id), id); });
    for (let k = 0; k < items.length; k++) if (!items[k]) items[k] = { title: U.isUrl(lines[k]) ? U.titleFromUrl(lines[k]) : lines[k], links: U.isUrl(lines[k]) ? [{ url: lines[k], title: '' }] : [] };
    items.forEach(it => {
      if (it.tagNames) { it.tags = it.tagNames.map(n => Store.ensureTag(n)).filter(Boolean); delete it.tagNames; }
    });
    return addToBoard(boardId, items, zone, index);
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

      const names = new Set(files.map(f => f.name));
      const words = cd.getData('text/plain').split(/[\r\n]+/).map(x => x.trim()).filter(Boolean);
      if (files.length && U.isTyping(e.target) && words.some(x => !names.has(x.split(/[\\/]/).pop()))) return;
      if (top) {
        if (files.length && top.onPasteImage) { e.preventDefault(); top.onPasteImage(files[0]); }
        return;
      }
      const typing = U.isTyping(e.target);

      if (files.length) { e.preventDefault(); await addImages(files, 'pool'); return; }
      if (typing) return;
      const text = cd.getData('text/plain');
      if (cardClip && text && text.replace(/\r/g, '') === cardClip.text) { e.preventDefault(); pasteCards(); return; }
      if (text && text.trim()) { e.preventDefault(); await addFromText(text, 'pool'); }
    });
  }

  const SHAPE_RATIO = { portrait: 1 / 1.4, wide: 1.6 };
  async function openCrop(id, file, done) {
    const it = Store.board().items[id];
    if (!it) return;
    const cropped = Store.cropOf(it);
    let blob = file || null;
    if (!blob) {
      let src = cropped ? it.imageFull : it.image;

      if (!src && it.imageUrl) { src = await Img.tryLocalize(it.imageUrl); if (src) Store.updateItem(id, { image: src, imageUrl: null }); }
      blob = src ? await Img.getBlob(src) : null;
    }
    if (!blob) { UI.toast('This picture could not be cropped: add it as a file', { type: 'error' }); return; }
    const url = URL.createObjectURL(blob);
    let im;
    try { im = await Img.load(url); } catch (e) { URL.revokeObjectURL(url); UI.toast('Could not process the image', { type: 'error' }); return; }
    const W = im.naturalWidth, H = im.naturalHeight;
    const cardRatio = SHAPE_RATIO[Store.board().cardShape] || 1;
    let ratio = cardRatio;

    const fit = rt => {
      if (!rt) return { x: 0, y: 0, w: W, h: H };
      const w = Math.min(W, H * rt), hh = w / rt;
      return { x: (W - w) / 2, y: (H - hh) / 2, w, h: hh };
    };
    let r = cropped && !file ? { x: it.crop.x * W, y: it.crop.y * H, w: it.crop.w * W, h: it.crop.h * H } : fit(ratio);
    if (cropped && !file && Math.abs(r.w / r.h - ratio) > 0.02) ratio = 0;
    const MIN = Math.max(16, Math.min(W, H) * 0.04);

    const pic = h('img', { class: 'crop-img', src: url, alt: '', draggable: 'false' });
    const frame = h('div', { class: 'crop-frame' + (Store.board().cardShape === 'circle' ? ' circle' : '') },
      ['nw', 'ne', 'sw', 'se'].map(c => h('i', { class: 'crop-h ' + c, dataset: { c } })));

    const stage = h('div', { class: 'crop-stage' }, h('div', { class: 'crop-inner' }, pic, frame));
    const size = h('span', { class: 'muted small crop-size' });
    function paint() {
      Object.assign(frame.style, { left: r.x / W * 100 + '%', top: r.y / H * 100 + '%', width: r.w / W * 100 + '%', height: r.h / H * 100 + '%' });
      size.textContent = Math.round(r.w) + ' × ' + Math.round(r.h);
    }
    const clampMove = () => { r.x = U.clamp(r.x, 0, W - r.w); r.y = U.clamp(r.y, 0, H - r.h); };

    function resize(w, hh, ax, ay, fx, fy) {
      if (ratio) { hh = w / ratio; }

      const maxW = fx < 0 ? ax : fx > 0 ? W - ax : Math.min(ax, W - ax) * 2;
      const maxH = fy < 0 ? ay : fy > 0 ? H - ay : Math.min(ay, H - ay) * 2;
      w = U.clamp(w, MIN, maxW); hh = U.clamp(hh, MIN, maxH);
      if (ratio) { if (w / hh > ratio) w = hh * ratio; else hh = w / ratio; }
      r = { w, h: hh, x: fx < 0 ? ax - w : fx > 0 ? ax : ax - w / 2, y: fy < 0 ? ay - hh : fy > 0 ? ay : ay - hh / 2 };
      clampMove();
    }
    const scale = () => W / pic.getBoundingClientRect().width;
    frame.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault();
      frame.setPointerCapture(e.pointerId);
      const k = scale(), r0 = Object.assign({}, r), x0 = e.clientX, y0 = e.clientY;
      const c = e.target.dataset.c;

      const fx = c ? (c[1] === 'w' ? -1 : 1) : 0, fy = c ? (c[0] === 'n' ? -1 : 1) : 0;
      const ax = fx < 0 ? r0.x + r0.w : r0.x, ay = fy < 0 ? r0.y + r0.h : r0.y;
      const move = ev => {
        const dx = (ev.clientX - x0) * k, dy = (ev.clientY - y0) * k;
        if (!c) { r = Object.assign({}, r0, { x: r0.x + dx, y: r0.y + dy }); clampMove(); }
        else {
          const w = r0.w + dx * fx, hh = r0.h + dy * fy;

          resize(ratio && Math.abs(dy * fy) * ratio > Math.abs(dx * fx) ? hh * ratio : w, hh, ax, ay, fx, fy);
        }
        paint();
      };
      const up = () => { frame.removeEventListener('pointermove', move); frame.removeEventListener('pointerup', up); frame.removeEventListener('pointercancel', up); };
      frame.addEventListener('pointermove', move); frame.addEventListener('pointerup', up); frame.addEventListener('pointercancel', up);
    });
    stage.addEventListener('wheel', e => {
      e.preventDefault();
      const f = e.deltaY > 0 ? 1.08 : 1 / 1.08;
      resize(r.w * f, r.h * f, r.x + r.w / 2, r.y + r.h / 2, 0, 0);
      paint();
    }, { passive: false });

    const shapePick = segControl([['card', 'Like the cards'], ['free', 'Free']], ratio ? 'card' : 'free', v => {
      ratio = v === 'card' ? cardRatio : 0;
      if (ratio) resize(Math.min(r.w, r.h * ratio), r.h, r.x + r.w / 2, r.y + r.h / 2, 0, 0);
      paint();
    });
    const isGif = blob.type === 'image/gif';
    async function apply() {
      okBtn.disabled = true;
      try {
        const c = document.createElement('canvas');
        const k = Math.min(1, 1200 / Math.max(r.w, r.h));
        c.width = Math.max(1, Math.round(r.w * k)); c.height = Math.max(1, Math.round(r.h * k));
        const g = c.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(im, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
        const out = await new Promise(res => c.toBlob(res, 'image/png'));
        const cur = Store.board().items[id];

        const full = file ? await Img.save(file, { maxSize: 1600 }) : (Store.cropOf(cur) ? cur.imageFull : cur.image);
        const img = await Img.save(out);
        Store.updateItem(id, { image: img, imageUrl: null, imageFull: full, crop: { x: r.x / W, y: r.y / H, w: r.w / W, h: r.h / H, of: img } });
        m.close();
        if (done) done();
      } catch (e) { okBtn.disabled = false; UI.toast('Could not process the image', { type: 'error' }); }
    }
    const okBtn = h('button', { class: 'btn primary', onClick: apply }, 'Apply');
    const m = UI.modal({
      title: 'Crop the picture', cls: 'crop-modal', wide: true, onClose: () => URL.revokeObjectURL(url),
      body: [
        h('div', { class: 'row gap crop-bar' }, shapePick,
          h('button', { class: 'btn small ghost', onClick: () => { r = fit(ratio); paint(); } }, 'Whole picture'), h('div', { class: 'spacer' }), size),
        stage,
        h('p', { class: 'muted small' }, 'Drag the frame to pick a part of the picture. The corners and the mouse wheel change its size.'),
        isGif ? h('p', { class: 'muted small' }, 'After cropping, a GIF no longer moves.') : null,
      ],
      footer: [
        cropped && !file ? h('button', { class: 'btn ghost', onClick: () => { Store.updateItem(id, { image: it.imageFull, imageFull: null, crop: null }); m.close(); if (done) done(); } }, 'Uncrop') : null,
        h('div', { class: 'spacer' }),
        h('button', { class: 'btn', onClick: () => m.close() }, 'Cancel'), okBtn],
    });
    paint();
  }

  function openItem(id) {
    const b = Store.board();
    if (!b.items[id]) return;
    const order = Store.orderedIds(b).filter(x => !matchSet || matchSet.has(x));
    const idx = order.indexOf(id);
    const get = () => Store.board().items[id];
    const it = get();

    const imgBox = h('div', { class: 'im-image', tabindex: '0', title: 'Click and press Ctrl+V, or drop an image', dataset: { shape: b.imageShape || b.cardShape || 'square' } });

    let fresh = null;
    const cropBtn = h('button', { class: 'btn small', onClick: () => { const cur = get(); openCrop(id, fresh && cur && fresh.img === cur.image ? fresh.file : null, renderImg); } }, 'Crop…');
    const previewDots = h('div', { class: 'tag-dots im-dots' });
    function renderDots() {
      const cur = get();
      previewDots.innerHTML = '';
      if (cur) cur.tags.forEach(tid => { const t = Store.tag(tid); if (t) previewDots.appendChild(h('i', { style: { background: t.color }, ownTitle: '#' + t.name })); });
    }
    function renderImg() {
      imgBox.innerHTML = '';
      const cur = get();
      const has = !!(cur && (cur.image || cur.imageUrl));
      cropBtn.classList.toggle('hidden', !has);
      if (has) { const img = h('img', { alt: '' }); Img.attach(img, cur.image, cur.imageUrl); imgBox.appendChild(img); }
      else imgBox.appendChild(h('div', { class: 'im-ph' }, h('div', { class: 'big' }, ic(G.pic)), h('div', null, h('b', null, 'Ctrl+V'), ': paste an image'), h('div', { class: 'muted small' }, 'or drop a file here')));
      renderDots();
      imgBox.appendChild(previewDots);
    }
    async function setImageFile(file) {
      try { const imgId = await Img.save(file); fresh = { file, img: imgId }; Store.updateItem(id, { image: imgId, imageUrl: null }); renderImg(); }
      catch (e) { UI.toast('Could not process the image', { type: 'error' }); }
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

    const titleInp = h('input', { class: 'input title-input', value: it.title, placeholder: 'Title|name', onInput: e => Store.updateItem(id, { title: e.target.value }, 'title:' + id) });

    const tierRow = h('div', { class: 'tier-pick' });
    function renderTierRow() {
      tierRow.innerHTML = '';
      U.append(tierRow, tierPickButtons(Store.board(), id, zone => { Store.moveItem(id, zone, null); renderTierRow(); }));
    }
    renderTierRow();

    const tagsBox = h('div', { class: 'tag-pick' });
    const tagInp = h('input', { class: 'input tag-input', placeholder: '＋ tag (Enter)', list: 'tag-datalist' });
    tagInp.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ',') {
        e.preventDefault();
        const names = tagInp.value.split(',').map(s => s.trim().replace(/^#/, '')).filter(Boolean);
        names.forEach(n => { const tid = Store.ensureTag(n); if (tid && !get().tags.includes(tid)) Store.toggleItemTag(id, tid); });
        tagInp.value = '';
        renderTags();
        tagInp.focus();
      }
    });
    function renderTags() {
      tagsBox.innerHTML = '';
      const cur = get();
      const all = Store.get().tags.slice().sort((a, c) => (cur.tags.includes(c.id) - cur.tags.includes(a.id)) || a.name.localeCompare(c.name, 'ru'));
      all.forEach(t => tagsBox.appendChild(h('button', {
        class: 'tag toggle' + (cur.tags.includes(t.id) ? ' on' : ''), style: { '--c': t.color },
        onClick: () => { Store.toggleItemTag(id, t.id); renderTags(); },
      }, U.raw('#' + t.name))));
      tagsBox.appendChild(tagInp);
      renderDots();
    }
    renderTags();

    const note = h('textarea', { class: 'input note', rows: '7', placeholder: 'Why this place? What hooked you, what you disliked, what to compare it with…', value: it.note,
      onInput: e => { Store.updateItem(id, { note: e.target.value }, 'note:' + id); autoGrow(e.target); } });
    setTimeout(() => autoGrow(note), 0);

    const linksBox = h('div', { class: 'links' });
    const linkUrl = h('input', { class: 'input', placeholder: 'Paste a link to a movie, track or page', title: 'The link is added right away. Press Enter to add another one' });

    let draft = null, draftUrl = '';
    const fullUrl = v => (/^https?:\/\//i.test(v) ? v : 'https://' + v);
    function syncDraft() {
      const url = linkUrl.value.trim();
      const links = get().links.slice();

      if (draft != null && (!links[draft] || links[draft].url !== draftUrl)) draft = null;
      if (!url) {
        if (draft == null) return;
        links.splice(draft, 1);
        draft = null;
      } else {
        const link = { url: fullUrl(url), title: draft != null && links[draft] ? links[draft].title || '' : '' };
        if (draft == null) { links.push(link); draft = links.length - 1; } else links[draft] = link;
        draftUrl = link.url;
      }
      Store.updateItem(id, { links }, 'link:' + id + ':' + links.length);
      renderLinks();
      clearTimeout(metaTimer); metaTimer = 0;
      if (url) metaTimer = setTimeout(() => { metaTimer = 0; fillFromLink(fullUrl(url)); }, 900);
    }

    let metaTimer = 0, metaFor = '';
    async function fillFromLink(full) {
      if (full === metaFor || !/^https?:\/\/[^\s/]+\.[^\s/]{2,}/i.test(full)) return;
      const cur = get();
      if (!cur || (cur.title && (cur.image || cur.imageUrl))) return;
      metaFor = full;
      const rec = await fetchMeta(full);
      if (!rec || !get()) return;
      const svcId = Links.service(full).id;
      const meta = Links.toCard(rec, Links.choiceFor(svcId));

      const patch = {}, now = get();
      if (!now.title && !titleInp.value.trim() && meta.title) patch.title = titleInp.value = meta.title;
      if (!(now.note || '').trim() && !note.value.trim() && meta.note) { patch.note = note.value = meta.note; autoGrow(note); }
      if (!now.date && !dateInp.value.trim() && meta.date) { patch.date = meta.date; dateInp.value = U.fmtDate(meta.date, 'full'); }
      if (Object.keys(patch).length) Store.updateItem(id, patch, 'meta:' + id);

      if (now.image || now.imageUrl || !meta.thumb) return;
      const img = await imageFromRemote(meta.thumb), later = get();
      if (!later || later.image || later.imageUrl) return;
      Store.updateItem(id, img, 'meta:' + id);
      renderImg();
    }
    function addLink() {
      const url = linkUrl.value.trim();
      if (!url) return;
      if (draft == null) syncDraft();
      clearTimeout(metaTimer); metaTimer = 0;
      fillFromLink(fullUrl(url));
      draft = null;
      linkUrl.value = '';
      linkUrl.focus();
    }
    linkUrl.addEventListener('input', syncDraft);
    linkUrl.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addLink(); } });

    let editing = -1;
    function editLink(i) {
      if (draft === i) { draft = null; linkUrl.value = ''; clearTimeout(metaTimer); metaTimer = 0; }
      editing = i;
      renderLinks();
    }
    function saveLink(i, url, title) {
      editing = -1;
      const v = url.trim();
      if (!v) Store.updateItem(id, cur => ({ links: cur.links.filter((_, j) => j !== i) }));
      else {
        const safe = U.safeUrl(fullUrl(v));
        if (safe) Store.updateItem(id, cur => ({ links: cur.links.map((l, j) => (j === i ? { url: safe, title: title.trim() } : l)) }));
      }
      renderLinks();
    }
    function linkEditor(l, i) {
      const li = U.linkInfo(l.url);
      const urlInp = h('input', { class: 'input', value: l.url, placeholder: 'Link address', 'aria-label': 'Link address' });
      const capInp = h('input', { class: 'input', value: l.title || '', placeholder: 'Caption (optional)', 'aria-label': 'Caption' });
      let closed = false;
      const done = save => { if (closed) return; closed = true; if (save) saveLink(i, urlInp.value, capInp.value); else { editing = -1; renderLinks(); } };
      const row = h('div', { class: 'link-row editing' },
        h('span', { class: 'link-ic' }, ic(li.icon)), urlInp, capInp,
        h('button', { class: 'icon-btn sm', title: 'Done', onClick: () => done(true) }, ic(G.check)));
      row.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); done(true); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
      });
      row.addEventListener('focusout', e => { if (!row.contains(e.relatedTarget)) setTimeout(() => { if (!row.contains(document.activeElement)) done(true); }, 0); });
      setTimeout(() => { (l.title ? urlInp : capInp).focus(); }, 0);
      return row;
    }
    function renderLinks() {
      linksBox.innerHTML = '';
      get().links.forEach((l, i) => {
        if (i === editing) { linksBox.appendChild(linkEditor(l, i)); return; }
        const li = U.linkInfo(l.url);
        linksBox.appendChild(h('div', { class: 'link-row', title: 'Click to change the address or caption', onClick: e => { if (!e.target.closest('a, button')) editLink(i); } },
          h('span', { class: 'link-ic' }, ic(li.icon)),
          h('span', { class: 'link-main' },
            h('a', { href: U.safeUrl(l.url), target: '_blank', rel: 'noopener noreferrer', title: l.url }, l.title ? U.raw(l.title) : li.service),
            h('span', { class: 'muted small' }, ' ' + li.host)),
          h('button', { class: 'icon-btn sm', title: 'Change', onClick: () => editLink(i) }, ic(G.edit)),
          h('button', { class: 'icon-btn sm', title: 'Remove link', onClick: () => {

            if (draft === i) { draft = null; linkUrl.value = ''; clearTimeout(metaTimer); metaTimer = 0; } else if (draft != null && i < draft) draft--;
            Store.updateItem(id, cur => ({ links: cur.links.filter((_, j) => j !== i) }));
            renderLinks();
          } }, '✕')));
      });
    }
    renderLinks();

    const stats = h('div', { class: 'im-stats' },
      it.battles ? `★ ${it.rating} · ${it.wins} wins · ${it.losses} losses${it.draws ? ' · ' + it.draws + ' draws' : ''}` : 'Not in any battles yet',
      it.cups ? [' · ', h('span', null, 'Tournament wins'), ': ' + it.cups] : null,
      h('span', { class: 'muted' }, ' · added ' + U.fmtTime(it.createdAt)));

    const dateInp = h('input', { class: 'input date-input', value: it.date ? U.fmtDate(it.date, 'full') : '', placeholder: '1987, 11.1987 or 12.11.1987', inputmode: 'numeric' });
    const dateNote = h('span', { class: 'muted small date-hint' });
    const commitDate = () => {
      const v = U.parseDate(dateInp.value);
      if (v === null) { dateInp.classList.add('bad'); dateNote.textContent = I18n.tr('That doesn’t look like a date'); return; }
      dateInp.classList.remove('bad'); dateNote.textContent = '';
      if (v !== (get().date || '')) Store.updateItem(id, { date: v }, 'date:' + id);
    };
    let dateTouched = false;
    dateInp.addEventListener('input', () => { dateTouched = true; });
    dateInp.addEventListener('change', commitDate);
    dateInp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); commitDate(); dateInp.blur(); } });
    const bh = Store.board();
    const field = (k, ...els) => (hidden(bh, k) ? null : els);

    const go = d => { const nid = order[idx + d]; if (nid) { m.close(); openItem(nid); } };
    const release = holdBoard();

    const off = Store.on(() => { if (!get()) m.close(); });
    const m = UI.modal({
      title: null, cls: 'item-modal', wide: true,
      onClose: () => {
        off();

        if (dateTouched && get()) commitDate();

        if (metaTimer) { clearTimeout(metaTimer); metaTimer = 0; const url = linkUrl.value.trim(); if (url && get()) fillFromLink(fullUrl(url)); }
        release();
      },
      body: h('div', { class: 'im-grid' },
        h('div', { class: 'im-left' + (hidden(bh, 'image') ? ' hidden' : '') },
          imgBox,
          h('div', { class: 'row gap' },
            h('button', { class: 'btn small', onClick: async () => { const [f] = await U.pickFiles('image/*', false); if (f) setImageFile(f); } }, 'File…'),
            h('button', { class: 'btn small', onClick: async () => { const u = await UI.prompt('Image address (https://…)', '', { title: 'Image from URL' }); if (u && U.isUrl(u.trim())) { Store.updateItem(id, await imageFromRemote(u.trim())); renderImg(); } } }, 'From URL…'),
            cropBtn,
            h('button', { class: 'btn small ghost', onClick: () => { Store.updateItem(id, { image: null, imageUrl: null }); renderImg(); } }, 'Remove')),
          stats),
        h('div', { class: 'im-right' },
          titleInp,
          h('label', { class: 'field-label' }, 'Place'), tierRow,
          it.segments ? h('div', { class: 'im-seg' }, h('label', { class: 'field-label' }, 'Segment rating'), Seg.strip(it.segments), h('div', { class: 'muted small' }, Seg.summary(it.segments))) : null,
          field('date', h('label', { class: 'field-label' }, 'Date'), h('div', { class: 'row gap' }, dateInp, dateNote)),
          field('note', h('label', { class: 'field-label' }, 'Why this place? (Description)'), note),
          field('tags', h('label', { class: 'field-label' }, 'Tags'), tagsBox),
          field('links', h('label', { class: 'field-label' }, 'Links'), linksBox, h('div', { class: 'link-add' }, linkUrl)),
          hidden(bh, 'image') ? stats : null)),
      footer: [
        h('button', { class: 'btn danger ghost', title: 'Delete', onClick: () => { m.close(); Store.deleteItems([id]); UI.toast('Card deleted', { action: { label: 'Undo', fn: () => Store.undo() } }); } }, ic(G.del), h('span', { class: 'lbl' }, ' Delete')),
        h('button', { class: 'btn ghost', title: 'Duplicate', onClick: () => { const nid = Store.duplicateItem(id); m.close(); if (nid) openItem(nid); } }, ic(G.copy), h('span', { class: 'lbl' }, ' Duplicate')),
        segAvailable() ? h('button', { class: 'btn ghost', title: 'Rate the track by segments', onClick: () => { m.close(); openSegments([id], get().title || I18n.tr('Untitled')); } }, ic(G.play), h('span', { class: 'lbl' }, ' Segment rating')) : null,

        view === 'board' ? h('button', { class: 'btn ghost', title: 'Select this card and pick a few more', onClick: () => {
          m.close();
          sel.add(id); selAnchor = id; multiSel = true;
          syncSelection();
          multiSelHint();
        } }, ic(G.check), h('span', { class: 'lbl' }, ' Select several')) : null,
        h('div', { class: 'spacer' }),
        h('span', { class: 'muted small im-pos' }, idx >= 0 ? `${idx + 1} / ${order.length}` : ''),
        h('button', { class: 'btn nav-btn', title: 'Previous card (←)', disabled: idx <= 0, onClick: () => go(-1) }, ic(G.back), h('span', { class: 'lbl' }, ' Prev')),
        h('button', { class: 'btn nav-btn', title: 'Next card (→)', disabled: idx < 0 || idx >= order.length - 1, onClick: () => go(1) }, h('span', { class: 'lbl' }, 'Next '), ic(G.fwd)),
        h('button', { class: 'btn primary', onClick: () => m.close() }, 'Done'),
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

  function openQuickAdd() {
    const ta = h('textarea', { class: 'input quick-add', rows: '5', placeholder: 'Links or titles, one per line' });
    const go = () => { const v = ta.value.trim(); m.close(); if (v) addFromText(v); };
    const m = UI.modal({
      title: 'Add cards', cls: 'small',
      body: [h('p', { class: 'muted small' }, 'Paste a link to a track, video, game or any page: the title, cover and other details are filled in on their own.'), ta],
      footer: [
        h('button', { class: 'btn ghost', onClick: () => { m.close(); addEmptyCard(); } }, 'Empty card'),
        h('div', { class: 'spacer' }),
        h('button', { class: 'btn primary', onClick: go }, 'Add'),
      ],
    });
    setTimeout(() => ta.focus(), 50);
  }

  function openLinkChoices() {
    const list = h('div', { class: 'set-card' });
    const svcs = Links.list();
    const draw = () => {
      list.innerHTML = '';
      svcs.forEach(svc => {
        const own = Links.saved(svc.id);
        list.appendChild(h('div', { class: 'set-row' },
          h('div', { class: 'set-text' }, h('div', { class: 'set-title', textContent: svc.name }),
            h('div', { class: 'set-desc muted small' }, own ? Links.describe(own, svc.id) : [h('span', null, 'Ask at the first link'), ' (', Links.describe(Links.defaults(svc.id), svc.id), ')'])),
          h('div', { class: 'row gap' },
            own ? h('button', { class: 'btn small ghost', onClick: () => { Links.saveChoice(svc.id, null); draw(); } }, 'Reset') : null,
            h('button', { class: 'btn small', onClick: async () => { if (await Links.ask(svc, null)) draw(); } }, 'Change'))));
      });
    };
    draw();
    UI.modal({ title: 'Link details', body: [h('p', { class: 'muted' }, 'What goes into a card when you add a link: cover, date, album, label and more. Each service has its own choice.'), list] });
  }

  async function addEmptyCard(zone = 'pool') {
    const [id] = Store.addItems([{ title: '' }], zone);
    openItem(id);
  }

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
      if (cu) Object.assign(coverBox.style, coverStyle(cu, b));
      else { coverBox.style.backgroundImage = ''; coverBox.appendChild(h('span', null, 'Click here and press Ctrl+V, or drop an image')); }
      bgBox.innerHTML = '';
      const bu = Img.urlSync(b.bg.image);
      if (bu) { bgBox.style.backgroundImage = `url("${bu}")`; bgBox.style.backgroundPosition = `${picNum(b.bg.posX, 50, 0, 100)}% ${picNum(b.bg.posY, 50, 0, 100)}%`; }
      else { bgBox.style.backgroundImage = ''; bgBox.appendChild(h('span', null, 'Click here and press Ctrl+V, or drop an image')); }
      presets.querySelectorAll('.preset').forEach(p => p.classList.toggle('on', !b.bg.image && p.dataset.p === b.bg.preset));
      const own = presets.querySelector('.preset[data-p="custom"]');
      if (own) { const cb = customBg(b.bg.custom); own.style.backgroundImage = cb.css; own.style.backgroundSize = cb.size; }
      renderBgOpts();
    }

    const bgOpts = h('div', { class: 'bg-opts' });
    const setCustom = (patch, key) => Store.updateBoard(x => ({ bg: Object.assign({}, x.bg, { custom: Object.assign({}, CUSTOM_BG, x.bg.custom, patch) }) }), key);
    const colorInput = (value, fn, title) => h('input', { type: 'color', value, title, onInput: e => fn(e.target.value), onChange: e => { e.target.blur(); renderSlots(); } });
    const colorRow = (label, value, fn) => h('label', { class: 'range' }, h('span', null, label), colorInput(value, fn));
    function renderBgOpts() {
      if (U.pickingColor(bgOpts)) return;
      const b = B(), bg = b.bg, cu = Object.assign({}, CUSTOM_BG, bg.custom);
      bgOpts.innerHTML = '';
      U.append(bgOpts, [
        bg.image ? [
          range('Dimming', 0, 0.95, 0.05, bg.dim, v => Store.updateBoard(x => ({ bg: Object.assign({}, x.bg, { dim: v }) }), 'bgdim'), v => Math.round(v * 100) + '%'),
          range('Blur', 0, 30, 1, bg.blur, v => Store.updateBoard(x => ({ bg: Object.assign({}, x.bg, { blur: v }) }), 'bgblur'), v => v + ' px'),
          range('Horizontal', 0, 100, 1, picNum(bg.posX, 50, 0, 100), v => { Store.updateBoard(x => ({ bg: Object.assign({}, x.bg, { posX: v }) }), 'bgpx'); bgBox.style.backgroundPosition = `${v}% ${picNum(B().bg.posY, 50, 0, 100)}%`; }, v => v + '%'),
          range('Vertical', 0, 100, 1, picNum(bg.posY, 50, 0, 100), v => { Store.updateBoard(x => ({ bg: Object.assign({}, x.bg, { posY: v }) }), 'bgpy'); bgBox.style.backgroundPosition = `${picNum(B().bg.posX, 50, 0, 100)}% ${v}%`; }, v => v + '%'),
          range('Zoom in', 1, 3, 0.05, picNum(bg.zoom, 1, 1, 3), v => Store.updateBoard(x => ({ bg: Object.assign({}, x.bg, { zoom: v }) }), 'bgzoom'), v => Math.round(v * 100) + '%'),
        ] : null,
        !bg.image && bg.preset === 'custom' ? [
          sel('Style', [['linear', 'Smooth gradient'], ['radial', 'Glow from the top']], cu.kind === 'glow' ? 'linear' : cu.kind, v => { setCustom({ kind: v }); renderSlots(); }),
          colorRow('Color 1', cu.c1, v => setCustom({ c1: v }, 'bgc1')),
          colorRow('Color 2', cu.c2, v => setCustom({ c2: v }, 'bgc2')),
          cu.kind === 'linear' ? range('Angle', 0, 360, 5, cu.angle, v => setCustom({ angle: v }, 'bgang'), v => v + '°') : null,
          range('Brightness', 0.1, 1, 0.05, cu.strength, v => setCustom({ strength: v }, 'bgstr'), v => Math.round(v * 100) + '%'),
          sel('Pattern', [['none', 'No'], ['grid', 'Grid']], cu.pattern === 'dots' ? 'grid' : cu.pattern, v => { setCustom({ pattern: v }); renderSlots(); }),
        ] : null,
        (() => {
          const th = document.documentElement.dataset.theme, light = th === 'light', crt = th === 'crt';
          const key = bgKey(), off = key + 'Off';
          const custom = U.HEX.test(bg[key] || '') && !bg[off];
          const setBg = (patch, undoKey) => Store.updateBoard(x => ({ bg: Object.assign({}, x.bg, patch) }), undoKey);
          return h('div', { class: 'range base-color' }, h('span', null, 'Base color', h('span', { class: 'muted small' }, ' · ', light ? 'for the light theme' : crt ? 'for the EDA theme' : 'for the dark theme')),
            segControl([['theme', 'Same as theme'], ['custom', 'Custom']], custom ? 'custom' : 'theme', v => {
              if (v === 'theme') setBg({ [off]: true });
              else setBg({ [off]: false, [key]: U.HEX.test(bg[key] || '') ? bg[key] : (getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#111113') });
              renderSlots();
            }),
            custom ? colorInput(bg[key], v => setBg({ [key]: v }, 'bgcolor'), 'Click to pick a color') : null);
        })(),
      ]);
    }

    async function setImage(kind, file) {
      try {
        const id = await Img.save(file, PIC_OPTS);
        if (kind === 'cover') Store.updateBoard({ cover: id });
        else Store.updateBoard(b => ({ bg: Object.assign({}, b.bg, { image: id }) }));
        renderSlots();
      } catch (e) { UI.toast('Could not process the image', { type: 'error' }); }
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
        p.custom ? h('button', { class: 'icon-btn sm palette-del', title: 'Delete palette', onClick: () => { Store.deletePalette(k); renderPalettes(); } }, '✕') : null)));
      palBox.appendChild(h('button', { class: 'palette palette-add', onClick: async () => {
        const name = await UI.prompt('Palette name', '', { title: 'Custom palette', placeholder: 'For example: Mine', ok: 'Save' });
        if (name && name.trim()) { Store.savePalette(name, B().tiers.map(t => t.color)); renderPalettes(); UI.toast('Palette saved'); }
      } }, ic(G.add), h('span', null, 'Save tier colors')));
    }

    const presets = h('div', { class: 'presets' }, Object.entries(BG_PRESETS).filter(([, p]) => !p.hidden).map(([k, p]) => h('button', {
      class: 'preset', dataset: { p: k }, title: p.name,
      style: { backgroundImage: p.css === 'none' ? '' : p.css, backgroundSize: p.size || '' },
      onClick: () => { Store.updateBoard(b => ({ bg: Object.assign({}, b.bg, { preset: k, image: null }, k === 'custom' ? { custom: Object.assign({}, CUSTOM_BG, b.bg.custom) } : null) })); renderSlots(); },
    }, h('span', null, p.name))));

    const b = B();

    const gradInp = h('input', { type: 'color', value: b.gradColor || '#1a1a2e', onInput: e => Store.updateBoard({ gradColor: e.target.value }, 'grad') });
    const gradRow = h('label', { class: 'range grad-row' + (b.labelStyle === 'gradient' ? '' : ' hidden') }, h('span', null, 'Second gradient color'),
      h('div', { class: 'row gap' }, gradInp, h('button', { class: 'btn small ghost', title: 'The same tier color, only darker', onClick: e => { e.preventDefault(); Store.updateBoard({ gradColor: null }); } }, 'Restore defaults')));
    const sel = (label, opts, val, fn) => h('label', { class: 'range' }, h('span', null, label),
      h('select', { class: 'input select', value: val, onChange: e => fn(e.target.value) }, opts.map(([v, l]) => h('option', { value: v }, l))));

    const m = UI.modal({
      title: 'Board design', wide: true, cls: 'design-modal',
      body: h('div', { class: 'design-grid' },
        h('section', null,
          h('h3', null, 'Title'),
          h('div', { class: 'row gap' },
            h('button', { class: 'btn icon-chip', title: 'Board icon', onClick: e => { const btn = e.currentTarget; iconPicker(btn, B(), () => btn.replaceChildren(boardIconEl(B(), 'chip-ic'))); } }, boardIconEl(b, 'chip-ic')),
            h('input', { class: 'input grow', value: b.title, placeholder: 'Title|name', onInput: e => Store.updateBoard({ title: e.target.value }, 'btitle') })),
          h('input', { class: 'input', value: b.subtitle, placeholder: 'Subtitle', onInput: e => Store.updateBoard({ subtitle: e.target.value }, 'bsub') }),
          h('textarea', { class: 'input', rows: '3', value: b.description, placeholder: 'Board description (rating criteria, rules…)', onInput: e => Store.updateBoard({ description: e.target.value }, 'bdesc') }),
          h('h3', null, 'Top cover'),
          coverBox,
          h('div', { class: 'row gap' },
            h('button', { class: 'btn small', onClick: async () => { const [f] = await U.pickFiles('image/*', false); if (f) setImage('cover', f); } }, 'Upload…'),
            h('button', { class: 'btn small ghost', onClick: () => { Store.updateBoard({ cover: null }); renderSlots(); } }, 'Remove')),
          sel('Height', [['s', 'Short'], ['m', 'Medium'], ['l', 'Tall']], b.coverHeight, v => Store.updateBoard({ coverHeight: v })),
          range('Vertical', 0, 100, 1, picNum(b.coverPos, 50, 0, 100), v => { Store.updateBoard({ coverPos: v }, 'coverpos'); renderSlots(); }, v => v + '%'),
          range('Horizontal', 0, 100, 1, picNum(b.coverPosX, 50, 0, 100), v => { Store.updateBoard({ coverPosX: v }, 'coverpx'); renderSlots(); }, v => v + '%'),
          range('Dimming', 0, 0.9, 0.05, picNum(b.coverDim, 0, 0, 0.9), v => { Store.updateBoard({ coverDim: v }, 'coverdim'); renderSlots(); }, v => Math.round(v * 100) + '%'),
          h('p', { class: 'muted small' }, 'A GIF up to 15 MB works too, and it stays animated.'),
          boardFonts(key => ({ get: () => B()[key], set: v => Store.updateBoard({ [key]: v }) }))),
        h('section', null,
          h('h3', null, 'Board background'),
          presets,
          bgBox,
          h('div', { class: 'row gap' },
            h('button', { class: 'btn small', onClick: async () => { const [f] = await U.pickFiles('image/*', false); if (f) setImage('bg', f); } }, 'Background image…'),
            h('button', { class: 'btn small ghost', onClick: () => { Store.updateBoard(x => ({ bg: Object.assign({}, x.bg, { image: null }) })); renderSlots(); } }, 'Remove image')),
          bgOpts,
          h('h3', null, 'Cards and tiers'),
          range('Card size', 56, 180, 4, b.cardSize, v => Store.updateBoard({ cardSize: v }, 'csize'), v => v + ' px'),
          range('Tier label width', 60, 240, 5, b.labelWidth, v => Store.updateBoard({ labelWidth: v }, 'lw'), v => v + ' px'),
          sel('Card captions', [['always', 'Always'], ['hover', 'On hover'], ['none', 'Hide']], b.captions, v => Store.updateBoard({ captions: v })),
          sel('Card shape', CARD_SHAPES, b.cardShape || 'square', v => Store.updateBoard({ cardShape: v })),
          sel('Picture in the card window', IMAGE_SHAPES, b.imageShape || '', v => Store.updateBoard({ imageShape: v || null })),
          sel('Tier labels', LABEL_STYLES, b.labelStyle || 'solid', v => { Store.updateBoard({ labelStyle: v }); gradRow.classList.toggle('hidden', v !== 'gradient'); }),
          gradRow,
          sel('Tier names', [['on', 'Show'], ['off', 'Color only']], b.tierNames === false ? 'off' : 'on', v => Store.updateBoard({ tierNames: v !== 'off' })),
          h('label', { class: 'range' }, h('span', null, 'Highlight for found cards'), h('input', { type: 'color', value: b.accent || '#6edc9c', onInput: e => Store.updateBoard({ accent: e.target.value }, 'accent') })),
          h('div', { class: 'field-label' }, 'Tier palette'),
          h('p', { class: 'muted small' }, 'Change one tier’s color in its “⋯” menu. Colors you like can be saved as your own palette.'),
          palBox)),
      footer: [h('div', { class: 'spacer' }), h('button', { class: 'btn primary', onClick: () => m.close() }, 'Done')],
    });
    m.onPasteImage = file => setImage(pasteTarget, file);
    renderSlots();
    renderPalettes();
  }

  function boardFonts(srcOf, compact) {
    if (fontScope() !== 'board') return null;
    const line = (label, key) => h('div', { class: 'board-font' }, h('span', null, label), fontPick(key, srcOf(key)));
    return h('div', { class: 'board-fonts' },
      compact ? h('div', { class: 'field-label' }, 'Fonts') : h('h3', null, 'Fonts'),
      h('p', { class: 'muted small' }, 'Fonts of this board. Until you change them, the defaults are used.'),
      line('Text font', 'font'), line('Heading font', 'fontHead'));
  }

  const paletteButton = (p, attrs) => h('button', Object.assign({ class: 'palette' }, attrs),
    p.colors.slice(0, 6).map(c => h('i', { style: { background: c } })), p.custom ? h('span', { own: p.name }) : h('span', null, p.name));

  const PIC_OPTS = { maxSize: 1920, quality: 0.85, gifMax: 15 };

  const range = (label, min, max, step, val, fn, fmt = v => v) => {
    const out = h('span', { class: 'rv' }, fmt(val));
    return h('label', { class: 'range' }, h('span', null, label), h('input', { type: 'range', min, max, step, value: String(val), onInput: e => { out.textContent = fmt(+e.target.value); fn(+e.target.value); } }), out);
  };

  function openNewBoard() {
    let tpl = 'classic', pal = 'classic';
    let tiers = null;
    let colors = null;
    const look = { captions: 'always', labelStyle: 'solid', tierNames: 'on', cardShape: 'square', cardSize: 96, labelWidth: 96, gradColor: '', hide: {}, font: '', fontHead: '' };

    const pics = { cover: null, bg: null, coverPos: 50, coverPosX: 50, coverDim: 0, coverHeight: 'm', bgo: { dim: 0.5, blur: 0, posX: 50, posY: 50, zoom: 1 } };
    const picUrls = {};
    let pasteTo = 'cover';
    const picsBox = h('div', { class: 'nb-pics' });
    const picSlots = {};
    const paintPic = kind => Object.assign(picSlots[kind].style, kind === 'cover' ? coverStyle(picUrls.cover, pics) : { backgroundImage: `url("${picUrls.bg}")`, backgroundPosition: `${pics.bgo.posX}% ${pics.bgo.posY}%` });
    function setPic(kind, file) {
      if (!file || !/^image\//.test(file.type || '')) return;
      if (picUrls[kind]) URL.revokeObjectURL(picUrls[kind]);
      pics[kind] = file;
      picUrls[kind] = URL.createObjectURL(file);
      renderPics();
    }
    function renderPics() {
      const slot = (kind, label) => {
        const url = picUrls[kind];
        const box = h('div', { class: 'img-slot nb-slot ' + kind + '-slot', tabindex: '0', onFocus: () => { pasteTo = kind; }, onClick: () => { pasteTo = kind; } },
          url ? null : h('span', null, 'Click here and press Ctrl+V, or drop an image'));
        picSlots[kind] = box;
        if (url) paintPic(kind);
        box.addEventListener('dragover', e => { e.preventDefault(); box.classList.add('over'); });
        box.addEventListener('dragleave', () => box.classList.remove('over'));
        box.addEventListener('drop', e => { e.preventDefault(); box.classList.remove('over'); const f = [...(e.dataTransfer.files || [])].find(x => /^image\//.test(x.type)); if (f) setPic(kind, f); });
        return h('div', { class: 'nb-pic' }, h('div', { class: 'field-label' }, label), box,
          h('div', { class: 'row gap' },
            h('button', { class: 'btn small', onClick: async () => { const [f] = await U.pickFiles('image/*', false); if (f) setPic(kind, f); } }, 'Upload…'),
            url ? h('button', { class: 'btn small ghost', onClick: () => { URL.revokeObjectURL(url); delete picUrls[kind]; pics[kind] = null; renderPics(); } }, 'Remove') : null));
      };
      picsBox.innerHTML = '';
      U.append(picsBox, [
        h('div', { class: 'nb-pics-row' },
          h('div', null, slot('cover', 'Top cover'),
            pics.cover ? [
              segControl([['s', 'Short'], ['m', 'Medium'], ['l', 'Tall']], pics.coverHeight, v => { pics.coverHeight = v; }),
              range('Vertical', 0, 100, 1, pics.coverPos, v => { pics.coverPos = v; paintPic('cover'); }, v => v + '%'),
              range('Horizontal', 0, 100, 1, pics.coverPosX, v => { pics.coverPosX = v; paintPic('cover'); }, v => v + '%'),
              range('Dimming', 0, 0.9, 0.05, pics.coverDim, v => { pics.coverDim = v; paintPic('cover'); }, v => Math.round(v * 100) + '%')] : null),
          h('div', null, slot('bg', 'Board background'),
            pics.bg ? [
              range('Dimming', 0, 0.95, 0.05, pics.bgo.dim, v => { pics.bgo.dim = v; }, v => Math.round(v * 100) + '%'),
              range('Blur', 0, 30, 1, pics.bgo.blur, v => { pics.bgo.blur = v; }, v => v + ' px'),
              range('Horizontal', 0, 100, 1, pics.bgo.posX, v => { pics.bgo.posX = v; paintPic('bg'); }, v => v + '%'),
              range('Vertical', 0, 100, 1, pics.bgo.posY, v => { pics.bgo.posY = v; paintPic('bg'); }, v => v + '%'),
              range('Zoom in', 1, 3, 0.05, pics.bgo.zoom, v => { pics.bgo.zoom = v; }, v => Math.round(v * 100) + '%')] : null)),
        h('p', { class: 'muted small' }, 'A GIF up to 15 MB works too, and it stays animated.'),
      ]);
    }
    const palColors = () => Store.TEMPLATES[tpl].colors || (Store.palettes()[pal] || Store.palettes().classic).colors;
    const resetColors = () => { const pc = palColors(); colors = (tiers || []).map((_, i) => pc[i % pc.length]); };
    const title = h('input', { class: 'input', placeholder: 'e.g. Best songs of 2026', value: '' });
    const tplBox = h('div', { class: 'tpl-grid' });
    const palBox = h('div', { class: 'palettes' });
    const advBox = h('div', { class: 'nb-adv hidden' });
    const tplLabels = () => Store.TEMPLATES[tpl].tiers.map(I18n.t);
    const advOpen = () => !advBox.classList.contains('hidden');
    function renderOpts() {
      tplBox.innerHTML = '';
      Object.entries(Store.TEMPLATES).forEach(([k, t]) => tplBox.appendChild(h('button', { class: 'tpl' + (k === tpl ? ' on' : ''), onClick: () => { tpl = k; if (advOpen()) { tiers = tplLabels(); resetColors(); } renderOpts(); } },
        h('b', null, t.name), h('span', { class: 'muted small' }, t.tiers.slice(0, 6).map(I18n.t).join(' · ') + (t.tiers.length > 6 ? ' …' : '')))));
      palBox.innerHTML = '';
      Object.entries(Store.palettes()).forEach(([k, p]) => palBox.appendChild(paletteButton(p, { class: 'palette' + (k === pal ? ' on' : ''), onClick: () => { pal = k; if (tiers) resetColors(); renderOpts(); } })));
      renderAdv();
    }

    function renderAdv() {
      if (!advOpen()) return;
      const list = h('div', { class: 'nb-tiers' });
      const swap = (a, b) => { [tiers[a], tiers[b]] = [tiers[b], tiers[a]]; renderAdv(); };
      tiers.forEach((label, i) => list.appendChild(h('div', { class: 'nb-tier', dataset: { i: String(i) } },
        h('span', { class: 'tier-grip nb-grip', title: 'Drag to change the order', onPointerdown: e => dragRow(e, list) }),
        h('label', { class: 'nb-dot', title: 'Click to pick a color', style: { background: colors[i] } },
          h('input', { type: 'color', value: colors[i], onInput: e => { colors[i] = e.target.value; e.target.parentNode.style.background = e.target.value; } })),
        h('input', { class: 'input', value: label, placeholder: 'Tier name', maxlength: '40', onInput: e => { tiers[i] = e.target.value; } }),
        h('button', { class: 'icon-btn sm', title: 'Up', disabled: i === 0, onClick: () => swap(i - 1, i) }, ic(G.up)),
        h('button', { class: 'icon-btn sm', title: 'Down', disabled: i === tiers.length - 1, onClick: () => swap(i, i + 1) }, ic(G.down)),
        h('button', { class: 'icon-btn sm', title: 'Delete tier', disabled: tiers.length < 2, onClick: () => { tiers.splice(i, 1); colors.splice(i, 1); renderAdv(); } }, ic(G.close)))));
      const seg = (opts, key) => segControl(opts, look[key], v => { look[key] = v; });

      const gradBox = h('label', { class: 'range' + (look.labelStyle === 'gradient' ? '' : ' hidden') }, h('span', null, 'Second gradient color'),
        h('div', { class: 'row gap' },
          h('input', { type: 'color', value: look.gradColor || '#1a1a2e', onInput: e => { look.gradColor = e.target.value; } }),
          h('button', { class: 'btn small ghost', title: 'The same tier color, only darker', onClick: e => { e.preventDefault(); look.gradColor = ''; renderAdv(); } }, 'Restore defaults')));
      advBox.innerHTML = '';
      advBox.append(
        h('div', { class: 'field-label' }, 'Tiers from top to bottom'), list,
        h('div', { class: 'nb-tier-btns' },
          h('button', { class: 'btn small', title: 'Add tier', disabled: tiers.length >= 20, onClick: () => { const pc = palColors(); tiers.push(I18n.t('New')); colors.push(pc[(tiers.length - 1) % pc.length]); renderAdv(); } }, ic(G.add), h('span', null, 'Add')),
          h('button', { class: 'btn small', title: 'Tier names in reverse order, colors stay in place', onClick: () => { tiers.reverse(); renderAdv(); } }, ic(G.sync), h('span', null, 'Flip tiers')),
          h('button', { class: 'btn small', title: 'Colors in reverse order, names stay in place', onClick: () => { colors.reverse(); renderAdv(); } }, ic(G.color), h('span', null, 'Flip colors'))),
        h('div', { class: 'muted small' }, 'Colors go from top to bottom. Click a circle to pick your own. You can change all of it later on the board.'),
        h('div', { class: 'field-label' }, 'What cards have'),
        h('div', { class: 'nb-fields' }, BOARD_FIELDS.map(([k, label]) => {
          const cb = h('input', { type: 'checkbox', onChange: () => { look.hide[k] = !cb.checked; } });
          cb.checked = !look.hide[k];
          return h('label', { class: 'show-row' }, cb, h('span', null, label));
        })),
        h('div', { class: 'field-label' }, 'Card captions'), seg([['always', 'Always'], ['hover', 'On hover'], ['none', 'Hide']], 'captions'),
        h('div', { class: 'field-label' }, 'Tier labels'), labelStylePick(look, v => gradBox.classList.toggle('hidden', v !== 'gradient')),
        gradBox,
        range('Tier label width', 60, 240, 5, look.labelWidth, v => { look.labelWidth = v; }, v => v + ' px'),
        h('div', { class: 'field-label' }, 'Card shape'), shapePick(look),
        h('div', { class: 'field-label' }, 'Picture in the card window'),
        h('select', { class: 'input select', onChange: e => { look.imageShape = e.target.value; } }, IMAGE_SHAPES.map(([v, l]) => h('option', { value: v, selected: (look.imageShape || '') === v }, l))),
        range('Card size', 56, 180, 4, look.cardSize, v => { look.cardSize = v; }, v => v + ' px'),
        boardFonts(key => ({ get: () => look[key], set: v => { look[key] = v; } }), true));
    }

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
      if (advOpen() && !tiers) { tiers = tplLabels(); resetColors(); }
      renderAdv();
    } }, ic(G.settings), ' Advanced settings');
    renderOpts();
    let creating = false;
    const create = async () => {
      if (creating) return;
      creating = true;

      const custom = advOpen() ? Object.assign({ tiers: tiers.map(x => x.trim() || '?'), colors: colors.slice() }, look) : { tierNames: look.tierNames };
      try {
        if (pics.cover) Object.assign(custom, { cover: await Img.save(pics.cover, PIC_OPTS), coverPos: pics.coverPos, coverPosX: pics.coverPosX, coverDim: pics.coverDim, coverHeight: pics.coverHeight });
        if (pics.bg) custom.bg = Object.assign({ image: await Img.save(pics.bg, PIC_OPTS) }, pics.bgo);
      } catch (e) { UI.toast('Could not process the image', { type: 'error' }); }
      Store.createBoard(title.value.trim() || I18n.t('New tier list'), tpl, pal, custom);
      m.close();
    };
    title.addEventListener('keydown', e => { if (e.key === 'Enter') create(); });
    const m = UI.modal({
      title: 'New board',
      body: [h('label', { class: 'field-label' }, 'Title|name'), title, h('label', { class: 'field-label' }, 'Tier template'), tplBox, h('label', { class: 'field-label' }, 'Palette'), palBox,
        h('label', { class: 'field-label' }, 'Tier names'), segControl([['on', 'Show'], ['off', 'Color only']], look.tierNames, v => { look.tierNames = v; }),
        h('details', { class: 'nb-pics-wrap' }, h('summary', null, ic(G.pic), ' ', h('span', null, 'Background and cover')), picsBox),
        advBtn, advBox],
      footer: [h('button', { class: 'btn', onClick: () => m.close() }, 'Cancel'), h('button', { class: 'btn primary', onClick: create }, 'Create')],
      onClose: () => Object.values(picUrls).forEach(u => URL.revokeObjectURL(u)),
    });
    renderPics();
    m.onPasteImage = file => setPic(pasteTo, file);
    setTimeout(() => title.focus(), 0);
  }

  function openMerge(preselect = []) {
    const s = Store.get();
    if (s.boards.length < 2) { UI.toast('At least two boards needed'); return; }
    const chosen = new Set(preselect.length ? preselect : [s.activeId]);
    let target = 'new', tierMode = 'label', dup = 'best';
    const list = h('div', { class: 'merge-list' }, s.boards.map(b => {
      const n = Object.keys(b.items).length;
      const cb = h('input', { type: 'checkbox', checked: chosen.has(b.id), onChange: e => { e.target.checked ? chosen.add(b.id) : chosen.delete(b.id); } });
      return h('label', { class: 'merge-row' }, cb, h('span', { class: 'merge-name' }, ic(U.boardIcon(b)), h('span', { own: b.title })), h('span', { class: 'muted small' }, n + ' ' + U.plural(n, 'card', 'cards', 'cards') + ' · ' + b.tiers.map(t => t.label).join(' ')));
    }));
    const radio = (name, opts, get, set) => h('div', { class: 'radio-group' }, opts.map(([v, l, hint]) => h('label', { class: 'radio' },
      h('input', { type: 'radio', name, checked: get() === v, onChange: () => set(v) }), h('span', null, h('b', null, l), hint ? h('span', { class: 'muted small' }, ': ' + hint) : null))));
    const titleInp = h('input', { class: 'input', placeholder: 'New board name', value: I18n.t('Merged tier list') });
    const m = UI.modal({
      title: 'Merge tier lists', wide: true,
      body: [
        h('p', { class: 'muted' }, 'The original boards stay as they are: cards are copied.'),
        h('label', { class: 'field-label' }, 'Which boards'), list,
        h('label', { class: 'field-label' }, 'Where to'),
        radio('mt', [['new', 'Into a new board'], ['current', 'Into the current board', '«' + Store.board().title + '»']], () => target, v => { target = v; titleInp.disabled = v !== 'new'; }),
        titleInp,
        h('label', { class: 'field-label' }, 'Tier matching'),
        radio('mm', [['label', 'By name', 'S → S, A → A; new tiers are added'], ['index', 'By order', '1st → 1st, 2nd → 2nd']], () => tierMode, v => { tierMode = v; }),
        h('label', { class: 'field-label' }, 'Identical cards (same title or link)'),
        radio('md', [['best', 'Merge, keep the best place', 'tags, links and notes are merged'], ['avg', 'Merge, average place'], ['keep', 'Keep all copies']], () => dup, v => { dup = v; }),
      ],
      footer: [h('button', { class: 'btn', onClick: () => m.close() }, 'Cancel'), h('button', { class: 'btn primary', onClick: () => {
        const sources = [...chosen];
        if (target === 'new' && sources.length < 1) { UI.toast('Choose boards'); return; }
        if (target === 'current' && !sources.filter(id => id !== Store.get().activeId).length) { UI.toast('Choose at least one other board'); return; }
        if (target === 'new' && sources.length < 2) { UI.toast('Choose at least two for a new board'); return; }
        const r = Store.mergeBoards({ sources, target, title: titleInp.value.trim(), tierMode, dup });
        m.close();
        UI.toast(`Done: ${r.count} ${U.plural(r.count, 'card', 'cards', 'cards')}${r.merged ? `, duplicates merged: ${r.merged}` : ''}`, { action: { label: 'Undo', fn: () => Store.undo() } });
      } }, 'Merge')],
    });
  }

  function openStorage() {
    const body = h('div', { class: 'storage' });
    const m = UI.modal({ title: 'Storage and sync', wide: true, body, onClose: () => off() });
    const off = Sync.onStatus(() => draw());

    async function draw() {
      const s = Store.get();
      const items = s.boards.reduce((a, b) => a + Object.keys(b.items).length, 0);
      let est = null;
      try { est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null; } catch (e) { est = null; }
      const F = Sync.Folder, G = Sync.GDrive;
      body.innerHTML = '';
      U.append(body, [
        h('section', { class: 'st-card' },
          h('h3', null, U.ic(U.G.folder, 'tile'), 'Local', h('span', { class: 'badge ok' }, 'always on')),
          h('p', null, `Boards: ${s.boards.length} · cards: ${items} · images: ${Store.referencedImages().size}` + (est ? ` · using ${U.fmtBytes(est.usage || 0)}` : '')),
          h('p', { class: 'muted small' }, 'Your data is saved in this browser. To open it on another device, choose a cloud folder below.'),
          h('div', { class: 'row gap wrap' },
            h('button', { class: 'btn', onClick: () => Sync.exportFile() }, ic(U.G.download), ' Export all (.json)'),
            h('button', { class: 'btn', onClick: () => Sync.exportFile([Store.board().id]) }, ic(U.G.download), ' Export current board'),
            h('button', { class: 'btn', onClick: () => Sync.importFile() }, ic(U.G.upload), ' Import…'))),

        Sync.Native.available ? diskSection(Sync.Disk, m) : Sync.Tg.available ? null : h('section', { class: 'st-card' },
          h('h3', null, U.ic(U.G.cloud, 'tile'), 'Cloud folder', statusBadge(F)),
          h('p', { class: 'muted small' }, 'Choose a Google Drive, OneDrive, Yandex Disk or Dropbox folder on your computer. The app saves tier lists and images there, and the cloud carries them to your other devices. Works in Chrome and Edge.'),
          !F.supported ? h('p', { class: 'warn' }, 'This browser cannot access folders. Open the app in Chrome or Edge.') :
            h('div', { class: 'row gap wrap' },
              F.handle ? h('span', { class: 'pill' }, '📂 ' + F.label) : null,
              F.status === 'needs-permission' ? h('button', { class: 'btn primary', onClick: () => F.reauth() }, 'Allow folder access') : null,
              h('button', { class: 'btn' + (F.handle ? '' : ' primary'), onClick: () => F.connect().catch(e => { if (e.name !== 'AbortError') UI.toast(e.message, { type: 'error' }); }) }, F.handle ? 'Choose another folder' : 'Connect folder…'),
              F.handle && F.status !== 'needs-permission' ? h('button', { class: 'btn', onClick: () => Sync.sync(F) }, ic(U.G.sync), ' Sync now') : null,
              F.handle ? h('button', { class: 'btn ghost', onClick: () => F.disconnect() }, 'Disconnect') : null),
          F.handle ? syncedLine(F) : null),

        G.native ? googleSection(G) : h('section', { class: 'st-card' },
          h('h3', null, U.ic(U.G.sync, 'tile'), 'Google Drive (direct)', statusBadge(G)),
          !G.supported
            ? h('div', null,
                h('p', { class: 'warn' }, 'To connect Google Drive directly, open the app through the local server: run start-server.bat: http://localhost:8765 will open.'),
                h('p', { class: 'muted small' }, 'You can install “Google Drive for desktop” and choose its folder above. Nothing else to set up.'))
            : h('div', null,
                h('p', { class: 'muted small' }, 'Data is stored in your Google Drive in the “EasyTierLister” folder. You need your own OAuth Client ID (free, 5 minutes):'),
                h('ol', { class: 'muted small steps' },
                  h('li', null, 'console.cloud.google.com → create a project → APIs & Services → Library → enable Google Drive API.'),
                  h('li', null, 'OAuth consent screen → External → add yourself to Test users.'),
                  h('li', null, 'Credentials → Create credentials → OAuth client ID → Web application → Authorized JavaScript origins: ' + location.origin),
                  h('li', null, 'Paste the Client ID here.')),
                h('div', { class: 'row gap wrap' },
                  h('input', { class: 'input grow', placeholder: 'xxxxxxxx.apps.googleusercontent.com', value: G.clientId, onChange: e => G.setClientId(e.target.value) }),
                  G.status === 'ok'
                    ? h('button', { class: 'btn', onClick: () => Sync.sync(G) }, ic(U.G.sync), ' Sync now')
                    : h('button', { class: 'btn primary', onClick: () => G.login().catch(e => UI.toast(e.message, { type: 'error' })) }, 'Sign in to Google'),
                  G.status !== 'off' ? h('button', { class: 'btn ghost', onClick: () => signOut(G) }, 'Disconnect') : null),
                autoRow(G),
                G.status !== 'off' ? syncedLine(G) : null)),

        Sync.clouds.map(cloudSection),

        h('section', { class: 'st-card' },
          h('h3', null, U.ic(U.G.settings, 'tile'), 'Maintenance'),
          h('div', { class: 'row gap wrap' },
            h('button', { class: 'btn', onClick: async () => { const n = await Img.gc(Store.referencedImages()); UI.toast(n ? `Unused images removed: ${n}` : 'No unused images'); draw(); } }, 'Clean up unused images')))]);
    }
    draw();
    return m;
  }

  async function openStorageSetup(first = false) {
    const D = Sync.Disk;
    const tg = Sync.Tg.available;
    let info = { documents: '', suggestions: [] };
    if (!tg) { try { info = await Sync.Native.call('info'); } catch (e) { UI.toast(e.message, { type: 'error' }); } }
    const opts = [];
    if (Sync.GDrive.native) opts.push({ kind: 'google', title: 'Google Drive (sign in with Google)', hint: 'Tier lists sync between your devices through Google Drive.', badge: ['all devices', 'ok'] });
    if (info.documents) opts.push({ kind: 'local', title: 'On this computer', path: Sync.join(info.documents, 'EasyTierLister'), hint: 'The “Documents\\EasyTierLister” folder will be created automatically.', badge: ['recommended', 'ok'] });
    (info.suggestions || []).forEach(s => opts.push({ kind: s.kind, title: s.name, path: Sync.join(s.path, 'EasyTierLister'), hint: 'The cloud syncs the folder between devices by itself.', badge: ['cloud', 'ok'] }));
    if (!tg) opts.push({ kind: 'pick', title: 'Choose folder…', hint: 'Any folder: another drive, a USB stick, a cloud folder. An “EasyTierLister” folder will be created inside.' });
    opts.push({ kind: 'none', title: 'Only inside the app', hint: 'No files on disk. Use export for backups.', badge: ['no folder', ''] });

    const iconOf = k => (k === 'local' || k === 'pick') ? G.folder : k === 'none' ? G.list : G.cloud;
    const m = UI.modal({
      title: first ? 'Where should your tier lists live?' : 'Storage location', wide: true, cls: 'setup-modal',
      body: [
        h('p', { class: 'confirm-text' }, 'Tier lists are always in the app. Below you can choose where to keep a copy: in Google (the same on all devices) or in a folder on disk.'),
        h('div', { class: 'opt-list' }, opts.map(o => h('button', { class: 'opt-row' + (D.path && o.path && o.path.toLowerCase() === D.path.toLowerCase() ? ' on' : ''), onClick: () => choose(o) },
          ic(iconOf(o.kind), 'tile'),
          h('div', { class: 'opt-text' },
            h('div', { class: 'opt-title' }, o.title),
            o.path ? h('div', { class: 'opt-path' }, o.path) : null,
            h('div', { class: 'opt-hint' }, o.hint)),
          o.badge ? h('span', { class: 'badge ' + o.badge[1] }, o.badge[0]) : null,
          ic(G.fwd, 'opt-go')))),
      ],
      footer: first ? [h('span', { class: 'muted small' }, 'You can change this later in Settings → Storage.'), h('div', { class: 'spacer' }),
        h('button', { class: 'btn ghost', onClick: () => choose(opts[opts.length - 1]) }, 'Skip')] : null,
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
          UI.toast('Data is stored inside the app');
          return;
        }
        let path = o.path;
        if (o.kind === 'pick') {
          const picked = await Sync.Native.call('pickFolder', { initial: info.documents, title: I18n.tr('Choose a folder for your tier lists') });
          if (!picked) return;
          const ours = /(^|[\\/])EasyTierLister$/i.test(picked) || await Sync.Native.call('exists', { path: Sync.join(picked, 'tierlists-state.json') });
          path = ours ? picked : Sync.join(picked, 'EasyTierLister');
        }
        m.close();
        await DB.put('kv', 'storage:chosen', true);
        const r = await D.connectPath(path);
        if (r !== 'error' && r !== 'conflict') UI.toast('Data is saved to ' + path);
      } catch (e) { UI.toast(e.message, { type: 'error' }); }
    }
  }

  async function googleLogin() {
    const Gd = Sync.GDrive;
    if (Sync.Tg.available) {
      if (!Gd.configured) { UI.toast('Google sign-in is not set up on the server yet', { type: 'error' }); return; }
      UI.toast('A browser will open. Sign in to Google and come back to Telegram', { timeout: 8000 });
    } else {
      if (!Gd.configured) { openGoogleKeySetup(); return; }
      UI.toast('A browser will open. Sign in to Google and come back to the app', { timeout: 6000 });
    }
    try {
      const r = await Gd.login();
      if (r !== 'error') UI.toast('Google Drive connected' + (Gd.email ? ': ' + Gd.email : ''));
    } catch (e) { UI.toast(e.message, { type: 'error' }); }
  }

  function openGoogleKeySetup() {
    const steps = [
      ['Open Google Cloud and create a project', 'Any name, e.g. “EasyTierLister”.'],
      ['Enable Google Drive API', 'Menu ☰ → APIs & Services → Library → find “Google Drive API” → Enable.'],
      ['Google Auth Platform → Get started', 'It used to be called “OAuth consent screen”. In the wizard: App information: name and email. Audience: External. Contact information: email → Create.'],
      ['Clients → Create client', 'Application type: Desktop app → Create → Download JSON. This is your key.'],
      ['Audience → Publish app', 'Otherwise Google will make you sign in again every 7 days. No Google review needed, the app only sees its own files.'],
      ['Choose the downloaded file below', 'The file is named something like client_secret_….json.'],
    ];
    const m = UI.modal({
      title: 'Connecting Google', wide: true,
      body: [
        h('p', { class: 'confirm-text' }, 'Google wants every app to be registered by its owner. You only do this once, after that everyone just uses the “Sign in with Google” button.'),
        h('ol', { class: 'g-steps' }, steps.map(([t, d]) => h('li', null, h('b', null, t), h('span', null, d)))),
        h('p', { class: 'muted small' }, 'No “External” option? You are signed in with a Google Workspace account. Use a regular Gmail account instead (or pick Internal, then only accounts from your organization can sign in).'),
      ],
      footer: [
        h('a', { class: 'btn', href: 'https://console.cloud.google.com/auth/overview', target: '_blank', rel: 'noopener' }, U.ic(U.G.cloud), ' Open Google Cloud'),
        h('div', { class: 'spacer' }),
        h('button', { class: 'btn primary', onClick: async () => {
          const [f] = await U.pickFiles('.json,application/json', false);
          if (!f) return;
          try {
            await Sync.GDrive.configure(await f.text());
            m.close();
            UI.toast('Key saved');
            googleLogin();
          } catch (e) { UI.toast(e.message, { type: 'error' }); }
        } }, 'Choose key file…'),
      ],
    });
  }

  function googleSection(Gd) {
    const signed = Gd.signedIn;
    return h('section', { class: 'st-card' },
      h('h3', null, U.ic(U.G.cloud, 'tile'), 'Google Drive', statusBadge(Gd)),
      h('p', { class: 'muted small' }, 'Tier lists are kept in the “EasyTierLister” folder on your Google Drive and are the same on all your devices. The app sees only its own files on Drive.'),
      Sync.Native.available ? h('p', { class: 'muted small' }, h('span', null, 'You can open the same tier lists in Telegram by signing in with the same Google account:'), ' ', extLink(BOT_URL, '@EasyTierLister_bot')) : null,
      Sync.Tg.available ? h('p', { class: 'muted small' }, h('span', null, 'There is a Windows program too. Sign in with the same Google account and your tier lists will be the same:'), ' ', extLink(RELEASES_URL, 'EasyTierLister.exe')) : null,
      !Gd.configured && Sync.Tg.available
        ? h('div', { class: 'row gap wrap' }, h('span', { class: 'muted' }, 'Could not reach the sign-in server'),
            h('button', { class: 'btn', onClick: () => Gd.refreshStatus() }, U.ic(U.G.restart), ' Retry'))
      : !Gd.configured
        ? h('div', { class: 'row gap wrap' }, h('button', { class: 'btn primary', onClick: () => openGoogleKeySetup() }, 'Connect Google…'))
        : h('div', { class: 'row gap wrap' },
            signed && Gd.email ? h('span', { class: 'pill' }, Gd.email) : null,
            signed
              ? h('button', { class: 'btn', onClick: () => Sync.sync(Gd) }, U.ic(U.G.sync), ' Sync now')
              : h('button', { class: 'btn primary', onClick: () => googleLogin() }, 'Sign in with Google'),
            signed ? addNewBtn(Gd, 'Add new from the cloud') : null,
            signed ? h('button', { class: 'btn ghost', onClick: () => signOut(Gd) }, 'Sign out') : null),
      Gd.configured && signed ? autoRow(Gd) : null,
      Gd.configured && signed ? policyRow(Gd) : null,
      Gd.configured && signed ? syncedLine(Gd) : null,
      Gd.configured && !signed && !Sync.Tg.available ? h('p', null, h('button', { class: 'link-btn', onClick: () => openGoogleKeySetup() }, 'Replace app key…')) : null);
  }

  function cloudSection(P) {
    const signed = P.signedIn;
    const login = () => P.login().catch(e => UI.toast(e.message, { type: 'error' }));
    return h('section', { class: 'st-card' },
      h('h3', null, U.ic(U.G.cloud, 'tile'), P.name, statusBadge(P)),
      h('p', { class: 'muted small' }, 'Tier lists are kept in the “Apps” folder of this cloud and are the same on every device where you connect it. The app only sees its own folder.'),
      h('div', { class: 'row gap wrap' },
        signed && P.label ? h('span', { class: 'pill' }, P.label) : null,
        signed && P.status !== 'needs-login'
          ? h('button', { class: 'btn', onClick: () => Sync.sync(P) }, U.ic(U.G.sync), ' Sync now')
          : h('button', { class: 'btn primary', onClick: login }, signed ? 'Reconnect' : 'Connect'),
        signed ? addNewBtn(P, 'Add new from the cloud') : null,
        signed ? h('button', { class: 'btn ghost', onClick: () => signOut(P) }, 'Sign out') : null),
      signed ? [autoRow(P), policyRow(P), syncedLine(P)] : h('p', { class: 'muted small' }, 'A sign-in page will open. Allow access and paste the code it shows into the app.'));
  }

  function diskSection(D, m) {
    return h('section', { class: 'st-card' },
      h('h3', null, U.ic(U.G.folder, 'tile'), 'Folder on disk', statusBadge(D)),
      h('p', { class: 'muted small' }, D.path
        ? 'Tier lists and images are saved to this folder. If it is in the cloud, your tier lists will be on all devices.'
        : 'Right now your data is only inside the app. Pick a folder and it will be created for you.'),
      D.path ? h('p', null, h('span', { class: 'pill' }, D.path)) : null,
      h('div', { class: 'row gap wrap' },
        h('button', { class: 'btn' + (D.path ? '' : ' primary'), onClick: () => openStorageSetup(false) }, D.path ? 'Change location' : 'Choose location…'),
        D.path ? h('button', { class: 'btn', onClick: () => Sync.sync(D) }, U.ic(U.G.sync), ' Sync now') : null,
        D.path ? addNewBtn(D, 'Add new') : null,
        D.path ? h('button', { class: 'btn', onClick: () => D.openInExplorer() }, U.ic(U.G.folder), ' Open folder') : null,
        D.path ? h('button', { class: 'btn ghost', onClick: () => D.disconnect() }, 'Disconnect') : null),
      D.path ? policyRow(D) : null,
      D.path ? syncedLine(D) : null);
  }

  const autoRow = p => h('label', { class: 'radio' }, h('input', { type: 'checkbox', checked: p.auto, onChange: e => p.setAuto(e.target.checked) }), h('span', null, 'Sync automatically after changes'));
  const syncedLine = p => h('p', { class: 'muted small' }, 'Last sync: ' + U.fmtTime(p.lastSync) + (p.message ? ' · ' + p.message : ''));

  function policyRow(p) {
    const sel = h('select', { class: 'input select', onChange: e => Sync.setPolicy(p, e.target.value) },
      [['', 'Ask'], ...Sync.POLICIES].map(([v, label]) => h('option', { value: v }, label)));
    sel.value = p.policy || '';
    return h('label', { class: 'policy-row' }, h('span', { class: 'muted small' }, 'If data changed both here and in the cloud'), sel);
  }

  function statusBadge(p) {
    const map = {
      off: ['off', 'not connected'], ok: ['ok', 'connected'], 'needs-permission': ['warn', 'permission needed'],
      'needs-login': ['warn', 'sign-in needed'], conflict: ['warn', 'conflict'], error: ['err', 'error'],
    };
    const [cls, label] = p.busy ? ['busy', 'syncing…'] : (map[p.status] || ['off', p.status]);
    return h('span', { class: 'badge ' + cls }, label);
  }

  function renderAccount() {
    const el = $('#account');
    el.innerHTML = '';
    const Gd = Sync.GDrive;
    if (!Gd.native) return;
    const signed = Gd.signedIn;
    let sub = 'Sync across all your devices';
    if (Gd.status === 'needs-login') sub = 'Sign in again';
    else if (signed) {
      sub = Gd.busy ? 'Syncing…'
        : Gd.status === 'conflict' ? 'Conflict: click to sort it out'
        : Gd.status === 'error' ? 'Sync error'
        : 'Synced ' + U.fmtTime(Gd.lastSync);
    }
    el.appendChild(h('button', {
      class: 'account-btn' + (signed ? ' on' : ''), title: signed ? 'Google Drive: sync settings' : 'Sign in with Google',
      onClick: () => {
        if (!signed) googleLogin();
        else if (Gd.status === 'conflict') Sync.sync(Gd);
        else openStorage();
      },
    },
      h('span', { class: 'acc-avatar' }, signed && Gd.email ? Gd.email[0].toUpperCase() : ic(G.cloud)),
      h('span', { class: 'acc-text' },
        h('span', { class: 'acc-title' }, signed ? (Gd.email || 'Google Drive') : 'Sign in with Google'),
        h('span', { class: 'acc-sub' + (Gd.status === 'error' || Gd.status === 'conflict' || Gd.status === 'needs-login' ? ' warn' : '') }, sub))));
  }

  function renderSyncState() {
    renderAccount();
    const st = Sync.overallStatus();
    const dot = $('#sync-dot');
    dot.className = 'dot ' + st;
    dot.title = I18n.tr({ local: 'Local only', ok: 'Synced', busy: 'Syncing…', warn: 'Needs attention' }[st] || '');
    const banner = $('#sync-banner');
    banner.innerHTML = '';
    const p = Sync.providers.find(x => ['conflict', 'needs-permission', 'needs-login'].includes(x.status));
    if (!p) { bannerClosed = ''; banner.classList.add('hidden'); return; }
    if (bannerClosed === p.key + ':' + p.status) { banner.classList.add('hidden'); return; }
    banner.classList.remove('hidden');
    const text = { conflict: `${p.name}: data changed both here and in the cloud.`, 'needs-permission': `${p.name}: allow folder access again.`, 'needs-login': `${p.name}: please sign in again.` }[p.status];
    const act = { conflict: ['Resolve', () => Sync.sync(p)], 'needs-permission': ['Allow', () => p.reauth()], 'needs-login': ['Sign in', () => (p === Sync.GDrive ? googleLogin() : p.login()).catch(e => UI.toast(e.message, { type: 'error' }))] }[p.status];
    banner.append(U.ic(U.G.cloud), h('span', null, text), h('button', { class: 'btn small primary', onClick: act[1] }, act[0]), h('button', { class: 'icon-btn sm', title: 'Hide', onClick: () => { bannerClosed = p.key + ':' + p.status; banner.classList.add('hidden'); } }, '✕'));
  }
  let bannerClosed = '';

  function openTags() {
    const body = h('div', { class: 'tags-manager' });
    const m = UI.modal({ title: 'Tags', body, onClose: () => off() });
    const off = Store.on(() => draw());
    const newInp = h('input', { class: 'input grow', placeholder: 'New tag, e.g. songs' });
    newInp.addEventListener('keydown', e => { if (e.key === 'Enter') { Store.ensureTag(newInp.value); newInp.value = ''; } });
    function draw() {
      if (U.pickingColor(body)) return;
      const s = Store.get();
      const counts = {};
      s.boards.forEach(b => Object.values(b.items).forEach(it => it.tags.forEach(t => { counts[t] = (counts[t] || 0) + 1; })));
      const focusedId = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.tagname;
      const adding = document.activeElement === newInp;
      body.innerHTML = '';
      body.append(
        h('p', { class: 'muted small' }, 'Tags are shared by all boards: #songs, #movies, #2026. You can search by them and merge boards with them. Add a tag in the card window or type “Title #tag”.'),
        h('div', { class: 'row gap' }, newInp, h('button', { class: 'btn primary', onClick: () => { Store.ensureTag(newInp.value); newInp.value = ''; } }, 'Add')),
        h('div', { class: 'tag-rows' }, s.tags.map(t => h('div', { class: 'tag-row' },
          h('input', { type: 'color', class: 'tag-color', title: 'Tag color', value: t.color, onInput: e => Store.updateTag(t.id, { color: e.target.value }), onChange: e => { e.target.blur(); draw(); } }),
          h('input', { class: 'input grow', value: t.name, dataset: { tagname: t.id }, onChange: e => { const v = e.target.value.trim().replace(/^#/, ''); if (v) Store.updateTag(t.id, { name: v }); } }),
          h('span', { class: 'muted small tag-count' }, (counts[t.id] || 0) + ' pcs'),
          h('button', { class: 'icon-btn', title: 'Filter by tag', onClick: () => { UI.closeAll(); setFilter(tagToken(t.name)); } }, ic(G.search)),
          h('button', { class: 'icon-btn', title: 'Delete tag', onClick: async () => { if (await UI.confirm(`Delete the tag “${t.name}”? It will be removed from all cards.`, { ok: 'Delete', danger: true })) Store.deleteTag(t.id); } }, ic(G.del))))));
      if (focusedId) { const el = body.querySelector(`[data-tagname="${focusedId}"]`); if (el) el.focus(); }
      else if (adding) newInp.focus();
    }
    draw();
  }

  function updateTagDatalist() {
    const dl = $('#tag-datalist');
    dl.innerHTML = '';
    Store.get().tags.forEach(t => dl.appendChild(h('option', { value: t.name })));
  }

  let nativeInfo = null;
  let gpuPending = null;

  const ZOOMS = [0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
  let zoomVal = null;
  let autoZoomValue = 1;
  function savedZoom() {
    try { const z = parseFloat(localStorage.getItem('etl-zoom')); return z >= 0.5 && z <= 2 ? z : null; } catch (e) { return null; }
  }
  const getZoom = () => savedZoom() || autoZoomValue;
  const zoomLabel = z => (savedZoom() ? '' : I18n.tr('Auto') + ' · ') + Math.round(z * 100) + '%';

  const phoneZoom = () => !Sync.Native.available && matchMedia('(hover: none) and (pointer: coarse)').matches;
  const zoomable = () => Sync.Native.available || phoneZoom();
  function viewportZoom(z) {
    const meta = document.querySelector('meta[name="viewport"]');
    if (!meta) return;
    if (Math.abs(z - 1) < 0.01) { meta.setAttribute('content', 'width=device-width, initial-scale=1, viewport-fit=cover'); return; }
    const land = matchMedia('(orientation: landscape)').matches;
    const dw = land ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
    meta.setAttribute('content', `width=${Math.round(dw / z)}, initial-scale=${z}, minimum-scale=${z}, maximum-scale=${z}, viewport-fit=cover`);
  }
  function applyZoom(z, save = true) {
    if (!zoomable()) return 1;
    if (z == null) { try { localStorage.removeItem('etl-zoom'); } catch (e) {  } z = autoZoomValue; save = false; }
    z = Math.round(U.clamp(+z || 1, 0.5, 2) * 100) / 100;
    if (save) { try { localStorage.setItem('etl-zoom', String(z)); } catch (e) {  } }
    if (Sync.Native.available) Sync.Native.call('setZoom', { value: z }).catch(() => {});
    else viewportZoom(z);
    if (zoomVal && zoomVal.isConnected) zoomVal.textContent = zoomLabel(z);
    return z;
  }
  function stepZoom(dir) {
    const cur = getZoom();
    let i = ZOOMS.findIndex(x => x >= cur - 0.001);
    if (i < 0) i = ZOOMS.length - 1;
    const next = dir === 0 ? null : dir > 0 ? ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS[i] > cur + 0.001 ? i : i + 1)] : ZOOMS[Math.max(0, i - 1)];
    const z = applyZoom(next);
    UI.toast(h('span', null, h('span', null, 'Zoom'), ': ' + zoomLabel(z)), { timeout: 1200 });
  }
  function setupZoom() {
    if (phoneZoom()) {

      autoZoomValue = 1;
      applyZoom(getZoom(), false);
      matchMedia('(orientation: landscape)').addEventListener('change', () => applyZoom(getZoom(), false));
      return;
    }
    if (!Sync.Native.available) return;
    autoZoomValue = Math.round(U.clamp((screen.width || 1920) / 1920, 1, 1.5) * 20) / 20;
    applyZoom(getZoom(), false);
    let acc = 0;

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
    zoomVal = h('button', { class: 'btn zoom-val', title: 'Back to automatic (Ctrl 0)', onClick: () => stepZoom(0), textContent: zoomLabel(getZoom()) });
    return h('div', { class: 'zoom-ctl' },
      h('button', { class: 'btn', title: 'Smaller (Ctrl -)', onClick: () => stepZoom(-1) }, '−'), zoomVal,
      h('button', { class: 'btn', title: 'Larger (Ctrl +)', onClick: () => stepZoom(1) }, '+'));
  }

  function downloadDirControl() {
    const label = h('div', { class: 'dl-path muted small' });
    const clearBtn = h('button', { class: 'btn small ghost', onClick: async () => { await Sync.Native.call('clearDownloadDir').catch(() => {}); show(null); } }, 'Reset');
    const show = dir => {
      if (nativeInfo) nativeInfo.downloadDir = dir;
      label.textContent = dir || I18n.tr('Downloads (like a browser)');
      label.title = dir || '';
      clearBtn.classList.toggle('hidden', !dir);
    };
    show(nativeInfo && nativeInfo.downloadDir);
    Sync.Native.call('getNative').then(i => { if (i) show(i.downloadDir); }).catch(() => {});
    return h('div', { class: 'stack-ctl' }, label, h('div', { class: 'row gap' },
      h('button', { class: 'btn small', onClick: async () => { try { show(await Sync.Native.call('pickDownloadDir', { title: I18n.tr('Where to save images and files') })); } catch (e) { UI.toast(e.message, { type: 'error' }); } } }, ic(G.folder), ' Choose…'),
      clearBtn));
  }

  const cleanNick = v => Online.cleanName(v);
  function nicknameInput() {
    return h('input', { class: 'input nick-input', maxLength: String(Online.NAME_MAX), placeholder: 'For example: Nika', value: Store.get().settings.nickname || '',
      onChange: e => { const v = cleanNick(e.target.value); e.target.value = v; Store.setSyncedSetting('nickname', v); } });
  }

  async function askNickname() {
    const cur = cleanNick(Store.get().settings.nickname);
    if (cur) return cur;
    const v = cleanNick(await UI.prompt('What name should other players see?', '', { title: 'Nickname', placeholder: 'For example: Nika', ok: 'Save' }));
    if (v) Store.setSyncedSetting('nickname', v);
    return v;
  }

  function setMotion(v) {
    try { localStorage.setItem('etl-motion', v); } catch (e) {  }
    if (document.documentElement.dataset.motion === v) return;
    document.documentElement.dataset.motion = v;

    if (document.getAnimations) document.getAnimations().forEach(a => {
      try { if (a.effect && a.effect.getComputedTiming().iterations !== Infinity) a.finish(); } catch (e) {  }
    });
  }

  let fontCache = null;
  async function systemFonts() {
    if (fontCache) return fontCache;
    let names = [];
    try { const r = await Sync.Native.call('listFonts'); if (Array.isArray(r)) names = r; } catch (e) {  }
    if (!names.length && typeof window.queryLocalFonts === 'function') {
      try { names = (await window.queryLocalFonts()).map(f => f.family); } catch (e) {  }
    }

    const list = [...new Set(names.map(fontName).filter(Boolean))].sort((x, y) => x.localeCompare(y));

    const checks = [];
    for (let i = 0; i < list.length; i++) {
      if (i && i % 20 === 0) await new Promise(r => requestAnimationFrame(r));
      checks.push(await Fonts.check(list[i]));
    }
    fontCache = list.map((n, i) => ({ n, q: U.norm(n), c: checks[i] })).filter(x => x.c.ok);
    return fontCache;
  }

  const settingFont = key => ({ get: () => Store.get().settings[key], set: v => Store.setSetting(key, v) });
  function fontPick(key, src = settingFont(key)) {
    const cur = () => fontName(src.get());
    const label = h('span', { class: 'font-name' });
    const paint = () => {
      const n = cur();
      label.textContent = n || I18n.tr('System default');
      label.style.fontFamily = Fonts.sample(n);
      if (n) Fonts.check(n).then(c => { if (cur() === n) label.style.fontFamily = Fonts.sample(n, c); });
      reset.classList.toggle('hidden', !n);
    };
    const reset = h('button', { type: 'button', class: 'link-btn', onClick: () => { src.set(''); paint(); } }, 'Restore defaults');
    const btn = h('button', { type: 'button', class: 'btn font-btn', onClick: () => openFontList(key, () => paint(), src) }, label, ic(G.down));
    paint();
    return h('div', { class: 'font-ctl' }, reset, btn);
  }
  async function openFontList(key, done, src) {
    const sample = I18n.tr('Sample text') + ' Aa 123';
    const search = h('input', { class: 'input', type: 'search', placeholder: I18n.tr('Search or font name'), onInput: U.debounce(() => draw(), 120) });
    const list = h('div', { class: 'font-list' }, h('div', { class: 'muted small', style: { padding: '12px 14px' } }, 'Looking for fonts…'));
    const note = h('p', { class: 'muted small' }, 'Any font installed on the computer works. Install a new font in the system, then restart the app.');
    let names = [];
    const pick = n => { src.set(n); m.close(); done(); };

    const cyrUi = ['ru', 'uk', 'kk', 'sr'].includes(I18n.lang);

    const row = (n, cur, title, c) => h('button', { type: 'button', class: 'font-row' + (cur === n ? ' on' : ''), onClick: () => pick(n) },
      h('span', { class: 'font-sample', style: { fontFamily: Fonts.sample(n, c) }, textContent: sample }),
      title ? h('small', null, title) : h('small', { textContent: n + (cyrUi && c && !c.cyr ? ' · ' + I18n.tr('no Cyrillic') : '') }));
    let typedJob = 0;
    const typedChecks = new Map();
    function draw() {
      const q = U.norm(search.value || '');
      const typed = fontName(search.value || ''), tq = U.norm(typed);
      const cur = fontName(src.get());
      const shown = names.filter(x => !q || x.q.includes(q)).slice(0, 400);

      const unknown = typed && !names.some(x => x.q === tq);
      const slot = h('div');
      if (unknown) {
        const job = ++typedJob;
        if (!typedChecks.has(typed)) typedChecks.set(typed, Fonts.check(typed));
        typedChecks.get(typed).then(c => {
          if (job !== typedJob) return;

          if (c.ok) slot.appendChild(row(typed, cur, I18n.tr('Apply') + ': ' + typed, c));
          else if (!shown.length) slot.appendChild(h('div', { class: 'muted small', style: { padding: '9px 14px' }, textContent: I18n.tr('This font is not on the computer') + ': ' + typed }));
        });
      }
      list.innerHTML = '';
      U.append(list, [
        q ? null : row('', cur, I18n.tr('System default')),
        unknown ? slot : null,
        shown.map(x => row(x.n, cur, null, x.c)),
        !shown.length && !typed ? h('div', { class: 'muted small', style: { padding: '12px 14px' } }, names.length ? 'Nothing found' : 'The font list is not available: type the font name') : null,
      ]);
    }
    const m = UI.modal({ title: key === 'fontHead' ? 'Heading font' : 'Text font', cls: 'font-modal',
      body: [search, list, note], footer: [h('div', { class: 'spacer' }), h('button', { class: 'btn ghost', onClick: () => m.close() }, 'Close')] });
    setTimeout(() => search.focus(), 30);
    names = await systemFonts();
    draw();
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
    const m = UI.modal({ title: 'Settings', wide: true, cls: 'settings-modal', body, onClose: () => { off(); if (upd) upd.off(); } });
    const off = Sync.onStatus(() => drawAccount());
    const row = (icon, title, desc, ...ctl) => h('div', { class: 'set-row' }, ic(icon, 'tile'),
      h('div', { class: 'set-text' }, h('div', { class: 'set-title' }, title), desc ? h('div', { class: 'set-desc' }, desc) : null),
      h('div', { class: 'set-ctl' }, ctl));
    const group = (title, ...rows) => h('section', { class: 'set-group' }, h('div', { class: 'set-group-title' }, title), h('div', { class: 'set-card' }, rows));
    const s = Store.get();

    const langName = h('span', { textContent: (I18n.LANGS.find(l => l.code === I18n.lang) || I18n.LANGS[0]).name });
    const langSel = h('button', { class: 'input select lang-btn', onClick: e => UI.menu(e.currentTarget,
      I18n.LANGS.slice().sort((a, b) => langCollator.compare(a.name, b.name)).map(l => ({
        icon: l.code === I18n.lang ? G.check : null,
        label: h('span', { textContent: l.name }),
        onClick: () => { I18n.setLang(l.code); langName.textContent = l.name; },
      }))) }, langName, ic(G.down));

    let perf = null;
    if (Sync.Native.platform === 'windows') {
      const gpuNote = h('div', { class: 'set-note hidden' }, ic(G.info), h('span', null, 'The app needs to restart'), h('div', { class: 'spacer' }),
        h('button', { class: 'btn small primary', onClick: e => { const btn = e.currentTarget; btn.disabled = true; Updates.restartNow().finally(() => { btn.disabled = false; }); } }, ic(G.restart), ' Restart'));
      const cur = gpuPending != null ? gpuPending : (nativeInfo ? (nativeInfo.gpuSaved != null ? nativeInfo.gpuSaved : nativeInfo.gpu) : true);
      if (nativeInfo && cur !== nativeInfo.gpu) gpuNote.classList.remove('hidden');
      perf = group('Performance',
        row(G.speed, 'Hardware acceleration', 'The graphics card draws the interface. Turn this off if the window flickers or lags.',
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
      accountBox.appendChild(row(G.cloud, 'Google account',
        signed ? (Gd.email || 'Google Drive') : (Gd.status === 'needs-login' ? 'Sign in again' : 'not signed in'),
        signed ? h('button', { class: 'btn', onClick: () => Sync.sync(Gd) }, ic(G.sync), ' Sync now') : null,
        signed ? addNewBtn(Gd, 'Add new') : null,
        signed ? h('button', { class: 'btn ghost', onClick: () => signOut(Gd) }, 'Sign out')
          : h('button', { class: 'btn primary', onClick: () => googleLogin() }, 'Sign in with Google')));
    }
    drawAccount();

    const upd = Updates.supported() ? Updates.settingsBox(row) : null;
    let updGroup = null;
    if (upd) {
      const notify = s.settings.updNotify !== false;
      const autoRow = row(G.download, 'Install automatically', 'The new version downloads and installs by itself, you only restart the app. Works together with notifications.',
        toggleSwitch(s.settings.updAuto === true, v => { Store.setSetting('updAuto', v); Updates.changed(); }));
      autoRow.classList.toggle('off', !notify);
      updGroup = group('Updates', upd.box,
        row(G.info, 'Notify about new versions', 'A notice appears above the sync button when a new version is out.',
          toggleSwitch(notify, v => { Store.setSetting('updNotify', v); autoRow.classList.toggle('off', !v); Updates.changed(); })),
        autoRow);
    }

    let fontRows = null;
    if (fontScope() !== 'none') {

      const picks = [row(G.edit, 'Text font', 'Any font installed on the computer.', fontPick('font')),
        row(G.edit, 'Heading font', 'Board, tier and button names.', fontPick('fontHead'))];
      const showPicks = sc => picks.forEach(x => x.classList.toggle('hidden', sc === 'board'));
      showPicks(fontScope());
      fontRows = [row(G.edit, 'Fonts', 'Shared: the same for all boards. Per board: each board has its own, set in its design.',
        segControl([['all', 'Shared'], ['board', 'Per board']], fontScope(), v => { Store.setSetting('fontScope', v); showPicks(v); })), picks];
    }

    const crtRow = row(G.motion, 'Tube grille', 'Vertical lines behind the EDA theme. "Minimum" is half as strong.',
      segControl([['full', 'Full'], ['min', 'Minimal']], s.settings.crtFx === 'min' ? 'min' : 'full', v => Store.setSetting('crtFx', v)));
    const fpsRow = row(G.speed, 'Frame rate', 'EDA theme animations run like film, at 24 frames per second. "Like the monitor" is smooth, at the screen\'s refresh rate.',
      segControl([['24', '24 per second'], ['native', 'Like the monitor']], s.settings.crtFps === 'native' ? 'native' : '24', v => Store.setSetting('crtFps', v)));
    const showCrtRows = th => [crtRow, fpsRow].forEach(x => x.classList.toggle('hidden', th !== 'crt'));
    showCrtRows(s.settings.theme || 'dark');
    U.append(body, [
      group('Appearance',
        row(G.globe, 'Interface language', 'Changes right away, no restart needed.', langSel),
        row(G.calendar, 'Dates on cards', 'How dates are written on cards. The date comes from the card itself or from a link, for example from Spotify.',
          h('div', { class: 'stack-ctl' },
            segControl([['year', 'Year'], ['month', 'Month and year'], ['full', 'DD.MM.YYYY']], s.settings.dateFormat || 'year', v => Store.setSetting('dateFormat', v)),
            segControl([[false, 'Arabic 1987'], [true, 'Roman MCMLXXXVII']], !!s.settings.dateRoman, v => Store.setSetting('dateRoman', v)))),
        row(G.theme, 'Theme', null, h('div', { class: 'stack-ctl' },
          segControl([['dark', 'Dark'], ['light', 'Light'], ['crt', 'EDA'], ['system', 'System']], s.settings.theme || 'dark', v => { Store.setSetting('theme', v); showCrtRows(v); }))),
        crtRow, fpsRow,
        fontRows,
        row(G.motion, 'Animations', 'Fewer animations means less load on your computer.', segControl([['full', 'Smooth'], ['reduced', 'Minimal'], ['off', 'Off']], motion(), setMotion)),
        Sync.Native.available ? row(G.search, 'Zoom', 'Size of the whole interface. Until you change it, it fits the screen. You can also use Ctrl + mouse wheel.', zoomControl())
          : zoomable() ? row(G.search, 'Zoom', 'Size of the whole interface on this device: smaller fits more on the screen.', zoomControl()) : null),
      perf,
      Sync.Native.available ? group('Files',
        row(G.download, 'Where to save files', 'PNG images, board exports and other files from the app. Not chosen: saved to Downloads as usual.', downloadDirControl())) : null,
      group('Data and account',
        Sync.GDrive.native ? accountBox : null,
        row(G.person, 'Nickname', 'Other players see this name, for example in Durak with a friend. It is saved with your tier lists.', nicknameInput()),
        row(G.link, 'Link details', 'What goes into a card from Spotify, YouTube, Steam and other links', h('button', { class: 'btn', onClick: () => openLinkChoices() }, 'Set up')),
        row(G.folder, 'Storage', 'Storage, sync, export and import', h('button', { class: 'btn', onClick: () => openStorage() }, 'Open')),
        row(G.tag, 'Tags', null, h('button', { class: 'btn', onClick: () => openTags() }, 'Open')),
        row(G.del, 'Delete all data', Sync.Native.platform === 'windows' ? 'Tier lists, files on Google Drive, Google sign-in and the program itself' : 'Tier lists, files on Google Drive and Google sign-in',
          h('button', { class: 'btn danger', onClick: () => openWipe() }, 'Delete…'))),
      updGroup,
      group('About',
        row(G.keyboard, 'Shortcuts and tips', null, h('button', { class: 'btn', onClick: () => openHelp() }, 'Open')),
        row(G.lock, 'Privacy', 'What data the app keeps and where', h('button', { class: 'btn', onClick: () => openPrivacy() }, 'Open')),
        h('div', { class: 'set-about' },
          U.logoMark(),
          h('div', { class: 'set-text' },
            h('div', { class: 'set-title' }, 'EasyTierLister'),
            h('div', { class: 'set-desc' }, 'A tier list app. Works offline, and your data stays with you.'),
            h('div', { class: 'set-desc' }, h('span', null, 'Version'), ' ' + APP_VERSION)),
          nativeInfo && nativeInfo.dataDir ? h('button', { class: 'btn', onClick: () => Sync.Native.call('openFolder', { path: nativeInfo.dataDir }) }, ic(G.folder), ' App data folder') : null))]);
  }

  function openWipe() {
    const Gd = Sync.GDrive, native = Sync.Native.available, tg = Sync.Tg.available;
    const gOn = Gd.status !== 'off';
    const gReady = Gd.signedIn;
    const folderPath = native ? Sync.Disk.path : (Sync.Folder.handle ? Sync.Folder.label : '');
    const opt = { drive: gReady, google: gOn, folder: !!folderPath, exe: false };

    const check = (key, title, desc, locked) => {
      const lock = !key || !!locked;
      return h('label', { class: 'wipe-opt' + (lock ? ' locked' : '') },
        h('input', { type: 'checkbox', checked: lock ? true : opt[key], disabled: lock, onChange: e => { opt[key] = e.target.checked; } }),
        h('span', null, h('b', null, title), desc ? h('span', { class: 'muted small' }, desc) : null));
    };
    const m = UI.modal({
      title: 'Delete all data', cls: 'wipe-modal',
      body: [
        h('p', null, 'Here you can delete everything EasyTierLister keeps about you. This cannot be undone.'),
        h('p', { class: 'muted small' }, h('span', null, 'If you want to keep a copy, save it first:'), ' ',
          h('button', { class: 'link-btn', onClick: () => Sync.exportFile() }, 'Export all (.json)')),
        check(null, 'Tier lists, images and settings in the app', null),
        gReady ? check('drive', 'Files on Google Drive', 'The “EasyTierLister” folder with everything in it') : null,

        gOn ? check('google', tg ? 'Google sign-in and the link in the bot' : 'Google sign-in', 'Sign out and revoke the app\'s access to the account', native) : null,
        folderPath ? check('folder', 'Files in the folder on disk', folderPath) : null,
        Sync.clouds.filter(c => c.signedIn).map(c => { opt['cloud:' + c.key] = true; return check('cloud:' + c.key, c.name, 'The app folder with everything in it. You will be signed out either way'); }),
        Sync.Native.platform === 'windows' ? check('exe', 'The EasyTierLister.exe file itself', 'The program will close and delete itself') : null,
        gReady ? h('p', { class: 'muted small' }, 'If you are signed in to this Google account on another device, delete the data there too. Otherwise it will upload its copy to Drive again.') : null,
      ],
      footer: [
        h('button', { class: 'btn', onClick: () => m.close() }, 'Cancel'),
        h('button', { class: 'btn danger', onClick: () => run() }, 'Delete…'),
      ],
    });
    async function run() {
      const ok = await UI.confirm('Do you really want to delete everything? The data cannot be restored.', { ok: 'Yes, delete everything', danger: true, title: 'Delete all data?' });
      if (!ok) return;
      m.close();
      const wait = UI.modal({ title: null, cls: 'small', body: h('p', { class: 'confirm-text' }, 'Deleting…') });
      const errors = await Sync.wipe(opt);
      wait.close();
      if (errors.length) await UI.confirm('Some things could not be deleted: ' + errors.join('; '), { ok: 'Continue', cancel: null, title: 'Deleting' });
      if (native) {
        try { if ((await Sync.Native.call('wipeAndExit', { exe: opt.exe })) === 'test') { window.__wiped = errors; return; } } catch (e) { UI.toast(e.message, { type: 'error' }); }
        return;
      }
      UI.toast('All data deleted');
      setTimeout(() => location.reload(), 1200);
    }
  }

  function openPrivacy() {
    const P = Privacy.get();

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

  function openHelp() {
    const rows = [
      ['Ctrl+V', 'paste an image / links / a list of names (into unsorted)'],
      ['Drag & drop', 'cards between tiers; files and links from the browser right onto the board'],
      ['Click a card', 'select it; hold Ctrl or Shift to select several'],
      ['Right-click or double-click', 'open: “why this place” notes, tags, links, image'],
      ['Ctrl+Z / Ctrl+Shift+Z', 'undo / redo'],
      ['Ctrl+F or /', 'filter'],
      ['N', 'new card'],
      ['B', 'card battle'],
      ['← →', 'previous / next card in the card window'],
      ['Delete', 'delete the focused card'],
      ['Esc', 'close window'],
    ];
    UI.modal({
      title: 'Tips', wide: true,
      body: [
        h('table', { class: 'help-table' }, rows.map(([a, c]) => h('tr', null, h('td', null, h('kbd', null, a)), h('td', null, c)))),
        h('p', { class: 'muted small' }, 'You can type “Title #tag” or “Title | link”. YouTube, Spotify, Steam, SoundCloud and Vimeo links get their title and cover on their own.'),
        h('p', null, h('button', { class: 'link-btn', onClick: filterHelp }, 'How to write a filter →')),
      ],
    });
  }

  async function exportPng(b) {
    const other = fontScope() === 'board' && b.id !== Store.board().id;
    if (other) await applyFonts(b);
    try { return await drawPng(b); } finally { if (other) applyFonts(Store.board()); }
  }
  async function drawPng(b) {

    const css = getComputedStyle(document.documentElement), cssVar = (v, def) => css.getPropertyValue(v).trim() || def;
    const sys = 'system-ui, Segoe UI, sans-serif';

    const crt = document.documentElement.dataset.theme === 'crt';
    const HF = cssVar('--display', sys), TF = cssVar('--font', sys), LF = crt ? cssVar('--crt-tall', HF) : HF;
    const P = crt
      ? { bg: cssVar('--bg', '#121614'), row: 'rgba(21,26,23,.92)', text: cssVar('--text', '#EDEDE6'), r: 3, label: 48, capW: '700', grille: true, tone: true }
      : { bg: '#121319', row: '#1b1c25', text: '#fff', r: 10, label: 40, capW: '600', grille: false, tone: false };

    const fontsReady = Promise.all(['700 40px ' + HF, '700 40px ' + LF, '400 24px ' + TF, '600 14px ' + TF].map(f => document.fonts.load(f)))
      .then(() => document.fonts.ready).catch(() => {  });
    UI.toast('Preparing image…', { timeout: 1500 });
    const W = 1600, pad = 24, gap = 6;

    const shape = b.cardShape, cw = shape === 'wide' ? 192 : 120, ch0 = shape === 'portrait' ? 168 : 120;
    const cr = shape === 'circle' ? 60 : shape === 'rounded' ? 22 : 8, noPic = offCard(b, 'image');
    const lw = b.tierNames === false ? 40 : Math.max(110, Math.round((b.labelWidth || 110) * 1.2));
    const perRow = Math.max(1, Math.floor((W - pad * 2 - lw - gap) / (cw + gap)));
    const headH = b.subtitle ? 120 : 96;
    const rows = b.tiers.map(t => Math.max(1, Math.ceil(t.items.length / perRow)));
    const H = pad + headH + rows.reduce((a, r) => a + r * (ch0 + gap) + gap + 4, 0) + pad + 24;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = P.bg; g.fillRect(0, 0, W, H);
    if (P.grille) {
      g.fillStyle = 'rgba(255,255,255,.035)'; for (let x = 0; x < W; x += 5) g.fillRect(x, 0, 1, H);
      g.fillStyle = 'rgba(0,0,0,.16)'; for (let x = 1; x < W; x += 5) g.fillRect(x, 0, 2, H);
    }

    const load = src => (src ? Img.load(src, { cors: true, timeout: 10000 }).catch(() => null) : Promise.resolve(null));
    const [cover] = await Promise.all([load(Img.urlSync(b.cover)), fontsReady]);
    if (cover) {
      const ch = pad + headH;
      Img.drawCover(g, cover, 0, 0, W, ch, picNum(b.coverPos, 50, 0, 100) / 100, picNum(b.coverPosX, 50, 0, 100) / 100);
      if (b.coverDim > 0) { g.fillStyle = `rgba(0,0,0,${picNum(b.coverDim, 0, 0, 0.9)})`; g.fillRect(0, 0, W, ch); }
      const gr = g.createLinearGradient(0, 0, 0, ch);
      gr.addColorStop(0, 'rgba(18,19,25,.2)'); gr.addColorStop(1, 'rgba(18,19,25,.92)');
      g.fillStyle = gr; g.fillRect(0, 0, W, ch);
    }
    g.fillStyle = P.text; g.font = '700 44px ' + LF; g.textBaseline = 'top';
    g.fillText(b.title, pad, pad + 8, W - pad * 2);
    if (b.subtitle) { g.fillStyle = 'rgba(255,255,255,.7)'; g.font = '400 24px ' + TF; g.fillText(b.subtitle, pad, pad + 66, W - pad * 2); }

    let y = pad + headH;
    const inks = U.inkFor(b.tiers.map(t => t.color));
    for (let ti = 0; ti < b.tiers.length; ti++) {
      const t = b.tiers[ti];
      const rh = rows[ti] * (ch0 + gap) + gap;
      g.fillStyle = P.row; roundRect(g, pad, y, W - pad * 2, rh, P.r); g.fill();

      const g2 = /^#[\da-f]{6}$/i.test(t.grad || '') ? t.grad : b.labelStyle === 'gradient' ? (/^#[\da-f]{6}$/i.test(b.gradColor || '') ? b.gradColor : null) : null;

      const tone = P.tone && !g2 && b.tierNames !== false;
      if (g2 || (b.labelStyle === 'gradient' && !P.tone)) {
        const lg = g.createLinearGradient(pad, y, pad + lw, y + rh);
        lg.addColorStop(0, t.color);
        lg.addColorStop(1, g2 || U.mix(t.color, '#000000', 0.62));
        g.fillStyle = lg;
      } else g.fillStyle = tone ? U.mix(t.color, P.bg, 0.2) : t.color;
      roundRect(g, pad, y, lw, rh, P.r); g.fill();
      g.fillStyle = t.textColor || (tone ? U.mix(t.color, '#ffffff', 0.7) : inks[ti]); g.textAlign = 'center'; g.textBaseline = 'middle';
      let fs = P.label; g.font = `700 ${fs}px ${LF}`;
      while (g.measureText(t.label).width > lw - 16 && fs > 12) { fs -= 2; g.font = `700 ${fs}px ${LF}`; }
      if (b.tierNames !== false) g.fillText(t.label, pad + lw / 2, y + rh / 2);
      g.textAlign = 'left'; g.textBaseline = 'top';
      for (let i = 0; i < t.items.length; i++) {
        const it = b.items[t.items[i]];
        const x = pad + lw + gap + (i % perRow) * (cw + gap);
        const yy = y + gap + Math.floor(i / perRow) * (ch0 + gap);
        const im = noPic ? null : await load(Img.urlSync(it.image) || it.imageUrl);
        g.save(); roundRect(g, x, yy, cw, ch0, cr); g.clip();
        if (im) Img.drawCover(g, im, x, yy, cw, ch0);
        else { g.fillStyle = `hsl(${U.hashHue(it.title || it.id)} 45% 32%)`; g.fillRect(x, yy, cw, ch0); }
        if (it.title && (!im || b.captions !== 'none')) {
          if (im && P.tone) { g.fillStyle = 'rgba(12,14,13,.92)'; g.fillRect(x, yy + ch0 - 46, cw, 46); }
          else if (im) { const gr = g.createLinearGradient(0, yy + ch0 * 0.55, 0, yy + ch0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.85)'); g.fillStyle = gr; g.fillRect(x, yy + ch0 * 0.5, cw, ch0 * 0.5); }
          g.fillStyle = P.text; g.font = P.capW + ' 14px ' + TF;

          if (shape === 'circle') { g.textAlign = 'center'; wrapText(g, it.title, x + cw / 2, im ? yy + ch0 - 44 : yy + 38, cw * 0.66, 17, im ? 2 : 3); }
          else wrapText(g, it.title, x + 6, im ? yy + ch0 - 38 : yy + 8, cw - 12, 17, im ? 2 : ch0 > 120 ? 9 : 6);
        }
        g.restore();
      }
      y += rh + 4;
    }
    g.fillStyle = 'rgba(255,255,255,.35)'; g.font = '400 14px ' + TF; g.textAlign = 'right';
    g.fillText(new Date().toLocaleDateString(I18n.locale()), W - pad, H - pad - 4);
    c.toBlob(blob => { if (!blob) UI.toast('Could not process the image', { type: 'error' }); else U.download((b.title || 'tierlist').replace(/[\\/:*?"<>|]+/g, '_') + '.png', blob); }, 'image/png');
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

  function setupStatic() {
    $('#btn-new-board').addEventListener('click', openNewBoard);
    $('#btn-merge').addEventListener('click', () => openMerge());
    $('#btn-storage').addEventListener('click', openStorage);
    $('#btn-tags').addEventListener('click', openTags);
    $('#btn-settings').addEventListener('click', openSettings);
    $('#filter-mode').after(h('button', { id: 'filter-scope', class: 'btn scope-btn', title: 'Search all boards at once (Ctrl+Shift+F)', onClick: () => setSearchAll(!searchAll) }, ic(G.globe), h('span', null, ' All boards')));
    if (mqDark && mqDark.addEventListener) mqDark.addEventListener('change', () => { if (Store.get().settings.theme === 'system') { applyTheme(); renderBg(Store.board()); } });

    $('#btn-collapse').addEventListener('click', () => {
      if (matchMedia('(max-width: 860px)').matches) document.body.classList.remove('sidebar-open');
      else Store.setSetting('sidebar', !Store.get().settings.sidebar);
    });
    $('#btn-expand').addEventListener('click', () => Store.setSetting('sidebar', true));
    $('#sidebar-backdrop').addEventListener('click', () => document.body.classList.remove('sidebar-open'));
    $('#filter-mode').addEventListener('click', e => { const bt = e.target.closest('button'); if (bt) Store.setSetting('filterMode', bt.dataset.mode); });
    $('#filter-help').addEventListener('click', filterHelp);
    $('#filter-clear').addEventListener('click', () => { setFilter(''); $('#filter').focus(); });
    $('#filter-save').addEventListener('click', async () => {
      if (!filterQ.trim()) { UI.toast('Enter a filter first'); return; }
      const name = await UI.prompt('Name for the quick filter', filterQ.trim().slice(0, 24), { title: 'Save filter' });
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

    const main = $('#main');
    main.addEventListener('click', e => {
      if (e.target.closest('a, button')) return;

      if (Date.now() - clickGuard < 350) { clickGuard = 0; return; }
      const c = e.target.closest('#tiers .card[data-id], #pool-items > .card[data-id]');
      if (!c) {

        if (sel.size && !e.target.closest('.sel-bar, input, textarea, [contenteditable], .tier-label, .tier-tools')) clearSelection();
        return;
      }
      const id = c.dataset.id;
      if (lastPointer !== 'mouse') { if (sel.size) selectCard(id, { toggle: true }); else openItem(id); return; }
      selectCard(id, { toggle: e.ctrlKey || e.metaKey || multiSel, range: e.shiftKey });
    });
    main.addEventListener('dblclick', e => {
      const c = e.target.closest('#tiers .card[data-id], #pool-items > .card[data-id]');
      if (c && lastPointer === 'mouse') { if (window.getSelection) window.getSelection().removeAllRanges(); openItem(c.dataset.id); }
    });

    main.addEventListener('mousedown', e => { if (e.shiftKey && e.target.closest('.card')) e.preventDefault(); });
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
      if (e.key === ' ') { e.preventDefault(); selectCard(c.dataset.id, { toggle: true }); }
      if (e.key === 'Delete' && !sel.size) { e.preventDefault(); Store.deleteItems([c.dataset.id]); UI.toast('Card deleted', { action: { label: 'Undo', fn: () => Store.undo() } }); }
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
      if (view === 'board' && !typing) {
        if (e.key === 'Escape' && clearSelection()) return;
        if (mod && e.code === 'KeyA') { e.preventDefault(); selectAll(); return; }
        if (mod && e.code === 'KeyC' && sel.size && !String(window.getSelection ? window.getSelection() : '').trim()) { e.preventDefault(); copySelected(); return; }
        if ((e.key === 'Delete' || e.key === 'Backspace') && sel.size) { e.preventDefault(); deleteSelected(); return; }
      }
      if (mod && e.code === 'KeyZ' && !typing) { e.preventDefault(); if (e.shiftKey ? Store.redo() : Store.undo()) UI.toast(e.shiftKey ? 'Redone' : 'Undone', { timeout: 1200 }); }
      else if (mod && e.code === 'KeyY' && !typing) { e.preventDefault(); if (Store.redo()) UI.toast('Redone', { timeout: 1200 }); }
      else if (mod && e.shiftKey && e.code === 'KeyF') { e.preventDefault(); if (view !== 'board') setView('board'); setSearchAll(true); }
      else if (mod && e.code === 'KeyF') { e.preventDefault(); $('#filter').focus(); $('#filter').select(); }
      else if (!typing && !mod && !e.altKey) {
        if (e.key === '/') { e.preventDefault(); $('#filter').focus(); }
        else if (e.code === 'KeyN' && view === 'board') { e.preventDefault(); addEmptyCard(hoverZone); }
        else if (e.code === 'KeyB') { e.preventDefault(); if (view === 'battle') setView('board'); else openBattle(matchSet && matchSet.size >= 2 ? [...matchSet] : null, 'By filter'); }
        else if (e.key === '?') { e.preventDefault(); openHelp(); }
      }
    });

    window.addEventListener('beforeunload', () => Store.flush());
    document.addEventListener('visibilitychange', () => { if (document.hidden) Store.flush(); });
  }

  function relang() {
    for (const k in sigs) sigs[k] = null;
    cardCache.clear(); tierCache.clear();
    viewSeg = null; addTierBtn = null; poolEmpty = null;
    if (battleCtl && battleCtl.redraw) battleCtl.redraw();
    render(new Set(['init']));
    Updates.paint();
  }

  async function init() {

    const mark = n => performance.mark('etl-' + n);
    mark('init');
    try {
      await Img.preloadAll();
      mark('images');
      await Store.load();
      mark('store');
    } catch (e) {
      console.error(e);
      document.body.appendChild(h('div', { class: 'fatal' }, 'Could not open the app storage: ' + e.message));
      throw e;
    }
    I18n.translateStatic();
    I18n.onLangChange(relang);
    setupStatic();
    setupDnD();
    setupCardDrag();
    setupPaste();
    setupTierDrag();
    setupBoardDrag();
    setupContextMenus();
    setupZoom();
    Store.on(reason => { scheduleRender(reason); if (reason !== 'active') updateTagDatalist(); });
    Sync.onStatus(renderSyncState);
    render();
    mark('render');
    setupCloseGuard();
    Updates.start();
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
      else if (Sync.Tg.available && Sync.providers.every(p => p.status === 'off') && !(await DB.get('kv', 'storage:chosen'))) openStorageSetup(true);
    }).catch(e => console.error(e));
    window.__ready = true;
    mark('ready');
  }

  const Updates = (() => {
    const SKIP = 'etl-update-skip';
    const ERRORS = {
      nowrite: 'The app folder is read-only: download the new version yourself',
      hash: 'The file failed the check: download the new version yourself',
    };

    let info = null, phase = '', err = '', hidden = false, checkedAt = 0, restarting = false;
    const listeners = new Set();

    const supported = () => !!Sync.Native.platform && !Sync.Tg.available;
    const opts = () => { const st = Store.get().settings, notify = st.updNotify !== false; return { notify, auto: notify && st.updAuto === true }; };
    const call = (cmd, a) => Sync.Native.call(cmd, a).catch(() => null);
    const saveFirst = () => saveBeforeExit(6000).catch(() => {  });

    const newer = (a, b) => Number(a) > Number(b);
    const skipped = v => { try { return localStorage.getItem(SKIP) === v; } catch (e) { return false; } };

    const autoInstall = () => { if (info && !phase && !err && info.exe && opts().auto) install(false); };
    async function check(manual) {
      checkedAt = Date.now();
      const r = await call('updateCheck');
      if (r && newer(r.version, APP_VERSION) && !phase) {
        if (!info || info.version !== r.version) { err = ''; hidden = skipped(r.version); }
        if (manual) hidden = false;
        info = r;
        paint();
        autoInstall();
      }
      return r;
    }

    async function install(restart) {
      if (!info || phase) return;
      phase = 'busy'; err = ''; paint();
      let r = await call('updateDownload', { version: info.version });
      if (r && r.ok) r = await call('updateInstall');
      if (r && r.ok) {
        phase = 'ready'; hidden = false; paint();
        if (restart) restartNow();
        return;
      }
      phase = '';
      err = ERRORS[r && r.error] || 'Could not update: download the new version yourself';
      paint();
    }

    async function restartNow() {
      if (restarting) return;
      restarting = true; paint();
      await saveFirst();
      if (await call('restart')) return;
      restarting = false; paint();
      UI.toast('Could not restart: close the app and open it again', { type: 'error' });
    }

    function hide() {
      if (phase !== 'ready') try { localStorage.setItem(SKIP, info.version); } catch (e) {  }
      hidden = true;
      paint();
    }

    function state() {
      if (phase === 'ready') return { cls: 'upd-ready', icon: G.check, title: I18n.tr('Update installed'), text: I18n.tr('Restart the app to switch to the new version'),
        btns: () => [h('button', { class: 'btn small primary', disabled: restarting, onClick: () => restartNow() }, 'Restart')] };
      if (!info) return null;
      return { cls: 'upd-new', icon: G.download, title: I18n.tr('New version') + ' ' + info.version, text: err ? I18n.tr(err) : '',
        btns: () => [info.exe ? h('button', { class: 'btn small primary', disabled: phase === 'busy', onClick: () => install(true) }, phase === 'busy' ? 'Updating…' : 'Update') : null,
          h('button', { class: 'btn small', onClick: () => Sync.openExternal(info.url) }, 'Download')] };
    }
    function paint() {
      const el = $('#update-banner'), st = state();
      const show = !!st && !hidden && (opts().notify || phase === 'ready');
      if (el) {
        el.innerHTML = '';
        el.className = show ? st.cls : 'hidden';
        if (show) U.append(el, [
          h('div', { class: 'upd-head' }, ic(st.icon, 'upd-ic'),
            h('span', { class: 'upd-title', textContent: st.title }),
            h('button', { class: 'icon-btn upd-close', title: 'Hide', 'aria-label': 'Hide', onClick: hide }, ic(G.close))),
          st.text ? h('div', { class: 'upd-err', textContent: st.text }) : null,
          h('div', { class: 'upd-btns' }, st.btns())]);
      }
      listeners.forEach(fn => fn(st));
    }

    function start() {
      if (!supported()) return;
      const tick = () => { if (opts().notify) check(false); };
      setInterval(tick, 6 * 3600 * 1000);
      setTimeout(tick, 5000);
    }

    function changed() {
      paint();
      if (info) autoInstall();
      else if (opts().notify && Date.now() - checkedAt > 10 * 60 * 1000) check(false);
    }

    let checking = null;
    async function checkNow() {
      if (checking) return;
      checking = check(true);
      const r = await checking.finally(() => { checking = null; });
      if (!r) UI.toast('Could not check for updates');
      else if (!newer(r.version, APP_VERSION)) UI.toast('You have the latest version');
    }

    function settingsBox(row) {
      const box = h('div', { class: 'set-slot' });
      const draw = st => {
        box.innerHTML = '';
        box.appendChild(st ? row(st.icon, st.title, st.text || null, st.btns())
          : row(G.info, I18n.tr('Version') + ' ' + APP_VERSION, null, h('button', { class: 'btn', onClick: () => checkNow() }, ic(G.sync), ' Check for updates')));
        if (st) box.firstChild.classList.add('upd-row', st.cls);
      };
      draw(state());
      listeners.add(draw);
      return { box, off: () => listeners.delete(draw) };
    }
    return { start, supported, paint, changed, settingsBox, restartNow };
  })();

  async function saveBeforeExit(syncMs) {
    await Promise.race([Promise.resolve(Store.flush()), sleep(2000)]);
    const settle = () => (syncMs ? Promise.race([Sync.settled(), sleep(syncMs)]) : Sync.settled());
    await settle();
    if (Sync.pendingWork()) { Sync.flushNow(); if (syncMs) await settle(); }
    return !Sync.pendingWork();
  }

  let closing = false;

  function beforeClose() {
    if (closing) return 'wait';
    if (!Store.unsaved() && !Sync.pendingWork()) return 'close';
    closing = true;
    (async () => {
      let ok = true;
      try {
        if (!(await saveBeforeExit())) {

          const idle = new Promise(res => { const off = Sync.onStatus(() => { if (!Sync.pendingWork()) { off(); res(true); } }); });
          ok = await Promise.race([
            UI.confirm('Sync isn’t finished yet: your latest changes may not reach your other devices. Close anyway?', { ok: 'Close', cancel: 'Wait', title: 'Sync' }),
            idle]);
        }
      } catch (e) { console.error(e); }
      closing = false;
      if (ok) Sync.Native.call('closeNow').catch(() => {});
    })();
    return 'wait';
  }

  function setupCloseGuard() {
    const tw = window.Telegram && window.Telegram.WebApp;
    if (Sync.Tg.available && tw && tw.enableClosingConfirmation) {
      let on = false;
      const sync = () => {
        const need = Store.unsaved() || Sync.pendingWork();
        if (need === on) return;
        on = need;
        try { if (on) tw.enableClosingConfirmation(); else tw.disableClosingConfirmation(); } catch (e) {  }
      };

      Sync.onStatus(sync); Store.on(() => queueMicrotask(sync)); Store.onSaved(sync);
    } else if (!Sync.Native.available) {
      window.addEventListener('beforeunload', e => { if (Store.unsaved() || Sync.pendingWork()) { Store.flush(); e.preventDefault(); e.returnValue = ''; } });
    }
  }

  return { askNickname, applyZoom, getZoom, init, openItem, beforeClose, setFilter, addFromText, addImages, render, exportPng, openStorage, openStorageSetup, openGoogleKeySetup, openSettings, openPrivacy, openWipe };
})();

App.init();

