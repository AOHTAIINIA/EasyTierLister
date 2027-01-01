'use strict';

const Battle = (() => {
  const { h, ic, G, shuffle } = U;

  const CUP_POINTS = 5;
  const points = it => (it.picks || 0) + CUP_POINTS * (it.cups || 0);
  let lastMode = 'elo';

  const CHANGE_KEY = 'etl-battle-change';
  const changeFor = (() => {
    try { const v = JSON.parse(localStorage.getItem(CHANGE_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; }
  })();
  const saveChange = () => { try { localStorage.setItem(CHANGE_KEY, JSON.stringify(changeFor)); } catch (e) {  } };
  const changeHere = new Set();

  const changeAllowed = b => changeHere.has(b.id) || !b.tiers.some(t => t.items.length);

  let segCarry = null;

  async function changeOnThisBoard(b, mode, take) {
    if (changeAllowed(b)) { changeHere.add(b.id); return true; }
    const c = await UI.choose('The game will move cards between tiers. Play in a copy of the board so the current layout stays safe?', [
      { label: 'Play in a copy', value: 'copy', hint: 'A copy of the board is made, this one stays as it is' },
      { label: 'Play on this board', value: 'here', hint: 'Cards will be moved right here. You can put them back with a button or Ctrl+Z' },
    ], { title: 'Tier distribution' });
    if (c === 'here') { changeHere.add(b.id); return true; }
    if (c === 'copy') {
      lastMode = mode; changeFor[mode] = true; saveChange();
      const carry = take ? take() : null, itemMap = {};
      const id = Store.duplicateBoard(b.id, itemMap);

      if (carry && itemMap[carry.id]) segCarry = Object.assign({}, carry, { id: itemMap[carry.id], board: id });
      changeHere.add(id);
      UI.toast('A copy of the board was made, playing there');
    }
    return false;
  }

  function pickPair(ids, items, last) {
    const arr = ids.map(id => items[id]).filter(Boolean);
    if (arr.length < 2) return null;
    const minB = Math.min(...arr.map(i => i.battles));
    const fresh = arr.filter(i => i.battles <= minB + 1);
    const a = fresh[Math.floor(Math.random() * fresh.length)];
    const others = arr.filter(i => i.id !== a.id)
      .map(i => ({ i, d: Math.abs(i.rating - a.rating) + Math.random() * 60 }))
      .sort((x, y) => x.d - y.d).map(x => x.i);
    let cand = others.slice(0, Math.min(4, others.length));
    if (last) {
      const f = cand.filter(c => !(last.includes(c.id) && last.includes(a.id)));
      if (f.length) cand = f;
    }
    const b = cand[Math.floor(Math.random() * cand.length)];
    return Math.random() < 0.5 ? [a.id, b.id] : [b.id, a.id];
  }

  function boundaryPair(ids, b, last) {
    const sorted = ids.map(id => b.items[id]).filter(Boolean).sort((x, y) => y.rating - x.rating);
    const zones = Store.planZones(b, sorted.length);
    let cand = [];
    for (let i = 0; i < sorted.length - 1; i++) if (zones[i] !== zones[i + 1]) cand.push({ a: sorted[i].id, b: sorted[i + 1].id, gap: sorted[i].rating - sorted[i + 1].rating });
    if (last) { const f = cand.filter(c => !(last.includes(c.a) && last.includes(c.b))); if (f.length) cand = f; }
    if (!cand.length) return null;
    cand.sort((x, y) => x.gap - y.gap);
    const c = cand[Math.floor(Math.random() * Math.min(3, cand.length))];
    return Math.random() < 0.5 ? [c.a, c.b] : [c.b, c.a];
  }

  function buildScopes(b, custom, min = 2, keep = null) {
    const all = Store.listIds(b), blind = Store.isBlind(b);
    const scopes = [];
    const add = (key, label, get) => { const ids = get(b); if (ids.length >= min || key === 'custom' || key === keep) scopes.push({ key, label, get, ids }); };
    if (custom && custom.ids.length) add('custom', custom.label, x => custom.ids.filter(id => x.items[id]));
    scopes.push({ key: 'all', label: 'Whole board', get: x => Store.listIds(x), ids: all });
    add('pool', 'Unsorted|many', x => x.pool.filter(id => x.items[id]));

    b.tiers.filter(t => !blind || keep === 'tier:' + t.id).forEach(t => add('tier:' + t.id, 'Tier ' + t.label, x => { const tt = x.tiers.find(y => y.id === t.id); return tt ? tt.items.filter(id => x.items[id]) : []; }));
    const tags = new Set();
    all.forEach(id => b.items[id].tags.forEach(t => tags.add(t)));
    tags.forEach(tid => { const t = Store.tag(tid); if (t) add('tag:' + tid, '#' + t.name, x => Store.listIds(x).filter(id => x.items[id].tags.includes(tid))); });
    return scopes;
  }

  function mount(container, { scopeIds, scopeLabel, onChange, onDone, startMode, segEnv } = {}) {
    const boardId = Store.board().id;
    const board = () => Store.board(boardId);
    if (changeAllowed(board())) changeHere.add(boardId);

    const segOk = !Sync.Tg.available;
    if (startMode && (startMode !== 'seg' || segOk)) lastMode = startMode;
    if (lastMode === 'seg' && !segOk) lastMode = 'elo';
    let custom = scopeIds && scopeIds.length ? { label: scopeLabel || 'By filter', ids: scopeIds } : null;
    let scopes = buildScopes(board(), custom, lastMode === 'seg' ? 1 : 2);
    let scope = scopes[0];
    let pair = null, last = null;
    const history = [];
    let voteLevel = 0;
    let rounds = 0;
    let mode = lastMode;
    let voting = false;
    const isChange = () => mode !== 'durak' && !!changeFor[mode] && changeHere.has(boardId);

    let K = null;

    let R = null;
    let origin = null;
    const noDraw = () => mode === 'king' || mode === 'tour';
    const liveIds = () => { const b = board(); return !b ? [] : mode === 'seg' ? scope.get(b) : scope.ids.filter(id => b.items[id]); };
    const byRating = ids => { const b = board(); return ids.filter(id => b.items[id]).sort((x, y) => b.items[y].rating - b.items[x].rating); };

    function placesDone(k, n) {
      if (k >= n - 1) return true;
      return new Set(Store.planZones(board(), n).slice(k)).size <= 1;
    }
    const placedOrder = () => (mode === 'king' && K ? K.places : mode === 'tour' && R ? tourSlots() : []);
    const isFinished = () => (mode === 'king' ? !!(K && K.finished) : mode === 'tour' ? !!(R && R.finished) : false);

    function relayout() {
      if (!isChange()) return;
      const ids = liveIds();
      if (!origin) origin = Store.placesOf(ids);
      if (mode === 'elo') Store.applyBattleLayout({ ids, order: byRating(ids), origin, finished: true });
      else Store.applyBattleLayout({ ids, order: placedOrder(), origin, finished: isFinished() });
    }

    const zoneOf = (k, n) => Store.planZones(board(), n)[k];
    const zoneLabel = z => { const t = board().tiers.find(x => x.id === z); return t ? t.label : I18n.tr('Unsorted|many'); };
    const blind = () => Store.isBlind(board());
    const zoneTier = z => board().tiers.find(x => x.id === z);
    const zonePill = z => (zoneTier(z) ? UI.tierPill(board(), zoneTier(z), 'zone-pill') : h('span', { class: 'pill-badge zone-pill', style: { '--c': 'var(--line-3)' } }, 'Unsorted|many'));

    const zoneWord = z => (board().tierNames === false && zoneTier(z) ? UI.tierPill(board(), zoneTier(z)) : h('b', { own: zoneLabel(z) }));
    function placeToast(k, id, n) {
      const it = board().items[id];
      if (!it || blind()) return;
      UI.toast(h('span', null, h('span', null, 'Place'), ' ' + k + ': ', h('b', { own: it.title || I18n.tr('Untitled') }), U.arrow(), zoneWord(zoneOf(k - 1, n))), { timeout: 1600 });
    }

    const crown = () => { K.places.push(K.king); K.champ = K.king; };
    function newRound() {
      const places = K ? K.places : [];
      const ids = shuffle(liveIds().filter(id => !places.includes(id)));
      K = { places, king: ids[0] || null, queue: ids.slice(1), streak: 0, fights: 0, champ: null, finished: false };

      if (K.king && !K.queue.length && places.length) crown();
    }

    function afterCrown() {
      if (!isChange()) return;
      const n = liveIds().length;
      placeToast(K.places.length, K.champ, n);
      if (placesDone(K.places.length, n)) { K.finished = true; relayout(); return; }
      relayout();
      newRound();
      if (K.champ) afterCrown();
    }

    function newBracket(members) {
      const q = shuffle(members.slice());
      return { round: 1, rounds: Math.max(1, Math.ceil(Math.log2(Math.max(2, members.length)))), roundSize: q.length,
        fight: 0, queue: q, next: [], losers: [[]], pair: null, winner: null };
    }

    function draw(B) {
      for (;;) {
        if (B.queue.length >= 2) { B.pair = [B.queue.shift(), B.queue.shift()]; B.fight++; return; }
        if (B.queue.length === 1) B.next.push(B.queue.shift());
        if (B.next.length <= 1) { B.winner = B.next[0] || null; B.pair = null; return; }
        B.queue = shuffle(B.next); B.next = []; B.round++; B.roundSize = B.queue.length; B.fight = 0; B.losers.push([]);
      }
    }

    const bracketLeft = B => (B ? Math.max(0, B.queue.length + B.next.length + (B.pair ? 2 : 0) - 1) : 0);
    const groupsTotal = () => R.groups.reduce((a, g) => a + g.length, 0);
    const groupStart = i => R.groups.slice(0, i).reduce((a, g) => a + g.length, 0);

    function groupLayout() {
      const zones = Store.planZones(board(), groupsTotal());
      let off = 0;
      return R.groups.map((g, i) => {
        const split = g.length > 1 && new Set(zones.slice(off, off + g.length)).size > 1;
        const x = { g, off, zone: zones[off], split, open: split || (!!R.B && i === R.gi) };
        off += g.length;
        return x;
      });
    }

    const tourCopy = () => R && Object.assign({}, R, { groups: R.groups.map(g => g.slice()),
      B: R.B && Object.assign({}, R.B, { queue: R.B.queue.slice(), next: R.B.next.slice(), losers: R.B.losers.map(l => l.slice()), pair: R.B.pair && R.B.pair.slice() }) });
    function newTour() {
      const ids = liveIds();
      R = { groups: [ids.slice()], B: null, gi: 0, main: ids.length >= 2, champ: null, votes: 0, finished: false };
      if (ids.length < 2) return;
      R.B = newBracket(ids);
      draw(R.B);
    }

    function bracketDone() {
      const B = R.B, alive = id => !!board().items[id];
      const res = [[B.winner], ...B.losers.slice().reverse()].map(g => g.filter(id => id && alive(id))).filter(g => g.length);
      if (res.length) R.groups.splice(R.gi, 1, ...res);
      R.B = null;
      if (R.main) {
        R.main = false;
        R.champ = B.winner && alive(B.winner) && R.votes ? B.winner : null;
        if (R.champ) Store.updateItem(R.champ, it => ({ cups: (it.cups || 0) + 1 }), 'battle');
      }
      if (isChange()) nextSplit();
    }

    function nextSplit() {
      if (groupsTotal() < 2) return;
      const layout = groupLayout();
      if (!(R.B && layout[R.gi] && layout[R.gi].split)) {
        R.B = null;
        const k = layout.findIndex(x => x.split);
        if (k >= 0) { R.gi = k; R.B = newBracket(layout[k].g); draw(R.B); } else R.finished = true;
      }
      relayout();
    }

    const tourSlots = () => (R ? groupLayout().flatMap(x => (x.open ? x.g.map(() => null) : byRating(x.g))) : []);

    function pruneTour() {
      if (!R) return;
      const alive = id => !!board().items[id];
      const B = R.B;
      if (R.groups.every(g => g.every(alive)) && !(B && B.pair && !B.pair.every(alive))) return;
      let gi = R.gi, gone = false;
      const groups = [];
      R.groups.forEach((g, i) => { const f = g.filter(alive); if (f.length) groups.push(f); else if (i < R.gi) gi--; else if (i === R.gi) gone = true; });
      R.groups = groups; R.gi = Math.max(0, gi);
      if (!B) return;
      if (gone) { R.B = null; R.main = false; if (isChange()) nextSplit(); return; }
      B.queue = B.queue.filter(alive); B.next = B.next.filter(alive);
      B.losers = B.losers.map(l => l.filter(alive));
      const keep = (B.pair || []).filter(alive);
      if (B.pair && keep.length < 2) { B.queue = keep.concat(B.queue); B.pair = null; B.fight = Math.max(0, B.fight - 1); draw(B); }
      if (!B.pair) bracketDone();
    }

    function tourLabel() {
      if (!R) return '';
      if (R.finished) return 'All places are decided';
      const B = R.B;
      if (!B) return R.champ ? 'Tournament winner' : '';
      const per = Math.floor(B.roundSize / 2);
      const round = B.roundSize === 2 ? 'Final' : B.roundSize <= 4 ? 'Semifinal' : `Round ${B.round} of ${B.rounds}` + (per > 1 ? ` · match ${B.fight} of ${per}` : '');
      if (R.main) return round;
      const off = groupStart(R.gi), len = R.groups[R.gi].length;
      return len === 2 ? `Match for place ${off + 1}` : `Places ${off + 1}–${off + len} · ` + round;
    }

    const restart = () => {
      K = null; R = null; origin = null; history.length = 0;
      if (mode === 'king') newRound();
      if (mode === 'tour') newTour();
      if (mode === 'elo') relayout();
    };

    function resume() {
      const n = liveIds().length;
      if (mode === 'king' && K && isChange()) {
        if (K.finished && !placesDone(K.places.length, n)) { K.finished = false; relayout(); newRound(); if (K.champ) afterCrown(); }
        else if (!K.finished && K.champ) {

          if (placesDone(K.places.length, n)) { K.finished = true; relayout(); } else { relayout(); newRound(); if (K.champ) afterCrown(); }
        } else relayout();
      } else if (mode === 'tour' && R && isChange()) {

        pruneTour();
        if (!R.main) { R.finished = false; nextSplit(); } else relayout();
      } else relayout();
      next();
    }

    const scopeSel = h('select', { class: 'input select', onChange: () => {
      if (scopeSel.value === 'pick') { scopeSel.value = String(scopes.indexOf(scope)); pickList(); return; }
      scope = scopes[+scopeSel.value];
      scope.ids = scope.get(board());
      scopeChanged();
    } });
    function drawScopes() {
      scopeSel.innerHTML = '';
      const b = board();

      U.append(scopeSel, [scopes.map((x, i) => h('option', { value: String(i) }, `${x.label} (${(mode === 'seg' && b ? x.get(b) : x.ids).length})`)), h('option', { value: 'pick' }, 'Own list…')]);
      scopeSel.value = String(Math.max(0, scopes.indexOf(scope)));
    }

    function rebuildScopes() {
      const keep = scope && scope.key;
      scopes = buildScopes(board(), custom, mode === 'seg' ? 1 : 2, keep);
      scope = scopes.find(x => x.key === keep) || scopes[0];
      drawScopes();
    }
    let scopeSig = '';
    function syncScopes() {
      const b = board();
      const sig = JSON.stringify([scopes.map(x => [x.key, x.label, x.get(b).length]), b.tiers.map(t => t.id + t.label + ':' + t.items.length), Store.orderedIds(b).length]);
      if (sig === scopeSig) return;
      scopeSig = sig;
      rebuildScopes();
    }
    function scopeChanged() {
      settle();
      if (mode === 'seg') { if (seg) seg.setIds(liveIds()); if (onChange) onChange(stats()); return; }
      if (mode === 'durak') { if (durak) durak.setScope(liveIds()); if (onChange) onChange(stats()); return; }
      restart(); next();
    }

    function pickList() {
      const b = board();
      const chosen = new Set(custom && custom.label === I18n.tr('Own list') ? custom.ids : []);
      const list = h('div', { class: 'pick-list' });
      const search = h('input', { class: 'input', placeholder: I18n.tr('Search by title'), onInput: () => draw() });
      const count = h('span', { class: 'muted small' });
      const zone = id => { const t = b.tiers.find(x => x.items.includes(id)); return !t ? 'Unsorted|many' : Store.isBlind(b) ? 'sorted' : b.tierNames === false ? UI.tierPill(b, t) : U.raw(t.label); };
      function draw() {
        const q = U.norm(search.value || '');
        list.innerHTML = '';
        U.append(list, Store.listIds(b).filter(id => !q || U.norm(b.items[id].title || '').includes(q)).map(id =>
          h('label', { class: 'show-row pick-row' }, h('input', { type: 'checkbox', checked: chosen.has(id), onChange: e => { if (e.target.checked) chosen.add(id); else chosen.delete(id); upd(); } }),
            h('span', { class: 'pick-title', textContent: b.items[id].title || I18n.tr('Untitled') }), h('span', { class: 'muted small' }, zone(id)))));
        upd();
      }
      const upd = () => { count.textContent = I18n.tr('Selected') + ': ' + chosen.size; okBtn.disabled = !chosen.size; };
      const okBtn = h('button', { class: 'btn primary', onClick: () => {
        custom = { label: I18n.tr('Own list'), ids: Store.orderedIds(b).filter(id => chosen.has(id)) };
        m.close();
        scopes = buildScopes(board(), custom, mode === 'seg' ? 1 : 2);
        scope = scopes[0];
        drawScopes();
        scopeChanged();
      } }, 'Done');
      const m = UI.modal({ title: 'Own list', cls: 'pick-modal',
        body: [h('p', { class: 'muted small' }, 'Tick the cards you want to go through.'), search, list],
        footer: [count, h('div', { class: 'spacer' }),
          h('button', { class: 'btn ghost', onClick: () => { Store.orderedIds(b).forEach(id => chosen.add(id)); draw(); } }, 'Select all'),
          h('button', { class: 'btn ghost', onClick: () => { chosen.clear(); draw(); } }, 'Select none'), okBtn] });
      draw();
    }
    const modeSeg = h('div', { class: 'segment small battle-modes' }, [['elo', 'Ranking'], ['king', 'King of the hill (places)'], ['tour', 'King of the hill (rounds)'], ['durak', 'Durak'], ...(segOk ? [['seg', 'Segment rating']] : [])].map(([v, label]) =>
      h('button', { class: v === mode ? 'on' : '', dataset: { mode: v }, onClick: async () => {
        if (mode === v) return;
        if (mode === 'durak' && Durak.online() && !(await Durak.confirmLeave())) return;
        mode = lastMode = v;
        modeSeg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.mode === v));
        applyMode();
      } }, label)));

    const changeSeg = h('div', { class: 'segment small battle-change' }, [[false, 'Don\'t change the board'], [true, 'Sort into tiers']].map(([v, label]) =>
      h('button', { dataset: { change: String(v) }, onClick: () => setChange(v) }, label)));
    const planBtn = h('button', { class: 'btn small plan-btn', title: I18n.tr('How many cards go in each tier'), onClick: () => openPlan() });
    const showBtn = h('button', { class: 'btn small show-btn', title: 'What is shown on cards during a battle', onClick: e => showMenu(e.currentTarget) }, ic(G.filter), ' Show');
    const changeBox = h('div', { class: 'battle-variant' }, changeSeg, planBtn, showBtn);
    function renderVariant() {
      const on = isChange();
      changeSeg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.change === String(on)));

      changeBox.classList.toggle('blank', mode === 'durak');

      planBtn.classList.toggle('hidden', !on || mode === 'seg');
      showBtn.classList.toggle('hidden', mode === 'seg');

      const b = board(), n = liveIds().length;
      if (!b || !on) return;
      const plan = Store.battlePlan(b, n);
      planBtn.innerHTML = '';
      const parts = [];
      plan.tiers.filter(t => t.n > 0).forEach(t => { if (parts.length) parts.push(' · '); parts.push(zoneWord(t.id), ' ' + t.n); });
      if (!parts.length) parts.push(h('span', null, 'Tier plan'));
      U.append(planBtn, [ic(G.list), ' ', parts]);
    }
    async function setChange(v) {
      if (isChange() === v) return;
      if (v && !(await changeOnThisBoard(board(), mode, () => (mode === 'seg' && seg ? seg.pending() : null)))) return;
      changeFor[mode] = v; saveChange();
      renderVariant();
      if (mode === 'seg') { if (seg) seg.changed(); return; }
      if (v) resume(); else render();
    }

    function restoreBoard() {
      if (!origin) return;
      Store.applyBattleLayout({ ids: Object.keys(origin), order: [], origin, finished: false });
      changeFor[mode] = false; saveChange();
      UI.toast('The board is back as it was', { action: UI.undo() });
      restart(); renderVariant(); next();
    }

    let durak = null;
    const durakBox = h('div', { class: 'durak-wrap hidden' });
    let seg = null;
    const segBox = h('div', { class: 'seg-wrap hidden' });
    function applyMode() {
      settle();
      const dk = mode === 'durak', sg = mode === 'seg';
      [progress, layout].forEach(el => el.classList.toggle('hidden', dk || sg));
      durakBox.classList.toggle('hidden', !dk);
      segBox.classList.toggle('hidden', !sg);
      rebuildScopes();
      renderVariant();

      const notify = () => { if (onChange) onChange(stats()); };
      if (!dk && durak) { durak.destroy(); durak = null; }
      if (!sg && seg) { seg.destroy(); seg = null; }
      if (dk) { if (!durak) durak = Durak.mount(durakBox, { onState: notify, ids: liveIds() }); else durak.setScope(liveIds()); notify(); }
      else if (sg) {
        if (!seg) {
          seg = Seg.mount(segBox, { ids: liveIds(), env: Object.assign({}, segEnv, { change: isChange }), onState: notify });

          const b = board();
          if (segCarry && b && segCarry.board === b.id) seg.resume(segCarry);
          segCarry = null;
        } else seg.setIds(liveIds());
        notify();
      }
      else { restart(); next(); }
    }
    const arena = h('div', { class: 'arena' });
    const keys = h('div', { class: 'battle-keys' });
    const side = h('div', { class: 'battle-side card-box' });
    const progress = h('div', { class: 'battle-progress' });

    const scopeField = h('div', { class: 'field-inline' }, h('span', { class: 'muted' }, 'Contestants'), scopeSel);
    const layout = h('div', { class: 'battle-layout' }, h('div', { class: 'arena-wrap' }, arena, keys), side);
    container.innerHTML = '';

    container.append(h('div', { class: 'battle-top' }, h('div', { class: 'battle-row' }, modeSeg, scopeField), h('div', { class: 'battle-row battle-row2' }, changeBox, progress)), layout, durakBox, segBox);
    drawScopes();

    function openPlan() {
      const b = board(), n = liveIds().length;
      const plan = Store.battlePlan(b, n);
      const inputs = plan.tiers.map(t => h('input', { class: 'input plan-num', type: 'number', min: '0', step: '1', inputmode: 'numeric', value: String(t.n), onInput: upd }));

      const bars = plan.tiers.map(() => h('i'));
      const inks = U.inkFor(b.tiers.map(t => t.color));
      const step = (i, d) => { inputs[i].value = String(Math.max(0, Math.floor(+inputs[i].value || 0) + d)); upd(); };
      const presets = [['equal', 'Evenly'], ['pyramid', 'Pyramid'], ['bell', 'Bell curve']].map(([v, label]) => [v, h('button', { type: 'button', onClick: () => preset(v) }, label)]);
      const restSel = h('select', { class: 'input select', onChange: upd },
        b.tiers.map(t => h('option', { value: t.id, own: t.label })), h('option', { value: 'pool' }, 'Unsorted|many'));
      restSel.value = plan.rest;
      const info = h('div', { class: 'plan-info muted small' });
      const counts = () => inputs.map(i => Math.max(0, Math.min(100000, Math.floor(+i.value || 0))));
      function upd() {
        const c = counts(), sum = c.reduce((a, x) => a + x, 0), max = Math.max(1, ...c);
        bars.forEach((x, i) => { x.style.width = (c[i] / max * 100) + '%'; });
        presets.forEach(([v, btn]) => btn.classList.toggle('on', Store.tierCounts(n, b.tiers.length, v).every((x, i) => x === c[i])));
        info.innerHTML = '';
        U.append(info, [h('span', null, 'Participants'), ': ' + n + ' · ', h('span', null, 'In the plan'), ': ' + sum,
          sum < n ? [' · ', h('span', null, 'The rest'), ': ' + (n - sum) + U.arrow(), zoneWord(restSel.value)] : null,
          sum > n ? h('div', { class: 'plan-warn' }, 'There are fewer cards than places: the lower tiers get fewer cards or stay empty.') : null]);
      }
      const preset = mode => { Store.tierCounts(n, b.tiers.length, mode).forEach((c, i) => { inputs[i].value = String(c); }); upd(); };
      upd();
      const m = UI.modal({
        title: 'Tier distribution', cls: 'plan-modal small',
        body: [
          h('p', { class: 'muted' }, 'How many cards go into each tier after the game. If there is a tie at a tier boundary, a separate match decides the place.'),
          h('div', { class: 'segment small plan-presets' }, presets.map(x => x[1])),
          h('div', { class: 'plan-list' }, b.tiers.map((t, i) => h('div', { class: 'plan-line', style: { '--c': t.color } },
            h('span', { class: 'plan-tier', style: { color: inks[i] }, own: t.label }),
            h('span', { class: 'plan-bar' }, bars[i]),
            h('div', { class: 'stepper' },
              h('button', { type: 'button', class: 'step-btn', 'aria-label': '-1', onClick: () => step(i, -1) }, '−'), inputs[i],
              h('button', { type: 'button', class: 'step-btn', 'aria-label': '+1', onClick: () => step(i, 1) }, '+'))))),
          h('label', { class: 'plan-row plan-rest' }, h('span', null, 'Other cards'), restSel),
          info,
        ],
        footer: [
          h('div', { class: 'spacer' }),
          h('button', { class: 'btn ghost', onClick: () => m.close() }, 'Cancel'),
          h('button', { class: 'btn primary', onClick: () => {
            const c = counts(), obj = {};
            b.tiers.forEach((t, i) => { if (c[i] > 0) obj[t.id] = c[i]; });
            Store.updateBoard({ battlePlan: { counts: obj, rest: restSel.value } });
            m.close();
            renderVariant();
            resume();
          } }, 'Save'),
        ],
      });
    }

    function stats() {
      if (mode === 'durak') return { game: true, durak };
      if (mode === 'seg') return { seg: true, info: seg ? seg.info() : null };
      const b = board();
      const ids = liveIds();
      const n = ids.length;
      if (mode === 'king' && K) {
        const target = K.fights + K.queue.length;
        return { n, total: K.fights, target, exact: true, rounds, pct: target ? Math.round(K.fights / target * 100) : 100 };
      }
      if (mode === 'tour' && R) {

        const target = R.votes + bracketLeft(R.B);
        const exact = R.finished || (!isChange() && (R.main || !R.B));
        return { n, total: R.votes, target, exact, rounds, pct: target ? Math.round(R.votes / target * 100) : 100 };
      }
      const total = Math.round(ids.reduce((a, id) => a + b.items[id].battles, 0) / 2);
      const target = Math.max(1, Math.ceil(n * Math.log2(Math.max(2, n)) * 0.75));
      return { n, total, target, rounds, pct: Math.min(100, Math.round(total / target * 100)) };
    }

    function next() {
      last = pair;
      const b = board();
      if (!b) return;
      if (mode === 'king') {

        if (K) { K.places = K.places.filter(id => b.items[id]); K.queue = K.queue.filter(id => b.items[id]); }
        if (K && !K.finished && K.king && !b.items[K.king]) {
          K.king = K.queue.shift() || null; K.streak = 0;

          if (K.king && !K.queue.length && !K.champ) { crown(); afterCrown(); }
        }
        pair = K && !K.finished && K.king && K.queue.length ? [K.king, K.queue[0]] : null;
      } else if (mode === 'tour') {

        pruneTour();
        pair = R && R.B && R.B.pair ? R.B.pair.slice() : null;
      } else {
        const ids = liveIds();

        const settled = ids.length && Math.min(...ids.map(id => b.items[id].battles)) >= 2;
        pair = (isChange() && settled && Math.random() < 0.5 && boundaryPair(ids, b, last)) || pickPair(ids, b.items, last);
      }
      voting = false;
      render();
    }

    let soon = 0;
    const nextSoon = () => { soon = setTimeout(next, 170); };
    const settle = () => { clearTimeout(soon); voting = false; };
    function vote(score) {
      if (!pair || voting || (noDraw() && score === 0.5)) return;
      const b = board();
      if (!b || pair.some(id => !b.items[id])) { next(); return; }
      voting = true;
      history.push({ stats: pair.map(id => { const it = b.items[id]; return { id, rating: it.rating, wins: it.wins, losses: it.losses, draws: it.draws, battles: it.battles, picks: it.picks, cups: it.cups }; }),
        k: K && Object.assign({}, K, { queue: K.queue.slice(), places: K.places.slice() }), r: tourCopy() });
      if (history.length > 300) history.shift();
      rounds++;
      if (mode === 'tour') {

        const B = R.B, w = score === 1 ? 0 : 1, winner = pair[w], loser = pair[1 - w];
        B.next.push(winner); B.losers[B.round - 1].push(loser); B.pair = null;
        draw(B);
        const ended = !B.pair;
        Store.recordBattle(pair[0], pair[1], score, { pick: true });
        R.votes++;
        if (ended) bracketDone();
        const el = arena.querySelector(w === 0 ? '.fighter.left' : '.fighter.right');
        if (el) el.classList.add('picked');
        voteLevel = Store.level();
        nextSoon();
        return;
      }
      Store.recordBattle(pair[0], pair[1], score);
      if (mode === 'king') {
        const winner = score === 1 ? pair[0] : pair[1];
        K.queue.shift(); K.fights++;
        if (winner === K.king) K.streak++; else { K.king = winner; K.streak = 1; }
        if (!K.queue.length) { crown(); afterCrown(); }
      } else relayout();
      const el = arena.querySelector(score === 1 ? '.fighter.left' : score === 0 ? '.fighter.right' : '.vs');
      if (el) el.classList.add('picked');
      voteLevel = Store.level();
      nextSoon();
    }

    function undoVote() {
      if (voting) return;
      const snap = history.pop();
      if (!snap) return;
      Store.restoreStats(snap.stats);
      rounds = Math.max(0, rounds - 1);
      if (mode === 'king') K = snap.k;
      if (mode === 'tour') { R = snap.r; pruneTour(); }
      relayout();
      voteLevel = Store.level();
      if (mode === 'king' || mode === 'tour') { next(); return; }
      pair = snap.stats.map(s => s.id);
      render();
    }

    function undoByKey() {
      if (!voting && !(history.length && Store.level() === voteLevel)) return false;
      undoVote();
      return true;
    }

    function skip() {
      if (voting) return;
      if (mode === 'king') { if (K && K.queue.length > 1) K.queue.push(K.queue.shift()); }

      if (mode === 'tour' && R && R.B && R.B.pair && R.B.queue.length) {
        R.B.queue.push(R.B.pair[1]);
        R.B.pair[1] = R.B.queue.shift();
      }
      next();
    }

    async function reset() {
      const ids = liveIds();
      if (!await UI.confirm(`Reset the rating and battle stats of ${ids.length} cards?`, { ok: 'Reset', danger: true })) return;
      Store.resetRatings(ids);
      rounds = 0; restart();
      next();
    }

    async function distribute() {
      const ids = liveIds();
      const b = board();
      const how = await UI.choose(`Distribute ${ids.length} cards into ${b.tiers.length} tiers by battle rating?`, [
        { label: 'Evenly', value: 'equal', hint: 'Roughly the same number in each tier' },
        { label: 'Pyramid', value: 'pyramid', hint: 'Few in the top tier, more in the lower ones' },
        { label: 'Bell curve', value: 'bell', hint: 'Most in the middle, only the special ones at the edges' },
        { label: 'By the tier plan', value: 'plan', hint: 'As many cards per tier as set in the tier plan' },
      ], { title: 'Tier distribution' });
      if (!how) return;
      if (how === 'plan') Store.applyBattleLayout({ ids, order: byRating(ids), finished: true });
      else Store.distribute(ids, how);
      UI.toast('Cards distributed into tiers', { action: UI.undo() });
      if (onDone) onDone();
    }

    function onKey(e) {
      if (mode === 'durak') return durak ? durak.onKey(e) : false;
      if (mode === 'seg') return seg ? seg.onKey(e) : false;
      if (U.isTyping(e.target)) return false;
      if (e.repeat && ['ArrowLeft', 'ArrowRight', 'ArrowUp', '1', '2', '='].includes(e.key)) return true;
      if (e.key === 'ArrowLeft' || e.key === '1') { vote(1); return true; }
      if (e.key === 'ArrowRight' || e.key === '2') { vote(0); return true; }
      if (e.key === 'ArrowUp' || e.key === '=') { vote(0.5); return true; }
      if (e.key === 'ArrowDown' || e.key === ' ') { skip(); return true; }
      if (e.key === 'Backspace') { undoVote(); return true; }
      return false;
    }

    const SHOW_KEYS = [['tier', 'Tier on the board'], ['rating', 'Rating and score'], ['tags', 'Tags'], ['note', 'Description'], ['link', 'Link']];
    const secret = k => (k === 'tier' || k === 'rating') && blind();
    const shown = k => { const v = (Store.get().settings.battleShow || {})[k]; return v !== false && !secret(k); };
    function showMenu(anchor) {
      const list = h('div', { class: 'show-list' }, SHOW_KEYS.filter(([k]) => !secret(k)).map(([k, label]) => UI.check(label, shown(k), on => {
        Store.setSetting('battleShow', Object.assign({}, Store.get().settings.battleShow, { [k]: on }));
        render();
      })));
      UI.menu(anchor, [{ header: 'Show on cards' }, { el: list }]);
    }

    const name = it => (it.title ? U.raw(it.title) : 'Untitled');
    function fighter(id, cls, crown) {
      const it = board().items[id];
      const img = Img.forItem(it);
      const tags = it.tags.map(t => Store.tag(t)).filter(Boolean);
      const li = it.links[0] ? U.linkInfo(it.links[0].url) : null;
      return h('button', { class: 'fighter ' + cls, onClick: () => vote(cls === 'left' ? 1 : 0) },
        h('div', { class: 'f-img' + (img ? '' : ' empty'), style: img ? null : Object.assign({ '--hue': U.hashHue(it.title || it.id) }, U.phVars(it.title)) }, img || h('span', null, name(it))),
        crown ? h('div', { class: 'king-badge' }, ic(G.starFill), h('span', null, 'King of the hill'), crown > 1 ? ' · ' + crown : null) : null,
        h('div', { class: 'f-info' },
          h('div', { class: 'f-title' }, name(it)),
          shown('tier') || shown('rating') ? h('div', { class: 'f-meta' },
            shown('tier') ? UI.placeBadge(board(), id) : null,
            shown('rating') ? h('span', { class: 'muted' }, `${it.rating} · ${it.wins}-${it.losses}`) : null,
            shown('rating') && it.cups ? h('span', { class: 'f-cups', title: I18n.tr('Tournament wins') }, ic(G.trophy), ' ' + it.cups) : null) : null,
          shown('tags') && tags.length ? h('div', { class: 'f-tags' }, tags.map(t => h('span', { class: 'tag', style: { '--c': t.color } }, U.tagText(t.name)))) : null,
          shown('note') && it.note ? h('div', { class: 'f-note', own: it.note.length > 220 ? it.note.slice(0, 220) + '…' : it.note }) : null,
          shown('link') && li ? h('a', { class: 'f-link', href: U.safeUrl(it.links[0].url), target: '_blank', rel: 'noopener noreferrer', onClick: e => e.stopPropagation() }, ic(G.link), ' ' + li.service) : null));
    }

    const restoreBtn = () => (origin && isChange() ? h('button', { class: 'btn small ghost side-restore', onClick: restoreBoard }, ic(G.undo), ' Put the board back') : '');

    function champion(b) {
      const id = K.champ, it = b.items[id], place = K.places.indexOf(id) + 1;
      const left = liveIds().filter(x => !K.places.includes(x)).length;
      return h('div', { class: 'empty-state king-done' },
        Img.forItem(it) || h('div', { class: 'empty-ic' }, ic(G.starFill)),
        h('div', { class: 'muted' }, h('span', null, 'Place'), ' ' + place),
        h('div', { class: 'empty-title' }, it ? name(it) : ''),
        h('div', { class: 'king-row' },
          left ? h('button', { class: 'btn primary', onClick: () => { newRound(); next(); } }, 'Find the next place') : h('span', { class: 'muted' }, 'All places are decided'),
          h('button', { class: 'btn ghost', onClick: () => { restart(); next(); } }, 'Start over')));
    }

    function tourDone(b) {
      const it = b.items[R.champ];
      const img = it ? Img.forItem(it) : null;
      return h('div', { class: 'empty-state king-done tour-done' },
        img ? h('div', { class: 'tour-img' }, img) : h('div', { class: 'empty-ic' }, ic(G.trophy)),
        h('div', { class: 'muted' }, 'Tournament winner'),
        h('div', { class: 'empty-title' }, it ? name(it) : ''),
        it && !blind() ? h('div', { class: 'muted small' }, h('span', null, 'Tournament wins'), ': ' + it.cups + ' · ', h('span', null, 'Points'), ': ' + points(it)) : null,
        h('div', { class: 'king-row' }, h('button', { class: 'btn primary', onClick: () => { restart(); next(); } }, 'New tournament')));
    }

    function layoutDone(b) {
      const order = placedOrder();
      const first = b.items[order[0]];
      const img = first ? Img.forItem(first) : null;
      const n = liveIds().length;
      const per = new Map();
      Store.planZones(b, n).forEach(z => per.set(z, (per.get(z) || 0) + 1));
      const zones = [...b.tiers.map(t => t.id), 'pool'].filter(z => per.has(z));
      return h('div', { class: 'empty-state king-done tour-done layout-done' },
        img ? h('div', { class: 'tour-img' }, img) : h('div', { class: 'empty-ic' }, ic(G.trophy)),
        h('div', { class: 'muted' }, 'The board is sorted by the game results'),
        h('div', { class: 'empty-title' }, first ? name(first) : ''),
        h('div', { class: 'zone-sum' }, zones.map(z => h('span', { class: 'zone-sum-i' }, zonePill(z), ' ' + per.get(z)))),
        h('div', { class: 'king-row' },
          h('button', { class: 'btn primary', onClick: () => { if (onDone) onDone(); } }, 'View the board'),
          h('button', { class: 'btn', onClick: () => { restart(); next(); } }, mode === 'tour' ? 'New tournament' : 'Start over'),
          origin ? h('button', { class: 'btn ghost', onClick: restoreBoard }, ic(G.undo), ' Put the board back') : null));
    }

    function render() {
      const b = board();
      if (!b) return;
      const ids = liveIds();
      const king = mode === 'king', tour = mode === 'tour';
      renderVariant();
      arena.innerHTML = '';
      keys.innerHTML = '';

      U.append(keys, [h('kbd', null, '←'), ' ', h('span', null, 'left'), '  ', h('kbd', null, '→'), ' ', h('span', null, 'right'), '  ',
        noDraw() ? null : [h('kbd', null, '↑'), ' ', h('span', null, 'draw'), '  '],
        h('kbd', null, '↓'), ' ', h('span', null, 'skip'), '  ', h('kbd', null, 'Backspace'), ' ', h('span', null, 'undo vote')]);
      if (!pair && isFinished()) {
        arena.appendChild(layoutDone(b));
      } else if (!pair && king && K && K.champ) {
        arena.appendChild(champion(b));
      } else if (!pair && tour && R && !R.B && R.champ) {
        arena.appendChild(tourDone(b));
      } else if (!pair) {
        arena.appendChild(h('div', { class: 'empty-state' },
          h('div', { class: 'empty-ic' }, ic(G.bolt)),
          h('div', { class: 'empty-title' }, ids.length < 2 ? 'At least 2 cards needed' : 'No pair to compare'),
          h('div', { class: 'muted' }, 'Add cards to the board or choose another group of contestants.')));
      } else {

        const crown = i => (king && i === 0 ? Math.max(1, K.streak) : 0);
        const canSkip = king ? K.queue.length > 1 : tour ? !!(R.B && R.B.queue.length) : true;
        arena.append(fighter(pair[0], 'left', crown(0)),
          h('div', { class: 'vs' }, h('span', { class: 'vs-word' }, 'VS'),
            noDraw() ? null : h('button', { class: 'btn small', onClick: () => vote(0.5) }, 'Draw'),
            canSkip ? h('button', { class: 'btn small ghost', onClick: skip }, 'Skip') : null,
            history.length ? h('button', { class: 'btn small ghost', onClick: undoVote }, ic(G.undo), ' Undo') : null),
          fighter(pair[1], 'right', crown(1)));
      }
      const st = stats();
      progress.innerHTML = '';
      const label = king ? `Battle ${Math.min(st.total + 1, st.target)} of ${st.target}`
        : tour ? tourLabel() : `${st.total} of ~${st.target} battles for a confident rating`;
      progress.append(h('div', { class: 'bar' }, h('div', { style: { width: st.pct + '%' } })), h('span', { class: 'muted small' }, label));

      side.innerHTML = '';
      if (blind()) {
        side.append(h('div', { class: 'side-head' }, h('div', { class: 'side-title' }, king ? 'Places' : tour ? 'Points' : 'Ranking'),
          h('div', { class: 'muted small' }, 'Blind mode: the results appear when you turn it off.')), restoreBtn());
        if (onChange) onChange(st);
        return;
      }
      const change = isChange();

      const placesList = (order, now) => {
        const its = order.map(id => b.items[id]).filter(Boolean);
        const zones = change ? Store.planZones(b, ids.length) : null;
        return its.length ? h('ol', { class: 'rank-list' }, its.map((it, i) => h('li', { class: it.id === now ? 'now' : '' }, Img.thumb(it),
          h('span', { class: 'rk-title' }, name(it)), zones ? zonePill(zones[i]) : null)))
          : h('div', { class: 'muted small' }, 'No places yet');
      };
      if (king && K) {
        side.append(h('div', { class: 'side-head' }, h('div', { class: 'side-title' }, 'Places'),
            h('div', { class: 'muted small' }, change ? 'The last one left takes the place and goes straight into its tier. The game goes on until it is clear which card goes into which tier.'
              : 'The winner stays, the loser is out. The last one standing takes the place.')),
          placesList(K.places, K.champ),
          h('div', { class: 'king-stats muted small' },
            h('span', null, h('span', null, 'Waiting'), ': ' + K.queue.length),
            h('span', null, h('span', null, 'Out'), ': ' + K.fights)),
          restoreBtn());
        if (onChange) onChange(st);
        return;
      }
      if (tour && R && change && !R.main) {

        const rows = groupLayout().map(({ g, off, zone, open }) => h('div', { class: 'pg-row' + (open ? ' open' : '') },
          h('span', { class: 'pg-place' }, g.length === 1 ? String(off + 1) : `${off + 1}–${off + g.length}`),

          h('div', { class: 'pg-cards' }, (open ? g : byRating(g)).slice(0, 8).map(id => { const it = b.items[id]; return it ? h('span', { class: 'pg-card' }, Img.thumb(it), h('span', { class: 'rk-title' }, name(it))) : null; }),
            g.length > 8 ? h('span', { class: 'pg-more muted small' }, '+' + (g.length - 8)) : null),
          open ? h('span', { class: 'pg-open' }, '?') : zonePill(zone)));
        side.append(h('div', { class: 'side-head' }, h('div', { class: 'side-title' }, 'Places'),
            h('div', { class: 'muted small' }, 'Whoever is knocked out later ranks higher. If cards knocked out in the same round land on a tier boundary, they play for the place separately, like a third-place match.')),
          h('div', { class: 'place-groups' }, rows), restoreBtn());
        if (onChange) onChange(st);
        return;
      }
      if (tour) {

        const top = ids.map(id => b.items[id]).sort((x, y) => points(y) - points(x) || y.cups - x.cups);
        side.append(h('div', { class: 'side-head' }, h('div', { class: 'side-title' }, 'Points'),
            h('div', { class: 'muted small' }, 'Pick in a round: +1 point, tournament win: +5.')),
          h('ol', { class: 'rank-list' }, top.slice(0, 60).map(it => h('li', { class: pair && pair.includes(it.id) ? 'now' : '' }, Img.thumb(it),
            h('span', { class: 'rk-title' }, name(it)),
            it.cups ? h('span', { class: 'rk-cups', title: I18n.tr('Tournament wins') }, ic(G.trophy), ' ' + it.cups) : null,
            h('span', { class: 'rk-score' }, String(points(it)))))));
        if (onChange) onChange(st);
        return;
      }
      const ranked = byRating(ids).map(id => b.items[id]);
      const zones = change ? Store.planZones(b, ranked.length) : null;
      side.append(h('div', { class: 'side-head' }, h('div', { class: 'side-title' }, 'Ranking'),
          h('div', { class: 'muted small' }, change ? 'The board is sorted by rating after every vote. Close pairs at tier boundaries come up more often.' : 'Updates after every vote.')),
        h('ol', { class: 'rank-list' }, ranked.slice(0, 60).map((it, i) =>
          h('li', { class: pair && pair.includes(it.id) ? 'now' : '' }, Img.thumb(it), h('span', { class: 'rk-title' }, name(it)),
            zones ? zonePill(zones[i]) : null, h('span', { class: 'rk-score' }, it.rating)))),
        restoreBtn());
      if (onChange) onChange(st);
    }

    renderVariant();
    if (mode === 'durak' || mode === 'seg') applyMode(); else { restart(); next(); }

    const refresh = () => {
      const b = board();

      if (mode === 'seg' && seg && b) { seg.sync(liveIds()); syncScopes(); return; }
      if (mode === 'durak' || mode === 'seg' || voting || !b) return;
      if (pair && pair.some(id => !b.items[id])) next();

      else if ((mode === 'tour' && R && R.groups.some(g => g.some(id => !b.items[id]))) || (mode === 'king' && K && K.places.some(id => !b.items[id]))) {
        if (K) K.places = K.places.filter(id => b.items[id]);
        pruneTour(); relayout(); render();
      }
    };

    function blindChanged() {
      const was = scope;
      rebuildScopes();
      if (scope.key === was.key) scope.ids = was.ids;
      if (mode === 'seg') { if (seg) seg.reorder(liveIds()); } else if (mode === 'durak') { if (durak) durak.setScope(liveIds()); } else render();
    }

    const suspend = () => { if (seg) seg.suspend(); };
    return { boardId, onKey, undoByKey, reset, distribute, stats, refresh, blind: blindChanged, suspend, redraw: () => { if (mode !== 'durak' && mode !== 'seg') render(); },
      destroy: () => { settle(); if (durak) durak.destroy(); if (seg) seg.destroy(); container.innerHTML = ''; } };
  }

  return { mount, pickPair, buildScopes };
})();

