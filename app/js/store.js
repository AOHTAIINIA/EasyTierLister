'use strict';

const Store = (() => {

  const BG_KEYS = { dark: 'color', light: 'colorLight', crt: 'colorCrt' };
  const TIER_PALETTES = {
    classic: { name: 'Classic', colors: ['#ff7f7f', '#ffbf7f', '#ffdf7f', '#ffff7f', '#bfff7f', '#7fff7f', '#7fffff', '#7fbfff', '#bf7fff', '#ff7fdf'] },
    neon: { name: 'Bright', colors: ['#e5484d', '#f76b15', '#ffc53d', '#46a758', '#12a594', '#0090ff', '#3e63dd', '#8e4ec6', '#d6409f', '#ad7f58'] },
    pastel: { name: 'Soft|palette', colors: ['#d9878f', '#dba071', '#d8bf6a', '#93b87c', '#6fb0a6', '#7ba3cf', '#958bc9', '#c58bb3', '#b59b84', '#8fa39a'] },
    sunset: { name: 'Sunset', colors: ['#ff4e6a', '#ff6f59', '#ff9152', '#ffb35c', '#ffd27a', '#d9a7e0', '#ab8ff0', '#7f86f5', '#5f9cf5', '#4fc1e9'] },
    ocean: { name: 'Ocean', colors: ['#00c2ff', '#00a6e0', '#1f8bd6', '#3d6fcc', '#5a58c0', '#7547b0', '#8f3aa0', '#a8318f', '#bd2b7c', '#d02a69'] },

    crt: { name: 'EDA', colors: ['#ffc861', '#f2ad45', '#e0943a', '#c97c33', '#ad672e', '#8f5529', '#744624', '#5c3a20', '#47301c', '#352718'] },
    mono: { name: 'Monochrome', colors: ['#f4f4f6', '#dcdce2', '#c2c2cc', '#a8a8b4', '#8e8e9c', '#757584', '#5d5d6c', '#474756', '#353542', '#262630'] },

    protan: { name: 'Protanopia', colors: ['#ffe066', '#ffb000', '#ff8c1a', '#9ecbff', '#5b9bf0', '#2f64d6', '#1d3f8f', '#d4d4d4', '#999999', '#5e5e5e'] },
    deutan: { name: 'Deuteranopia', colors: ['#f0e442', '#e69f00', '#d55e00', '#56b4e9', '#0072b2', '#cc79a7', '#882255', '#bbbbbb', '#777777', '#444444'] },
    tritan: { name: 'Tritanopia', colors: ['#ff4d6d', '#ff8fa3', '#c9184a', '#2ec4b6', '#7ee0d6', '#0e8077', '#7b2cbf', '#cfcfcf', '#8f8f8f', '#4f4f4f'] },
    achromat: { name: 'Achromatopsia', colors: ['#ffffff', '#e0e0e0', '#bdbdbd', '#9e9e9e', '#7f7f7f', '#616161', '#4a4a4a', '#363636', '#262626', '#141414'] },
  };

  const TEMPLATES = {
    classic: { name: 'Classic S-F', tiers: ['S', 'A', 'B', 'C', 'D', 'F'] },
    top10: { name: 'Top 10', tiers: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'] },
    stars: { name: 'Stars', tiers: ['★★★★★', '★★★★', '★★★', '★★', '★'] },
    yesno: { name: 'Yes / Maybe / No', tiers: ['Yes', 'Maybe', 'No'] },
    feelings: { name: 'Feelings', tiers: ['Masterpiece', 'Love it', 'Okay', 'Meh', 'Miss'] },
    empty: { name: 'One tier', tiers: ['Tier 1'] },

    mix: { name: 'Color mixing', mix: true,
      tiers: ['Red', 'Orange', 'Yellow', 'Green', 'Light blue', 'Blue', 'Purple', 'Pink', 'Brown', 'Gray', 'Black', 'White'],
      colors: ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#29b6f6', '#1e40af', '#8e24aa', '#ec407a', '#8d5a2b', '#9e9e9e', '#1b1b1b', '#f5f5f5'] },
  };

  const TAG_COLORS = ['#ff6b6b', '#ffa94d', '#ffd43b', '#69db7c', '#38d9a9', '#4dabf7', '#748ffc', '#b197fc', '#f783ac', '#adb5bd'];

  let state = null;
  const listeners = new Set();
  let undoStack = [], redoStack = [];
  let lastUndoKey = null, lastUndoTime = 0;

  const UNDO_STEPS = 80, UNDO_CHARS = 60e6;

  let held = false;
  const hold = on => { held = on; lastUndoKey = null; };
  let step = 0;
  let level = 0;
  function pushUndo(json) {
    undoStack.push(json);
    step++; level++;
    let n = undoStack.reduce((a, x) => a + x.length, 0);
    while (undoStack.length > 1 && (undoStack.length > UNDO_STEPS || n > UNDO_CHARS)) n -= undoStack.shift().length;
  }

  let writing = null;
  const saveNow = () => {
    const run = (async () => {
      try {
        await DB.put('kv', 'state', state);
        savedListeners.forEach(fn => fn());
      } catch (e) {
        console.error(e);
        if (typeof UI !== 'undefined') UI.toast('Could not save: ' + e.message, { type: 'error' });
      } finally {
        if (writing === run) writing = null;
      }
    })();
    writing = run;
    return run;
  };
  const save = U.debounce(saveNow, 250);
  const savedListeners = new Set();

  function makeTier(label, color) { return { id: U.uid('t_'), label, color, items: [] }; }

  function makeBoard(title, tpl = 'classic', palette = 'classic', labels = null) {
    const t = TEMPLATES[tpl] || TEMPLATES.classic;
    const pal = t.colors || paletteColors(palette);
    const now = Date.now();
    return {
      id: U.uid('b_'), title: title || I18n.t('New tier list'), subtitle: '', description: '', emoji: '', icon: 'star',
      cover: null, coverPos: 50, coverHeight: 'm', iconImage: null,
      bg: { image: null, preset: 'none', color: '', colorLight: '', dim: 0.6, blur: 0 },
      accent: '#6EDC9C', captions: 'always', cardSize: 96, labelWidth: 96, labelStyle: 'solid',
      tiers: (labels || t.tiers.map(I18n.t)).map((label, i) => makeTier(label, pal[i % pal.length])),
      pool: [], items: {}, createdAt: now, updatedAt: now,
      ...(t.mix ? { mix: true } : {}),
    };
  }

  function makeItem(d = {}) {
    return Object.assign({
      id: U.uid('i_'), title: '', image: null, imageUrl: null, note: '', date: '', links: [], tags: [],
      rating: 1000, wins: 0, losses: 0, draws: 0, battles: 0, picks: 0, cups: 0, createdAt: Date.now(),
    }, d, { id: d.id || U.uid('i_') });
  }

  function defaultState() {
    const s = {
      v: 1, boards: [], activeId: null, tags: [], savedFilters: [],
      settings: { theme: 'dark', filterMode: 'dim', sidebar: true },
      updatedAt: Date.now(),
    };
    const b = makeBoard(I18n.t('My first tier list'));
    b.subtitle = I18n.t('Paste an image with Ctrl+V or drop files');
    b.starter = true;
    s.boards.push(b);
    s.activeId = b.id;
    s.tags = [
      { id: U.uid('g_'), name: I18n.t('songs'), color: TAG_COLORS[7] },
      { id: U.uid('g_'), name: I18n.t('movies'), color: TAG_COLORS[0] },
      { id: U.uid('g_'), name: I18n.t('games'), color: TAG_COLORS[5] },
    ];
    return s;
  }

  const LABEL_STYLES = ['soft', 'solid', 'line', 'gradient', 'outline', 'neon', 'pill', 'tag'];
  const CAPTIONS = ['always', 'hover', 'none'];

  const LOOK_NUMS = { cardSize: [96, 56, 180], labelWidth: [96, 60, 240], stripWidth: [26, 6, 240], cardGap: [8, 0, 24], tierGap: [10, 0, 30], boardWidth: [100, 50, 100] };
  const lookNum = (b, k) => { const [def, lo, hi] = LOOK_NUMS[k], v = b ? b[k] : null; return Number.isFinite(v) ? U.clamp(Math.round(v), lo, hi) : def; };

  const PIC_NUMS = { coverPos: [50, 0, 100], coverPosX: [50, 0, 100], coverDim: [0, 0, 0.9], posX: [50, 0, 100], posY: [50, 0, 100], zoom: [1, 1, 3], dim: [0.6, 0, 0.95], blur: [0, 0, 30] };
  const picNum = (o, k) => { const [def, lo, hi] = PIC_NUMS[k], v = o ? o[k] : null; return Number.isFinite(+v) && v !== null && v !== '' ? U.clamp(+v, lo, hi) : def; };

  const LOOK_KEYS = ['bg', 'accent', 'captions', ...Object.keys(LOOK_NUMS), 'labelStyle', 'tierNames', 'gradColor', 'cardShape', 'imageShape', 'numbers', 'hide', 'font', 'fontHead'];
  const COVER_KEYS = ['cover', 'coverPos', 'coverPosX', 'coverDim', 'coverHeight', 'icon', 'iconImage', 'emoji'];
  const copyOf = x => JSON.parse(JSON.stringify(x));

  const takeKeys = (dst, src, keys) => keys.forEach(k => { if (src[k] === undefined) delete dst[k]; else dst[k] = copyOf(src[k]); });

  function cleanSegments(x) {
    if (!x || typeof x !== 'object' || !Array.isArray(x.scores) || !(x.step > 0) || !(x.dur > 0) || !x.scores.length) return undefined;
    const pct = v => (Number.isFinite(v) ? U.clamp(Math.round(v), 0, 100) : null);
    return {
      v: 1, step: Math.min(+x.step, 36000), dur: Math.min(+x.dur, 36000), scheme: ['tiers', 'colors', 'numbers'].includes(x.scheme) ? x.scheme : 'tiers',
      scores: x.scores.slice(0, 7200).map(pct), avg: pct(x.avg) || 0, at: Number.isFinite(x.at) ? x.at : 0,

      ...(pct(x.whole) != null ? { whole: pct(x.whole), seg: pct(x.seg) != null ? pct(x.seg) : pct(x.avg) || 0 } : {}),
      ...(U.HEX.test(x.mix || '') ? { mix: x.mix } : {}),

      ...(Number.isFinite(x.pct) && x.pct > 0 && x.pct <= 100 ? { pct: Math.round(x.pct * 100) / 100 } : {}),
    };
  }

  const frac = v => Number.isFinite(v) && v >= 0 && v <= 1;
  const cropOf = it => {
    const c = it && it.crop;
    return !!(c && typeof c === 'object' && U.validImgId(it.imageFull) && it.image && c.of === it.image
      && frac(c.x) && frac(c.y) && frac(c.w) && frac(c.h) && c.w > 0 && c.h > 0 && c.x + c.w <= 1.0001 && c.y + c.h <= 1.0001);
  };

  const COUNTERS = ['wins', 'losses', 'draws', 'battles', 'picks', 'cups'];

  const text = v => (typeof v === 'string' ? v : v == null ? '' : String(v));
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  function cleanItem(it) {
    it.title = text(it.title); it.note = text(it.note);
    it.tags = [...new Set((Array.isArray(it.tags) ? it.tags : []).filter(x => typeof x === 'string'))];
    it.links = (Array.isArray(it.links) ? it.links : []).filter(l => l && U.safeUrl(l.url));
    it.rating = Number.isFinite(it.rating) ? Math.round(it.rating) : 1000;
    COUNTERS.forEach(k => { it[k] = Number.isInteger(it[k]) && it[k] > 0 ? it[k] : 0; });
    if (!U.validImgId(it.image)) it.image = null;
    if (it.imageUrl && !U.safeUrl(it.imageUrl)) it.imageUrl = null;
    if (!cropOf(it)) { delete it.imageFull; delete it.crop; }
    if (!U.validDate(it.date)) it.date = '';
    if (it.segments !== undefined) { it.segments = cleanSegments(it.segments); if (!it.segments) delete it.segments; }
    return it;
  }

  const HIDE_KEYS = ['note', 'tags', 'image', 'date', 'links'];
  function cleanHide(h) {
    const out = {};
    if (h && typeof h === 'object') HIDE_KEYS.forEach(k => { if (h[k] === true || h[k] === 'card') out[k] = h[k]; });
    return out;
  }

  function cleanPlan(p, tiers) {
    if (!p || typeof p !== 'object' || !p.counts || typeof p.counts !== 'object') return null;
    const counts = {};
    tiers.forEach(t => { const v = p.counts[t.id]; if (Number.isInteger(v) && v > 0) counts[t.id] = Math.min(v, 100000); });
    return { counts, rest: p.rest === 'pool' || tiers.some(t => t.id === p.rest) ? p.rest : null };
  }

  const FONT_KEYS = ['font', 'fontHead'];
  const SHAPES = ['square', 'rounded', 'circle', 'portrait', 'wide'];
  const cleanFont = v => {
    const n = typeof v === 'string' ? v.replace(/["\\\n\r;{}<>]/g, '').trim().slice(0, 100) : '';
    return ['base', 'sans', 'tall', 'cond'].includes(n) ? '' : n;
  };

  function cleanLook(b) {
    if (!U.HEX.test(b.accent || '')) b.accent = '#6EDC9C';
    if (!CAPTIONS.includes(b.captions)) b.captions = 'always';
    if (!LABEL_STYLES.includes(b.labelStyle)) b.labelStyle = 'solid';
    if (b.tierNames !== false) delete b.tierNames;
    if (!SHAPES.includes(b.cardShape) || b.cardShape === 'square') delete b.cardShape;
    if (!SHAPES.includes(b.imageShape)) delete b.imageShape;
    if (b.numbers !== true) delete b.numbers;
    if (!U.HEX.test(b.gradColor || '')) delete b.gradColor;
    Object.keys(LOOK_NUMS).forEach(k => {
      if (b[k] !== undefined) b[k] = lookNum(b, k);
      if (b[k] === LOOK_NUMS[k][0] && k !== 'cardSize' && k !== 'labelWidth') delete b[k];
    });
    b.hide = cleanHide(b.hide);

    FONT_KEYS.forEach(k => { const f = cleanFont(b[k]); if (f) b[k] = f; else delete b[k]; });
  }

  function cleanPics(b) {
    if (!U.validImgId(b.cover)) b.cover = null;
    if (!U.validImgId(b.iconImage)) b.iconImage = null;
    if (!U.validImgId(b.bg.image)) b.bg.image = null;
    Object.keys(PIC_NUMS).forEach(k => { const o = k.startsWith('cover') ? b : b.bg; o[k] = picNum(o, k); });
    if (!['s', 'm', 'l'].includes(b.coverHeight)) b.coverHeight = 'm';
  }
  function normalize(s) {
    const d = defaultState();
    s = Object.assign({}, { v: 1, tags: [], savedFilters: [], settings: d.settings }, s);
    s.settings = Object.assign({}, d.settings, s.settings);
    s.tags = (Array.isArray(s.tags) ? s.tags : []).filter(t => isObj(t) && t.id && text(t.name).trim())
      .map(t => Object.assign({}, t, { name: text(t.name), color: U.HEX.test(t.color || '') ? t.color : TAG_COLORS[9] }));
    s.savedFilters = (Array.isArray(s.savedFilters) ? s.savedFilters : []).filter(f => isObj(f) && f.id && typeof f.q === 'string');
    s.boards = (Array.isArray(s.boards) ? s.boards : []).filter(isObj);
    if (!s.boards.length) { s.boards = d.boards; s.activeId = d.activeId; }
    s.boards = s.boards.map(b => {
      const base = makeBoard(b.title);
      const nb = Object.assign(base, b);
      nb.icon = U.boardIconKey(b);
      nb.bg = Object.assign(makeBoard().bg, b.bg || {});
      nb.title = text(nb.title);
      nb.items = isObj(nb.items) ? nb.items : {};

      const seen = new Set();
      const place = list => (Array.isArray(list) ? list : []).filter(id => Object.prototype.hasOwnProperty.call(nb.items, id) && !seen.has(id) && seen.add(id));
      nb.tiers = (Array.isArray(nb.tiers) ? nb.tiers : []).filter(isObj).map(t => Object.assign({ id: U.uid('t_'), label: '?', color: '#999999', items: [] }, t));
      nb.tiers.forEach(t => { t.items = place(t.items); t.label = text(t.label); if (!/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(t.color || '')) t.color = '#999999'; if (t.textColor != null && !U.HEX.test(t.textColor)) delete t.textColor; if (t.grad != null && !U.HEX.test(t.grad)) delete t.grad; });
      for (const id in nb.items) nb.items[id] = cleanItem(makeItem(Object.assign({}, nb.items[id], { id })));
      nb.pool = place(nb.pool);
      nb.battlePlan = cleanPlan(nb.battlePlan, nb.tiers);
      nb.pinned = !!b.pinned;
      cleanLook(nb);
      cleanPics(nb);
      if (nb.mix != null && typeof nb.mix !== 'boolean') delete nb.mix;

      if (!U.HEX.test(nb.bg.colorLight || '')) nb.bg.colorLight = '';

      if (typeof nb.bg.colorOff !== 'boolean' && U.HEX.test(nb.bg.color || '') && !nb.bg.colorLight && U.luminance(U.hexToRgb(nb.bg.color)) >= 0.18) { nb.bg.colorLight = nb.bg.color; nb.bg.color = ''; }
      nb.bg.colorOff = !!nb.bg.colorOff; nb.bg.colorLightOff = !!nb.bg.colorLightOff;

      if (!U.HEX.test(nb.bg.colorCrt || '')) nb.bg.colorCrt = '';
      nb.bg.colorCrtOff = !!nb.bg.colorCrtOff;

      const placed = new Set(nb.pool);
      nb.tiers.forEach(t => t.items.forEach(id => placed.add(id)));
      for (const id in nb.items) if (!placed.has(id)) nb.pool.push(id);
      return nb;
    });
    if (!s.boards.find(b => b.id === s.activeId)) s.activeId = s.boards[0].id;
    s.updatedAt = s.updatedAt || Date.now();
    return s;
  }

  async function load() {

    const s = await U.retry(() => DB.get('kv', 'state'));
    if (!s) I18n.firstRun();
    state = normalize(s || defaultState());
    if (!s) await saveNow();
    return state;
  }

  const get = () => state;
  const on = fn => { listeners.add(fn); return () => listeners.delete(fn); };
  const onSaved = fn => { savedListeners.add(fn); return () => savedListeners.delete(fn); };
  const emit = reason => listeners.forEach(fn => { try { fn(reason); } catch (e) { console.error(e); } });

  const touch = boards => { state.updatedAt = Date.now(); boards.forEach(b => { b.updatedAt = state.updatedAt; }); };

  function update(fn, opts = {}) {
    if (opts.undo !== false) {
      const key = opts.undo || null;
      const now = Date.now();
      if (!(key && key === lastUndoKey && (held || now - lastUndoTime < 2500))) {
        pushUndo(JSON.stringify(state));
        redoStack = [];
      }
      lastUndoKey = key; lastUndoTime = now;
    }
    const r = fn(state);
    if (!opts.keepStamp) {

      const changed = opts.board === false ? [] : [].concat(opts.board).map(id => board(id)).filter(Boolean);
      touch(changed);
      changed.forEach(b => { delete b.starter; });
    }
    emit(opts.reason || 'update');
    save();
    return r;
  }

  function restore(json) {
    const settings = state.settings, was = new Map(state.boards.map(b => [b.id, b.updatedAt]));
    state = JSON.parse(json);
    const palettes = state.settings.palettes;
    state.settings = Object.assign({}, settings);
    if (palettes === undefined) delete state.settings.palettes; else state.settings.palettes = palettes;
    return state.boards.filter(b => was.get(b.id) !== b.updatedAt);
  }

  function stepBack(edit) {
    const changed = restore(undoStack.pop());
    if (edit) touch(changed);
    step++; level--;
    lastUndoKey = null;
    emit('undo'); save();
    return true;
  }
  function undo() {
    if (!undoStack.length) return false;
    redoStack.push(JSON.stringify(state));
    return stepBack(true);
  }

  function redo() {
    if (!redoStack.length) return false;
    pushUndo(JSON.stringify(state));
    touch(restore(redoStack.pop()));
    lastUndoKey = null;
    emit('redo'); save();
    return true;
  }

  const forgetLast = at => step === at && undoStack.length > 0 && stepBack(false);

  function replaceState(s, { keepStamp = false, edit = false } = {}) {
    pushUndo(JSON.stringify(state));
    redoStack = [];
    state = normalize(JSON.parse(JSON.stringify(s)));
    if (!keepStamp) touch(edit ? state.boards : []);
    emit('replace'); save();
  }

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

  const unplace = (b, id) => { const loc = locate(b, id); if (loc) loc.list.splice(loc.index, 1); };
  const dropItem = (b, id) => { unplace(b, id); delete b.items[id]; };

  function zoneList(b, zone) {
    if (zone === 'pool') return b.pool;
    const t = b.tiers.find(x => x.id === zone);
    return t ? t.items : b.pool;
  }

  function orderedIds(b) {
    const out = [];
    b.tiers.forEach(t => out.push(...t.items));
    out.push(...b.pool);
    return out;
  }

  function listIds(b) {
    const ids = orderedIds(b);
    if (!isBlind(b)) return ids;
    const at = id => (b.items[id] && b.items[id].createdAt) || 0;
    return ids.sort((x, y) => at(x) - at(y) || (x < y ? -1 : 1));
  }

  const cardCount = (s = state) => ((s && s.boards) || []).reduce((n, b) => n + Object.keys((b && b.items) || {}).length, 0);

  const tagCounts = (...boards) => { const n = {}; boards.forEach(b => Object.values(b.items).forEach(it => it.tags.forEach(t => { n[t] = (n[t] || 0) + 1; }))); return n; };

  const dateText = it => U.fmtDate(it.date, state.settings.dateFormat || 'year', !!state.settings.dateRoman);

  function referencedImages(s = state) {
    const set = new Set();
    for (const b of (s && s.boards) || []) {
      set.add(b.cover);
      set.add(b.iconImage);
      if (b.bg) set.add(b.bg.image);
      for (const id in b.items || {}) { const it = b.items[id]; set.add(it.image); if (cropOf(it)) set.add(it.imageFull); }
    }
    for (const id of set) if (!U.validImgId(id)) set.delete(id);
    return set;
  }

  function undoImages() {
    const set = new Set();
    undoStack.concat(redoStack).forEach(j => (j.match(/\bimg_[A-Za-z0-9_-]{1,64}/g) || []).forEach(x => set.add(x)));
    return set;
  }

  function createBoard(title, tpl, palette, custom = null) {
    return update(s => {

      const [most, long] = custom && custom.from ? [500, 200] : [20, 40];
      const labels = custom && Array.isArray(custom.tiers) ? custom.tiers.map(x => String(x).slice(0, long)).filter(Boolean).slice(0, most) : [];
      const b = makeBoard(title, tpl, palette, labels.length ? labels : null);
      if (custom) {
        const src = custom.from ? s.boards.find(x => x.id === custom.from) : null;

        if (src) takeKeys(b, src, ['bg', 'accent', 'mix']);
        if (Array.isArray(custom.colors)) custom.colors.forEach((c, i) => { if (b.tiers[i] && U.HEX.test(c)) b.tiers[i].color = c; });
        if (src) b.tiers.forEach((t, i) => { const f = src.tiers[i]; if (f && f.color === t.color) Object.assign(t, tierLook(f)); });
        LOOK_KEYS.concat(COVER_KEYS).forEach(k => { if (k !== 'bg' && custom[k] !== undefined) b[k] = custom[k]; });
        Object.assign(b.bg, custom.bg);
        cleanLook(b); cleanPics(b);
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

  const updateBoard = (patch, undoKey) => patchBoard(board().id, patch, undoKey);

  function deleteBoard(id) {
    update(s => {
      s.boards = s.boards.filter(b => b.id !== id);
      if (!s.boards.length) s.boards.push(makeBoard(I18n.t('New tier list')));
      if (!s.boards.find(b => b.id === s.activeId)) s.activeId = s.boards[0].id;
    }, { board: false });
  }

  function cloneBoard(b, title, itemMap) {
    const c = JSON.parse(JSON.stringify(b));
    c.id = U.uid('b_');
    c.title = title || (b.title + I18n.t(' (copy)'));
    c.createdAt = c.updatedAt = Date.now();

    const map = itemMap || {};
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

  function duplicateBoard(id, itemMap) {
    return update(s => {
      const src = board(id);
      const c = cloneBoard(src, undefined, itemMap);
      s.boards.splice(s.boards.indexOf(src) + 1, 0, c);
      s.activeId = c.id;
      if (isBlind(src)) s.settings.blind = blindBoards().concat(c.id);
      return c.id;
    }, { board: false });
  }

  const boardOrder = (s = state) => [...s.boards.filter(b => b.pinned), ...s.boards.filter(b => !b.pinned)];

  function placeBoard(id, to) {
    update(s => {
      const order = boardOrder(s);
      const from = order.findIndex(b => b.id === id);
      if (from < 0) return;
      const [b] = order.splice(from, 1);

      const pinnedLeft = order.filter(x => x.pinned).length;
      const lo = b.pinned ? 0 : pinnedLeft, hi = b.pinned ? pinnedLeft : order.length;
      order.splice(U.clamp(to, lo, hi), 0, b);
      s.boards = order;
    }, { board: false });
  }
  function setBoardPinned(id, on) {
    update(s => {
      const b = s.boards.find(x => x.id === id);
      if (!b || b.pinned === on) return;
      b.pinned = on;
      s.boards = boardOrder(s);
    }, { board: false });
  }

  function patchBoard(id, patch, undoKey) {
    update(s => { const b = s.boards.find(x => x.id === id); if (b) Object.assign(b, typeof patch === 'function' ? patch(b) : patch); }, { board: id, undo: undoKey });
  }

  function copyLook(fromId, toId) {
    update(s => {
      const from = s.boards.find(b => b.id === fromId), to = s.boards.find(b => b.id === toId);
      if (!from || !to || from === to) return;
      takeKeys(to, from, LOOK_KEYS);
      if (from.tiers.length) to.tiers.forEach((t, i) => takeKeys(t, from.tiers[i % from.tiers.length], ['color', 'textColor', 'grad']));
    }, { board: toId });
  }

  function resetLook(id) {
    update(s => {
      const b = s.boards.find(x => x.id === id);
      if (!b) return;
      LOOK_KEYS.forEach(k => { if (!['bg', 'accent', 'hide', ...FONT_KEYS].includes(k)) delete b[k]; });
      cleanLook(b);
    }, { board: id });
  }

  function moveBoard(id, dir) {
    update(s => {
      const i = s.boards.findIndex(b => b.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= s.boards.length) return;
      [s.boards[i], s.boards[j]] = [s.boards[j], s.boards[i]];
    }, { board: false });
  }

  function addItems(items, zone = 'pool', index = null, boardId = null) {
    return update(() => {
      const b = board(boardId);
      const list = zoneList(b, zone);
      const ids = items.map(d => { const it = makeItem(d); b.items[it.id] = it; return it.id; });
      if (index == null || index >= list.length) list.push(...ids); else list.splice(Math.max(0, index), 0, ...ids);
      return ids;
    }, { board: boardId });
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

  function moveItems(ids, zone, beforeId = null) {
    update(() => {
      const b = board();
      const move = ids.filter(id => b.items[id]);
      move.forEach(id => unplace(b, id));
      const target = zoneList(b, zone);
      const at = beforeId && !move.includes(beforeId) ? target.indexOf(beforeId) : -1;
      if (at < 0) target.push(...move); else target.splice(at, 0, ...move);
    });
  }

  function tagItems(ids, tagId, on) {
    update(() => {
      const b = board();
      for (const id of ids) {
        const it = b.items[id];
        if (!it) continue;
        const has = it.tags.includes(tagId);
        if (on && !has) it.tags.push(tagId);
        if (!on && has) it.tags = it.tags.filter(x => x !== tagId);
      }
    });
  }

  function sortItems(zone, by, desc = false) {
    const words = new Intl.Collator(I18n.locale(), { numeric: true, sensitivity: 'base' });
    const day = it => it.date.padEnd(10, '0');
    const HOW = {
      title: [it => !!it.title.trim(), (a, c) => words.compare(a.title, c.title)],
      date: [it => !!it.date, (a, c) => (day(a) < day(c) ? -1 : day(a) > day(c) ? 1 : 0)],
      rating: [it => it.battles > 0, (a, c) => c.rating - a.rating],
      added: [() => true, (a, c) => (a.createdAt || 0) - (c.createdAt || 0)],
    };
    update(() => {
      const b = board();
      (zone ? [zoneList(b, zone)] : [...b.tiers.map(t => t.items), b.pool]).forEach(list => {
        if (by === 'shuffle') { U.shuffle(list); return; }
        if (by === 'reverse') { list.reverse(); return; }
        const [has, cmp] = HOW[by];
        const known = list.filter(id => b.items[id] && has(b.items[id])), rest = list.filter(id => !(b.items[id] && has(b.items[id])));
        known.sort((x, y) => cmp(b.items[x], b.items[y]) * (desc ? -1 : 1));
        list.splice(0, list.length, ...known, ...rest);
      });
    });
  }

  function sendItems(ids, toId, copy = false) {
    const here = state.activeId;
    return update(s => {
      const from = board(), to = s.boards.find(b => b.id === toId);
      if (!to || to === from) return 0;
      const list = ids.filter(id => from.items[id]);
      list.forEach(id => {
        const it = copyOf(from.items[id]);
        it.id = copy || to.items[id] ? U.uid('i_') : id;
        to.items[it.id] = it;
        to.pool.push(it.id);
        if (!copy) dropItem(from, id);
      });
      return list.length;
    }, { board: copy ? toId : [here, toId] });
  }

  function patchItems(boardId, patches) {
    const now = board(boardId).items;
    const list = patches.map(([id, fn]) => [id, now[id] ? fn(now[id]) : null]).filter(([, p]) => p && Object.keys(p).length);
    if (!list.length) return 0;
    return update(() => { const b = board(boardId); list.forEach(([id, p]) => Object.assign(b.items[id], p)); return list.length; }, { board: boardId });
  }

  function linkKey(url) {
    const yt = U.youtubeId(url);
    if (yt) return 'yt:' + yt;
    try {
      const u = new URL(url);
      [...u.searchParams.keys()].forEach(k => { if (/^(utm_\w+|si|feature|igshid|fbclid|gclid)$/i.test(k)) u.searchParams.delete(k); });

      const route = /^#(?:!|\/|(?!:~:)[^=]+=)/.test(u.hash) ? u.hash : '';
      return u.hostname.replace(/^www\./, '') + u.pathname.replace(/\/+$/, '') + u.search + route;
    } catch (e) { return String(url); }
  }

  function findTwins(b) {
    const root = new Map(), owner = new Map();
    const find = id => { while (root.get(id) !== id) id = root.get(id); return id; };
    const ids = orderedIds(b).filter(id => b.items[id]);
    ids.forEach(id => {
      root.set(id, id);
      const it = b.items[id], t = U.norm(it.title);
      [t ? 't:' + t : '', ...it.links.map(l => 'l:' + linkKey(l.url))].filter(Boolean).forEach(k => {
        if (!owner.has(k)) owner.set(k, id); else root.set(find(id), find(owner.get(k)));
      });
    });
    const groups = new Map();
    ids.forEach(id => { const r = find(id); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(id); });
    return [...groups.values()].filter(g => g.length > 1);
  }

  function joinCards(it, group, noteOf) {
    const notes = [];
    group.forEach(x => {
      if (!it.title && x.title) it.title = x.title;
      x.tags.forEach(tg => { if (!it.tags.includes(tg)) it.tags.push(tg); });
      x.links.forEach(l => { if (!it.links.find(y => y.url === l.url)) it.links.push(Object.assign({}, l)); });
      if (!it.image && x.image) ['image', 'imageFull', 'crop'].forEach(k => { if (x[k]) it[k] = copyOf(x[k]); });
      if (!it.imageUrl && x.imageUrl) it.imageUrl = x.imageUrl;
      if (!it.date && x.date) it.date = x.date;
      if (!it.segments && x.segments) it.segments = copyOf(x.segments);
      const n = (noteOf(x) || '').trim();
      if (n) notes.push(n);
    });
    it.note = [...new Set(notes)].join('\n\n');
    it.rating = Math.round(group.reduce((a, x) => a + x.rating, 0) / group.length);
    COUNTERS.forEach(k => { it[k] = group.reduce((a, x) => a + (x[k] || 0), 0); });
  }

  function mergeTwins(groups) {
    update(() => {
      const b = board();
      groups.forEach(g => {
        const live = g.filter(id => b.items[id]);
        if (live.length < 2) return;
        joinCards(b.items[live[0]], live.map(id => b.items[id]), x => x.note);
        live.slice(1).forEach(id => dropItem(b, id));
      });
    });
  }

  function deleteItems(ids) {
    update(() => { const b = board(); ids.forEach(id => dropItem(b, id)); });
  }

  function duplicateItems(ids) {
    return update(() => {
      const b = board(), out = [];
      ids.forEach(id => {
        const src = b.items[id], loc = src && locate(b, id);
        if (!loc) return;
        const it = makeItem(Object.assign(copyOf(src), { id: null, title: src.title + I18n.t(' (copy)'), createdAt: Date.now() }));
        b.items[it.id] = it;
        loc.list.splice(loc.index + 1, 0, it.id);
        out.push(it.id);
      });
      return out;
    });
  }

  function nextColor(colors, pal) {
    const used = new Set(colors.map(c => String(c).toLowerCase())), free = cs => cs.find(c => !used.has(c.toLowerCase()));
    const sets = [TIER_PALETTES.classic.colors, ...Object.values(TEMPLATES).map(t => t.colors || []), ...Object.values(palettes()).map(p => p.colors)];
    const same = cs => cs.filter(c => used.has(c.toLowerCase())).length;
    const own = pal || sets.reduce((a, x) => (same(x) > same(a) ? x : a));
    return free(own) || free(sets.flat()) || own[colors.length % own.length];
  }

  function newTierName(labels) {
    const base = I18n.t('New');
    let name = base;
    for (let n = 2; labels.includes(name); n++) name = base + ' ' + n;
    return name;
  }
  function addTier(afterId) {
    update(() => {
      const b = board();
      const t = makeTier(newTierName(b.tiers.map(x => x.label)), nextColor(b.tiers.map(x => x.color)));
      const i = afterId ? b.tiers.findIndex(x => x.id === afterId) : -1;
      if (i >= 0) b.tiers.splice(i + 1, 0, t); else b.tiers.push(t);
    });
  }

  function updateTier(id, patch, undoKey) {
    update(() => { const t = board().tiers.find(x => x.id === id); if (t) Object.assign(t, patch); }, { undo: undoKey });
  }

  const foldedTiers = () => (Array.isArray(state.settings.folded) ? state.settings.folded : []);
  const isCollapsed = id => foldedTiers().includes(id);
  function collapseTier(id, on) {
    const live = new Set(state.boards.flatMap(b => b.tiers.map(t => t.id)));
    setSetting('folded', foldedTiers().filter(x => x !== id && live.has(x)).concat(on ? id : []));
  }

  const blindBoards = () => (Array.isArray(state.settings.blind) ? state.settings.blind : []);
  const isBlind = b => !!b && blindBoards().includes(b.id);
  function setBlind(id, on) {
    const live = new Set(state.boards.map(b => b.id));
    setSetting('blind', blindBoards().filter(x => x !== id && live.has(x)).concat(on ? id : []));
  }

  function moveTier(id, dir) {
    const ts = board().tiers;
    const i = ts.findIndex(t => t.id === id), j = i + dir;
    if (i >= 0 && j >= 0 && j < ts.length) moveTierTo(id, j);
  }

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

  function applyPalette(name, boardId) {
    const pal = paletteColors(name);
    update(() => { board(boardId).tiers.forEach((t, i) => { t.color = pal[i % pal.length]; }); }, { board: boardId });
  }

  function ensureTag(name) {
    name = String(name || '').trim().replace(/^#/, '');
    if (!name) return null;
    const ex = tagByName(name);
    if (ex) return ex.id;
    const t = { id: U.uid('g_'), name, color: TAG_COLORS[state.tags.length % TAG_COLORS.length] };
    update(s => { s.tags.push(t); }, { board: false });
    return t.id;
  }

  function updateTag(id, patch, undoKey) { update(s => { const t = tag(id); if (!t) return; Object.assign(t, patch); if (patch.name) sameTags(s); }, { board: false, undo: undoKey }); }

  function deleteTag(id) {
    update(s => {
      s.tags = s.tags.filter(t => t.id !== id);
      for (const b of s.boards) for (const iid in b.items) b.items[iid].tags = b.items[iid].tags.filter(x => x !== id);
    }, { board: false });
  }

  function toggleItemTag(itemId, tagId) {
    updateItem(itemId, it => ({ tags: it.tags.includes(tagId) ? it.tags.filter(x => x !== tagId) : [...it.tags, tagId] }));
  }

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

  function battlePlan(b, n) {
    const p = b.battlePlan;
    const last = b.tiers.length ? b.tiers[b.tiers.length - 1].id : 'pool';
    if (p && p.counts) return { saved: true, tiers: b.tiers.map(t => ({ id: t.id, n: p.counts[t.id] || 0 })), rest: p.rest || last };
    const c = tierCounts(n, b.tiers.length, 'pyramid');
    return { saved: false, tiers: b.tiers.map((t, i) => ({ id: t.id, n: c[i] })), rest: last };
  }

  function planZones(b, n) {
    const plan = battlePlan(b, n);
    const zones = [];
    plan.tiers.forEach(t => { for (let i = 0; i < t.n && zones.length < n; i++) zones.push(t.id); });
    while (zones.length < n) zones.push(plan.rest);
    return zones;
  }

  function placesOf(ids) {
    const b = board(), o = {};
    ids.forEach(id => { const loc = locate(b, id); if (loc) o[id] = { zone: loc.zone, index: loc.index }; });
    return o;
  }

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

  function distribute(ids, mode = 'equal') {
    update(() => {
      const b = board();
      const k = b.tiers.length;
      if (!k) return;
      const sorted = ids.filter(id => b.items[id]).sort((x, y) => b.items[y].rating - b.items[x].rating);
      const counts = tierCounts(sorted.length, k, mode);
      sorted.forEach(id => unplace(b, id));
      let p = 0;
      b.tiers.forEach((t, i) => { t.items.push(...sorted.slice(p, p + counts[i])); p += counts[i]; });
    });
  }

  const tierLook = t => { const o = {}; ['textColor', 'grad'].forEach(k => { if (t[k] != null) o[k] = t[k]; }); return o; };
  function mergeBoards(opts) {
    return update(s => {
      const sources = opts.sources.map(id => s.boards.find(b => b.id === id)).filter(Boolean);
      let dest;
      if (opts.target === 'current') {
        dest = board();
        if (!sources.includes(dest)) sources.unshift(dest);
      } else {
        dest = makeBoard(opts.title || I18n.t('Merged tier list'));
        const first = sources[0];
        dest.tiers = first.tiers.map(t => Object.assign(makeTier(t.label, t.color), tierLook(t)));
        takeKeys(dest, first, LOOK_KEYS.concat(COVER_KEYS, 'mix'));
        dest.subtitle = I18n.t('Merged: ') + sources.map(b => b.title).join(' + ');
      }
      const destTiers = dest.tiers.map(t => ({ id: t.id, label: t.label, color: t.color, ...tierLook(t) }));
      const tierIndexFor = (srcBoard, t, ti) => {
        if (opts.tierMode === 'index') {
          if (ti < destTiers.length) return ti;
        } else {
          const j = destTiers.findIndex(d => U.norm(d.label) === U.norm(t.label));
          if (j >= 0) return j;
        }
        destTiers.push({ id: U.uid('t_'), label: t.label, color: t.color, ...tierLook(t) });
        return destTiers.length - 1;
      };

      const entries = [];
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
        if (it.links[0]) return 'l:' + linkKey(it.links[0].url);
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
          const board = new Map(grp.map(e => [e.item, e.from.title]));
          joinCards(it, grp.map(e => e.item), x => (x.note && x.note.trim() ? `[${board.get(x)}] ${x.note.trim()}` : ''));
        }
        const placed = grp.map(e => e.pos).filter(p => p >= 0);
        let pos = -1;
        if (placed.length) pos = opts.dup === 'avg' ? Math.round(placed.reduce((a, x) => a + x, 0) / placed.length) : Math.min(...placed);
        newItems[it.id] = it;
        if (pos >= 0) lists[pos].push(it.id); else pool.push(it.id);
      }

      dest.items = newItems;
      dest.tiers = destTiers.map((t, i) => Object.assign({}, t, { items: lists[i] }));
      dest.pool = pool;
      if (opts.target !== 'current') s.boards.unshift(dest);
      s.activeId = dest.id;
      return { boardId: dest.id, count: Object.keys(newItems).length, merged };
    });
  }

  function sameTags(s) {
    const first = new Map(), map = {};
    s.tags = s.tags.filter(t => {
      const k = U.norm(t.name), was = first.get(k);
      if (!was) { first.set(k, t.id); return true; }
      map[t.id] = was;
      return false;
    });
    if (!Object.keys(map).length) return;
    for (const b of s.boards) for (const id in b.items) { const it = b.items[id]; if (it && (it.tags || []).some(x => map[x])) it.tags = [...new Set(it.tags.map(x => map[x] || x))]; }
  }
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
    sameTags(out);
    return dropStarters(out);
  }

  const SYNCED = ['nickname', 'linkChoices', 'dkStats'];
  function mergeSyncedSettings(dst, src) {
    if (!dst || !src) return;
    const own = Array.isArray(dst.palettes) ? dst.palettes : [];
    for (const p of Array.isArray(src.palettes) ? src.palettes : []) if (p && p.id && !own.find(x => x.id === p.id)) own.push(JSON.parse(JSON.stringify(p)));
    if (own.length) dst.palettes = own;
    for (const k of SYNCED) {
      if (src[k] && (!dst[k] || (src[k + 'At'] || 0) > (dst[k + 'At'] || 0))) { dst[k] = src[k]; dst[k + 'At'] = src[k + 'At'] || 0; }
    }
  }

  let starterTitles = null;
  function isStarter(b) {
    if (!b) return false;
    if (b.starter) return true;

    if (!starterTitles) starterTitles = I18n.variants('My first tier list');
    if (Object.keys(b.items || {}).length || !starterTitles.includes(b.title)) return false;
    if (b.cover || (b.bg && b.bg.image) || (b.description || '').trim()) return false;
    const labels = (b.tiers || []).map(x => x.label).join(',');
    return labels === '' || labels === 'S,A,B,C,D,F';
  }
  const hasRealBoards = s => !!(s && Array.isArray(s.boards) && s.boards.some(b => !isStarter(b)));

  function dropStarters(s) {
    if (!hasRealBoards(s)) return s;
    s.boards = s.boards.filter(b => !isStarter(b));
    if (!s.boards.find(b => b.id === s.activeId)) s.activeId = s.boards[0].id;
    return s;
  }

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
        if (cards > before) touch([lb]);
      }
      mergeSyncedSettings(s.settings, other.settings);
      dropStarters(s);
    }, { board: false });
    return { boards, cards };
  }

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

  function saveFilter(name, q) { update(s => { s.savedFilters.push({ id: U.uid('f_'), name, q }); }, { board: false }); }
  function deleteFilter(id) { update(s => { s.savedFilters = s.savedFilters.filter(f => f.id !== id); }, { board: false }); }

  const DEVICE_SETTINGS = ['font', 'fontHead', 'fontScope', 'updNotify', 'updAuto', 'sidebar', 'folded', 'blind'];

  const VIEW_SETTINGS = ['theme', 'filterMode', 'crtFx', 'crtFps', 'dateFormat', 'dateRoman', 'battleShow', 'segRate', 'dkSpeed', 'dkHints', 'colors', 'colorType', 'blindLow', 'rateKeys', 'rateHide', 'rateMix', 'rateBlur'];

  const deviceSettings = (s, fresh = false) => { const o = {}; DEVICE_SETTINGS.concat(fresh ? [] : VIEW_SETTINGS).forEach(k => { o[k] = s.settings ? s.settings[k] : undefined; }); return o; };
  function setSetting(k, v) { state.settings[k] = v; emit('settings'); save(); }

  function setSyncedSetting(k, v) { update(s => { s.settings[k] = v; s.settings[k + 'At'] = Date.now(); }, { board: false, undo: false, reason: 'settings' }); }

  return {
    TIER_PALETTES, BG_KEYS, TEMPLATES, TAG_COLORS, LOOK_NUMS, PIC_NUMS, LOOK_KEYS, COVER_KEYS, lookNum, picNum, takeKeys, cleanFont, deviceSettings, cropOf,
    load, get, on, onSaved, update, undo, redo, step: () => step, level: () => level, forgetLast, hold, undoImages, replaceState, normalize, flush: () => save.flush() || writing, unsaved: () => save.pending() || !!writing,
    tierCounts, battlePlan, planZones, placesOf, applyBattleLayout,
    isStarter, dropStarters, hasRealBoards, addNewFrom,
    canUndo: () => undoStack.length > 0, canRedo: () => redoStack.length > 0,
    board, tag, tagByName, locate, zoneList, orderedIds, listIds, cardCount, tagCounts, dateText, referencedImages, makeItem,
    createBoard, setActive, updateBoard, deleteBoard, duplicateBoard, moveBoard, cloneBoard, boardOrder, placeBoard, setBoardPinned, patchBoard, copyLook, resetLook,
    addItems, moveItem, moveItems, sendItems, tagItems, sortItems, updateItem, patchItems, deleteItems, duplicateItems, findTwins, mergeTwins,
    addTier, nextColor, newTierName, updateTier, moveTier, moveTierTo, isCollapsed, collapseTier, isBlind, setBlind, clearTier, deleteTier, applyPalette,
    ensureTag, updateTag, deleteTag, toggleItemTag,
    recordBattle, restoreStats, resetRatings, distribute,
    mergeBoards, mergeStates, importBoards,
    saveFilter, deleteFilter, setSetting, setSyncedSetting, palettes, savePalette, deletePalette,
  };
})();

