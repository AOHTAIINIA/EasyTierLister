'use strict';
/* Состояние приложения: доски, тиры, карточки, теги. Undo/redo, автосохранение. */
const Store = (() => {
  const TIER_PALETTES = {
    classic: { name: 'Классика', colors: ['#ff7f7f', '#ffbf7f', '#ffdf7f', '#ffff7f', '#bfff7f', '#7fff7f', '#7fffff', '#7fbfff', '#bf7fff', '#ff7fdf'] },
    neon: { name: 'Неон', colors: ['#ff2e88', '#ff8a00', '#ffe600', '#39ff14', '#00e5ff', '#4d7cff', '#a64dff', '#ff4dd8', '#ff5e5e', '#00ffa3'] },
    pastel: { name: 'Пастель', colors: ['#f8b4c4', '#f9cfa8', '#f7e6a3', '#c9eab1', '#aee0e8', '#b9c6f2', '#d6bff2', '#f2bfe6', '#e8d5c4', '#cfe8d5'] },
    sunset: { name: 'Закат', colors: ['#ff4e6a', '#ff6f59', '#ff9152', '#ffb35c', '#ffd27a', '#d9a7e0', '#ab8ff0', '#7f86f5', '#5f9cf5', '#4fc1e9'] },
    ocean: { name: 'Океан', colors: ['#00c2ff', '#00a6e0', '#1f8bd6', '#3d6fcc', '#5a58c0', '#7547b0', '#8f3aa0', '#a8318f', '#bd2b7c', '#d02a69'] },
    mono: { name: 'Монохром', colors: ['#f4f4f6', '#dcdce2', '#c2c2cc', '#a8a8b4', '#8e8e9c', '#757584', '#5d5d6c', '#474756', '#353542', '#262630'] },
  };

  const TEMPLATES = {
    classic: { name: 'Классика S-F', tiers: ['S', 'A', 'B', 'C', 'D', 'F'] },
    top10: { name: 'Топ-10', tiers: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'] },
    stars: { name: 'Звёзды', tiers: ['★★★★★', '★★★★', '★★★', '★★', '★'] },
    yesno: { name: 'Да / Может / Нет', tiers: ['Да', 'Может быть', 'Нет'] },
    feelings: { name: 'Эмоции', tiers: ['Шедевр', 'Люблю', 'Норм', 'Так себе', 'Мимо'] },
    empty: { name: 'Один тир', tiers: ['Тир 1'] },
  };

  const TAG_COLORS = ['#ff6b6b', '#ffa94d', '#ffd43b', '#69db7c', '#38d9a9', '#4dabf7', '#748ffc', '#b197fc', '#f783ac', '#adb5bd'];

  let state = null;
  const listeners = new Set();
  let undoStack = [], redoStack = [];
  let lastUndoKey = null, lastUndoTime = 0;

  const saveNow = async () => {
    try {
      await DB.put('kv', 'state', state);
      savedListeners.forEach(fn => fn());
    } catch (e) {
      console.error(e);
      if (window.UI) UI.toast('Не удалось сохранить: ' + e.message, { type: 'error' });
    }
  };
  const save = U.debounce(saveNow, 250);
  const savedListeners = new Set();

  /* ---------- конструкторы ---------- */
  function makeTier(label, color) { return { id: U.uid('t_'), label, color, items: [] }; }

  // labels - свои тиры сверху вниз (расширенные настройки новой доски), иначе тиры шаблона
  function makeBoard(title, tpl = 'classic', palette = 'classic', labels = null) {
    const t = TEMPLATES[tpl] || TEMPLATES.classic;
    const pal = paletteColors(palette);
    const now = Date.now();
    return {
      id: U.uid('b_'), title: title || I18n.t('Новый тирлист'), subtitle: '', description: '', emoji: '', icon: 'star',
      cover: null, coverPos: 50, coverHeight: 'm',
      bg: { image: null, preset: 'none', color: '', dim: 0.6, blur: 0 },
      accent: '#6EDC9C', captions: 'always', cardSize: 96, labelWidth: 96, labelStyle: 'soft',
      tiers: (labels || t.tiers.map(I18n.t)).map((label, i) => makeTier(label, pal[i % pal.length])),
      pool: [], items: {}, createdAt: now, updatedAt: now,
    };
  }

  function makeItem(d = {}) {
    return Object.assign({
      id: U.uid('i_'), title: '', image: null, imageUrl: null, note: '', links: [], tags: [],
      rating: 1000, wins: 0, losses: 0, draws: 0, battles: 0, picks: 0, cups: 0, createdAt: Date.now(),
    }, d, { id: d.id || U.uid('i_') });
  }

  function defaultState() {
    const s = {
      v: 1, boards: [], activeId: null, tags: [], savedFilters: [],
      settings: { theme: 'dark', filterMode: 'dim', sidebar: true },
      updatedAt: Date.now(),
    };
    const b = makeBoard(I18n.t('Мой первый тирлист'));
    b.subtitle = I18n.t('Вставьте картинку через Ctrl+V или перетащите файлы');
    b.starter = true; // стартовая доска: пока её не трогали, она не уходит в облако
    s.boards.push(b);
    s.activeId = b.id;
    s.tags = [
      { id: U.uid('g_'), name: I18n.t('песни'), color: TAG_COLORS[7] },
      { id: U.uid('g_'), name: I18n.t('фильмы'), color: TAG_COLORS[0] },
      { id: U.uid('g_'), name: I18n.t('игры'), color: TAG_COLORS[5] },
    ];
    return s;
  }

  // Статистика битв: рейтинг - конечное число, счётчики - целые неотрицательные
  const COUNTERS = ['wins', 'losses', 'draws', 'battles', 'picks', 'cups'];
  // Карточка из чужого файла или облака: только http(s)-ссылки, картинки с правильным id и числа в статистике
  function cleanItem(it) {
    it.links = (Array.isArray(it.links) ? it.links : []).filter(l => l && U.safeUrl(l.url));
    it.rating = Number.isFinite(it.rating) ? Math.round(it.rating) : 1000;
    COUNTERS.forEach(k => { it[k] = Number.isInteger(it[k]) && it[k] > 0 ? it[k] : 0; });
    if (!U.validImgId(it.image)) it.image = null;
    if (it.imageUrl && !U.safeUrl(it.imageUrl)) it.imageUrl = null;
    return it;
  }

  // План раскладки по итогам битвы: { counts: { idТира: сколько карточек }, rest: куда остальные ('pool' или id тира) }.
  // Из чужого файла или облака берём только целые числа и существующие тиры
  function cleanPlan(p, tiers) {
    if (!p || typeof p !== 'object' || !p.counts || typeof p.counts !== 'object') return null;
    const counts = {};
    tiers.forEach(t => { const v = p.counts[t.id]; if (Number.isInteger(v) && v > 0) counts[t.id] = Math.min(v, 100000); });
    return { counts, rest: p.rest === 'pool' || tiers.some(t => t.id === p.rest) ? p.rest : null };
  }

  // Достраиваем отсутствующие поля (миграция / импорт)
  function normalize(s) {
    const d = defaultState();
    s = Object.assign({}, { v: 1, tags: [], savedFilters: [], settings: d.settings }, s);
    s.settings = Object.assign({}, d.settings, s.settings);
    if (!Array.isArray(s.boards) || !s.boards.length) { s.boards = d.boards; s.activeId = d.activeId; }
    s.boards = s.boards.map(b => {
      const base = makeBoard(b.title);
      const nb = Object.assign(base, b);
      nb.icon = U.boardIconKey(b);
      nb.bg = Object.assign(makeBoard().bg, b.bg || {});
      nb.items = nb.items || {};
      nb.pool = (nb.pool || []).filter(id => nb.items[id]);
      nb.tiers = (nb.tiers || []).map(t => Object.assign({ id: U.uid('t_'), label: '?', color: '#999', items: [] }, t));
      nb.tiers.forEach(t => { t.items = t.items.filter(id => nb.items[id]); });
      for (const id in nb.items) nb.items[id] = cleanItem(makeItem(Object.assign({}, nb.items[id], { id })));
      nb.battlePlan = cleanPlan(nb.battlePlan, nb.tiers);
      if (!U.validImgId(nb.cover)) nb.cover = null;
      if (!U.validImgId(nb.bg.image)) nb.bg.image = null;
      // карточки, потерявшие место, - в неразобранное
      const placed = new Set(nb.pool);
      nb.tiers.forEach(t => t.items.forEach(id => placed.add(id)));
      for (const id in nb.items) if (!placed.has(id)) nb.pool.push(id);
      return nb;
    });
    if (!s.boards.find(b => b.id === s.activeId)) s.activeId = s.boards[0].id;
    s.updatedAt = s.updatedAt || Date.now();
    return s;
  }

  /* ---------- ядро ---------- */
  async function load() {
    let s = null;
    try { s = await DB.get('kv', 'state'); } catch (e) { console.error(e); }
    state = normalize(s || defaultState());
    if (!s) await saveNow();
    return state;
  }

  const get = () => state;
  const on = fn => { listeners.add(fn); return () => listeners.delete(fn); };
  const onSaved = fn => { savedListeners.add(fn); return () => savedListeners.delete(fn); };
  const emit = reason => listeners.forEach(fn => { try { fn(reason); } catch (e) { console.error(e); } });

  function update(fn, opts = {}) {
    if (opts.undo !== false) {
      const key = opts.undo || null;
      const now = Date.now();
      if (!(key && key === lastUndoKey && now - lastUndoTime < 2500)) {
        undoStack.push(JSON.stringify(state));
        if (undoStack.length > 80) undoStack.shift();
        redoStack = [];
      }
      lastUndoKey = key; lastUndoTime = now;
    }
    const r = fn(state);
    if (!opts.keepStamp) {
      state.updatedAt = Date.now();
      if (opts.board !== false) { const b = board(); if (b) { b.updatedAt = state.updatedAt; delete b.starter; } }
    }
    emit(opts.reason || 'update');
    save();
    return r;
  }

  // Никнейм не участвует в отмене: Ctrl+Z правки доски его не откатывает
  // Отмена откатывает доски, теги и свои палитры, но не настройки (тему, никнейм и т. п.)
  function restore(json) {
    const settings = state.settings;
    state = JSON.parse(json);
    const palettes = state.settings.palettes;
    state.settings = Object.assign({}, settings);
    if (palettes === undefined) delete state.settings.palettes; else state.settings.palettes = palettes;
  }

  function undo() {
    if (!undoStack.length) return false;
    redoStack.push(JSON.stringify(state));
    restore(undoStack.pop());
    state.updatedAt = Date.now();
    lastUndoKey = null;
    emit('undo'); save();
    return true;
  }

  function redo() {
    if (!redoStack.length) return false;
    undoStack.push(JSON.stringify(state));
    restore(redoStack.pop());
    state.updatedAt = Date.now();
    lastUndoKey = null;
    emit('redo'); save();
    return true;
  }

  function replaceState(s, { keepStamp = false } = {}) {
    undoStack.push(JSON.stringify(state));
    redoStack = [];
    state = normalize(JSON.parse(JSON.stringify(s)));
    if (!keepStamp) state.updatedAt = Date.now();
    emit('replace'); save();
  }

  /* ---------- выборки ---------- */
  const board = (id) => state && (state.boards.find(b => b.id === (id || state.activeId)) || state.boards[0]);
  const tag = id => state.tags.find(t => t.id === id);
  const tagByName = name => state.tags.find(t => U.norm(t.name) === U.norm(name));

  function locate(b, itemId) {
    for (const t of b.tiers) {
      const i = t.items.indexOf(itemId);
      if (i >= 0) return { zone: t.id, list: t.items, index: i, tier: t, tierIndex: b.tiers.indexOf(t) };
    }
    const i = b.pool.indexOf(itemId);
    if (i >= 0) return { zone: 'pool', list: b.pool, index: i, tier: null, tierIndex: -1 };
    return null;
  }

  function zoneList(b, zone) {
    if (zone === 'pool') return b.pool;
    const t = b.tiers.find(x => x.id === zone);
    return t ? t.items : b.pool;
  }

  // Порядок карточек на доске (тиры сверху вниз, затем неразобранное)
  function orderedIds(b) {
    const out = [];
    b.tiers.forEach(t => out.push(...t.items));
    out.push(...b.pool);
    return out;
  }

  // Все картинки, на которые ссылается состояние (по умолчанию текущее)
  function referencedImages(s = state) {
    const set = new Set();
    for (const b of (s && s.boards) || []) {
      set.add(b.cover);
      if (b.bg) set.add(b.bg.image);
      for (const id in b.items || {}) set.add(b.items[id].image);
    }
    for (const id of set) if (!U.validImgId(id)) set.delete(id);
    return set;
  }

  /* ---------- доски ---------- */
  // custom (расширенные настройки): { tiers: [названия сверху вниз], captions, labelStyle, cardSize }
  function createBoard(title, tpl, palette, custom = null) {
    return update(s => {
      const labels = custom && Array.isArray(custom.tiers) ? custom.tiers.map(x => String(x).slice(0, 40)).filter(Boolean).slice(0, 20) : [];
      const b = makeBoard(title, tpl, palette, labels.length ? labels : null);
      if (custom) {
        if (['always', 'hover', 'none'].includes(custom.captions)) b.captions = custom.captions;
        if (['soft', 'solid', 'line'].includes(custom.labelStyle)) b.labelStyle = custom.labelStyle;
        if (Number.isFinite(custom.cardSize)) b.cardSize = U.clamp(Math.round(custom.cardSize), 56, 180);
      }
      s.boards.unshift(b);
      s.activeId = b.id;
      return b.id;
    }, { board: false });
  }

  function setActive(id) {
    if (state.activeId === id) return;
    state.activeId = id;
    emit('active'); save();
  }

  function updateBoard(patch, undoKey) {
    update(() => { Object.assign(board(), typeof patch === 'function' ? patch(board()) : patch); }, { undo: undoKey });
  }

  function deleteBoard(id) {
    update(s => {
      s.boards = s.boards.filter(b => b.id !== id);
      if (!s.boards.length) s.boards.push(makeBoard(I18n.t('Новый тирлист')));
      if (!s.boards.find(b => b.id === s.activeId)) s.activeId = s.boards[0].id;
    }, { board: false });
  }

  function cloneBoard(b, title) {
    const c = JSON.parse(JSON.stringify(b));
    c.id = U.uid('b_');
    c.title = title || (b.title + I18n.t(' (копия)'));
    c.createdAt = c.updatedAt = Date.now();
    // новые id тиров/карточек, чтобы копии были независимы
    const map = {};
    const items = {};
    for (const id in c.items) { const nid = U.uid('i_'); map[id] = nid; items[nid] = Object.assign(c.items[id], { id: nid }); }
    c.items = items;
    const tmap = {};
    c.tiers.forEach(t => { const nid = U.uid('t_'); tmap[t.id] = nid; t.id = nid; t.items = t.items.map(id => map[id]).filter(Boolean); });
    if (c.battlePlan && c.battlePlan.counts) {
      const counts = {};
      for (const tid in c.battlePlan.counts) if (tmap[tid]) counts[tmap[tid]] = c.battlePlan.counts[tid];
      c.battlePlan = { counts, rest: c.battlePlan.rest === 'pool' ? 'pool' : tmap[c.battlePlan.rest] || null };
    }
    c.pool = c.pool.map(id => map[id]).filter(Boolean);
    return c;
  }

  function duplicateBoard(id) {
    return update(s => {
      const src = board(id);
      const c = cloneBoard(src);
      s.boards.splice(s.boards.indexOf(src) + 1, 0, c);
      s.activeId = c.id;
      return c.id;
    }, { board: false });
  }

  function moveBoard(id, dir) {
    update(s => {
      const i = s.boards.findIndex(b => b.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= s.boards.length) return;
      [s.boards[i], s.boards[j]] = [s.boards[j], s.boards[i]];
    }, { board: false });
  }

  /* ---------- карточки ---------- */
  function addItems(items, zone = 'pool', index = null) {
    return update(() => {
      const b = board();
      const list = zoneList(b, zone);
      const ids = items.map(d => { const it = makeItem(d); b.items[it.id] = it; return it.id; });
      if (index == null || index >= list.length) list.push(...ids); else list.splice(Math.max(0, index), 0, ...ids);
      return ids;
    });
  }

  function moveItem(itemId, zone, index = null) {
    update(() => {
      const b = board();
      const loc = locate(b, itemId);
      if (!loc) return;
      const target = zoneList(b, zone);
      if (index != null && loc.list === target && loc.index < index) index--;
      loc.list.splice(loc.index, 1);
      if (index == null) target.push(itemId);
      else target.splice(U.clamp(index, 0, target.length), 0, itemId);
    });
  }

  function updateItem(id, patch, undoKey) {
    update(() => {
      const it = board().items[id];
      if (it) Object.assign(it, typeof patch === 'function' ? patch(it) : patch);
    }, { undo: undoKey });
  }

  function deleteItems(ids) {
    update(() => {
      const b = board();
      for (const id of ids) {
        const loc = locate(b, id);
        if (loc) loc.list.splice(loc.index, 1);
        delete b.items[id];
      }
    });
  }

  function duplicateItem(id) {
    return update(() => {
      const b = board();
      const src = b.items[id];
      if (!src) return null;
      const it = makeItem(Object.assign(JSON.parse(JSON.stringify(src)), { id: null, title: src.title + I18n.t(' (копия)'), createdAt: Date.now() }));
      b.items[it.id] = it;
      const loc = locate(b, id);
      loc.list.splice(loc.index + 1, 0, it.id);
      return it.id;
    });
  }

  /* ---------- тиры ---------- */
  function addTier(label, afterId) {
    update(() => {
      const b = board();
      const pal = TIER_PALETTES.classic.colors;
      const t = makeTier(label || I18n.t('Новый'), pal[b.tiers.length % pal.length]);
      const i = afterId ? b.tiers.findIndex(x => x.id === afterId) : -1;
      if (i >= 0) b.tiers.splice(i + 1, 0, t); else b.tiers.push(t);
    });
  }

  function updateTier(id, patch, undoKey) {
    update(() => { const t = board().tiers.find(x => x.id === id); if (t) Object.assign(t, patch); }, { undo: undoKey });
  }

  function moveTier(id, dir) {
    const ts = board().tiers;
    const i = ts.findIndex(t => t.id === id), j = i + dir;
    if (i >= 0 && j >= 0 && j < ts.length) moveTierTo(id, j);
  }

  // Поставить тир на место index (считая без него самого) - перетаскивание за плашку
  function moveTierTo(id, index) {
    update(() => {
      const ts = board().tiers;
      const i = ts.findIndex(t => t.id === id);
      if (i < 0) return;
      const [t] = ts.splice(i, 1);
      ts.splice(Math.max(0, Math.min(index, ts.length)), 0, t);
    });
  }

  function clearTier(id) {
    update(() => {
      const b = board();
      const t = b.tiers.find(x => x.id === id);
      if (!t) return;
      b.pool.push(...t.items);
      t.items = [];
    });
  }

  function deleteTier(id) {
    update(() => {
      const b = board();
      const t = b.tiers.find(x => x.id === id);
      if (!t) return;
      b.pool.unshift(...t.items);
      b.tiers = b.tiers.filter(x => x.id !== id);
    });
  }

  // Встроенные палитры и свои (свои лежат в настройках и синхронизируются; ключ 'u:<id>')
  const HEX = U.HEX;
  function palettes() {
    const out = Object.assign({}, TIER_PALETTES);
    const own = state && state.settings && Array.isArray(state.settings.palettes) ? state.settings.palettes : [];
    own.forEach(p => {
      const colors = p && Array.isArray(p.colors) ? p.colors.filter(c => HEX.test(c)) : [];
      if (p && p.id && colors.length) out['u:' + p.id] = { name: String(p.name || '').slice(0, 40), colors, custom: true };
    });
    return out;
  }
  const paletteColors = name => (palettes()[name] || TIER_PALETTES.classic).colors;
  function savePalette(name, colors) {
    const id = U.uid('p');
    update(s => {
      s.settings.palettes = (Array.isArray(s.settings.palettes) ? s.settings.palettes : [])
        .concat({ id, name: String(name).trim().slice(0, 40), colors: colors.filter(c => HEX.test(c)).slice(0, 20) });
    }, { board: false });
    return 'u:' + id;
  }
  function deletePalette(key) {
    const id = String(key).replace(/^u:/, '');
    update(s => { s.settings.palettes = (s.settings.palettes || []).filter(p => p.id !== id); }, { board: false });
  }

  function applyPalette(name) {
    const pal = paletteColors(name);
    update(() => { board().tiers.forEach((t, i) => { t.color = pal[i % pal.length]; }); });
  }

  /* ---------- теги ---------- */
  function ensureTag(name) {
    name = String(name || '').trim().replace(/^#/, '');
    if (!name) return null;
    const ex = tagByName(name);
    if (ex) return ex.id;
    const t = { id: U.uid('g_'), name, color: TAG_COLORS[state.tags.length % TAG_COLORS.length] };
    update(s => { s.tags.push(t); }, { board: false });
    return t.id;
  }

  function updateTag(id, patch) { update(() => { const t = tag(id); if (t) Object.assign(t, patch); }, { board: false }); }

  function deleteTag(id) {
    update(s => {
      s.tags = s.tags.filter(t => t.id !== id);
      for (const b of s.boards) for (const iid in b.items) b.items[iid].tags = b.items[iid].tags.filter(x => x !== id);
    }, { board: false });
  }

  function toggleItemTag(itemId, tagId) {
    updateItem(itemId, it => ({ tags: it.tags.includes(tagId) ? it.tags.filter(x => x !== tagId) : [...it.tags, tagId] }));
  }

  /* ---------- битва (Elo) ---------- */
  // score: 1 - победил A, 0 - победил B, 0.5 - ничья.
  // Царь горы (раунды): pick - выбранному +1 к выборам (кубок за турнир начисляет сама битва)
  function recordBattle(aId, bId, score, { pick = false } = {}) {
    update(() => {
      const b = board();
      const A = b.items[aId], B = b.items[bId];
      if (!A || !B) return;
      const ea = 1 / (1 + Math.pow(10, (B.rating - A.rating) / 400));
      const kA = A.battles < 10 ? 40 : 24, kB = B.battles < 10 ? 40 : 24;
      A.rating = Math.round(A.rating + kA * (score - ea));
      B.rating = Math.round(B.rating + kB * ((1 - score) - (1 - ea)));
      A.battles++; B.battles++;
      if (score === 1) { A.wins++; B.losses++; } else if (score === 0) { B.wins++; A.losses++; } else { A.draws++; B.draws++; }
      if (pick && score !== 0.5) (score === 1 ? A : B).picks++;
    }, { undo: 'battle' });
  }

  function restoreStats(snapshots) {
    update(() => {
      const b = board();
      snapshots.forEach(s => { if (b.items[s.id]) Object.assign(b.items[s.id], s); });
    }, { undo: 'battle' });
  }

  function resetRatings(ids) {
    update(() => {
      const b = board();
      ids.forEach(id => { const it = b.items[id]; if (it) Object.assign(it, { rating: 1000, wins: 0, losses: 0, draws: 0, battles: 0, picks: 0, cups: 0 }); });
    });
  }

  // Сколько карточек в каждый из k тиров, всего n. mode: 'equal' | 'pyramid' (мало сверху) | 'bell' (больше в середине)
  function tierCounts(n, k, mode = 'equal') {
    if (!k) return [];
    let weights;
    if (mode === 'pyramid') weights = Array.from({ length: k }, (_, i) => i + 1);
    else if (mode === 'bell') weights = Array.from({ length: k }, (_, i) => { const c = (k - 1) / 2; return Math.exp(-((i - c) ** 2) / (2 * Math.max(1, k / 4) ** 2)); });
    else weights = Array.from({ length: k }, () => 1);
    const sum = weights.reduce((a, x) => a + x, 0);
    const raw = weights.map(w => (w / sum) * n);
    const counts = raw.map(Math.floor);
    let rest = n - counts.reduce((a, x) => a + x, 0);
    raw.map((r, i) => [r - Math.floor(r), i]).sort((a, c) => c[0] - a[0]).forEach(([, i]) => { if (rest > 0) { counts[i]++; rest--; } });
    return counts;
  }

  /* ---------- раскладка по итогам битвы ---------- */
  // План доски для n участников: сохранённый или «пирамида» (остальные - в нижний тир)
  function battlePlan(b, n) {
    const p = b.battlePlan;
    const last = b.tiers.length ? b.tiers[b.tiers.length - 1].id : 'pool';
    if (p && p.counts) return { saved: true, tiers: b.tiers.map(t => ({ id: t.id, n: p.counts[t.id] || 0 })), rest: p.rest || last };
    const c = tierCounts(n, b.tiers.length, 'pyramid');
    return { saved: false, tiers: b.tiers.map((t, i) => ({ id: t.id, n: c[i] })), rest: last };
  }
  // Куда попадает карточка с каждого места 0..n-1: тиры плана сверху вниз, после них - «остальные»
  function planZones(b, n) {
    const plan = battlePlan(b, n);
    const zones = [];
    plan.tiers.forEach(t => { for (let i = 0; i < t.n && zones.length < n; i++) zones.push(t.id); });
    while (zones.length < n) zones.push(plan.rest);
    return zones;
  }
  // Где сейчас лежат карточки: чтобы вернуть доску как было
  function placesOf(ids) {
    const b = board(), o = {};
    ids.forEach(id => { const loc = locate(b, id); if (loc) o[id] = { zone: loc.zone, index: loc.index }; });
    return o;
  }
  // Разложить участников битвы: order - найденные места по порядку, они идут в тиры по плану (в начало тира);
  // null в order - место ещё разыгрывается, карточки этого места пока остаются, где были.
  // finished - игра закончена: остальные участники продолжают план по рейтингу. Иначе они возвращаются туда, где были (origin)
  function applyBattleLayout({ ids, order, origin = {}, finished = false }) {
    update(() => {
      const b = board();
      const live = ids.filter(id => b.items[id]);
      const set = new Set(live);
      let seq = order.filter(id => id === null || set.has(id));
      if (finished) {
        seq = seq.filter(Boolean);
        const inSeq = new Set(seq);
        seq = seq.concat(live.filter(id => !inSeq.has(id)).sort((x, y) => b.items[y].rating - b.items[x].rating));
      }
      const placed = new Set(seq);
      b.tiers.forEach(t => { t.items = t.items.filter(id => !set.has(id)); });
      b.pool = b.pool.filter(id => !set.has(id));
      // ещё не найденные - на прежние места (по возрастанию номера, чтобы порядок сохранился)
      live.filter(id => !placed.has(id)).sort((x, y) => ((origin[x] || {}).index || 0) - ((origin[y] || {}).index || 0)).forEach(id => {
        const o = origin[id];
        const list = zoneList(b, o ? o.zone : 'pool');
        list.splice(Math.min(o ? o.index : list.length, list.length), 0, id);
      });
      const zones = planZones(b, live.length);
      const groups = new Map();
      seq.forEach((id, i) => { if (!id) return; const z = zones[i]; if (!groups.has(z)) groups.set(z, []); groups.get(z).push(id); });
      groups.forEach((list, z) => { zoneList(b, z).unshift(...list); });
    }, { undo: 'battle' });
  }

  // Разложить карточки по тирам по рейтингу. mode: 'equal' | 'pyramid' | 'bell'
  function distribute(ids, mode = 'equal') {
    update(() => {
      const b = board();
      const k = b.tiers.length;
      if (!k) return;
      const sorted = ids.filter(id => b.items[id]).sort((x, y) => b.items[y].rating - b.items[x].rating);
      const counts = tierCounts(sorted.length, k, mode);
      sorted.forEach(id => { const loc = locate(b, id); if (loc) loc.list.splice(loc.index, 1); });
      let p = 0;
      b.tiers.forEach((t, i) => { t.items.push(...sorted.slice(p, p + counts[i])); p += counts[i]; });
    });
  }

  /* ---------- объединение досок ---------- */
  // opts: { sources:[boardId], target:'new'|'current', title, tierMode:'label'|'index', dup:'keep'|'best'|'avg' }
  function mergeBoards(opts) {
    return update(s => {
      const sources = opts.sources.map(id => s.boards.find(b => b.id === id)).filter(Boolean);
      let dest;
      if (opts.target === 'current') {
        dest = board();
        if (!sources.includes(dest)) sources.unshift(dest);
      } else {
        dest = makeBoard(opts.title || I18n.t('Объединённый тирлист'));
        const first = sources[0];
        dest.tiers = first.tiers.map(t => makeTier(t.label, t.color));
        ['emoji', 'icon', 'accent', 'cover', 'coverPos', 'coverHeight', 'captions', 'cardSize'].forEach(k => { dest[k] = first[k]; });
        dest.bg = Object.assign({}, first.bg);
        dest.subtitle = I18n.t('Объединено: ') + sources.map(b => b.title).join(' + ');
      }
      const destTiers = dest.tiers.map(t => ({ id: t.id, label: t.label, color: t.color }));
      const tierIndexFor = (srcBoard, t, ti) => {
        if (opts.tierMode === 'index') {
          if (ti < destTiers.length) return ti;
        } else {
          const j = destTiers.findIndex(d => U.norm(d.label) === U.norm(t.label));
          if (j >= 0) return j;
        }
        destTiers.push({ id: U.uid('t_'), label: t.label, color: t.color });
        return destTiers.length - 1;
      };

      const entries = []; // {item, pos, from}
      for (const src of sources) {
        src.tiers.forEach((t, ti) => {
          const pos = tierIndexFor(src, t, ti);
          t.items.forEach(id => entries.push({ item: src.items[id], pos, from: src }));
        });
        src.pool.forEach(id => entries.push({ item: src.items[id], pos: -1, from: src }));
      }

      const keyOf = it => {
        const t = U.norm(it.title);
        if (t) return 't:' + t;
        if (it.links[0]) return 'l:' + it.links[0].url.toLowerCase().replace(/\/$/, '');
        return 'x:' + it.id + Math.random();
      };
      const groups = new Map();
      entries.forEach((e, i) => {
        const k = opts.dup === 'keep' ? 'u' + i : keyOf(e.item);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(e);
      });

      const newItems = {};
      const lists = destTiers.map(() => []);
      const pool = [];
      let merged = 0;
      for (const grp of groups.values()) {
        const base = JSON.parse(JSON.stringify(grp[0].item));
        const it = makeItem(Object.assign(base, { id: grp[0].from === dest ? base.id : null }));
        if (grp.length > 1) {
          merged += grp.length - 1;
          const notes = [];
          grp.forEach(e => {
            e.item.tags.forEach(tg => { if (!it.tags.includes(tg)) it.tags.push(tg); });
            e.item.links.forEach(l => { if (!it.links.find(x => x.url === l.url)) it.links.push(Object.assign({}, l)); });
            if (!it.image && e.item.image) it.image = e.item.image;
            if (!it.imageUrl && e.item.imageUrl) it.imageUrl = e.item.imageUrl;
            if (e.item.note && e.item.note.trim()) notes.push(grp.length > 1 ? `[${e.from.title}] ${e.item.note.trim()}` : e.item.note.trim());
          });
          const uniq = [...new Set(notes)];
          it.note = uniq.length > 1 ? uniq.join('\n\n') : (uniq[0] || '');
          it.rating = Math.round(grp.reduce((a, e) => a + e.item.rating, 0) / grp.length);
          it.battles = grp.reduce((a, e) => a + e.item.battles, 0);
          it.wins = grp.reduce((a, e) => a + e.item.wins, 0);
          it.losses = grp.reduce((a, e) => a + e.item.losses, 0);
          it.picks = grp.reduce((a, e) => a + (e.item.picks || 0), 0);
          it.cups = grp.reduce((a, e) => a + (e.item.cups || 0), 0);
        }
        const placed = grp.map(e => e.pos).filter(p => p >= 0);
        let pos = -1;
        if (placed.length) pos = opts.dup === 'avg' ? Math.round(placed.reduce((a, x) => a + x, 0) / placed.length) : Math.min(...placed);
        newItems[it.id] = it;
        if (pos >= 0) lists[pos].push(it.id); else pool.push(it.id);
      }

      dest.items = newItems;
      dest.tiers = destTiers.map((t, i) => ({ id: t.id, label: t.label, color: t.color, items: lists[i] }));
      dest.pool = pool;
      if (opts.target !== 'current') s.boards.unshift(dest);
      s.activeId = dest.id;
      return { boardId: dest.id, count: Object.keys(newItems).length, merged };
    });
  }

  /* ---------- слияние состояний (синхронизация) ---------- */
  function mergeStates(a, b) {
    const out = JSON.parse(JSON.stringify(a));
    const byId = new Map(out.boards.map(x => [x.id, x]));
    for (const rb of b.boards) {
      const lb = byId.get(rb.id);
      if (!lb) out.boards.push(JSON.parse(JSON.stringify(rb)));
      else if ((rb.updatedAt || 0) > (lb.updatedAt || 0)) out.boards[out.boards.indexOf(lb)] = JSON.parse(JSON.stringify(rb));
    }
    for (const t of b.tags || []) if (!out.tags.find(x => x.id === t.id)) out.tags.push(Object.assign({}, t));
    for (const f of b.savedFilters || []) if (!out.savedFilters.find(x => x.id === f.id)) out.savedFilters.push(Object.assign({}, f));
    mergeSyncedSettings(out.settings, b.settings);
    return dropStarters(out);
  }

  // Настройки, которые едут между устройствами: свои палитры объединяются, никнейм - более свежий
  // Настройки, которые едут между устройствами (setSyncedSetting ставит им метку <имя>At): берётся более свежая
  const SYNCED = ['nickname'];
  function mergeSyncedSettings(dst, src) {
    if (!dst || !src) return;
    const own = Array.isArray(dst.palettes) ? dst.palettes : [];
    for (const p of Array.isArray(src.palettes) ? src.palettes : []) if (p && p.id && !own.find(x => x.id === p.id)) own.push(JSON.parse(JSON.stringify(p)));
    if (own.length) dst.palettes = own;
    for (const k of SYNCED) {
      if (src[k] && (!dst[k] || (src[k + 'At'] || 0) > (dst[k + 'At'] || 0))) { dst[k] = src[k]; dst[k + 'At'] = src[k + 'At'] || 0; }
    }
  }

  /* ---------- стартовая доска ---------- */
  // Пустая доска «Мой первый тирлист» создаётся на каждом устройстве сама. Её не синхронизируем,
  // иначе после входа в Google у пользователя копится по одной такой доске с каждого устройства.
  let starterTitles = null; // название стартовой доски на всех языках (из таблицы переводов)
  function isStarter(b) {
    if (!b) return false;
    if (b.starter) return true;
    // доски из старых версий без флага: стартовая, только если её совсем не трогали
    if (!starterTitles) starterTitles = I18n.variants('Мой первый тирлист');
    if (Object.keys(b.items || {}).length || !starterTitles.includes(b.title)) return false;
    if (b.cover || (b.bg && b.bg.image) || (b.description || '').trim()) return false;
    const labels = (b.tiers || []).map(x => x.label).join(',');
    return labels === '' || labels === 'S,A,B,C,D,F';
  }
  const hasRealBoards = s => !!(s && Array.isArray(s.boards) && s.boards.some(b => !isStarter(b)));
  // Убрать стартовые доски, если есть хоть одна настоящая
  function dropStarters(s) {
    if (!hasRealBoards(s)) return s;
    s.boards = s.boards.filter(b => !isStarter(b));
    if (!s.boards.find(b => b.id === s.activeId)) s.activeId = s.boards[0].id;
    return s;
  }

  // Сопоставить теги другого состояния со здешними: по id (keepIds) или по названию; недостающие добавить.
  // Возвращает функцию, которая переводит теги карточки на здешние.
  function tagMapper(s, other, keepIds) {
    const map = {};
    for (const t of other.tags || []) {
      const ex = (keepIds && s.tags.find(x => x.id === t.id)) || s.tags.find(x => U.norm(x.name) === U.norm(t.name));
      if (ex) { map[t.id] = ex.id; continue; }
      const nt = Object.assign({}, t, keepIds ? {} : { id: U.uid('g_') });
      s.tags.push(nt);
      map[t.id] = nt.id;
    }
    return it => { it.tags = (it.tags || []).map(id => map[id]).filter(Boolean); return it; };
  }

  /* ---------- добавить новое из другого состояния (облака) ----------
     Ничего здешнего не меняет и не удаляет. Добавляет доски, которых тут нет,
     а в общие доски добавляет карточки, которых тут нет (в тир с тем же id или названием). */
  function addNewFrom(other) {
    let boards = 0, cards = 0;
    if (!other || !Array.isArray(other.boards) || !other.boards.length) return { boards, cards };
    other = normalize(JSON.parse(JSON.stringify(other)));
    update(s => {
      const mapTags = tagMapper(s, other, true);
      for (const ob of other.boards) {
        if (isStarter(ob)) continue;
        const lb = s.boards.find(b => b.id === ob.id);
        if (!lb) {
          const nb = JSON.parse(JSON.stringify(ob));
          Object.values(nb.items || {}).forEach(mapTags);
          s.boards.push(nb);
          boards++;
          cards += Object.keys(nb.items || {}).length;
          continue;
        }
        const before = cards;
        const where = new Map();
        (ob.tiers || []).forEach(t => t.items.forEach(id => where.set(id, t)));
        for (const id in ob.items || {}) {
          if (lb.items[id]) continue;
          lb.items[id] = mapTags(JSON.parse(JSON.stringify(ob.items[id])));
          const ot = where.get(id);
          const lt = ot && (lb.tiers.find(t => t.id === ot.id) || lb.tiers.find(t => U.norm(t.label) === U.norm(ot.label)));
          (lt ? lt.items : lb.pool).push(id);
          cards++;
        }
        if (cards > before) lb.updatedAt = Date.now();
      }
      mergeSyncedSettings(s.settings, other.settings);
      dropStarters(s);
    }, { board: false });
    return { boards, cards };
  }

  // Добавить доски из другого состояния (импорт) как новые, с сопоставлением тегов по имени
  function importBoards(other, boardIds) {
    other = normalize(JSON.parse(JSON.stringify(other)));
    return update(s => {
      const mapTags = tagMapper(s, other, false);
      const added = [];
      for (const ob of other.boards) {
        if (boardIds && !boardIds.includes(ob.id)) continue;
        const c = cloneBoard(ob, ob.title);
        for (const id in c.items) mapTags(c.items[id]);
        s.boards.unshift(c);
        added.push(c.id);
      }
      if (added.length) s.activeId = added[0];
      return added;
    }, { board: false });
  }

  /* ---------- сохранённые фильтры и настройки ---------- */
  function saveFilter(name, q) { update(s => { s.savedFilters.push({ id: U.uid('f_'), name, q }); }, { board: false }); }
  function deleteFilter(id) { update(s => { s.savedFilters = s.savedFilters.filter(f => f.id !== id); }, { board: false }); }
  function setSetting(k, v) { state.settings[k] = v; emit('settings'); save(); }
  // Настройка, которая едет на другие устройства вместе с тирлистами (никнейм и т. п.)
  function setSyncedSetting(k, v) { update(s => { s.settings[k] = v; s.settings[k + 'At'] = Date.now(); }, { board: false, undo: false, reason: 'settings' }); }

  return {
    TIER_PALETTES, TEMPLATES, TAG_COLORS,
    load, get, on, onSaved, update, undo, redo, replaceState, normalize, flush: () => save.flush(),
    tierCounts, battlePlan, planZones, placesOf, applyBattleLayout,
    isStarter, dropStarters, hasRealBoards, addNewFrom,
    canUndo: () => undoStack.length > 0, canRedo: () => redoStack.length > 0,
    board, tag, tagByName, locate, zoneList, orderedIds, referencedImages, makeItem,
    createBoard, setActive, updateBoard, deleteBoard, duplicateBoard, moveBoard, cloneBoard,
    addItems, moveItem, updateItem, deleteItems, duplicateItem,
    addTier, updateTier, moveTier, moveTierTo, clearTier, deleteTier, applyPalette,
    ensureTag, updateTag, deleteTag, toggleItemTag,
    recordBattle, restoreStats, resetRatings, distribute,
    mergeBoards, mergeStates, importBoards,
    saveFilter, deleteFilter, setSetting, setSyncedSetting, palettes, savePalette, deletePalette,
  };
})();
