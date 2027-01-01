'use strict';

const App = (() => {
  const { h, ic, G, mapLimit, isRtl } = U;
  const { seg: segControl, toggle: toggleSwitch, range } = UI;
  const $ = s => document.querySelector(s);

  const APP_VERSION = '2.92';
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

  const wash = rgb => ({ rgb, css: `linear-gradient(180deg, rgba(${rgb},.30), rgba(${rgb},.10) 420px, transparent 760px)` });
  const GRID = 'linear-gradient(rgba(127,127,127,.09) 1px, transparent 1px), linear-gradient(90deg, rgba(127,127,127,.09) 1px, transparent 1px)';
  const BG_PRESETS = {
    none: { name: 'No', css: 'none' },
    aurora: { name: 'Dusk', ...wash('72,92,140') },
    ocean: { name: 'Ocean', ...wash('38,104,150') },
    forest: { name: 'Forest', ...wash('46,118,84') },
    sunset: { name: 'Sunset', ...wash('176,92,58') },
    ember: { name: 'Embers', ...wash('150,60,40') },
    candy: { name: 'Berries', ...wash('150,60,96') },
    grid: { name: 'Grid', css: GRID, size: '32px 32px' },
    dots: { name: 'Grid', css: GRID, size: '32px 32px', hidden: true },
    custom: { name: 'Custom', css: 'none' },
  };

  const CUSTOM_BG = { kind: 'linear', c1: '#3f5a86', c2: '#2c6e63', angle: 180, strength: 0.5, pattern: 'none' };
  function customOf(cu) {
    const c = Object.assign({}, CUSTOM_BG, cu), hex = k => (U.HEX.test(c[k]) ? c[k] : CUSTOM_BG[k]);

    return { kind: c.kind === 'radial' ? 'radial' : 'linear', c1: hex('c1'), c2: hex('c2'), angle: Math.round(+c.angle || 0),
      strength: U.clamp(+c.strength || CUSTOM_BG.strength, 0.1, 1), grid: c.pattern === 'grid' || c.pattern === 'dots' };
  }
  function customBg(cu) {
    const { kind, c1, c2, angle, strength: k, grid } = customOf(cu);
    const main = kind === 'radial' ? `radial-gradient(130% 100% at 50% 0%, ${U.rgba(c1, k)}, ${U.rgba(c2, k * 0.5)} 70%, transparent)`
      : `linear-gradient(${angle}deg, ${U.rgba(c1, k)}, ${U.rgba(c2, k)})`;
    if (!grid) return { css: main, size: 'auto' };
    return { css: 'linear-gradient(rgba(127,127,127,.13) 1px, transparent 1px), linear-gradient(90deg, rgba(127,127,127,.13) 1px, transparent 1px), ' + main, size: '32px 32px, 32px 32px, auto' };
  }
  const bgLayer = bg => (bg.preset === 'custom' ? customBg(bg.custom) : (BG_PRESETS[bg.preset] || BG_PRESETS.none));

  let holdRender = 0, skipFlip = false, calm = 0;
  function holdBoard() {
    holdRender++;
    return () => { holdRender = Math.max(0, holdRender - 1); if (!holdRender && pendingReasons.size) scheduleRender(); };
  }

  function calmBoard() {
    calm++;
    return () => { calm = Math.max(0, calm - 1); };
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

    const light = Sync.Tg.available ? Sync.Tg.webApp.colorScheme === 'light' : !!mqDark && !mqDark.matches;
    const resolved = t === 'system' ? (light ? 'light' : 'dark') : t;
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

  let guest = null;
  function applyFonts() {
    const sc = fontScope(), src = sc === 'board' ? guest || Store.board() : sc === 'all' ? Store.get().settings : {};
    return Promise.all([Fonts.apply('text', fontName(src.font)), Fonts.apply('head', fontName(src.fontHead))]);
  }

  const fontTurn = U.inTurn();
  const withFonts = (b, fn, needed) => fontTurn(async () => {
    if (!needed()) return null;
    guest = b;
    try { await applyFonts(); return await fn(); } finally { guest = null; applyFonts(); }
  });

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

  function applyLook(el, b) {
    el.classList.add('look');
    const css = (k, v) => { if (el.style.getPropertyValue(k) !== v) el.style.setProperty(k, v); };
    css('--accent', b.accent || '#6EDC9C');
    [['--card', 'cardSize', 'px'], ['--label-w', 'labelWidth', 'px'], ['--strip-w', 'stripWidth', 'px'], ['--gap-c', 'cardGap', 'px'], ['--gap-t', 'tierGap', 'px'], ['--board-w', 'boardWidth', '%']]
      .forEach(([v, k, unit]) => css(v, Store.lookNum(b, k) + unit));
    el.dataset.captions = b.captions || 'always';
    el.dataset.labels = b.labelStyle || 'solid';
    el.dataset.names = b.tierNames === false ? 'off' : 'on';
    el.dataset.shape = b.cardShape || 'square';

    if (U.HEX.test(b.gradColor || '')) css('--grad', b.gradColor); else el.style.removeProperty('--grad');
  }

  let numbered = false;
  function numberCards() {
    const on = Store.board().numbers === true;
    if (!on && !numbered) return;
    numbered = on;
    const put = (c, v) => { if (v) { if (c.dataset.n !== v) c.dataset.n = v; } else if (c.dataset.n) delete c.dataset.n; };
    let n = 0;
    document.querySelectorAll('#tiers .dropzone > .card').forEach(c => put(c, on ? String(++n) : ''));
    document.querySelectorAll('#pool-items > .card[data-n]').forEach(c => put(c, ''));
    const ghost = document.querySelector('.card-ghost'), from = ghost && document.querySelector('#main .card.dragging');
    if (from) put(ghost, from.dataset.n || '');
  }

  function render(reasons = new Set(['init'])) {
    const s = Store.get();
    const b = Store.board();
    if (reasons.has('images')) { sigs.sidebar = sigs.header = null; cardCache.clear(); }
    applyTheme();
    applyFonts();
    document.body.classList.toggle('sidebar-hidden', !s.settings.sidebar);
    const first = lastBoardId === null;
    const boardChanged = !first && lastBoardId !== b.id;
    if (lastBoardId !== b.id) { cardCache.clear(); tierCache.clear(); }
    lastBoardId = b.id;
    const before = (!first && !boardChanged && !skipFlip && !calm && view === 'board' && motion() === 'full' && !reasons.has('init')) ? snapshot() : null;
    skipFlip = false;
    applyLook($('#main'), b);
    renderSidebar(s);
    renderBg(b);
    renderHeader(b);
    renderTiers(b);
    renderPool(b);
    const moved = renderBlind(b);
    numberCards();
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
    if (before && !moved) playFlip(before, reasons);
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
    if (v !== 'board') setShow(false);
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

    const more = el => { el.classList.add('ab-more'); return el; };

    if (battle && st.seg) {
      const i = st.info || { saved: 0, pos: 0, total: 0 };
      const sig = JSON.stringify(['seg', b.id, i]);
      if (sigs.ab === sig) { updateViewSeg(); return; }
      sigs.ab = sig;
      bar.innerHTML = '';
      const n = v => h('b', { class: 'ab-num', textContent: String(v) });
      U.append(bar, [updateViewSeg(),
        stat('Track', n(Math.min(i.pos + 1, i.total)), h('span', null, ' / ' + i.total)),
        more(stat('Tracks saved', n(i.saved))),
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
        d ? more(stat('Wins', n(d.wins))) : null,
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
    const all = Store.boardOrder(s), find = $('#board-find');

    const many = all.length > 8 || !!find.value;
    find.classList.toggle('hidden', !many);
    const q = U.norm(find.value);
    const order = q ? all.filter(b => U.norm(b.title).includes(q)) : all;
    const sig = JSON.stringify([s.activeId, q, order.map(b => [b.id, b.title, b.icon, b.iconImage, Object.keys(b.items).length, b.pinned])]);
    if (sigs.sidebar === sig || boardDrag) return;
    sigs.sidebar = sig;
    const list = $('#board-list');
    list.innerHTML = '';
    list.classList.toggle('found', !!q);
    if (!order.length) list.appendChild(h('div', { class: 'muted small bl-none' }, 'Nothing found'));
    order.forEach(b => {
      const cnt = Object.keys(b.items).length;
      list.appendChild(h('button', {
        class: 'board-link' + (b.id === s.activeId ? ' active' : '') + (b.pinned ? ' pinned' : ''), ownTitle: b.title, dataset: { board: b.id },
        onClick: () => { if (Date.now() - boardClickGuard < 400) return; leaveGameThen(() => { if (searchAll) setSearchAll(false); Store.setActive(b.id); document.body.classList.remove('sidebar-open'); }); },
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

  const coverStyle = (url, b) => {
    const d = Store.picNum(b, 'coverDim');
    return { backgroundImage: (d ? `linear-gradient(rgba(0,0,0,${d}), rgba(0,0,0,${d})), ` : '') + `url("${url}")`, backgroundPosition: `${Store.picNum(b, 'coverPosX')}% ${Store.picNum(b, 'coverPos')}%` };
  };

  const bgStyle = (url, bg) => ({ backgroundImage: `url("${url}")`, backgroundPosition: `${Store.picNum(bg, 'posX')}% ${Store.picNum(bg, 'posY')}%` });

  const bgKey = () => Store.BG_KEYS[document.documentElement.dataset.theme] || 'color';

  const baseColor = bg => { const key = bgKey(), col = bg[key + 'Off'] ? '' : bg[key]; return U.HEX.test(col || '') ? col : ''; };
  const renderBg = b => paintBg({ root: $('#board-bg'), img: $('#bg-img'), shade: $('#bg-shade') }, b.bg, Img.urlSync(b.bg.image));

  function paintBg({ root, img: imgEl, shade }, bg, url) {
    root.style.backgroundColor = baseColor(bg);
    if (url) {

      const place = bgStyle(url, bg), blur = Store.picNum(bg, 'blur'), sc = Store.picNum(bg, 'zoom') * (blur ? 1.06 : 1);
      Object.assign(imgEl.style, place, { backgroundSize: 'cover', filter: blur ? `blur(${blur}px)` : '', transform: sc !== 1 ? `scale(${sc})` : '', transformOrigin: place.backgroundPosition });
      shade.style.opacity = String(Store.picNum(bg, 'dim'));
    } else {
      const p = bgLayer(bg);
      imgEl.style.backgroundImage = p.css;
      imgEl.style.backgroundSize = p.size || '';
      imgEl.style.backgroundPosition = '';
      imgEl.style.filter = ''; imgEl.style.transform = '';
      shade.style.opacity = '0';
    }
  }

  function bgParts(b) {
    const bg = b.bg, p = BG_PRESETS[bg.preset] || BG_PRESETS.none, url = Img.urlSync(bg.image), num = k => Store.picNum(bg, k);
    const custom = !url && bg.preset === 'custom' ? customOf(bg.custom) : null;
    return { color: baseColor(bg), url, posX: num('posX'), posY: num('posY'), zoom: num('zoom'), blur: num('blur'), dim: num('dim'),
      wash: url ? null : p.rgb || null, grid: !url && (p.css === GRID || !!(custom && custom.grid)), custom };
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
    const sig = JSON.stringify([b.id, b.title, b.subtitle, b.icon, b.iconImage, b.cover, !!coverUrl, b.coverPos, b.coverPosX, b.coverDim, b.coverHeight, b.description, count, b.tiers.length, rated, Store.isBlind(b)]);
    if (sigs.header === sig) return;

    const ae = document.activeElement;
    if (sigs.headerBoard === b.id && ae && ae.isContentEditable && el.contains(ae)) return;
    sigs.header = sig;
    sigs.headerBoard = b.id;
    el.innerHTML = '';

    const blind = Store.isBlind(b);
    const actions = cls => [
      h('button', { class: cls + (blind ? ' on' : ''), 'aria-pressed': String(blind), 'aria-label': 'Blind mode', onClick: toggleBlind,
        onPointerenter: e => { if (e.pointerType === 'mouse' && Date.now() - toggledAt > 500) UI.showTip(e.currentTarget, blindTip(blind)); }, onPointerleave: () => UI.hideTip() }, ic(blind ? G.eyeOff : G.eye)),
      h('button', { class: cls, title: 'Board icon', onClick: e => iconPicker(e.currentTarget, b) }, boardIconEl(b, 'bt-icon')),
      h('button', { class: cls, title: 'Design: cover, background, colors…', onClick: () => openDesign() }, ic(G.color)),
      h('button', { class: cls, title: 'What cards show', onClick: e => boardLook(e.currentTarget, b) }, ic(G.more))];
    $('#board-tools').replaceChildren(...actions('btn icon'),
      h('button', { class: 'btn icon', title: 'Board only: no panels or buttons (F)', onClick: () => setShow(true) }, ic(G.full)));
    if (coverUrl) {
      el.appendChild(h('div', { class: 'cover-card h-' + (b.coverHeight || 'm'), style: coverStyle(coverUrl, b) },
        h('button', { class: 'btn small glass cover-edit', onClick: () => openDesign('pics') }, ic(G.edit), ' Cover')));
    }
    el.appendChild(h('div', { class: 'hero' },
      h('div', { class: 'hero-text' },
        h('div', { class: 'eyebrow' },
          h('button', { class: 'menu-toggle icon-btn sm', title: 'Boards', onClick: () => document.body.classList.toggle('sidebar-open') }, ic(G.menu)),
          h('span', { class: 'hero-stats' }, `${count} ${U.plural(count, 'card', 'cards', 'cards')} · ${b.tiers.length} ${U.plural(b.tiers.length, 'tier', 'tiers', 'tiers')}`, rated ? h('span', { class: 'hs-rated' }, ` · ${rated} rated`) : null),
          h('div', { class: 'hero-actions' }, actions('icon-btn'))),
        editable(b.title, { cls: 'board-title', placeholder: 'Tier list title', tag: 'h1', onCommit: v => Store.updateBoard({ title: v.trim() || I18n.t('Untitled') }) }),
        editable(b.subtitle, { cls: 'board-subtitle', placeholder: 'Add a subtitle', onCommit: v => Store.updateBoard({ subtitle: v.trim() }) }),
        b.description ? h('p', { class: 'board-desc', own: b.description }) : null)));
  }

  let toggledAt = 0;
  function toggleBlind() {
    const b = Store.board(), on = !Store.isBlind(b);
    toggledAt = Date.now();
    UI.hideTip();
    Store.setBlind(b.id, on);
    if (on && showOnly) UI.toast('Blind mode is on', { timeout: 1800 });
  }

  const blindTip = on => h('div', { class: 'tip-inner' },
    h('div', { class: 'tip-text' }, 'Blind mode: what is already in the tiers is hidden, so past ratings do not affect new ones.'),
    h('div', { class: 'tip-hint' }, on ? 'Show what is in the tiers (H)' : [h('span', null, 'Turn on blind mode'), ' (H)']));
  const isLow = () => Store.get().settings.blindLow === true, setLow = on => Store.setSetting('blindLow', on);
  let blindSeen = '';

  function renderBlind(b) {
    const tiers = $('#tiers'), on = Store.isBlind(b), low = on && isLow(), was = blindSeen, switched = was === b.id + !on, same = was === b.id + on;
    const apply = () => { tiers.classList.toggle('blind', on); tiers.classList.toggle('low', low); markRows(); };
    const moved = (switched || (same && tiers.classList.contains('low') !== low)) && view === 'board' && motion() !== 'off' && !document.hidden;
    blindSeen = b.id + on;
    if (!switched && !same) stopMorph();
    if (moved) morphTiers(apply, switched ? (on ? 1 : -1) : 0); else apply();
    $('#rate-one').classList.toggle('hidden', !on || !b.pool.some(id => b.items[id]));
    if (switched && battleCtl && battleCtl.boardId === b.id) battleCtl.blind();
    return moved;
  }

  let morph = null;
  function stopMorph() {
    if (morph) morph.forEach(x => x.cancel());
    morph = null;
    $('#tiers').classList.remove('morphing', 'leaving');
    document.querySelectorAll('#tiers > .folded').forEach(x => x.classList.remove('folded'));
  }

  function morphTiers(apply, fade) {
    const tiers = $('#tiers'), duration = motion() === 'full' ? 420 : 90, easing = 'cubic-bezier(.4,0,.2,1)';
    const all = q => [...tiers.querySelectorAll(q)];

    const near = () => all('.tier-items > .card, .tier-more').filter(el => { const r = el.getBoundingClientRect(); return r.height && r.bottom > -innerHeight && r.top < innerHeight * 2; }).slice(0, 400);
    const counts = () => all('.tl-count').filter(el => el.offsetHeight).map(el => [el, el.offsetHeight + 'px']);
    const parts = [[tiers, ['rowGap']], ...all(':scope > .add-tier').map(el => [el, ['height']]),
      ...all(':scope > .tier').map(el => [el, ['height', 'paddingTop', 'paddingBottom', 'opacity']]), ...all('.tier-label').map(el => [el, ['fontSize']])];
    const read = () => parts.map(([el, props]) => { const st = getComputedStyle(el); return Object.fromEntries(props.map(p => [p, st[p]])); });

    tiers.classList.add('morphing');
    const from = read(), half = new Map(morph ? near().map(el => [el, getComputedStyle(el).opacity]) : []);
    const folded = fade > 0 ? all(':scope > .tier.collapsed') : [];
    let cards = fade > 0 ? near() : [], nums = fade > 0 ? counts() : [];
    if (morph) morph.forEach(x => x.cancel());
    tiers.classList.remove('leaving');
    all(':scope > .folded').forEach(x => x.classList.remove('folded'));
    apply();
    const to = read();
    if (fade < 0) { cards = near(); nums = counts(); }
    tiers.classList.toggle('leaving', fade > 0);
    folded.forEach(x => x.classList.add('folded'));

    const run = [], play = (el, frames, opts) => run.push(el.animate(frames, Object.assign({ duration, easing }, opts)));
    parts.forEach(([el], i) => {
      const free = el.classList.contains('tier') ? { minHeight: '0px' } : {};
      if (JSON.stringify(from[i]) !== JSON.stringify(to[i])) play(el, [Object.assign({}, from[i], free), Object.assign({}, to[i], free)]);
    });
    cards.forEach(el => {
      if (fade > 0) play(el, [...(half.has(el) ? [{ opacity: half.get(el), offset: 0 }] : []), { opacity: 0, offset: 1 }], { duration: duration * 0.6, easing: 'ease', fill: 'forwards' });
      else play(el, [{ opacity: half.has(el) ? half.get(el) : 0, offset: 0 }], { duration: duration * 0.75, delay: duration * 0.2, easing: 'ease', fill: 'backwards' });
    });

    nums.forEach(([el, height]) => {
      const open = { height, marginTop: '0px', opacity: getComputedStyle(el).opacity }, shut = { height: '0px', marginTop: '-2px', opacity: 0 };
      play(el, fade > 0 ? [open, shut] : [shut, open], fade > 0 ? { fill: 'forwards' } : {});
    });
    morph = run;

    const done = () => { if (morph === run) stopMorph(); };
    Promise.all(run.map(x => x.finished)).then(done, done);
  }

  const peek = (b, fn) => async () => {
    if (!Store.isBlind(b) || await UI.confirm('Blind mode is on, and this shows what is in the tiers. Open it anyway?', { ok: 'Open', title: 'Blind mode' })) fn();
  };

  const touchOnly = () => matchMedia('(hover: none)').matches;

  const LABEL_STYLES = [['soft', 'Soft'], ['solid', 'Solid color'], ['line', 'Color stripe'], ['gradient', 'Gradient'], ['outline', 'Outline'], ['neon', 'Neon'], ['pill', 'Pills'], ['tag', 'Tag']];

  const CARD_SHAPES = [['square', 'Square'], ['rounded', 'Rounded'], ['circle', 'Circle'], ['portrait', 'Poster'], ['wide', 'Wide']];

  const IMAGE_SHAPES = [['', 'Like the cards'], ...CARD_SHAPES];

  function tilePick(cls, optCls, attr, opts, value, onPick, face) {
    const box = h('div', { class: cls }, opts.map(([v, label]) => h('button', { type: 'button', class: optCls + (value === v ? ' on' : ''), dataset: { [attr]: v }, title: label, onClick: () => {
      box.querySelectorAll('.' + optCls).forEach(x => x.classList.toggle('on', x.dataset[attr] === v));
      onPick(v);
    } }, face(), h('span', { class: 'ls-name' }, label))));
    return box;
  }

  function lookControls(look, set) {
    const title = text => h('div', { class: 'field-label' }, text);
    const num = (k, label, step, unit = ' px') => {
      const [def, lo, hi] = Store.LOOK_NUMS[k];
      return range(label, lo, hi, step, Store.lookNum(look(), k), v => set({ [k]: v }, 'look-' + k), v => v + unit, def);
    };

    const width = h('div');
    const labels = tilePick('ls-pick', 'ls-opt', 'labels', LABEL_STYLES, look().labelStyle || 'solid', v => { set({ labelStyle: v }); grad.classList.toggle('hidden', v !== 'gradient'); },
      () => h('span', { class: 'tier-label', style: { '--tc': '#ff7f7f', '--tfg': '#111111' } }, 'S'));
    const drawNames = () => {
      const off = look().tierNames === false;
      width.replaceChildren(off ? num('stripWidth', 'Tier width', 2) : num('labelWidth', 'Tier label width', 4));
      labels.classList.toggle('no-names', off);
    };

    const gradDot = Color.dot(look().gradColor || '#1a1a2e', c => set({ gradColor: c }, 'look-grad'));
    const grad = h('label', { class: 'range grad-row' + (look().labelStyle === 'gradient' ? '' : ' hidden') }, h('span', null, 'Second gradient color'),
      h('div', { class: 'row gap' }, gradDot, h('button', { type: 'button', class: 'btn small ghost', title: 'The same tier color, only darker', onClick: e => { e.preventDefault(); set({ gradColor: null }); gradDot.set('#1a1a2e'); } }, 'Restore defaults')));
    drawNames();
    return {
      shape: [title('Card shape'),
        tilePick('shape-pick', 'shape-opt', 'shape', CARD_SHAPES, look().cardShape || 'square', v => set({ cardShape: v }), () => h('span', { class: 'so-pic' }, h('i'))),
        num('cardSize', 'Card size', 4), num('cardGap', 'Space between cards', 1)],
      labels: [title('Tier labels'), labels, grad],
      names: [title('Tier names'), segControl([[true, 'Show'], [false, 'Color only']], look().tierNames !== false, v => { set({ tierNames: v }); drawNames(); }), width],
      board: [num('tierGap', 'Space between tiers', 1), num('boardWidth', 'Board width', 5, '%')],
      captions: [title('Card captions'), segControl([['always', 'Always'], ['hover', 'On hover'], ['none', 'Hide']], look().captions || 'always', v => set({ captions: v }))],
      extra: [
        UI.select('Picture in the card window', IMAGE_SHAPES, look().imageShape || '', v => set({ imageShape: v || null })),
        h('div', { class: 'range' }, h('span', null, 'Place numbers'), toggleSwitch(look().numbers === true, v => set({ numbers: v })))],
    };
  }

  function dropImage(box, onFile, other) {
    const over = on => box.classList.toggle('over', on);
    box.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); over(true); });
    box.addEventListener('dragleave', () => over(false));
    box.addEventListener('drop', e => {
      e.preventDefault(); e.stopPropagation(); over(false);
      const f = [...e.dataTransfer.files].find(x => x.type.startsWith('image/'));
      if (f) onFile(f); else if (other) other(e.dataTransfer);
    });
  }

  const pickImage = async onFile => { const [f] = await U.pickFiles('image/*', false); if (f) onFile(f); };
  function picSlot(cls, url, pick, onFile) {
    const box = h('div', { class: 'img-slot ' + cls, tabindex: '0', onFocus: pick, onClick: () => { pick(); if (!url && touchOnly()) pickImage(onFile); } },
      url ? null : h('span', null, touchOnly() ? 'Tap to choose an image' : 'Click here and press Ctrl+V, or drop an image'));
    dropImage(box, onFile);
    return box;
  }
  const fileButton = (label, onFile) => h('button', { class: 'btn small', onClick: () => pickImage(onFile) }, label);
  const pct = v => v + '%', part = v => Math.round(v * 100) + '%';
  const PIC_ROWS = {
    cover: [['Vertical', 'coverPos', 1, pct], ['Horizontal', 'coverPosX', 1, pct], ['Dimming', 'coverDim', 0.05, part]],
    bg: [['Dimming', 'dim', 0.05, part], ['Blur', 'blur', 1, v => v + ' px'], ['Horizontal', 'posX', 1, pct], ['Vertical', 'posY', 1, pct], ['Zoom in', 'zoom', 0.05, part]],
  };

  const picRows = (kind, o, set, start = {}) => PIC_ROWS[kind].map(([label, k, step, fmt]) => {
    const [def, lo, hi] = Store.PIC_NUMS[k];
    return range(label, lo, hi, step, Store.picNum(o, k), v => set({ [k]: v }, 'pic-' + k), fmt, k in start ? start[k] : def);
  });

  function sampleCard(n, b) {
    const hue = n * 47 % 360, img = !offCard(b, 'image');
    return h('div', { class: 'card' + (img ? ' has-img' : ' text-only'), style: img ? { background: `linear-gradient(135deg, hsl(${hue} 42% 52%), hsl(${(hue + 50) % 360} 45% 30%))` } : { '--hue': hue } },
      h('div', { class: 'cap' }, offCard(b, 'date') ? null : h('span', { class: 'cap-date', textContent: String(2010 + n % 16) }), h('span', null, 'Title|name')),
      offCard(b, 'links') ? null : h('div', { class: 'badges' }, h('span', { class: 'bdg link' }, ic(G.link))),
      offCard(b, 'tags') ? null : h('div', { class: 'tag-dots' }, h('i', { style: { background: Store.TAG_COLORS[n % 8] } })));
  }
  const SAMPLES = [[1, 2, 3], [4, 5, 6, 7, 8], [9, 10, 11, 12], [13, 14], [15, 16, 17], [18, 19]];

  function lookPreview() {
    const img = h('div', { class: 'bp-img' }), shade = h('div', { class: 'bp-shade' }), root = h('div', { class: 'bp-bg' }, img, shade);
    const cover = h('div'), title = h('div', { class: 'board-title' }), sub = h('div', { class: 'board-subtitle' }), tiers = h('div', { class: 'bp-tiers' });
    const el = h('div', { class: 'bp', inert: true, 'aria-hidden': 'true' }, root, h('div', { class: 'bp-page' }, h('div', { class: 'board-header' }, cover, title, sub), tiers));
    let sig = '';
    function draw(b, pics, cards) {
      applyLook(el, b);
      paintBg({ root, img, shade }, b.bg, pics.bg);
      cover.className = pics.cover ? 'cover-card h-' + (b.coverHeight || 'm') : 'hidden';
      Object.assign(cover.style, pics.cover ? coverStyle(pics.cover, b) : { backgroundImage: '' });
      title.textContent = b.title || ''; sub.textContent = b.subtitle || '';
      const rows = b.tiers.slice(0, 8).map((t, i) => ({ t, list: cards(t, i) }));
      const next = JSON.stringify([b.hide, b.numbers === true, rows.map(({ t, list }) => [t.label, t.color, t.textColor, t.grad, list.map(x => (typeof x === 'number' ? x : x.id + cardSig(x, b)))])]);
      if (sig === next) return;
      sig = next;
      const inks = U.inkFor(b.tiers.map(t => t.color));
      let n = 0;
      tiers.replaceChildren(...rows.map(({ t, list }, i) => {
        const label = h('div', { class: 'tier-label' },
          h('div', { class: 'tl-text', own: t.label }), h('span', { class: 'tl-count', textContent: String((t.items && t.items.length) || list.length || '') }));
        sizeLabel(label, t.label);
        const row = h('div', { class: 'tier' }, label, h('div', { class: 'tier-items' }, list.map(x => {
          const c = typeof x === 'number' ? sampleCard(x, b) : cardEl(x, b);
          if (b.numbers === true) c.dataset.n = String(++n);
          return c;
        })));
        paintTier(row, label, t, inks[i]);
        return row;
      }));
    }
    return { el, draw };
  }
  const BOARD_FIELDS = [['note', 'Description'], ['tags', 'Tags'], ['image', 'Images'], ['date', 'Dates'], ['links', 'Links']];

  const hidden = (b, k) => !!(b && b.hide && b.hide[k] === true);
  const offCard = (b, k) => !!(b && b.hide && b.hide[k]);
  function boardLook(anchor, b) {

    const act = { icon: G.more, label: 'Board actions…', onClick: () => boardMenu(anchor, b) }, touch = touchOnly();
    UI.menu(anchor, [
      ...(touch ? [act, 'sep'] : []),
      ...(Store.isBlind(b) ? [{ el: h('div', { class: 'show-list' }, UI.check('Compact tiers in blind mode', isLow(), setLow)) }, 'sep'] : []),
      { el: boardFieldsBox(b) },
      'sep',
      { el: boardSyncBox(b) },
      ...(touch ? [] : ['sep', act]),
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
    const placed = () => b.tiers.flatMap(t => t.items).filter(id => b.items[id] && (!matchSet || matchSet.has(id)));
    const open = b.id === Store.board().id, n = Object.keys(b.items).length;
    UI.menu(anchor, [
      { icon: G.edit, label: 'Rename', onClick: async () => { const v = await UI.prompt('Board name', b.title, { title: 'Board' }); if (v != null && v.trim()) Store.patchBoard(b.id, { title: v.trim() }); } },
      { icon: b.pinned ? G.unpin : G.pin, label: b.pinned ? 'Unpin' : 'Pin to top', onClick: () => Store.setBoardPinned(b.id, !b.pinned) },
      { icon: G.copy, label: 'Duplicate board', onClick: () => { Store.duplicateBoard(b.id); UI.toast('Board duplicated'); } },
      { icon: G.merge, label: 'Merge with others…', onClick: () => openMerge([b.id]) },
      'sep',

      ...(open ? [
        { icon: Store.isBlind(b) ? G.eye : G.eyeOff, label: Store.isBlind(b) ? 'Turn off blind mode' : 'Turn on blind mode', onClick: toggleBlind },
        { icon: G.star, label: 'Rate one by one', disabled: !b.pool.some(id => b.items[id]), onClick: () => Tools.rate(matchSet && [...matchSet]) },
        { icon: G.restart, label: 'Re-rate everything', disabled: !placed().length, onClick: () => Tools.rate(null, placed()) },
        { icon: G.sort, label: 'Sort all tiers…', disabled: n < 2, onClick: () => sortMenu(anchor, null, align) },
        { icon: G.merge, label: 'Find duplicate cards…', disabled: n < 2, onClick: () => Tools.twins() },
        { icon: G.link, label: 'Fill in cards from their links', disabled: !n, onClick: () => fillFromLinks() },
        { icon: G.shuffle, label: 'Random card…', disabled: !n, onClick: () => Tools.random(matchSet && [...matchSet]) },
      ] : []),
      { icon: G.chart, label: 'Board statistics…', onClick: peek(b, () => Tools.stats(b)) },
      'sep',
      { icon: G.pic, label: 'Board picture (PNG)…', onClick: peek(b, () => Png.open(b, { bg: bgParts, fonts: withFonts })) },
      { icon: G.list, label: 'Copy board as a list', disabled: !n, onClick: () => Tools.copyText(b) },
      { icon: G.download, label: 'Export board (.json)', onClick: () => Sync.exportFile([b.id]) },
      'sep',
      { icon: G.del, label: 'Delete board', danger: true, onClick: async () => {
        if (await UI.confirm(`Delete the board “${b.title}” with all its cards? You can undo it with Ctrl+Z.`, { ok: 'Delete', danger: true })) {
          Store.deleteBoard(b.id);
          UI.toast('Board deleted', { action: UI.undo() });
        }
      } },
    ], { align });
  }

  const SORTS = [['By title: A to Z', 'title', false], ['By title: Z to A', 'title', true], 'sep',
    ['By year: oldest first', 'date', false], ['By year: newest first', 'date', true], 'sep',
    ['By battle rating', 'rating', false], ['Recently added first', 'added', true], ['Added long ago first', 'added', false], 'sep',
    ['Reverse the order', 'reverse', false], ['Shuffle', 'shuffle', false]];
  function sortMenu(anchor, zone, align) {
    UI.menu(anchor, SORTS.map(x => (x === 'sep' ? x : { icon: x[1] === 'shuffle' ? G.shuffle : G.sort, label: x[0], onClick: () => {
      Store.sortItems(zone, x[1], x[2]);
      UI.toast('Card order changed', { action: UI.undo() });
    } })), { align });
  }

  function ensureTierRow(t) {
    let c = tierCache.get(t.id);
    if (c) return c;
    const tid = t.id;
    c = { label: null, labelText: null, paint: null };
    c.count = h('span', { class: 'tl-count' });

    c.labelBox = h('div', { class: 'tier-label', onClick: () => {
      const x = Store.board().tierNames === false && Date.now() - tierDragAt > 300 && Store.board().tiers.find(q => q.id === tid);
      if (x) tierMenu(c.labelBox, x, { beside: true });
    } }, c.count);
    c.zone = h('div', { class: 'tier-items dropzone', dataset: { zone: tid } });
    const menuBtn = h('button', { class: 'icon-btn sm', title: 'Tier settings', onClick: e => { const x = Store.board().tiers.find(q => q.id === tid); if (x) tierMenu(e.currentTarget, x); } }, ic(G.more));

    const grip = h('span', { class: 'tier-grip', tabindex: '0', role: 'button', title: 'Drag to reorder tiers', 'aria-label': 'Drag to reorder tiers',
      onKeydown: e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); Store.moveTier(tid, e.key === 'ArrowUp' ? -1 : 1); requestAnimationFrame(() => { const g = tierCache.get(tid); if (g) g.el.querySelector('.tier-grip').focus(); }); } } });

    c.more = h('button', { class: 'tier-more', title: 'Expand tier', onClick: () => Store.collapseTier(tid, false) });
    c.el = h('div', { class: 'tier', dataset: { tier: tid } }, c.labelBox, c.zone, c.more, h('div', { class: 'tier-tools', title: 'Drag to reorder tiers' }, grip, menuBtn));
    tierCache.set(tid, c);
    return c;
  }

  function paintTier(row, box, t, ink) {
    const own = t.textColor || '', grad = U.HEX.test(t.grad || '') ? t.grad : '';
    for (const [k, v] of [['--tc', t.color], ['--tfg', own || ink], ['--tt', own], ['--tg', grad]]) row.style.setProperty(k, v);
    box.classList.toggle('own-ink', !!own);
    box.classList.toggle('has-grad', !!grad);
  }
  function updateTierRow(c, t, ink) {
    const names = Store.board().tierNames !== false, paint = [t.color, t.textColor, t.grad, ink].join();
    if (c.names !== names) { c.names = names; U.setTip(c.labelBox, names ? 'Drag to reorder tiers' : 'Click to choose a color, drag to reorder tiers'); }
    if (c.paint !== paint) { c.paint = paint; paintTier(c.el, c.labelBox, t, ink); }
    if (c.labelText !== t.label && !(c.label && c.label === document.activeElement)) {
      const tid = t.id;
      const nl = editable(t.label, { cls: 'tl-text', placeholder: '?', onCommit: v => Store.updateTier(tid, { label: v.trim() || '?' }) });
      if (c.label) c.label.replaceWith(nl); else c.labelBox.insertBefore(nl, c.count);
      c.label = nl;
      c.labelText = t.label;
      sizeLabel(c.labelBox, t.label);
    }
    c.count.textContent = t.items.length ? String(t.items.length) : '';
    if (Store.isCollapsed(t.id)) c.more.textContent = t.items.length + ' ' + U.plural(t.items.length, 'card', 'cards', 'cards');
  }

  const WIDE = /[MW\u0428\u0429\u0416\u042e\u0424\u042b\u041cmw\u0448\u0449\u0436\u044e\u0444\u044b\u043c@%]/, THIN = /[iljtfrIJ.,:;'’!|()[\]/-]/, CJK = /[\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF]/g;
  const charEms = ch => { const up = ch !== ch.toLowerCase(); return ch === '口' ? 1 : WIDE.test(ch) ? (up ? 1.04 : 0.92) : THIN.test(ch) ? 0.4 : up ? 0.78 : 0.63; };
  function sizeLabel(box, label) {
    const words = String(label || '').replace(CJK, ' 口 ').split(/\s+/), ln = Math.max(0, ...words.map(w => w.length));
    box.dataset.len = ln <= 2 ? 'short' : ln <= 5 ? 'mid' : ln <= 8 ? 'long' : 'xlong';
    box.style.setProperty('--tw', Math.max(0.6, ...words.map(w => [...w].reduce((a, ch) => a + charEms(ch), 0))).toFixed(2));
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

  function tierMenu(anchor, t, place) {
    const tid = t.id, live = () => Store.board().tiers.find(x => x.id === tid) || t, names = Store.board().tierNames !== false;
    const open = !Store.isBlind(Store.board());
    const setColor = c => Store.updateTier(tid, { color: c }, 'tiercolor:' + tid);
    const setInk = c => Store.updateTier(tid, { textColor: c || undefined }, 'tierink:' + tid);
    const setGrad = c => Store.updateTier(tid, { grad: c || undefined }, 'tiergrad:' + tid);
    const base = () => (U.HEX.test(live().color) ? live().color : '#888888');
    const PAL = Store.TIER_PALETTES, pal = PAL.classic.colors.concat(PAL.neon.colors.slice(0, 5), PAL.mono.colors.slice(0, 5));
    const INKS = ['#ffffff', '#111111'], GRADS = ['#7b5cff', '#2ec5ff', '#ff5ca8', '#ffb347', '#3ddc97', '#111111'];

    const row = (kind, get, set, buttons, own, shown) => {
      const custom = h('button', { type: 'button', class: 'sw custom', title: 'Custom color', onClick: () => Color.pick(custom, {
        was: get(), shown: get() || shown(), start: own(get()) ? null : Color.last(kind), kind, onInput: c => { set(c); mark(); }, onDone: (c, how) => { mark(); if (how === 'ok') UI.closeMenu(); } }) });
      const pickOne = c => { set(c); if (Color.isPicked(c)) Color.remember(c, kind); UI.closeMenu(); };
      const chips = buttons.map(([c, attrs, face]) => h('button', Object.assign({ type: 'button', class: 'sw', title: c.toUpperCase(), style: { background: c }, dataset: { c }, onClick: () => pickOne(c) }, attrs), face || null));

      const mark = () => {
        const c = String(get()).toLowerCase(), found = chips.some(x => x.dataset.c === c);
        chips.forEach(x => x.classList.toggle('on', x.dataset.c === c));
        custom.classList.toggle('on', !found);
        custom.style.setProperty('--c', found ? 'transparent' : c);
      };
      mark();
      return [chips, custom];
    };
    const [colors, custom] = row('tier', () => live().color, setColor, pal.concat(Color.recent(9, pal)).map(c => [c]), Color.isPicked, base);
    const [inks, customInk] = row('ink', () => live().textColor || '', setInk,
      [['', { class: 'sw ink', title: 'Auto', style: { background: base(), color: U.inkFor([base()])[0] } }, 'A'], ...INKS.map(c => [c])], c => !!c && !INKS.includes(c), () => U.inkFor([base()])[0]);
    const [grads, customGrad] = row('grad', () => live().grad || '', setGrad,
      [['', { class: 'sw none', title: 'No gradient', style: { background: base() } }], ...GRADS.map(c => [c, { style: { background: `linear-gradient(135deg, ${base()}, ${c})` } }])], c => !!c && !GRADS.includes(c), () => GRADS[0]);
    UI.menu(anchor, [
      { header: 'Tier color' },
      { el: h('div', { class: 'swatches tier-colors' }, colors.slice(0, pal.length), custom, colors.slice(pal.length)) },

      names ? { header: 'Text color' } : null,
      names ? { el: h('div', { class: 'swatches ink-row' }, inks, customInk) } : null,
      { header: 'Gradient' },
      { el: h('div', { class: 'swatches grad-row' }, grads, customGrad) },
      'sep',
      { icon: G.edit, label: 'Rename', onClick: async () => { const v = await UI.prompt('Tier name', t.label, { title: 'Tier' }); if (v != null) Store.updateTier(tid, { label: v.trim() || '?' }); } },
      { icon: G.add, label: 'Insert tier below', onClick: () => Store.addTier(tid) },
      { icon: G.up, label: 'Up', disabled: Store.board().tiers[0] === t, onClick: () => Store.moveTier(t.id, -1) },
      { icon: G.down, label: 'Down', disabled: Store.board().tiers[Store.board().tiers.length - 1] === t, onClick: () => Store.moveTier(t.id, 1) },
      open ? { icon: G.bolt, label: 'Battle within tier', disabled: t.items.length < 2, onClick: () => openBattle(t.items.slice(), 'Tier ' + t.label) } : null,
      open && segAvailable() ? { icon: G.play, label: 'Rate the tier by segments', disabled: !t.items.length, onClick: () => openSegments(t.items.slice(), 'Tier ' + t.label) } : null,
      open ? { icon: G.sort, label: 'Sort…', disabled: t.items.length < 2, onClick: () => sortMenu(anchor, t.id) } : null,
      open ? { icon: G.restart, label: 'Re-rate the tier', disabled: !t.items.length, onClick: () => Tools.rate(null, t.items.slice()) } : null,
      open ? { icon: G.eye, label: Store.isCollapsed(t.id) ? 'Expand tier' : 'Collapse tier', onClick: () => Store.collapseTier(t.id, !Store.isCollapsed(t.id)) } : null,
      { icon: G.download, label: 'Move cards back to unsorted', disabled: !t.items.length, onClick: () => Store.clearTier(t.id) },
      'sep',
      { icon: G.del, label: 'Delete tier', danger: true, onClick: () => { Store.deleteTier(t.id); UI.toast('Tier deleted, cards moved to unsorted', { action: UI.undo() }); } },
    ], place);
  }

  const tierBtn = (b, t, ink, on, onClick) => h('button', Object.assign({ class: 'tp' + (b.tierNames === false ? ' dot' : '') + (on ? ' on' : ''), style: { '--c': t.color, '--fg': t.textColor || ink }, onClick },
    b.tierNames === false ? { ownTitle: t.label } : { own: t.label }));

  function tierPickButtons(b, id, onPick, known) {
    const loc = Store.locate(b, id), on = zone => !!loc && loc.zone === zone && (known || zone === 'pool' || !Store.isBlind(b));
    const inks = U.inkFor(b.tiers.map(t => t.color));
    return [
      ...b.tiers.map((t, ti) => tierBtn(b, t, inks[ti], on(t.id), () => onPick(t.id))),
      h('button', { class: 'tp pool' + (on('pool') ? ' on' : ''), onClick: () => onPick('pool') }, 'Unsorted'),
    ];
  }

  function setupContextMenus() {

    let before = null;
    document.addEventListener('pointerdown', e => { before = e.button === 2 ? { el: document.activeElement } : null; }, true);
    document.addEventListener('contextmenu', e => {
      const t = e.target, name = t.closest && t.closest('[contenteditable]'), idle = !!(name && before && before.el !== name);
      if (idle) name.blur();
      const picked = window.getSelection ? window.getSelection() : null;
      if ((U.isTyping(t) && !idle) || (picked && String(picked).trim() && picked.containsNode(t, true))) return;
      e.preventDefault();
      if (tierDragBusy() || UI.top() || !t.closest) return;
      const at = { getBoundingClientRect: () => ({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }) };
      const bl = t.closest('#board-list [data-board]');
      if (bl) { const b = Store.get().boards.find(x => x.id === bl.dataset.board); if (b && lastPointer === 'mouse') boardMenu(at, b, 'left'); return; }
      if (t.closest('#board-header')) { boardMenu(at, Store.board(), 'left'); return; }
      if (!t.closest('#tiers, #pool-wrap')) return;
      const card = t.closest('.card[data-id]');

      if (card) { if (lastPointer === 'mouse' && !cardDrag) openItem(card.dataset.id); return; }
      const row = t.closest('#tiers > .tier');
      const x = row && Store.board().tiers.find(q => q.id === row.dataset.tier), label = t.closest('.tier-label');
      if (x) tierMenu(label || at, x, { beside: !!label });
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
      if (!el || list.classList.contains('found')) return;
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

  let tierDrag = null, tierDragAt = 0;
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
      tierDragAt = Date.now();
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
    if (!poolEmpty) poolEmpty = h('div', { class: 'pool-empty' }, touchOnly() ? 'New cards appear here: add them with the buttons below'
      : [h('b', null, 'Ctrl+V'), ': paste an image or a link. You can also drop files here or type a name above']);
    const ids = b.pool.filter(id => b.items[id]);
    const skel = [...pendingSkel].filter(p => p.boardId === b.id).flatMap(p => p.nodes);
    reconcile(zone, ids.length || skel.length ? ids.map(id => getCard(b.items[id])).concat(skel) : [poolEmpty]);
    for (const id of [...cardCache.keys()]) if (!b.items[id]) cardCache.delete(id);
  }

  const pendingSkel = new Set();

  function cardSig(it, b = Store.board()) {
    const st = Store.get().settings;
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

  function cardEl(it, b = Store.board()) {
    const hasImg = !offCard(b, 'image') && !!(it.image || it.imageUrl);
    const el = h('div', {
      class: 'card' + (hasImg ? ' has-img' : ' text-only'), draggable: 'false', tabindex: '0', dataset: { id: it.id },
      style: hasImg ? null : { '--hue': U.hashHue(it.title || it.id), '--lw': U.longWord(it.title) },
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
    const date = offCard(b, 'date') ? '' : Store.dateText(it);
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
    const b = Store.board();
    const tags = hidden(b, 'tags') ? [] : it.tags.map(id => Store.tag(id)).filter(Boolean);
    const date = hidden(b, 'date') ? '' : Store.dateText(it);
    return h('div', { class: 'tip-inner' },
      h('div', { class: 'tip-title' }, it.title ? U.raw(it.title) : 'Untitled'),
      h('div', { class: 'tip-meta' },
        UI.placeBadge(b, it.id),
        date ? h('span', { class: 'muted' }, date) : null,
        it.battles && !Store.isBlind(b) ? h('span', { class: 'muted' }, `rating ${it.rating} · ${it.wins}-${it.losses}`) : null),
      tags.length ? h('div', { class: 'tip-tags' }, tags.map(t => h('span', { class: 'tag', style: { '--c': t.color } }, U.tagText(t.name)))) : null,
      !hidden(b, 'note') && it.note ? h('div', { class: 'tip-note', own: it.note.length > 420 ? it.note.slice(0, 420) + '…' : it.note }) : null,
      !hidden(b, 'links') && it.links.length ? h('div', { class: 'tip-links' }, it.links.slice(0, 4).map(l => { const li = U.linkInfo(l.url); return h('div', null, ic(li.icon), l.title ? h('span', { own: l.title }) : h('span', null, li.service)); })) : null,
      h('div', { class: 'tip-hint' }, 'Click to select, right-click to open, 1-9 sends to a tier'));
  }

  function renderChips(b) {
    const wrap = $('#filter-chips');
    const s = Store.get();
    const counts = Store.tagCounts(b);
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
      }, U.tagText(t.name), h('span', { class: 'chip-n' }, counts[t.id])));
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
    if (sel.size) syncSelection();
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
      const found = new Set(ids), order = Store.listIds(b).filter(id => found.has(id));
      const cards = order.slice(0, 48).map(id => UI.cardTile(b, id, () => openFound(b.id, id), { image: !offCard(b, 'image') }));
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

  function markRows() {
    const hide = Store.get().settings.filterMode === 'hide', blind = Store.isBlind(Store.board());
    document.querySelectorAll('#tiers .tier').forEach(row => {
      const any = !matchSet || row.querySelector('.card.f-hit');
      row.classList.toggle('f-empty', !any && hide && !blind);
      row.classList.toggle('collapsed', Store.isCollapsed(row.dataset.tier) && !(matchSet && any) && !blind);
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
    markRows();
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
    }, it.color ? h('i', { class: 'sg-dot', style: { background: it.color } }) : null, h('span', { class: 'sg-label' }, h('bdi', null, it.label)), h('span', { class: 'sg-hint' }, it.hint || ''))));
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

  const showSlotLine = () => {
    if (!drag.el.offsetParent) { if (indicator) indicator.classList.remove('on'); return; }
    const r = layoutRect(drag.el);
    drawIndicator(edgeBefore(r), r.top, r.height);
  };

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
      const dropped = [...(dt.files || [])], files = dropped.filter(f => f.type.startsWith('image/'));
      if (files.length) { await addImages(files, zoneId, index); return; }

      const doc = dropped.find(f => /\.(json|txt)$/i.test(f.name));
      if (doc) {
        const body = await doc.text();
        if (/\.json$/i.test(doc.name) || /^\s*\{/.test(body)) await Sync.importFile(doc); else await addFromText(body, zoneId, index);
        return;
      }
      const uri = (dt.getData('text/uri-list') || '').split(/\r?\n/).filter(l => l && !l.startsWith('#'));
      const text = uri.length ? uri.join('\n') : dt.getData('text/plain');
      if (text) await addFromText(text, zoneId, index);
    });
  }

  function liveCounts() {

    const put = (el, n) => { const v = n ? String(n) : ''; if (el && el.textContent !== v) el.textContent = v; };
    document.querySelectorAll('#tiers > .tier').forEach(t => put(t.querySelector('.tl-count'), t.querySelectorAll('.dropzone > .card').length));
    put($('#pool-count'), document.querySelectorAll('#pool-items > .card').length);
    numberCards();
  }

  const CARD_SEL = '#tiers .dropzone > .card[data-id], #pool-items > .card[data-id]';
  const cardAt = el => (el && el.closest ? el.closest(CARD_SEL) : null);
  let cardDrag = null;
  let lastPointer = 'mouse';
  let clickGuard = 0;
  function setupCardDrag() {
    const scroller = () => $('#board-scroll');
    const noScroll = e => e.preventDefault();
    let raf = 0;
    document.addEventListener('pointerover', e => { lastPointer = e.pointerType || 'mouse'; }, { capture: true, passive: true });
    document.addEventListener('pointerdown', e => {
      lastPointer = e.pointerType || 'mouse';
      if (e.button !== 0 || cardDrag || UI.top() || tierDragBusy() || view !== 'board') return;
      const c = cardAt(e.target);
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
      d.ghostBox = h('div', { class: 'ghost-box' }, g);
      applyLook(d.ghostBox, Store.board());
      document.body.appendChild(d.ghostBox);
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
        d.ghostBox.remove();
        requestAnimationFrame(() => shown.forEach(x => { x.style.transition = ''; }));
      };
      const ms = SORT_MS();

      const box = target && !r.width && target.parentNode.querySelector('.tier-label');
      if (box) { flashZone(target.dataset.zone); tellPlaced(d.ids, target.dataset.zone); }
      if (ms && box) {
        const q = box.getBoundingClientRect();
        g.classList.add('landing');
        g.style.transition = `transform ${ms}ms cubic-bezier(.4, 0, .6, 1), opacity ${ms}ms ease-in`;
        g.style.transform = `translate(${q.left + (q.width - d.w) / 2}px, ${q.top + (q.height - d.h) / 2}px) scale(.25)`;
        g.style.opacity = '0';
        setTimeout(done, ms);
        return;
      }
      if (!ms || !r.width) { done(); return; }
      g.classList.add('landing');
      g.style.transition = `transform ${ms}ms cubic-bezier(.2, .7, .3, 1), box-shadow ${ms}ms`;
      g.style.transform = `translate(${r.left}px, ${r.top}px)`;
      setTimeout(done, ms);
    }
  }

  const sel = new Set();
  let selAnchor = null, selBoardId = null, selBar = null;

  let barWatch = null;
  function watchBars() {
    if (typeof ResizeObserver === 'undefined') return;
    const bar = $('#action-bar'), toasts = $('#toast-root');
    barWatch = new ResizeObserver(() => {
      for (const el of [toasts, selBar]) if (el) el.style.setProperty('--ab-h', bar.offsetHeight + 'px');
      if (selBar && selBar.offsetHeight) toasts.style.setProperty('--sel-h', selBar.offsetHeight + 'px');
    });
    barWatch.observe(bar);
  }

  const onScreen = c => c.offsetParent !== null;
  const visibleOrder = () => [...document.querySelectorAll(CARD_SEL)].filter(onScreen).map(c => c.dataset.id);
  function syncSelection() {
    const b = Store.board();
    if (!b || b.id !== selBoardId) { sel.clear(); selAnchor = null; selBoardId = b ? b.id : null; }
    for (const id of [...sel]) if (!b.items[id]) sel.delete(id);

    if (sel.size) document.querySelectorAll('#tiers > .tier.collapsed .card[data-id], #tiers.blind .card[data-id]').forEach(c => sel.delete(c.dataset.id));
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

  function selectedIds() {
    const { items } = Store.board(), drawn = [...document.querySelectorAll(CARD_SEL)].filter(c => sel.has(c.dataset.id)), have = new Set(drawn.map(c => c.dataset.id));
    return drawn.filter(onScreen).map(c => c.dataset.id).concat([...sel].filter(id => !have.has(id))).filter(id => items[id]);
  }

  function selectOnly(ids) {
    sel.clear(); ids.forEach(id => sel.add(id)); selAnchor = ids[ids.length - 1] || null;
    requestAnimationFrame(syncSelection);
  }

  const otherBoards = (id, onPick) => Store.boardOrder().filter(b => b.id !== id).map(b => ({ icon: U.boardIcon(b), label: U.raw(b.title || I18n.tr('Untitled')), onClick: () => onPick(b) }));

  let selBarPress = 0;
  function renderSelBar() {
    if (!selBar) {
      selBar = h('div', { class: 'sel-bar hidden', role: 'toolbar' });

      selBar.addEventListener('click', e => { if (UI.isEcho(e, selBarPress)) { e.preventDefault(); e.stopPropagation(); } }, true);
      $('#main').appendChild(selBar);
      if (barWatch) barWatch.observe(selBar);
    }
    const n = sel.size;
    if (n && selBar.classList.contains('hidden')) selBarPress = UI.pressId();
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
      h('button', { class: 'btn small', title: 'Move the selected cards (keys 1-9, 0 for unsorted)', onClick: e => selMoveMenu(e.currentTarget) }, ic(G.list), ' To tier'),
      ...(Store.get().boards.length > 1 ? [h('button', { class: 'btn small', title: 'Move or copy to another board', onClick: e => selBoardMenu(e.currentTarget) }, ic(G.fwd), ' To board')] : []),
      h('button', { class: 'btn small', title: 'Copy (Ctrl+C), paste with Ctrl+V', onClick: () => copySelected() }, ic(G.copy), ' Copy'),
      h('button', { class: 'btn small danger', title: 'Delete (Delete)', onClick: () => deleteSelected() }, ic(G.del), ' Delete'),
      h('button', { class: 'icon-btn sm', title: 'Clear selection (Esc)', onClick: () => clearSelection() }, ic(G.close)));
  }
  function deleteSelected() {
    const ids = selectedIds();
    if (!ids.length) return;
    Store.deleteItems(ids);
    clearSelection();
    UI.toast(ids.length === 1 ? 'Card deleted' : `Deleted: ${ids.length} ${U.plural(ids.length, 'card', 'cards', 'cards')}`, { action: UI.undo() });
  }

  function selBoardMenu(anchor) {
    let copy = false;
    UI.menu(anchor, [
      { el: segControl([[false, 'Move'], [true, 'Copy|do']], copy, v => { copy = v; }) },
      { header: 'To which board' },
      ...otherBoards(Store.board().id, b => {
        const n = Store.sendItems(selectedIds(), b.id, copy);
        if (!n) return;
        if (!copy) clearSelection();
        UI.toast([(copy ? 'Copied: ' : 'Moved: ') + n + U.arrow(), h('b', { own: b.title || I18n.tr('Untitled') })], { action: UI.undo() });
      }),
    ]);
  }
  function selMoveMenu(anchor) {
    const b = Store.board(), ids = selectedIds();
    const inks = U.inkFor(b.tiers.map(t => t.color));
    const go = zone => { UI.closeMenu(); Store.moveItems(ids, zone, null); tellPlaced(ids, zone); };
    UI.menu(anchor, [
      { header: 'Move to' },
      { el: h('div', { class: 'tier-pick menu-tiers' },
        b.tiers.map((t, ti) => tierBtn(b, t, inks[ti], false, () => go(t.id))),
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
          onClick: () => { Store.tagItems(ids, t.id, have !== ids.length); draw(); } }, U.tagText(t.name)));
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
  function toClipboard(ids) {
    const b = Store.board(), text = ids.map(id => b.items[id].title || I18n.tr('Untitled')).join('\n');
    cardClip = { text, items: ids.map(id => JSON.parse(JSON.stringify(b.items[id]))) };
    U.copyText(text).catch(() => {});
  }
  function copySelected() {
    const ids = selectedIds();
    if (!ids.length) return;
    toClipboard(ids);
    UI.toast(`Copied: ${ids.length} ${U.plural(ids.length, 'card', 'cards', 'cards')}. Ctrl+V pastes them into “Unsorted”`, { timeout: 2200 });
  }

  function cutSelected() {
    const ids = selectedIds();
    if (!ids.length) return;
    toClipboard(ids);
    Store.deleteItems(ids);
    clearSelection();
    UI.toast('Cards cut: ' + ids.length, { action: UI.undo() });
  }

  function duplicateSelected() {
    const t = keyTarget(), ids = t ? t.ids.filter(id => Store.board().items[id]) : [];
    if (!ids.length) return;
    selectOnly(Store.duplicateItems(ids));
  }
  function pasteCards() {
    const items = cardClip.items.map(it => Object.assign(JSON.parse(JSON.stringify(it)), { id: null, createdAt: Date.now() }));
    const ids = Store.addItems(items, 'pool');
    flashZone('pool');
    selectOnly(ids);
    UI.toast(`Pasted: ${ids.length} ${U.plural(ids.length, 'card', 'cards', 'cards')}`, { action: UI.undo() });
  }

  let byArrows = false;
  function keyTarget() {
    if (sel.size) return { ids: selectedIds() };
    const focus = cardAt(document.activeElement), hover = document.querySelector('#main .card[data-id]:hover');
    const el = byArrows ? focus || hover : hover || focus;
    return el ? { ids: [el.dataset.id], el } : null;
  }
  function focusCard(el) {
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest', behavior: motion() === 'full' ? 'smooth' : 'auto' });
  }

  function tellPlaced(ids, zone) {
    const b = Store.board(), t = b.tiers.find(x => x.id === zone);
    if (!t || !(Store.isBlind(b) || Store.isCollapsed(zone))) return;
    const what = ids.length === 1 ? h('b', { class: 'toast-name', own: b.items[ids[0]].title || I18n.tr('Untitled') }) : h('b', null, ids.length + ' ' + U.plural(ids.length, 'card', 'cards', 'cards'));
    UI.toast(h('span', { class: 'toast-place' }, what, U.arrow().trim(), UI.tierPill(b, t)), { action: UI.undo() });
  }
  function sendByKey(d) {
    const b = Store.board(), t = keyTarget(), zone = d === 0 ? 'pool' : (b.tiers[d - 1] || {}).id;
    if (!t || !zone) return false;
    const list = Store.zoneList(b, zone);
    if (t.ids.every(id => list.includes(id))) return true;

    const near = byArrows && t.el ? cardAt(t.el.nextElementSibling) || cardAt(t.el.previousElementSibling) : null;
    UI.hideTip();
    Store.moveItems(t.ids, zone, null);
    clearSelection();
    flashZone(zone);
    tellPlaced(t.ids, zone);
    if (near) requestAnimationFrame(() => requestAnimationFrame(() => focusCard(document.querySelector(`#main .card[data-id="${near.dataset.id}"]`))));
    return true;
  }

  function stepCard(key) {
    const only = sel.size === 1 ? document.querySelector(`#main .card[data-id="${[...sel][0]}"]`) : null;
    const cur = cardAt(document.activeElement) || only;
    if (!cur || !onScreen(cur)) return false;
    const cards = [...document.querySelectorAll(CARD_SEL)];
    const back = key === 'ArrowUp' || key === (isRtl() ? 'ArrowRight' : 'ArrowLeft');

    function* walk() { for (let i = cards.indexOf(cur) + (back ? -1 : 1); cards[i]; i += back ? -1 : 1) if (onScreen(cards[i])) yield cards[i]; }
    let to = null;
    if (key === 'ArrowLeft' || key === 'ArrowRight') to = walk().next().value;
    else {
      const r = cur.getBoundingClientRect(), x = r.left + r.width / 2;
      let row = null, best = Infinity;
      for (const c of walk()) {
        const q = c.getBoundingClientRect(), gap = back ? r.top - q.bottom : q.top - r.bottom, off = Math.abs(q.left + q.width / 2 - x);
        if (gap < -4) continue;
        if (row !== null && gap > row + 4) break;
        if (row === null) row = gap;
        if (off < best) { best = off; to = c; }
      }
    }
    if (!to) return true;
    if (only) clearSelection();
    byArrows = true;
    UI.hideTip();
    focusCard(to);
    return true;
  }

  let showOnly = false;
  function setShow(on) {
    if (showOnly === on) return false;
    showOnly = on;
    document.body.classList.toggle('show-mode', on);
    if (!$('#show-exit')) $('#main').appendChild(h('button', { id: 'show-exit', class: 'icon-btn', title: 'Show panels again (Esc)', onClick: () => setShow(false) }, ic(G.close)));
    clearSelection();
    UI.hideTip();
    if (on && !touchOnly()) UI.toast('Esc or F brings the panels back', { timeout: 2500 });
    return true;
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
    UI.toast(here ? msg : [h('span', null, msg), U.arrow(), h('span', { own: target.title || I18n.tr('Untitled') })], { action: UI.undo() });
    return ids;
  }

  async function addImages(files, zone = 'pool', index = null) {
    const boardId = Store.board().id;

    const prog = files.length > 5 ? UI.progress(I18n.tr('Processing images')) : null;
    const items = (await mapLimit(files, 4, async f => {
      try { return { title: cleanName(f.name), image: await Img.save(f) }; }
      catch (e) { console.error(e); UI.toast('Could not process the image ' + (f.name || ''), { type: 'error' }); return null; }
    }, n => { if (prog) prog.set('Processing images: ' + n + '/' + files.length); })).filter(Boolean);
    if (prog) prog.done();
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

  const linkCard = (url, rec) => Links.toCard(rec, Links.choiceFor(Links.service(url).id));

  const fillEmpty = (it, c) => { const p = {}; ['title', 'note', 'date'].forEach(k => { if (!(it[k] || '').trim() && c[k]) p[k] = c[k]; }); return p; };

  let filling = false;
  async function fillFromLinks() {
    if (filling) return;
    const b = Store.board(), has = it => !!(it.image || it.imageUrl);
    const list = Store.orderedIds(b).map(id => b.items[id]).filter(it => it.links.length && (!it.title.trim() || !has(it))).map(it => ({ id: it.id, url: it.links[0].url, pic: !has(it) }));
    if (!list.length) { UI.toast('Nothing to fill in: cards with links already have a title and a cover'); return; }
    filling = true;
    const text = n => `Fetching link details: ${n} of ${list.length}`, prog = UI.progress(text(0));
    let n = 0;
    try {
      const got = await mapLimit(list, 3, async x => {
        const rec = await fetchMeta(x.url), c = rec ? linkCard(x.url, rec) : null;
        return c ? { id: x.id, c, img: x.pic && c.thumb ? await imageFromRemote(c.thumb) : null } : null;
      }, k => prog.set(text(k)));
      const patches = got.filter(Boolean).map(({ id, c, img }) => [id, it => Object.assign(fillEmpty(it, c), img && !has(it) ? img : null)]);
      n = patches.length && Store.get().boards.some(x => x.id === b.id) ? Store.patchItems(b.id, patches) : 0;
    } finally { prog.done(); filling = false; }
    if (n) UI.toast('Cards filled in: ' + n, { action: UI.undo() });
    else UI.toast('These links gave nothing new');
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
        const out = await U.canvasBlob(c, 'image/png');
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
        h('p', { class: 'muted small' }, touchOnly() ? 'Drag the frame to pick a part of the picture. The corners change its size.' : 'Drag the frame to pick a part of the picture. The corners and the mouse wheel change its size.'),
        isGif ? h('p', { class: 'muted small' }, 'After cropping, a GIF no longer moves.') : null,
      ],
      footer: [
        cropped && !file ? h('button', { class: 'btn ghost', onClick: () => { Store.updateItem(id, { image: it.imageFull, imageFull: null, crop: null }); m.close(); if (done) done(); } }, 'Uncrop') : null,
        h('div', { class: 'spacer' }),
        h('button', { class: 'btn', onClick: () => m.close() }, 'Cancel'), okBtn],
    });
    paint();
  }

  function openItem(id, freshAt = null) {
    const b = Store.board();
    if (!b.items[id]) return;

    const blind = Store.isBlind(b);
    const order = (blind ? b.pool.filter(x => b.items[x]) : Store.orderedIds(b)).filter(x => !matchSet || matchSet.has(x));
    const idx = order.indexOf(id);
    const get = () => Store.board().items[id];
    const it = get();

    const imgBox = h('div', { class: 'im-image', tabindex: '0', title: 'Click and press Ctrl+V, or drop an image', dataset: { shape: b.imageShape || b.cardShape || 'square' } });

    let fresh = null;
    const cropBtn = h('button', { class: 'btn small', onClick: () => { const cur = get(); openCrop(id, fresh && cur && fresh.img === cur.image ? fresh.file : null, renderImg); } }, 'Crop…');
    const dropBtn = h('button', { class: 'btn small ghost', onClick: () => { Store.updateItem(id, { image: null, imageUrl: null }); renderImg(); } }, 'Remove');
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
      [cropBtn, dropBtn].forEach(x => x.classList.toggle('hidden', !has));
      if (has) { const img = h('img', { alt: '' }); Img.attach(img, cur.image, cur.imageUrl); imgBox.appendChild(img); }
      else imgBox.appendChild(h('div', { class: 'im-ph' }, h('div', { class: 'big' }, ic(G.pic)), touchOnly() ? h('div', null, 'Tap to choose an image')
        : [h('div', null, h('b', null, 'Ctrl+V'), ': paste an image'), h('div', { class: 'muted small' }, 'or drop a file here')]));
      renderDots();
      imgBox.appendChild(previewDots);
    }

    async function putImage(work) {
      freshAt = null;
      try { Store.updateItem(id, await work); renderImg(); } catch (e) { UI.toast('Could not process the image', { type: 'error' }); }
    }
    const setImageFile = file => putImage(Img.save(file).then(img => { fresh = { file, img }; return { image: img, imageUrl: null }; }));
    const setImageUrl = url => putImage(imageFromRemote(url));
    dropImage(imgBox, setImageFile, dt => {
      const u = (dt.getData('text/uri-list') || dt.getData('text/plain') || '').trim().split(/\s/)[0];
      if (U.isUrl(u)) setImageUrl(u);
    });
    imgBox.addEventListener('click', () => { const cur = get(); if (touchOnly() && cur && !cur.image && !cur.imageUrl) pickImage(setImageFile); });
    renderImg();

    const titleInp = h('input', { class: 'input title-input', value: it.title, placeholder: 'Title|name', onInput: e => Store.updateItem(id, { title: e.target.value }, 'title:' + id) });

    const tierRow = h('div', { class: 'tier-pick' });
    let known = freshAt != null;
    function renderTierRow() {
      const now = Store.board(), loc = Store.locate(now, id);
      tierRow.innerHTML = '';
      U.append(tierRow, tierPickButtons(now, id, setTier, known));
      if (blind && !known && loc && loc.tier) tierRow.appendChild(h('span', { class: 'muted small tier-secret' }, 'Already sorted, the place is hidden'));
    }
    function setTier(zone) { known = true; Store.moveItem(id, zone, null); renderTierRow(); }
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
    let tagOrder = null;
    function renderTags() {
      tagsBox.innerHTML = '';
      const cur = get();
      if (!tagOrder) tagOrder = Store.get().tags.slice().sort((a, c) => (cur.tags.includes(c.id) - cur.tags.includes(a.id)) || a.name.localeCompare(c.name, 'ru')).map(t => t.id);
      tagOrder = [...new Set([...tagOrder, ...Store.get().tags.map(t => t.id)])];
      tagOrder.map(Store.tag).filter(Boolean).forEach(t => tagsBox.appendChild(h('button', {
        class: 'tag toggle' + (cur.tags.includes(t.id) ? ' on' : ''), style: { '--c': t.color },
        onClick: () => { Store.toggleItemTag(id, t.id); renderTags(); },
      }, U.tagText(t.name))));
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
      const meta = linkCard(full, rec), now = get();

      const patch = fillEmpty({ title: now.title || titleInp.value, note: now.note || note.value, date: now.date || dateInp.value }, meta);
      if (patch.title) titleInp.value = patch.title;
      if (patch.note) { note.value = patch.note; autoGrow(note); }
      if (patch.date) dateInp.value = U.fmtDate(patch.date, 'full');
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

    let editing = -1, endEdit = null;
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
        const safe = U.safeUrl(fullUrl(v)), old = get().links[i];

        if (safe && old && (safe !== old.url || title.trim() !== (old.title || ''))) Store.updateItem(id, cur => ({ links: cur.links.map((l, j) => (j === i ? { url: safe, title: title.trim() } : l)) }));
      }
      renderLinks();
    }
    function linkEditor(l, i) {
      const li = U.linkInfo(l.url);
      const urlInp = h('input', { class: 'input', value: l.url, placeholder: 'Link address', 'aria-label': 'Link address' });
      const capInp = h('input', { class: 'input', value: l.title || '', placeholder: 'Caption (optional)', 'aria-label': 'Caption' });
      let closed = false;
      const done = save => { if (closed) return; closed = true; endEdit = null; if (!get()) return; if (save) saveLink(i, urlInp.value, capInp.value); else { editing = -1; renderLinks(); } };
      endEdit = () => done(true);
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
      blind ? null : [it.battles ? `★ ${it.rating} · ${it.wins} wins · ${it.losses} losses${it.draws ? ' · ' + it.draws + ' draws' : ''}` : 'Not in any battles yet',
        it.cups ? [' · ', h('span', null, 'Tournament wins'), ': ' + it.cups] : null],
      h('span', { class: 'muted' }, blind ? U.raw(I18n.tr(' · added ' + U.fmtTime(it.createdAt)).replace(/^[\s·]+/, '')) : ' · added ' + U.fmtTime(it.createdAt)));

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

    const settle = () => { if (endEdit) endEdit(); if (dateTouched && get()) { dateTouched = false; commitDate(); } };
    const go = d => { const nid = order[idx + d]; if (nid) { m.close(); openItem(nid); } };

    const leave = fn => () => { m.close(); if (get()) fn(); };
    const release = holdBoard();

    const off = Store.on(() => { if (!get()) m.close(); });
    const m = UI.modal({
      title: null, cls: 'item-modal', wide: true,
      onClose: () => {
        off();
        settle();

        if (metaTimer) { clearTimeout(metaTimer); metaTimer = 0; const url = linkUrl.value.trim(); if (url && get()) fillFromLink(fullUrl(url)); }
        if (freshAt != null) Store.forgetLast(freshAt);
        release();
      },
      body: h('div', { class: 'im-grid' },
        h('div', { class: 'im-left' + (hidden(bh, 'image') ? ' hidden' : '') },
          imgBox,
          h('div', { class: 'im-pic-btns' },
            fileButton('File…', setImageFile),
            h('button', { class: 'btn small', onClick: async () => { const u = await UI.prompt('Image address (https://…)', '', { title: 'Image from URL' }); if (u && U.isUrl(u.trim())) setImageUrl(u.trim()); } }, 'From URL…'),
            cropBtn, dropBtn),
          stats),
        h('div', { class: 'im-right' },
          titleInp,
          h('label', { class: 'field-label' }, 'Place'), tierRow,
          it.segments && !blind ? h('div', { class: 'im-seg' }, h('label', { class: 'field-label' }, 'Segment rating'), Seg.strip(it.segments), h('div', { class: 'muted small' }, Seg.summary(it.segments))) : null,
          field('date', h('label', { class: 'field-label' }, 'Date'), h('div', { class: 'row gap' }, dateInp, dateNote)),
          field('note', h('label', { class: 'field-label' }, 'Why this place? (Description)'), note),
          field('tags', h('label', { class: 'field-label' }, 'Tags'), tagsBox),
          field('links', h('label', { class: 'field-label' }, 'Links'), linksBox, h('div', { class: 'link-add' }, linkUrl)),
          hidden(bh, 'image') ? stats : null)),
      footer: [
        h('button', { class: 'btn danger ghost', title: 'Delete', onClick: leave(() => { Store.deleteItems([id]); UI.toast('Card deleted', { action: UI.undo() }); }) }, ic(G.del), h('span', { class: 'lbl' }, ' Delete')),
        h('button', { class: 'btn ghost', title: 'Duplicate', onClick: () => { settle(); const [nid] = Store.duplicateItems([id]); m.close(); if (nid) openItem(nid); } }, ic(G.copy), h('span', { class: 'lbl' }, ' Duplicate')),
        segAvailable() ? h('button', { class: 'btn ghost', title: 'Rate the track by segments', onClick: leave(() => openSegments([id], get().title || I18n.tr('Untitled'))) }, ic(G.play), h('span', { class: 'lbl' }, ' Segment rating')) : null,

        view === 'board' ? h('button', { class: 'btn ghost', title: 'Select this card and pick a few more', onClick: leave(() => {
          sel.add(id); selAnchor = id; multiSel = true;
          syncSelection();
          multiSelHint();
        }) }, ic(G.check), h('span', { class: 'lbl' }, ' Select several')) : null,

        h('div', { class: 'im-nav' }, h('span', { class: 'muted small im-pos' }, idx >= 0 ? `${idx + 1} / ${order.length}` : ''),
        h('button', { class: 'btn nav-btn', title: 'Previous card (←)', disabled: idx <= 0, onClick: () => go(-1) }, ic(G.back), h('span', { class: 'lbl' }, ' Prev')),
        h('button', { class: 'btn nav-btn', title: 'Next card (→)', disabled: idx < 0 || idx >= order.length - 1, onClick: () => go(1) }, h('span', { class: 'lbl' }, 'Next '), ic(G.fwd)),
          h('button', { class: 'btn primary', onClick: () => m.close() }, 'Done')),
      ],
    });
    m.onPasteImage = setImageFile;
    m.onKey = e => {
      if (U.isTyping(e.target)) return false;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { go((e.key === 'ArrowRight') === isRtl() ? -1 : 1); return true; }

      const d = digitOf(e), zone = d === 0 ? 'pool' : d > 0 ? (Store.board().tiers[d - 1] || {}).id : null;
      if (!zone) return false;
      setTier(zone);
      return true;
    };
    if (!it.title) setTimeout(() => titleInp.focus(), 0);
  }

  function digitOf(e) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return -1;
    const m = /^Digit(\d)$/.exec(e.code || '') || (/^\d$/.test(e.key) && /^Numpad(\d)$/.exec(e.code || ''));
    return m ? +m[1] : -1;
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
    openItem(id, Store.step());
  }

  function openDesign(tab = 'cards') {
    const bid = Store.board().id, start = Store.level();
    const B = () => Store.board(bid), live = () => Store.get().boards.some(x => x.id === bid);

    const put = (patch, key) => { skipFlip = true; Store.patchBoard(bid, patch, key); };
    const putBg = (patch, key) => put(x => ({ bg: Object.assign({}, x.bg, patch) }), key);
    let pasteTarget = 'cover';
    async function setImage(kind, file) {
      try {
        const id = await Img.save(file, PIC_OPTS);
        if (!live()) return;
        if (kind === 'cover') put({ cover: id }); else putBg({ image: id });
        if (tab === 'pics' && !m.closed) show('pics');
      } catch (e) { UI.toast('Could not process the image', { type: 'error' }); }
    }

    function cardsTab() {
      const c = lookControls(B, put);
      const palBox = h('div', { class: 'palettes' });
      const palettes = () => {
        palBox.innerHTML = '';
        Object.entries(Store.palettes()).forEach(([k, p]) => palBox.appendChild(h('div', { class: 'palette-wrap' },
          paletteButton(p, { title: p.custom ? '' : p.name, onClick: () => Store.applyPalette(k, bid) }),
          p.custom ? h('button', { class: 'icon-btn sm palette-del', title: 'Delete palette', onClick: () => { Store.deletePalette(k); palettes(); } }, '✕') : null)));
        palBox.appendChild(h('button', { class: 'palette palette-add', onClick: async () => {
          const name = await UI.prompt('Palette name', '', { title: 'Custom palette', placeholder: 'For example: Mine', ok: 'Save' });
          if (name && name.trim()) { Store.savePalette(name, B().tiers.map(t => t.color)); palettes(); UI.toast('Palette saved'); }
        } }, ic(G.add), h('span', null, 'Save tier colors')));
      };
      palettes();
      return [c.shape, c.labels, c.names, c.board, c.captions, c.extra,
        UI.color('Highlight for found cards', B().accent, v => put({ accent: v }, 'accent')),
        h('div', { class: 'field-label' }, 'Tier palette'),
        h('p', { class: 'muted small' }, 'Change one tier’s color in its “⋯” menu. Colors you like can be saved as your own palette.'),
        palBox];
    }

    function picsTab() {
      const b = B(), bg = b.bg, cu = customOf(bg.custom), redraw = () => show('pics');
      const coverUrl = Img.urlSync(b.cover), bgUrl = Img.urlSync(bg.image);
      const slot = (kind, url) => picSlot(kind + '-slot', url, () => { pasteTarget = kind; }, f => setImage(kind, f));
      const coverBox = slot('cover', coverUrl), bgBox = slot('bg', bgUrl);
      const paintSlots = () => {
        if (coverUrl) Object.assign(coverBox.style, coverStyle(coverUrl, B()));
        if (bgUrl) Object.assign(bgBox.style, bgStyle(bgUrl, B().bg));
      };
      paintSlots();

      const presets = h('div', { class: 'presets' }, Object.entries(BG_PRESETS).filter(([, p]) => !p.hidden).map(([k, p]) => h('button', {
        class: 'preset' + (!bg.image && k === bg.preset ? ' on' : ''), dataset: { p: k }, title: p.name,
        style: { backgroundImage: p.css === 'none' ? '' : p.css, backgroundSize: p.size || '' },
        onClick: () => { put(x => ({ bg: Object.assign({}, x.bg, { preset: k, image: null }, k === 'custom' ? { custom: Object.assign({}, CUSTOM_BG, x.bg.custom) } : null) })); redraw(); },
      }, h('span', null, p.name))));

      const own = presets.querySelector('[data-p="custom"]');
      const paintOwn = () => { const c = customBg(B().bg.custom); own.style.backgroundImage = c.css; own.style.backgroundSize = c.size; };
      paintOwn();
      const setCustom = (patch, key) => { put(x => ({ bg: Object.assign({}, x.bg, { custom: Object.assign({}, CUSTOM_BG, x.bg.custom, patch) }) }), key); paintOwn(); };

      const th = document.documentElement.dataset.theme, key = bgKey(), off = key + 'Off', mine = U.HEX.test(bg[key] || '') && !bg[off];
      const base = h('div', { class: 'range base-color' }, h('span', null, 'Base color', h('span', { class: 'muted small' }, ' · ', th === 'light' ? 'for the light theme' : th === 'crt' ? 'for the EDA theme' : 'for the dark theme')),
        segControl([['theme', 'Same as theme'], ['custom', 'Custom']], mine ? 'custom' : 'theme', v => {
          if (v === 'theme') putBg({ [off]: true });
          else put(x => ({ bg: Object.assign({}, x.bg, { [off]: false, [key]: U.HEX.test(x.bg[key] || '') ? x.bg[key] : (getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#111113') }) }));
          redraw();
        }),
        mine ? Color.dot(bg[key], c => putBg({ [key]: c }, 'bgcolor')) : null);

      return [
        h('div', { class: 'field-label' }, 'Top cover'), coverBox,
        h('div', { class: 'row gap' }, fileButton('Upload…', f => setImage('cover', f)), coverUrl ? h('button', { class: 'btn small ghost', onClick: () => { put({ cover: null }); redraw(); } }, 'Remove') : null),
        coverUrl ? [
          UI.select('Height', COVER_HEIGHTS, b.coverHeight, v => put({ coverHeight: v })),
          picRows('cover', b, (patch, key) => { put(patch, key); paintSlots(); })] : null,
        h('p', { class: 'muted small' }, 'A GIF up to 15 MB works too, and it stays animated.'),
        h('div', { class: 'field-label' }, 'Board background'), presets, bgBox,
        h('div', { class: 'row gap' }, fileButton('Background image…', f => setImage('bg', f)), bgUrl ? h('button', { class: 'btn small ghost', onClick: () => { putBg({ image: null }); redraw(); } }, 'Remove image') : null),
        bgUrl ? picRows('bg', bg, (patch, key) => { putBg(patch, key); paintSlots(); }) : null,
        !bg.image && bg.preset === 'custom' ? [
          UI.select('Style', [['linear', 'Smooth gradient'], ['radial', 'Glow from the top']], cu.kind, v => { setCustom({ kind: v }); redraw(); }),
          UI.color('Color 1', cu.c1, v => setCustom({ c1: v }, 'bgc1')),
          UI.color('Color 2', cu.c2, v => setCustom({ c2: v }, 'bgc2')),
          cu.kind !== 'radial' ? range('Angle', 0, 360, 5, cu.angle, v => setCustom({ angle: v }, 'bgang'), v => v + '°', CUSTOM_BG.angle) : null,
          range('Brightness', 0.1, 1, 0.05, cu.strength, v => setCustom({ strength: v }, 'bgstr'), part, CUSTOM_BG.strength),
          UI.select('Pattern', [['none', 'No'], ['grid', 'Grid']], cu.grid ? 'grid' : 'none', v => setCustom({ pattern: v }))] : null,
        base];
    }

    function headTab() {
      const b = B();
      return [
        h('div', { class: 'row gap' },
          h('button', { class: 'btn icon-chip', title: 'Board icon', onClick: e => { const btn = e.currentTarget; iconPicker(btn, B(), () => btn.replaceChildren(boardIconEl(B(), 'chip-ic'))); } }, boardIconEl(b, 'chip-ic')),
          h('input', { class: 'input grow', value: b.title, placeholder: 'Title|name', onInput: e => put({ title: e.target.value }, 'btitle') })),
        h('input', { class: 'input', value: b.subtitle, placeholder: 'Subtitle', onInput: e => put({ subtitle: e.target.value }, 'bsub') }),
        h('textarea', { class: 'input', rows: '4', value: b.description, placeholder: 'Board description (rating criteria, rules…)', onInput: e => put({ description: e.target.value }, 'bdesc') }),
        boardFonts(key => ({ get: () => B()[key], set: v => put({ [key]: v }) }))];
    }

    const TABS = { cards: ['Cards and tiers', cardsTab], pics: ['Background and cover', picsTab], head: ['Title', headTab] };
    const box = h('div', { class: 'look-box' }), view = lookPreview(), tabsBox = h('div', { class: 'look-tabs' });
    function show(t) {
      const moved = t !== tab;
      tab = t;
      m.onPasteImage = t === 'pics' ? file => setImage(pasteTarget, file) : null;
      view.el.classList.toggle('no-head', t === 'cards');
      box.innerHTML = '';
      U.append(box, TABS[t][1]());
      if (moved) m.body.scrollTop = 0;
    }

    function preview() {
      const b = B(), blind = Store.isBlind(b), has = b.tiers.some(t => t.items.length), get = ids => ids.map(id => b.items[id]).filter(Boolean);

      view.draw(blind ? Object.assign({}, b, { tiers: b.tiers.map(t => Object.assign({}, t, { items: [] })) }) : b, { cover: Img.urlSync(b.cover), bg: Img.urlSync(b.bg.image) },
        (t, i) => (blind ? SAMPLES[i % SAMPLES.length] : has ? get(t.items.slice(0, 16)) : b.pool.length ? get(b.pool.slice(i * 5, i * 5 + 5)) : SAMPLES[i % SAMPLES.length]));
    }
    const m = UI.modal({
      title: 'Board design', wide: true, cls: 'look-modal',
      onClose: () => off(),
      body: h('div', { class: 'look-grid' }, h('div', { class: 'look-main' }, tabsBox, box), h('div', { class: 'look-side' }, view.el)),
      footer: [
        Store.get().boards.length > 1 ? h('button', { class: 'btn ghost', title: 'Take the design from another board', onClick: e => UI.menu(e.currentTarget, [{ header: 'Take the design from another board' },
          ...otherBoards(bid, b => { Store.copyLook(b.id, bid); show(tab); UI.toast('Design taken from another board', { action: UI.undo() }); })]) },
          ic(G.copy), h('span', { class: 'lbl' }, ' Take from another board…')) : null,
        h('button', { class: 'btn ghost', title: 'Give cards and tiers their default look again', onClick: () => { Store.resetLook(bid); show('cards'); drawTabs(); UI.toast('Cards and tiers look default again', { action: UI.undo() }); } }, ic(G.restart), h('span', { class: 'lbl' }, ' Default look')),
        h('div', { class: 'spacer' }), h('button', { class: 'btn primary', onClick: () => m.close() }, 'Done')],
    });
    const drawTabs = () => tabsBox.replaceChildren(segControl(Object.entries(TABS).map(([k, [name]]) => [k, name]), tab, show));

    const busy = () => { const a = document.activeElement; return !!(a && box.contains(a) && a.matches('textarea, input:not([type="range"]):not([type="checkbox"])')); };
    const off = Store.on(reason => {
      if (!live()) { m.close(); return; }
      preview();
      if (/^(undo|redo|replace)$/.test(reason) && !busy()) show(tab);
    });

    m.onKey = e => {
      if (!(e.ctrlKey || e.metaKey) || (e.code !== 'KeyZ' && e.code !== 'KeyY') || busy()) return false;
      if (e.code === 'KeyY' || e.shiftKey) Store.redo(); else if (Store.level() > start) Store.undo();
      return true;
    };
    if (m.closed) return;
    drawTabs();
    show(tab);
    preview();
  }

  function boardFonts(srcOf) {
    if (fontScope() !== 'board') return null;
    const line = (label, key) => h('div', { class: 'board-font' }, h('span', null, label), fontPick(key, srcOf(key)));
    return h('div', { class: 'board-fonts' },
      h('div', { class: 'field-label' }, 'Fonts'),
      h('p', { class: 'muted small' }, 'Fonts of this board. Until you change them, the defaults are used.'),
      line('Text font', 'font'), line('Heading font', 'fontHead'));
  }

  const paletteButton = (p, attrs) => h('button', Object.assign({ class: 'palette' }, attrs),
    p.colors.slice(0, 6).map(c => h('i', { style: { background: c } })), p.custom ? h('span', { own: p.name }) : h('span', null, p.name));

  const PIC_OPTS = { maxSize: 1920, quality: 0.85, gifMax: 15 };
  const COVER_HEIGHTS = [['s', 'Short'], ['m', 'Medium'], ['l', 'Tall']];

  function openNewBoard() {

    const LOOK = Store.LOOK_KEYS.filter(k => k !== 'bg' && k !== 'accent');
    const lookOf = b => { const o = {}; if (b) Store.takeKeys(o, b, LOOK); return Object.assign({ hide: {} }, o); };
    let tpl = 'classic', pal = 'classic', palOn = true;
    let tiers = [], colors = [];
    let look = lookOf();

    const DIM = { dim: 0.5 };
    const pics = { cover: { opts: { coverHeight: 'm' } }, bg: { opts: Object.assign({}, DIM) } };
    let pasteTo = 'cover';
    const picsBox = h('div', { class: 'nb-pics' });
    const paintPic = kind => {
      const { url, box, opts } = pics[kind];
      if (url) Object.assign(box.style, kind === 'cover' ? coverStyle(url, opts) : bgStyle(url, opts));
      paint();
    };
    function setPic(kind, file) {
      if (file && !/^image\//.test(file.type)) return;
      const p = pics[kind];
      if (p.url) URL.revokeObjectURL(p.url);
      p.file = file; p.url = file ? URL.createObjectURL(file) : null;
      renderPics();
    }
    function renderPics() {
      const one = (kind, label, rows) => {
        const p = pics[kind];
        p.box = picSlot('nb-slot ' + kind + '-slot', p.url, () => { pasteTo = kind; }, f => setPic(kind, f));
        return h('div', null, h('div', { class: 'field-label' }, label), p.box,
          h('div', { class: 'row gap' }, fileButton('Upload…', f => setPic(kind, f)), p.url ? h('button', { class: 'btn small ghost', onClick: () => setPic(kind, null) }, 'Remove') : null),
          p.url ? rows(p.opts, patch => { Object.assign(p.opts, patch); paintPic(kind); }) : null);
      };
      picsBox.replaceChildren(
        h('div', { class: 'nb-pics-row' },
          one('cover', 'Top cover', (o, set) => [segControl(COVER_HEIGHTS, o.coverHeight, v => set({ coverHeight: v })), picRows('cover', o, set)]),
          one('bg', 'Board background', (o, set) => picRows('bg', o, set, DIM))),
        h('p', { class: 'muted small' }, 'A GIF up to 15 MB works too, and it stays animated.'));
      paintPic('cover'); paintPic('bg');
    }

    const view = lookPreview();
    const title = h('input', { class: 'input', placeholder: 'e.g. Best songs of 2026', value: '', onInput: () => paint() });
    function paint() {
      const src = source(), like = (label, color, t) => (t && t.color === color ? Object.assign({}, t, { label, items: null }) : { label, color });
      view.draw(Object.assign({ title: title.value.trim() || I18n.t('New tier list'), subtitle: '',
        bg: Object.assign({}, src ? src.bg : null, pics.bg.url ? pics.bg.opts : null), accent: src ? src.accent : null,
        tiers: tiers.map((label, i) => like(label.trim() || '?', colors[i], src && src.tiers[i])) }, pics.cover.opts, look),
      { cover: pics.cover.url, bg: pics.bg.url || (src ? Img.urlSync(src.bg.image) : null) }, (t, i) => SAMPLES[i % SAMPLES.length]);
    }
    const set = patch => { Object.assign(look, patch); paint(); };

    const palColors = () => Store.TEMPLATES[tpl].colors || (Store.palettes()[pal] || Store.palettes().classic).colors;
    const resetColors = () => { const pc = palColors(); colors = tiers.map((_, i) => pc[i % pc.length]); };
    const tplBox = h('div', { class: 'tpl-grid' }), palBox = h('div', { class: 'palettes' }), namesBox = h('div', { class: 'look-box' });
    const advBox = h('div', { class: 'nb-adv hidden' }), listBox = h('div', { class: 'nb-tiers' }), lookBox = h('div', { class: 'look-box' });
    const boards = Store.boardOrder().filter(b => !b.starter);

    const fromSel = h('select', { class: 'input select', onChange: () => {
      const src = source();
      look = lookOf(src);
      if (!src) { pickTemplate(tpl); return; }
      tiers = src.tiers.map(t => t.label); colors = src.tiers.map(t => t.color);
      palOn = false;
      renderAll();
    } }, h('option', { value: '' }, 'No'), boards.map(b => h('option', { value: b.id, own: b.title || I18n.tr('Untitled') })));
    const source = () => (fromSel.value ? Store.board(fromSel.value) : null);
    function pickTemplate(k) {
      tpl = k;
      if (fromSel.value) { fromSel.value = ''; look = lookOf(); }
      tiers = Store.TEMPLATES[k].tiers.map(I18n.t);
      resetColors();
      palOn = !Store.TEMPLATES[k].colors;
      renderAll();
    }
    function renderOpts() {
      tplBox.replaceChildren(...Object.entries(Store.TEMPLATES).map(([k, t]) => h('button', { class: 'tpl' + (k === tpl && !fromSel.value ? ' on' : ''), onClick: () => pickTemplate(k) },
        h('b', null, t.name), h('span', { class: 'muted small' }, t.tiers.slice(0, 6).map(I18n.t).join(' · ') + (t.tiers.length > 6 ? ' …' : '')))));
      palBox.replaceChildren(...Object.entries(Store.palettes()).map(([k, p]) => paletteButton(p, { class: 'palette' + (k === pal && palOn ? ' on' : ''), onClick: () => {
        pal = k; palOn = true;
        colors = tiers.map((_, i) => p.colors[i % p.colors.length]);
        renderOpts(); renderTiers();
      } })));
    }

    function renderTiers() {
      const swap = (a, b) => { [tiers[a], tiers[b]] = [tiers[b], tiers[a]]; renderTiers(); };
      listBox.replaceChildren(...tiers.map((label, i) => h('div', { class: 'nb-tier', dataset: { i: String(i) } },
        h('span', { class: 'tier-grip nb-grip', title: 'Drag to change the order', onPointerdown: dragRow }),
        Color.dot(colors[i], c => { colors[i] = c; paint(); }, { cls: 'nb-dot' }),
        h('input', { class: 'input', value: label, placeholder: 'Tier name', maxlength: '40', onInput: e => { tiers[i] = e.target.value; paint(); } }),
        h('button', { class: 'icon-btn sm', title: 'Up', disabled: i === 0, onClick: () => swap(i - 1, i) }, ic(G.up)),
        h('button', { class: 'icon-btn sm', title: 'Down', disabled: i === tiers.length - 1, onClick: () => swap(i, i + 1) }, ic(G.down)),
        h('button', { class: 'icon-btn sm', title: 'Delete tier', disabled: tiers.length < 2, onClick: () => { tiers.splice(i, 1); colors.splice(i, 1); renderTiers(); } }, ic(G.close)))));
      addBtn.disabled = tiers.length >= 20;
      paint();
    }

    function dragRow(e) {
      if (e.button !== 0) return;
      e.preventDefault();
      const row = e.target.closest('.nb-tier');
      const scroller = listBox.closest('.modal-body');
      const y0 = e.clientY, s0 = scroller ? scroller.scrollTop : 0;
      row.classList.add('dragging');
      const sort = verticalSort([...listBox.children], row, scroller);
      const move = ev => sort.move(ev.clientY - y0 + ((scroller ? scroller.scrollTop : 0) - s0));
      const end = ev => {
        window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end);
        sort.end(ev.type === 'pointerup', (a, b) => {
          if (b !== a) { const [x] = tiers.splice(a, 1); tiers.splice(b, 0, x); }
          renderTiers();
        });
      };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
    }
    const addBtn = h('button', { class: 'btn small', title: 'Add tier', onClick: () => { tiers.push(Store.newTierName(tiers)); colors.push(Store.nextColor(colors, palColors())); renderTiers(); } }, ic(G.add), h('span', null, 'Add'));

    function renderLook() {
      const c = lookControls(() => look, set);
      namesBox.innerHTML = ''; U.append(namesBox, c.names);
      lookBox.innerHTML = '';
      U.append(lookBox, [
        h('div', { class: 'field-label' }, 'What cards have'),
        h('div', { class: 'nb-fields' }, BOARD_FIELDS.map(([k, label]) => UI.check(label, !look.hide[k], on => set({ hide: Object.assign({}, look.hide, { [k]: !on }) })))),
        c.shape, c.labels, c.board, c.captions, c.extra,
        boardFonts(key => ({ get: () => look[key], set: v => { look[key] = v; } }))]);
    }
    const renderAll = () => { renderOpts(); renderLook(); renderTiers(); };
    U.append(advBox, [
      h('div', { class: 'field-label' }, 'Tiers from top to bottom'), listBox,
      h('div', { class: 'nb-tier-btns' }, addBtn,
        h('button', { class: 'btn small', title: 'Tier names in reverse order, colors stay in place', onClick: () => { tiers.reverse(); renderTiers(); } }, ic(G.sync), h('span', null, 'Flip tiers')),
        h('button', { class: 'btn small', title: 'Colors in reverse order, names stay in place', onClick: () => { colors.reverse(); renderTiers(); } }, ic(G.color), h('span', null, 'Flip colors'))),
      h('div', { class: 'muted small' }, 'Colors go from top to bottom. Click a circle to pick your own. You can change all of it later on the board.'),
      lookBox]);

    let creating = false;
    const create = async () => {
      if (creating) return;
      creating = true;
      const custom = Object.assign({ from: fromSel.value, tiers: tiers.map(x => x.trim() || '?'), colors: colors.slice() }, look), { cover, bg } = pics;
      try {
        if (cover.file) Object.assign(custom, { cover: await Img.save(cover.file, PIC_OPTS) }, cover.opts);
        if (bg.file) custom.bg = Object.assign({ image: await Img.save(bg.file, PIC_OPTS) }, bg.opts);
      } catch (e) { UI.toast('Could not process the image', { type: 'error' }); }
      Store.createBoard(title.value.trim() || I18n.t('New tier list'), tpl, pal, custom);
      m.close();
    };
    title.addEventListener('keydown', e => { if (e.key === 'Enter') create(); });
    const m = UI.modal({
      title: 'New board', wide: true, cls: 'look-modal nb-modal',
      body: h('div', { class: 'look-grid' },
        h('div', { class: 'look-main look-box' },
          h('label', { class: 'field-label' }, 'Title|name'), title,
          h('label', { class: 'field-label' }, 'Tier template'), tplBox,
          boards.length ? h('label', { class: 'range' }, h('span', null, 'Tiers and look from board'), fromSel) : null,
          h('label', { class: 'field-label' }, 'Palette'), palBox,
          namesBox,
          h('details', { class: 'nb-pics-wrap' }, h('summary', null, ic(G.pic), ' ', h('span', null, 'Background and cover')), picsBox),
          h('button', { class: 'btn ghost small nb-adv-toggle', onClick: () => advBox.classList.toggle('hidden') }, ic(G.settings), ' Advanced settings'),
          advBox),
        h('div', { class: 'look-side' }, view.el)),
      footer: [h('button', { class: 'btn', onClick: () => m.close() }, 'Cancel'), h('button', { class: 'btn primary', onClick: create }, 'Create')],
      onClose: () => Object.values(pics).forEach(p => { if (p.url) URL.revokeObjectURL(p.url); }),
    });
    if (m.closed) return;
    pickTemplate(tpl);
    renderPics();
    m.onPasteImage = file => setPic(pasteTo, file);
    setTimeout(() => title.focus(), 0);
  }

  function openMerge(preselect = []) {
    const s = Store.get();
    if (s.boards.length < 2) { UI.toast('At least two boards needed'); return; }
    const chosen = new Set(s.boards.length === 2 ? s.boards.map(b => b.id) : preselect.length ? preselect : [s.activeId]);
    let target = 'new', tierMode = 'label', dup = 'best';
    const list = h('div', { class: 'merge-list' }, s.boards.map(b => {
      const n = Object.keys(b.items).length;
      const cb = h('input', { type: 'checkbox', checked: chosen.has(b.id), onChange: e => { e.target.checked ? chosen.add(b.id) : chosen.delete(b.id); } });
      return h('label', { class: 'merge-row' }, cb, h('span', { class: 'merge-name' }, ic(U.boardIcon(b)), h('span', { own: b.title })), h('span', { class: 'muted small' }, n + ' ' + U.plural(n, 'card', 'cards', 'cards') + ' · ' + b.tiers.map(t => t.label).join(' ')));
    }));
    const radio = (name, opts, get, set) => h('div', { class: 'radio-group' }, opts.map(([v, l, hint]) => h('label', { class: 'radio' },
      h('input', { type: 'radio', name, checked: get() === v, onChange: () => set(v) }), h('span', null, h('b', null, l), hint ? h('span', { class: 'muted small' }, ': ', h('span', null, hint)) : null))));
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
        UI.toast(`Done: ${r.count} ${U.plural(r.count, 'card', 'cards', 'cards')}${r.merged ? `, duplicates merged: ${r.merged}` : ''}`, { action: UI.undo() });
      } }, 'Merge')],
    });
  }

  const keptImages = async () => new Set([...await Backup.images(), ...Store.referencedImages(), ...Store.undoImages()]);

  const COPY_KINDS = { day: 'daily', before: 'before data was replaced', sync: 'before loading from the cloud', cloud: 'what the cloud had', hand: 'made by hand' };
  function backupSection(redraw) {
    const list = Backup.list();
    const back = async x => {
      const how = await UI.choose([U.fmtTime(x.at) + '. ', h('span', null, 'How should it be restored?')], [
        { label: 'Add boards from the backup', value: 'add', hint: 'Current boards stay, boards from the backup appear next to them' },
        { label: 'Restore everything as it was', value: 'all', hint: 'Boards and tags are replaced with those from the backup. What you have now is saved as a backup too', cls: 'danger' },
      ], { title: 'Backup' });
      if (!how) return;
      try { await Backup.restore(x.at, how === 'add'); UI.toast('Data restored from the backup', { action: UI.undo() }); }
      catch (e) { UI.toast(e.message, { type: 'error' }); }
      redraw();
    };
    return h('section', { class: 'st-card' },
      h('h3', null, U.ic(U.G.history, 'tile'), 'Backups'),
      h('p', { class: 'muted small' }, 'The app saves a backup by itself once a day and before data gets replaced (import, loading from the cloud). Backups stay on this device only.'),
      list.length ? h('div', { class: 'bk-list' }, list.map(x => h('div', { class: 'bk-row' },
        h('b', { textContent: U.fmtTime(x.at) }), h('span', { class: 'muted small bk-kind' }, COPY_KINDS[x.kind]),
        h('span', { class: 'muted small' }, x.boards + ' ' + U.plural(x.boards, 'board', 'boards', 'boards') + ' · ' + x.cards + ' ' + U.plural(x.cards, 'card', 'cards', 'cards')), h('div', { class: 'spacer' }),
        h('button', { class: 'btn small', onClick: () => back(x) }, 'Restore…'),
        h('button', { class: 'icon-btn sm', title: 'Delete backup', onClick: async () => { await Backup.remove(x.at).catch(() => {}); redraw(); } }, ic(G.close))))) : null,
      h('div', { class: 'row gap wrap' }, h('button', { class: 'btn', onClick: async () => {
        const e = await Backup.make('hand').catch(() => null);
        UI.toast(e ? (list.some(x => x.at === e.at) ? 'There is already such a backup: nothing has changed since' : 'Backup saved') : 'Nothing to save yet');
        redraw();
      } }, ic(G.add), ' Make a backup now')));
  }

  function openStorage() {
    const body = h('div', { class: 'storage' });
    const m = UI.modal({ title: 'Storage and sync', wide: true, body, onClose: () => off() });
    const off = Sync.onStatus(() => draw());

    async function draw() {
      const s = Store.get(), items = Store.cardCount(s);
      let est = null;
      try { est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null; } catch (e) { est = null; }
      const F = Sync.Folder, G = Sync.GDrive;
      body.innerHTML = '';
      U.append(body, [
        h('section', { class: 'st-card' },
          h('h3', null, U.ic(U.G.folder, 'tile'), 'Local', h('span', { class: 'badge ok' }, 'always on')),
          h('p', null, `Boards: ${s.boards.length} · cards: ${items} · images: ${Store.referencedImages().size}` + (est ? ` · using ${U.fmtBytes(est.usage || 0)}` : '')),
          h('p', { class: 'muted small' }, 'Your data is saved on this device. To open it on another one, connect a cloud or a folder below.'),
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

        backupSection(draw),

        h('section', { class: 'st-card' },
          h('h3', null, U.ic(U.G.settings, 'tile'), 'Maintenance'),
          h('div', { class: 'row gap wrap' },
            h('button', { class: 'btn', onClick: async () => {
              try {
                const n = await Img.gc(await keptImages());
                UI.toast(n ? `Unused images removed: ${n}` : 'No unused images');
                draw();
              } catch (e) { UI.toast(e.message, { type: 'error' }); }
            } }, 'Clean up unused images')))]);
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

      onClose: () => { if (first && tg) DB.put('kv', 'storage:chosen', true).catch(() => {}); },
      body: [
        h('p', { class: 'confirm-text' }, tg ? 'Tier lists are always in the app. Sign in with Google and they will be the same on your phone and computer.'
          : 'Tier lists are always in the app. Below you can choose where to keep a copy: in Google (the same on all devices) or in a folder on disk.'),
        h('div', { class: 'opt-list' }, opts.map(o => h('button', { class: 'opt-row' + (D.path && o.path && o.path.toLowerCase() === D.path.toLowerCase() ? ' on' : ''), onClick: () => choose(o) },
          ic(iconOf(o.kind), 'tile'),
          h('div', { class: 'opt-text' },
            h('div', { class: 'opt-title' }, o.title),
            o.path ? h('div', { class: 'opt-path' }, o.path) : null,
            h('div', { class: 'opt-hint' }, o.hint)),
          o.badge && !(tg && o.kind === 'none') ? h('span', { class: 'badge ' + o.badge[1] }, o.badge[0]) : null,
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
      Sync.Tg.available ? h('p', { class: 'muted small' }, h('span', null, 'There is a program for Windows, macOS and Linux too. Sign in with the same Google account and your tier lists will be the same:'), ' ', extLink(RELEASES_URL, 'EasyTierLister')) : null,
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
    U.setTip(dot, { local: 'Local only', ok: 'Synced', busy: 'Syncing…', warn: 'Needs attention' }[st] || '');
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
    let picking = false;
    const newInp = h('input', { class: 'input grow', placeholder: 'New tag, e.g. songs' });
    newInp.addEventListener('keydown', e => { if (e.key === 'Enter') { Store.ensureTag(newInp.value); newInp.value = ''; } });
    function draw() {
      if (picking) return;
      const s = Store.get();
      const counts = Store.tagCounts(...s.boards);
      const focusedId = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.tagname;
      const adding = document.activeElement === newInp;
      body.innerHTML = '';
      body.append(
        h('p', { class: 'muted small' }, 'Tags are shared by all boards: #songs, #movies, #2026. You can search by them and merge boards with them. Add a tag in the card window or type “Title #tag”.'),
        h('div', { class: 'row gap' }, newInp, h('button', { class: 'btn primary', onClick: () => { Store.ensureTag(newInp.value); newInp.value = ''; } }, 'Add')),
        h('div', { class: 'tag-rows' }, s.tags.map(t => h('div', { class: 'tag-row' },
          Color.dot(t.color, c => { picking = true; Store.updateTag(t.id, { color: c }, 'tagcolor:' + t.id); }, { cls: 'tag-color', title: 'Tag color', onDone: () => { picking = false; draw(); } }),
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
      label.replaceChildren();
      U.append(label, [dir ? U.raw(dir) : 'Downloads (like a browser)']);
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
      label.replaceChildren();
      U.append(label, [n ? U.raw(n) : 'System default']);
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
        row(G.eyeOff, 'Compact tiers in blind mode', 'The rows get low, so unsorted cards are visible together with the tiers.', toggleSwitch(isLow(), setLow)),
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
        row(G.keyboard, touchOnly() ? 'Tips' : 'Shortcuts and tips', null, h('button', { class: 'btn', onClick: () => openHelp() }, 'Open')),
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

    const touch = touchOnly();
    const rows = touch ? [
      ['Tap a card', 'open: “why this place” notes, tags, links, image'],
      ['Hold a card', 'select it; then tap other cards to add them'],
      ['Hold and drag', 'move a card, a tier or a board in the list'],
      ['⋯ on a tier, or hold a board', 'menu: colors, sorting, statistics, board picture'],
      ['The eye above the board', 'blind mode: hide what is already in the tiers'],
    ] : [
      ['Ctrl+V', 'paste an image / links / a list of names (into unsorted)'],
      ['Drag & drop', 'cards between tiers; files and links from the browser right onto the board'],
      ['Click a card', 'select it; hold Ctrl or Shift to select several'],
      ['Right-click or double-click', 'open: “why this place” notes, tags, links, image'],
      ['Middle click', 'open the link of the card'],
      ['Right-click a tier or board', 'menu: colors, sorting, statistics, board picture'],
      ['1 … 9, 0', 'send the card under the mouse or the selected ones to the tier with that number; 0 sends to unsorted'],
      ['← ↑ ↓ →', 'move to the neighboring card'],
      ['Ctrl+A', 'select all cards'],
      ['Ctrl+C, Ctrl+X, Ctrl+D', 'copy, cut, duplicate the selected cards'],
      ['Ctrl+Z / Ctrl+Shift+Z', 'undo / redo'],
      ['Ctrl+F or /', 'filter'],
      ['Ctrl+Shift+F', 'search all boards'],
      ['N', 'new card'],
      ['B', 'card battle'],
      ['R', 'random card'],
      ['F', 'board only, no panels or buttons'],
      ['H', 'blind mode: hide what is already in the tiers'],
      ['← →', 'previous / next card in the card window'],
      ['Delete', 'delete the selected cards'],
      ['Esc', 'close window'],
    ];
    UI.modal({
      title: 'Tips', wide: true,
      body: [
        h('table', { class: 'help-table' }, rows.map(([a, c]) => h('tr', null, h('td', null, h(touch ? 'b' : 'kbd', { dir: 'auto' }, a)), h('td', null, c)))),
        h('p', { class: 'muted small' }, 'You can type “Title #tag” or “Title | link”. YouTube, Spotify, Steam, SoundCloud and Vimeo links get their title and cover on their own.'),
        h('p', null, h('button', { class: 'link-btn', onClick: filterHelp }, 'How to write a filter →')),
      ],
    });
  }

  function setupStatic() {
    $('#btn-new-board').addEventListener('click', openNewBoard);
    $('#btn-merge').addEventListener('click', () => openMerge());
    $('#btn-storage').addEventListener('click', openStorage);
    $('#btn-tags').addEventListener('click', openTags);
    $('#btn-settings').addEventListener('click', openSettings);
    $('#filter-mode').after(h('button', { id: 'filter-scope', class: 'btn scope-btn', title: 'Search all boards at once (Ctrl+Shift+F)', onClick: () => setSearchAll(!searchAll) }, ic(G.globe), h('span', null, ' All boards')));
    const systemTheme = () => { if (Store.get().settings.theme === 'system') { applyTheme(); renderBg(Store.board()); } };
    if (mqDark && mqDark.addEventListener) mqDark.addEventListener('change', systemTheme);
    Sync.Tg.on('themeChanged', systemTheme);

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

    $('#rate-one').addEventListener('click', () => Tools.rate(matchSet && [...matchSet]));

    const main = $('#main');
    main.addEventListener('click', e => {
      if (e.target.closest('a, button')) return;

      if (Date.now() - clickGuard < 350) { clickGuard = 0; return; }
      const c = cardAt(e.target);
      if (!c) {

        if (sel.size && !e.target.closest('.sel-bar, input, textarea, [contenteditable], .tier-label, .tier-tools')) clearSelection();
        return;
      }
      const id = c.dataset.id;
      if (lastPointer !== 'mouse') { if (sel.size) selectCard(id, { toggle: true }); else openItem(id); return; }
      selectCard(id, { toggle: e.ctrlKey || e.metaKey || multiSel, range: e.shiftKey });
    });
    main.addEventListener('dblclick', e => {
      const c = cardAt(e.target);
      if (c && lastPointer === 'mouse') { if (window.getSelection) window.getSelection().removeAllRanges(); openItem(c.dataset.id); }
    });

    main.addEventListener('mousedown', e => { if (e.shiftKey && e.target.closest('.card')) e.preventDefault(); });
    main.addEventListener('mouseover', e => {
      const c = e.target.closest('.card');
      if (!c || lastPointer !== 'mouse' || document.body.classList.contains('is-dragging')) return;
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
      if (e.key === ' ') { e.preventDefault(); if (!e.repeat) selectCard(c.dataset.id, { toggle: true }); }
      if (e.key === 'Delete' && !sel.size) { e.preventDefault(); Store.deleteItems([c.dataset.id]); UI.toast('Card deleted', { action: UI.undo() }); }
    });

    const linkOf = e => { const c = e.button === 1 && !e.target.closest('a') ? cardAt(e.target) : null, it = c && Store.board().items[c.dataset.id]; return it && it.links.length ? U.safeUrl(it.links[0].url) : null; };
    main.addEventListener('mousedown', e => { if (linkOf(e)) e.preventDefault(); });
    main.addEventListener('auxclick', e => { const url = linkOf(e); if (url) { e.preventDefault(); Sync.openExternal(url); } });

    let mx = 0, my = 0;
    main.addEventListener('pointermove', e => { if (e.screenX !== mx || e.screenY !== my) { mx = e.screenX; my = e.screenY; byArrows = false; } }, { passive: true });

    const find = $('#board-find');
    find.addEventListener('input', () => renderSidebar(Store.get()));
    find.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.stopPropagation(); find.value = ''; renderSidebar(Store.get()); find.blur(); }
      if (e.key === 'Enter') { const first = $('#board-list .board-link'); if (find.value.trim() && first) { first.click(); find.value = ''; renderSidebar(Store.get()); } }
    });
    $('#board-scroll').addEventListener('scroll', () => UI.hideTip(), { passive: true });

    document.addEventListener('keydown', e => {
      const t = UI.top();
      if (t && t.onKey && t.onKey(e)) { e.preventDefault(); return; }
      if (t || UI.isMenuOpen()) return;
      if (U.isActivation(e)) return;
      const typing = U.isTyping(e.target);
      const mod = e.ctrlKey || e.metaKey;
      const once = fn => { e.preventDefault(); if (!e.repeat) fn(); };
      if (view === 'battle' && battleCtl && !mod && battleCtl.onKey(e)) { e.preventDefault(); return; }
      if (view === 'battle' && e.key === 'Escape') { setView('board'); return; }
      if (view === 'battle' && battleCtl && mod && !e.shiftKey && !typing && e.code === 'KeyZ' && battleCtl.undoByKey()) { e.preventDefault(); return; }
      if (view === 'board' && !typing && !e.defaultPrevented) {
        if (e.key === 'Escape' && (clearSelection() || setShow(false))) return;
        const d = digitOf(e);
        if (d >= 0 && sendByKey(d)) { e.preventDefault(); return; }
        if (/^Arrow/.test(e.key) && !mod && !e.altKey && !e.shiftKey && stepCard(e.key)) { e.preventDefault(); return; }
        if (mod && e.code === 'KeyX' && sel.size) { e.preventDefault(); cutSelected(); return; }
        if (mod && e.code === 'KeyD') { once(duplicateSelected); return; }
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
        else if (e.code === 'KeyN' && view === 'board') once(() => addEmptyCard(hoverZone));
        else if (e.code === 'KeyH') once(toggleBlind);
        else if (e.code === 'KeyF' && view === 'board') once(() => setShow(!showOnly));
        else if (e.code === 'KeyR' && view === 'board' && Object.keys(Store.board().items).length) once(() => Tools.random(matchSet && [...matchSet]));
        else if (e.code === 'KeyB') once(() => { if (view === 'battle') setView('board'); else openBattle(matchSet && matchSet.size >= 2 ? [...matchSet] : null, 'By filter'); });
        else if (e.key === '?') once(openHelp);
      }
    });

    if (!/Android/i.test(navigator.userAgent)) window.addEventListener('keydown', e => { if (e.isComposing || e.keyCode === 229) e.stopPropagation(); }, true);
    window.addEventListener('beforeunload', () => Store.flush());
    window.addEventListener('pagehide', () => Store.flush());
    document.addEventListener('visibilitychange', () => { if (document.hidden) Store.flush(); });
  }

  function relang() {
    for (const k in sigs) sigs[k] = null;
    cardCache.clear(); tierCache.clear();
    viewSeg = null; addTierBtn = null; poolEmpty = null;
    if (battleCtl && battleCtl.redraw) battleCtl.redraw();
    if (zoomVal) zoomVal.textContent = zoomLabel(getZoom());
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
    watchBars();
    setupZoom();
    Store.on(reason => { scheduleRender(reason); if (reason !== 'active') updateTagDatalist(); });
    Sync.onStatus(renderSyncState);
    render();
    mark('render');
    setupCloseGuard();
    setupTgBack();
    Updates.start();
    if (Sync.Native.available) {
      Sync.Native.call('getNative').then(info => {
        nativeInfo = info;
        document.documentElement.dataset.gpu = info && info.gpu === false ? 'off' : 'on';
      }).catch(() => {});
    }
    updateTagDatalist();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

    Backup.init().then(keptImages).then(ids => Img.gc(ids)).catch(e => console.warn(e));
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

  function setupTgBack() {
    const bb = Sync.Tg.available && Sync.Tg.webApp.BackButton;
    if (!bb) return;
    const has = c => document.body.classList.contains(c), layer = () => UI.isMenuOpen() || !!UI.top();
    let shown = false;
    const sync = () => {
      const on = layer() || has('sidebar-open') || has('show-mode') || has('has-selection') || view !== 'board';
      if (on === shown) return;
      shown = on;
      try { if (on) bb.show(); else bb.hide(); } catch (e) {  }
    };
    try {
      bb.onClick(() => {
        if (!layer() && has('sidebar-open')) document.body.classList.remove('sidebar-open');
        else document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      });
    } catch (e) { return; }

    const watch = new MutationObserver(sync), cls = { attributes: true, attributeFilter: ['class'] };
    watch.observe(document.body, Object.assign({ childList: true }, cls));
    watch.observe($('#modal-root'), { childList: true });
    watch.observe($('#view-battle'), cls);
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

  return { askNickname, applyZoom, getZoom, init, openItem, tierPickButtons, calmBoard, hidden, touchOnly, toggleBlind, beforeClose, setFilter, addFromText, addImages, render, openStorage, openStorageSetup, openGoogleKeySetup, openSettings, openPrivacy, openWipe };
})();

App.init();

