'use strict';
/* Битва карточек (вкладка «Битва»): попарные сравнения, рейтинг Elo, раскладка по тирам.
   Режимы: «Рейтинг» (Elo, подбор равных пар), «Царь горы (места)» (кто держится дольше всех, занимает очередное место),
   «Царь горы (раунды)» (турнир на выбывание: победитель раунда остаётся, последний оставшийся выигрывает) и «Дурак».
   У каждого режима, кроме «Дурака», два варианта: доска не меняется или карточки раскладываются по тирам по итогам игры.
   Сколько карточек в каком тире, задаёт план доски (Store.battlePlan). Места определяются по порядку и ровно до тех пор,
   пока не станет ясно, кто в какой тир попадает: спор на любой границе тиров решает отдельный раунд за место. */
const Battle = (() => {
  const { h, ic, G, shuffle } = U;
  // Очки турниров: выбор в раунде +1, победа во всём турнире +CUP_POINTS (победа весит больше)
  const CUP_POINTS = 5;
  const points = it => (it.picks || 0) + CUP_POINTS * (it.cups || 0);
  let lastMode = 'elo'; // режим запоминается, пока приложение открыто

  // Вариант каждого режима (менять доску по итогам игры или нет) запоминается на этом устройстве
  const CHANGE_KEY = 'etl-battle-change';
  const changeFor = (() => {
    try { const v = JSON.parse(localStorage.getItem(CHANGE_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; }
  })();
  const saveChange = () => { try { localStorage.setItem(CHANGE_KEY, JSON.stringify(changeFor)); } catch (e) { /* ignore */ } };
  const changeHere = new Set(); // доски, где игрок согласился перекладывать карточки без копии
  // Перекладывать сразу можно на доске без раскладки или там, где игрок уже согласился
  const changeAllowed = b => changeHere.has(b.id) || !b.tiers.some(t => t.items.length);

  // На доске с раскладкой предлагаем играть в копии. true - играем здесь, false - отмена или создана копия (битва откроется уже на ней)
  async function changeOnThisBoard(b, mode) {
    if (changeAllowed(b)) { changeHere.add(b.id); return true; }
    const c = await UI.choose('Игра будет раскладывать карточки по тирам. Сыграть в копии доски, чтобы текущая раскладка не пострадала?', [
      { label: 'Играть в копии', value: 'copy', hint: 'Появится копия доски, эта останется как есть' },
      { label: 'Играть на этой доске', value: 'here', hint: 'Карточки будут перекладываться прямо здесь. Вернуть как было можно кнопкой или Ctrl+Z' },
    ], { title: 'Раскладка по тирам' });
    if (c === 'here') { changeHere.add(b.id); return true; }
    if (c === 'copy') {
      lastMode = mode; changeFor[mode] = true; saveChange();
      const id = Store.duplicateBoard(b.id);
      changeHere.add(id);
      UI.toast('Создана копия доски, играем в ней');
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

  // Спорная пара на границе тиров: соседи по рейтингу, которые по плану попадают в разные тиры, с самой маленькой разницей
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

  function buildScopes(b, scopeIds, scopeLabel) {
    const all = Store.orderedIds(b);
    const scopes = [];
    if (scopeIds && scopeIds.length >= 2) scopes.push({ label: scopeLabel || 'По фильтру', ids: scopeIds });
    scopes.push({ label: 'Вся доска', ids: all });
    if (b.pool.length >= 2) scopes.push({ label: 'Неразобранные', ids: b.pool.slice() });
    b.tiers.forEach(t => { if (t.items.length >= 2) scopes.push({ label: 'Тир ' + t.label, ids: t.items.slice() }); });
    const byTag = {};
    all.forEach(id => b.items[id].tags.forEach(t => { (byTag[t] = byTag[t] || []).push(id); }));
    Object.entries(byTag).forEach(([tid, ids]) => { const t = Store.tag(tid); if (t && ids.length >= 2) scopes.push({ label: '#' + t.name, ids }); });
    return scopes;
  }

  // Встраивает битву в container. Возвращает контроллер.
  function mount(container, { scopeIds, scopeLabel, onChange, onDone } = {}) {
    const boardId = Store.board().id;
    const board = () => Store.board(boardId);
    if (changeAllowed(board())) changeHere.add(boardId);
    const scopes = buildScopes(board(), scopeIds, scopeLabel);
    let scope = scopes[0];
    let pair = null, last = null;
    const history = [];
    let rounds = 0;
    let mode = lastMode;
    let voting = false; // голос принят, ждём следующую пару: повторные нажатия не считаем
    const isChange = () => mode !== 'durak' && !!changeFor[mode] && changeHere.has(boardId);
    // Царь горы (места): places - найденные места (1-е, 2-е…), king - текущий царь, queue - кто ещё не бился в этом круге,
    // champ - кто только что занял место, finished - доска разложена, игра окончена
    let K = null;
    // Царь горы (раунды): ids - участники, pair - кто на поле, side - где стоит победитель прошлого раунда (null - первый раунд),
    // queue - кто ещё не выходил, round/total - раунд и сколько их, streak - побед подряд, champ - победитель турнира,
    // beats - кому проиграла каждая карточка, placed - найденные места, phase: main (турнир) | place (раунд за место) | done
    let R = null;
    let origin = null; // где лежали участники до начала игры, которая перекладывает карточки
    const noDraw = () => mode === 'king' || mode === 'tour'; // ничьих нет: кто-то должен вылететь
    const liveIds = () => { const b = board(); return b ? scope.ids.filter(id => b.items[id]) : []; };
    const byRating = ids => { const b = board(); return ids.slice().sort((x, y) => b.items[y].rating - b.items[x].rating); };

    // Места известны для k карточек из n: дальше всё ясно, если оставшиеся по плану попадают в один и тот же тир
    function placesDone(k, n) {
      if (k >= n - 1) return true;
      return new Set(Store.planZones(board(), n).slice(k)).size <= 1;
    }
    const placedOrder = () => (mode === 'king' && K ? K.places : mode === 'tour' && R ? R.placed : []);
    const isFinished = () => (mode === 'king' ? !!(K && K.finished) : mode === 'tour' ? !!(R && R.finished) : false);
    // Переложить участников по найденным местам (в «Рейтинге» - по рейтингу)
    function relayout() {
      if (!isChange()) return;
      const ids = liveIds();
      if (!origin) origin = Store.placesOf(ids);
      if (mode === 'elo') Store.applyBattleLayout({ ids, order: byRating(ids), origin, finished: true });
      else Store.applyBattleLayout({ ids, order: placedOrder(), origin, finished: isFinished() });
    }
    // Куда по плану попадает место k (с нуля): тир или неразобранное
    const zoneOf = (k, n) => Store.planZones(board(), n)[k];
    const zoneLabel = z => { const t = board().tiers.find(x => x.id === z); return t ? t.label : I18n.tr('Неразобранные'); };
    const zoneColor = z => { const t = board().tiers.find(x => x.id === z); return t ? t.color : 'var(--line-3)'; };
    const zonePill = z => h('span', { class: 'pill-badge zone-pill', style: { '--c': zoneColor(z) }, textContent: zoneLabel(z) });
    function placeToast(k, id, n) {
      const it = board().items[id];
      if (!it) return;
      UI.toast(h('span', null, h('span', null, 'Место'), ' ' + k + ': ', h('b', { textContent: it.title || I18n.tr('Без названия') }), ' → ', h('b', { textContent: zoneLabel(zoneOf(k - 1, n)) })), { timeout: 1600 });
    }

    /* ---------- Царь горы (места) ---------- */
    const crown = () => { K.places.push(K.king); K.champ = K.king; };
    function newRound() {
      const places = K ? K.places : [];
      const ids = shuffle(liveIds().filter(id => !places.includes(id)));
      K = { places, king: ids[0] || null, queue: ids.slice(1), streak: 0, fights: 0, champ: null, finished: false };
      // осталась одна карточка: её место определено без боя
      if (K.king && !K.queue.length && places.length) crown();
    }
    // Место найдено. С раскладкой: карточка сразу ложится в свой тир, и если дальше всё ясно - игра окончена, иначе следующий круг
    function afterCrown() {
      if (!isChange()) return;
      const n = liveIds().length;
      placeToast(K.places.length, K.champ, n);
      if (placesDone(K.places.length, n)) { K.finished = true; relayout(); return; }
      relayout();
      newRound();
      if (K.champ) afterCrown(); // последнюю карточку новый круг ставит сразу
    }

    /* ---------- Царь горы (раунды) ---------- */
    function newTour() {
      const ids = shuffle(liveIds());
      R = { ids: ids.slice(), pair: ids.length >= 2 ? ids.slice(0, 2) : null, side: null, queue: ids.slice(2), round: 1, total: Math.max(0, ids.length - 1),
        streak: 0, champ: ids.length === 1 ? ids[0] : null, beats: {}, placed: [], phase: ids.length >= 2 ? 'main' : 'done', finished: false, votes: 0, placeNo: 0 };
    }
    const tourCopy = () => R && Object.assign({}, R, { pair: R.pair && R.pair.slice(), queue: R.queue.slice(), placed: R.placed.slice(),
      beats: Object.fromEntries(Object.entries(R.beats).map(([k, v]) => [k, v.slice()])) });
    // Следующее место: его разыгрывают только те, кто проиграл лишь карточкам, уже нашедшим место (остальные заведомо слабее).
    // Один такой - место его без боя; несколько - раунд за место по тем же правилам. Как только оставшиеся попадают в один тир - конец
    function nextPlace() {
      const b = board();
      const alive = id => !!b.items[id];
      const pool = R.ids.filter(alive);
      R.placed = R.placed.filter(alive);
      for (;;) {
        const placed = new Set(R.placed);
        const cand = pool.filter(id => !placed.has(id) && (R.beats[id] || []).every(x => placed.has(x) || !alive(x)));
        if (placesDone(R.placed.length, pool.length) || !cand.length) { R.phase = 'done'; R.finished = true; R.pair = null; R.queue = []; relayout(); return; }
        if (cand.length === 1) { R.placed.push(cand[0]); if (R.placed.length > 1) placeToast(R.placed.length, cand[0], pool.length); continue; }
        const c = shuffle(cand);
        Object.assign(R, { phase: 'place', pair: c.slice(0, 2), queue: c.slice(2), side: null, streak: 0, placeNo: R.placed.length + 1 });
        relayout();
        return;
      }
    }
    // Турнир окончен: с раскладкой ищем места дальше, без неё - экран победителя
    function afterChamp() {
      R.pair = null; R.queue = [];
      if (isChange()) nextPlace(); else R.phase = 'done';
    }

    const restart = () => {
      K = null; R = null; origin = null; history.length = 0;
      if (mode === 'king') newRound();
      if (mode === 'tour') newTour();
      if (mode === 'elo') relayout(); // «Рейтинг» с раскладкой: доска сразу по текущему рейтингу
    };
    // Вариант или план поменяли посреди игры: перекладываем найденное и продолжаем с того же места
    function resume() {
      const n = liveIds().length;
      if (mode === 'king' && K && isChange()) {
        if (K.finished && !placesDone(K.places.length, n)) { K.finished = false; relayout(); newRound(); if (K.champ) afterCrown(); }
        else if (!K.finished && K.champ) {
          // стоим на экране найденного места: решаем, нужен ли следующий круг
          if (placesDone(K.places.length, n)) { K.finished = true; relayout(); } else { relayout(); newRound(); if (K.champ) afterCrown(); }
        } else relayout();
      } else if (mode === 'tour' && R && isChange()) {
        if (R.finished && !placesDone(R.placed.length, R.ids.filter(id => board().items[id]).length)) { R.finished = false; nextPlace(); }
        else if (R.phase === 'done' && !R.finished && R.champ) { R.placed = [R.champ]; nextPlace(); }
        else relayout();
      } else relayout();
      next();
    }

    const scopeSel = h('select', { class: 'input select', onChange: () => { scope = scopes[+scopeSel.value]; restart(); next(); } },
      scopes.map((s, i) => h('option', { value: String(i) }, `${s.label} (${s.ids.length})`)));
    const modeSeg = h('div', { class: 'segment small battle-modes' }, [['elo', 'Рейтинг'], ['king', 'Царь горы (места)'], ['tour', 'Царь горы (раунды)'], ['durak', 'Дурак']].map(([v, label]) =>
      h('button', { class: v === mode ? 'on' : '', dataset: { mode: v }, onClick: async () => {
        if (mode === v) return;
        if (mode === 'durak' && Durak.online() && !(await Durak.confirmLeave())) return;
        mode = lastMode = v;
        modeSeg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.mode === v));
        applyMode();
      } }, label)));
    // Вариант режима: доска не меняется или карточки раскладываются по тирам; рядом - план (сколько в каком тире)
    const changeSeg = h('div', { class: 'segment small battle-change' }, [[false, 'Не менять доску'], [true, 'Раскладывать по тирам']].map(([v, label]) =>
      h('button', { dataset: { change: String(v) }, onClick: () => setChange(v) }, label)));
    const planBtn = h('button', { class: 'btn small plan-btn', title: I18n.tr('Сколько карточек в каждом тире'), onClick: () => openPlan() });
    const changeBox = h('div', { class: 'battle-variant' }, changeSeg, planBtn);
    function renderVariant() {
      const on = isChange();
      changeSeg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.change === String(on)));
      changeBox.classList.toggle('hidden', mode === 'durak');
      planBtn.classList.toggle('hidden', !on);
      // краткий план: «S 1 · A 2 · B 3 … → F»
      const b = board(), n = liveIds().length;
      if (!b || !on) return;
      const plan = Store.battlePlan(b, n);
      planBtn.innerHTML = '';
      const parts = [];
      plan.tiers.filter(t => t.n > 0).forEach(t => { if (parts.length) parts.push(' · '); parts.push(h('b', { textContent: zoneLabel(t.id) }), ' ' + t.n); });
      if (!parts.length) parts.push(h('span', null, 'План тиров'));
      U.append(planBtn, [ic(G.list), ' ', parts]);
    }
    async function setChange(v) {
      if (isChange() === v) return;
      if (v && !(await changeOnThisBoard(board(), mode))) return;
      changeFor[mode] = v; saveChange();
      renderVariant();
      if (v) resume(); else render();
    }
    // Вернуть участников туда, где они лежали до игры, и дальше играть без раскладки
    function restoreBoard() {
      if (!origin) return;
      Store.applyBattleLayout({ ids: Object.keys(origin), order: [], origin, finished: false });
      changeFor[mode] = false; saveChange();
      UI.toast('Доска возвращена как была', { action: { label: 'Отменить', fn: () => Store.undo() } });
      restart(); renderVariant(); next();
    }

    // Дурак - отдельная игра со своей разметкой: прячем участников, прогресс и арену
    let durak = null;
    const durakBox = h('div', { class: 'durak-wrap hidden' });
    function applyMode() {
      const dk = mode === 'durak';
      [scopeField, progress, layout].forEach(el => el.classList.toggle('hidden', dk));
      durakBox.classList.toggle('hidden', !dk);
      renderVariant();
      if (dk) { if (!durak) durak = Durak.mount(durakBox); if (onChange) onChange(stats()); }
      else { if (durak) { durak.destroy(); durak = null; } restart(); next(); }
    }
    const arena = h('div', { class: 'arena' });
    const keys = h('div', { class: 'battle-keys' });
    const side = h('div', { class: 'battle-side card-box' });
    const progress = h('div', { class: 'battle-progress' });

    const scopeField = h('div', { class: 'field-inline' }, h('span', { class: 'muted' }, 'Участники'), scopeSel);
    const layout = h('div', { class: 'battle-layout' }, h('div', { class: 'arena-wrap' }, arena, keys), side);
    container.innerHTML = '';
    container.append(h('div', { class: 'battle-top' }, modeSeg, changeBox, scopeField, progress), layout, durakBox);

    /* ---------- план раскладки: сколько карточек в каждом тире ---------- */
    function openPlan() {
      const b = board(), n = liveIds().length;
      const plan = Store.battlePlan(b, n);
      const inputs = plan.tiers.map(t => h('input', { class: 'input plan-num', type: 'number', min: '0', step: '1', inputmode: 'numeric', value: String(t.n), onInput: upd }));
      const restSel = h('select', { class: 'input select', onChange: upd },
        b.tiers.map(t => h('option', { value: t.id, textContent: t.label })), h('option', { value: 'pool' }, 'Неразобранные'));
      restSel.value = plan.rest;
      const info = h('div', { class: 'plan-info muted small' });
      const counts = () => inputs.map(i => Math.max(0, Math.min(100000, Math.floor(+i.value || 0))));
      function upd() {
        const sum = counts().reduce((a, x) => a + x, 0);
        info.innerHTML = '';
        U.append(info, [h('span', null, 'Участников'), ': ' + n + ' · ', h('span', null, 'По плану'), ': ' + sum,
          sum < n ? [' · ', h('span', null, 'Остальные'), ': ' + (n - sum) + ' → ', h('b', { textContent: zoneLabel(restSel.value) })] : null,
          sum > n ? h('div', { class: 'plan-warn' }, 'Карточек меньше, чем мест: нижние тиры получат меньше или останутся пустыми.') : null]);
      }
      const preset = mode => { Store.tierCounts(n, b.tiers.length, mode).forEach((c, i) => { inputs[i].value = String(c); }); upd(); };
      upd();
      const m = UI.modal({
        title: 'Раскладка по тирам', cls: 'plan-modal small',
        body: [
          h('p', { class: 'muted' }, 'Сколько карточек положить в каждый тир по итогам игры. Места определяются по порядку и только пока неясно, кто в какой тир попадает: если на границе тиров спор, за место играется отдельный раунд.'),
          h('div', { class: 'row gap wrap' }, [['equal', 'Поровну'], ['pyramid', 'Пирамида'], ['bell', 'Колокол']].map(([v, label]) => h('button', { class: 'btn small', onClick: () => preset(v) }, label))),
          h('div', { class: 'plan-rows' }, b.tiers.map((t, i) => h('label', { class: 'plan-row' }, zonePill(t.id), inputs[i]))),
          h('label', { class: 'plan-row plan-rest' }, h('span', null, 'Остальные карточки'), restSel),
          info,
        ],
        footer: [
          h('div', { class: 'spacer' }),
          h('button', { class: 'btn ghost', onClick: () => m.close() }, 'Отмена'),
          h('button', { class: 'btn primary', onClick: () => {
            const c = counts(), obj = {};
            b.tiers.forEach((t, i) => { if (c[i] > 0) obj[t.id] = c[i]; });
            Store.updateBoard({ battlePlan: { counts: obj, rest: restSel.value } });
            m.close();
            renderVariant();
            resume();
          } }, 'Сохранить'),
        ],
      });
    }

    function stats() {
      if (mode === 'durak') return { game: true }; // нижняя панель в «Дураке» не нужна
      const b = board();
      const ids = liveIds();
      const n = ids.length;
      if (mode === 'king' && K) {
        const target = K.fights + K.queue.length;
        return { n, total: K.fights, target, exact: true, rounds, pct: target ? Math.round(K.fights / target * 100) : 100 };
      }
      if (mode === 'tour' && R) {
        if (R.phase === 'main' || (R.phase === 'done' && !R.finished)) {
          const done = R.phase === 'done' ? R.total : R.round - 1;
          return { n, total: done, target: R.total, exact: true, rounds, pct: R.total ? Math.round(done / R.total * 100) : 100 };
        }
        // раунды за места: сколько их ещё будет, заранее точно не известно
        const extra = R.finished ? 0 : Math.max(1, R.queue.length + 1);
        const target = R.votes + extra;
        return { n, total: R.votes, target, exact: R.finished, rounds, pct: Math.round(R.votes / Math.max(1, target) * 100) };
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
        // карточку могли удалить с доски: убираем её из круга
        if (K) { K.places = K.places.filter(id => b.items[id]); K.queue = K.queue.filter(id => b.items[id]); }
        if (K && !K.finished && K.king && !b.items[K.king]) {
          K.king = K.queue.shift() || null; K.streak = 0;
          // претендентов не осталось: новый царь сразу занимает место
          if (K.king && !K.queue.length && !K.champ) { crown(); afterCrown(); }
        }
        pair = K && !K.finished && K.king && K.queue.length ? [K.king, K.queue[0]] : null;
      } else if (mode === 'tour') {
        // карточку могли удалить с доски: на её место выходит следующий из очереди
        if (R && R.pair && (R.phase === 'main' || R.phase === 'place')) {
          if (R.phase === 'main') {
            // каждый удалённый участник - на один раунд меньше
            const gone = R.queue.filter(id => !b.items[id]).length + R.pair.filter(id => !b.items[id]).length;
            R.total = Math.max(0, R.total - gone);
          }
          R.queue = R.queue.filter(id => b.items[id]);
          if (R.side != null && !b.items[R.pair[R.side]]) { R.side = null; R.streak = 0; } // удалили того, кто держался
          R.pair = R.pair.map(id => (b.items[id] ? id : R.queue.shift() || null));
          if (R.pair.filter(Boolean).length < 2) {
            const rest = R.pair.find(Boolean) || null;
            if (R.phase === 'main') { R.champ = rest; R.placed = rest ? [rest] : []; afterChamp(); } else { if (rest) R.placed.push(rest); R.pair = null; nextPlace(); }
          }
        }
        pair = R && R.pair && (R.phase === 'main' || R.phase === 'place') ? R.pair.slice() : null;
      } else {
        const ids = liveIds();
        // с раскладкой спорные пары на границах тиров попадаются чаще (когда у всех уже есть пара боёв)
        const settled = ids.length && Math.min(...ids.map(id => b.items[id].battles)) >= 2;
        pair = (isChange() && settled && Math.random() < 0.5 && boundaryPair(ids, b, last)) || pickPair(ids, b.items, last);
      }
      voting = false;
      render();
    }

    function vote(score) {
      if (!pair || voting || (noDraw() && score === 0.5)) return; // у царя горы ничьих нет
      const b = board();
      if (!b || pair.some(id => !b.items[id])) { next(); return; } // карточку удалили, пока она была на поле: берём новую пару
      voting = true;
      history.push({ stats: pair.map(id => { const it = b.items[id]; return { id, rating: it.rating, wins: it.wins, losses: it.losses, draws: it.draws, battles: it.battles, picks: it.picks, cups: it.cups }; }),
        k: K && Object.assign({}, K, { queue: K.queue.slice(), places: K.places.slice() }), r: tourCopy() });
      if (history.length > 300) history.shift();
      rounds++;
      if (mode === 'tour') {
        // выбранный остаётся на своём месте, на место проигравшего выходит следующий; очередь кончилась - он победил
        const w = score === 1 ? 0 : 1, winner = pair[w], loser = pair[1 - w];
        const end = !R.queue.length, main = R.phase === 'main';
        (R.beats[loser] = R.beats[loser] || []).push(winner);
        Store.recordBattle(pair[0], pair[1], score, { pick: true, cup: main && end ? winner : null });
        R.votes++;
        R.streak = R.side === w ? R.streak + 1 : 1;
        R.side = w;
        if (end && main) { R.champ = winner; R.placed = [winner]; afterChamp(); }
        else if (end) { R.placed.push(winner); R.pair = null; placeToast(R.placed.length, winner, R.ids.filter(id => b.items[id]).length); nextPlace(); }
        else { R.pair[1 - w] = R.queue.shift(); if (main) R.round++; }
        const el = arena.querySelector(w === 0 ? '.fighter.left' : '.fighter.right');
        if (el) el.classList.add('picked');
        setTimeout(next, 170);
        return;
      }
      Store.recordBattle(pair[0], pair[1], score); // голоса царя горы тоже уточняют рейтинг
      if (mode === 'king') {
        const winner = score === 1 ? pair[0] : pair[1];
        K.queue.shift(); K.fights++;
        if (winner === K.king) K.streak++; else { K.king = winner; K.streak = 1; }
        if (!K.queue.length) { crown(); afterCrown(); }
      } else relayout();
      const el = arena.querySelector(score === 1 ? '.fighter.left' : score === 0 ? '.fighter.right' : '.vs');
      if (el) el.classList.add('picked');
      setTimeout(next, 170);
    }

    function undoVote() {
      const snap = history.pop();
      if (!snap) return;
      Store.restoreStats(snap.stats);
      rounds = Math.max(0, rounds - 1);
      if (mode === 'king') { K = snap.k; relayout(); next(); return; }
      if (mode === 'tour') { R = snap.r; relayout(); next(); return; }
      relayout();
      pair = snap.stats.map(s => s.id);
      render();
    }

    // пропустить: в царе горы претендент уходит в конец очереди
    function skip() {
      if (mode === 'king') { if (K && K.queue.length > 1) K.queue.push(K.queue.shift()); }
      // раунды: соперник победителя (в первом раунде - правый) уходит в конец очереди, выходит следующий
      if (mode === 'tour' && R && R.pair && R.queue.length) {
        const s = R.side == null ? 1 : 1 - R.side;
        R.queue.push(R.pair[s]);
        R.pair[s] = R.queue.shift();
      }
      next();
    }

    async function reset() {
      const ids = liveIds();
      if (!await UI.confirm(`Сбросить рейтинг и статистику битв у ${ids.length} карточек?`, { ok: 'Сбросить', danger: true })) return;
      Store.resetRatings(ids);
      rounds = 0; restart();
      next();
    }

    async function distribute() {
      const ids = liveIds();
      const b = board();
      const how = await UI.choose(`Разложить ${ids.length} карточек по ${b.tiers.length} тирам по рейтингу битв?`, [
        { label: 'Поровну', value: 'equal', hint: 'В каждом тире примерно одинаковое количество' },
        { label: 'Пирамида', value: 'pyramid', hint: 'Мало в верхнем тире, больше в нижних' },
        { label: 'Колокол', value: 'bell', hint: 'Больше всего в середине, по краям только особые' },
        { label: 'По плану тиров', value: 'plan', hint: 'Сколько карточек в каждом тире, как в настройке раскладки' },
      ], { title: 'Раскладка по тирам' });
      if (!how) return;
      if (how === 'plan') Store.applyBattleLayout({ ids, order: byRating(ids), finished: true });
      else Store.distribute(ids, how);
      UI.toast('Карточки разложены по тирам', { action: { label: 'Отменить', fn: () => Store.undo() } });
      if (onDone) onDone();
    }

    function onKey(e) {
      if (mode === 'durak') return durak ? durak.onKey(e) : false;
      if (U.isTyping(e.target)) return false;
      if (e.repeat && ['ArrowLeft', 'ArrowRight', 'ArrowUp', '1', '2', '='].includes(e.key)) return true; // зажатая клавиша - один голос
      if (e.key === 'ArrowLeft' || e.key === '1') { vote(1); return true; }
      if (e.key === 'ArrowRight' || e.key === '2') { vote(0); return true; }
      if (e.key === 'ArrowUp' || e.key === '=') { vote(0.5); return true; }
      if (e.key === 'ArrowDown' || e.key === ' ') { skip(); return true; }
      if (e.key === 'Backspace') { undoVote(); return true; }
      return false;
    }

    function fighter(id, cls, crown) {
      const it = board().items[id];
      const img = Img.forItem(it);
      const tags = it.tags.map(t => Store.tag(t)).filter(Boolean);
      const loc = Store.locate(board(), id);
      const li = it.links[0] ? U.linkInfo(it.links[0].url) : null;
      return h('button', { class: 'fighter ' + cls, onClick: () => vote(cls === 'left' ? 1 : 0) },
        h('div', { class: 'f-img' + (img ? '' : ' empty'), style: img ? null : { '--hue': U.hashHue(it.title || it.id) } }, img || h('span', null, it.title || 'Без названия')),
        crown ? h('div', { class: 'king-badge' }, ic(G.starFill), h('span', null, 'Царь горы'), crown > 1 ? ' · ' + crown : null) : null,
        h('div', { class: 'f-info' },
          h('div', { class: 'f-title' }, it.title || 'Без названия'),
          h('div', { class: 'f-meta' },
            loc && loc.tier ? h('span', { class: 'pill-badge', style: { '--c': loc.tier.color } }, loc.tier.label) : h('span', { class: 'pill-badge muted-b' }, 'не разобрано'),
            h('span', { class: 'muted' }, `${it.rating} · ${it.wins}-${it.losses}`),
            it.cups ? h('span', { class: 'f-cups', title: I18n.tr('Победы в турнирах') }, ic(G.trophy), ' ' + it.cups) : null),
          tags.length ? h('div', { class: 'f-tags' }, tags.map(t => h('span', { class: 'tag', style: { '--c': t.color } }, '#' + t.name))) : null,
          it.note ? h('div', { class: 'f-note' }, it.note.length > 220 ? it.note.slice(0, 220) + '…' : it.note) : null,
          li ? h('a', { class: 'f-link', href: U.safeUrl(it.links[0].url), target: '_blank', rel: 'noopener noreferrer', onClick: e => e.stopPropagation() }, ic(G.link), ' ' + li.service) : null));
    }

    // Миниатюра в списке справа: картинка или цветная плашка
    const thumb = it => Img.forItem(it, { draggable: null }) || h('span', { class: 'th-empty', style: { '--hue': U.hashHue(it.title || it.id) } });
    const restoreBtn = () => (origin && isChange() ? h('button', { class: 'btn small ghost side-restore', onClick: restoreBoard }, ic(G.undo), ' Вернуть доску как было') : null);

    // Итог круга царя горы без раскладки: место и следующий круг
    function champion(b) {
      const id = K.champ, it = b.items[id], place = K.places.indexOf(id) + 1;
      const left = liveIds().filter(x => !K.places.includes(x)).length;
      return h('div', { class: 'empty-state king-done' },
        h('div', { class: 'empty-ic' }, ic(G.starFill)),
        h('div', { class: 'muted' }, h('span', null, 'Место'), ' ' + place),
        h('div', { class: 'empty-title' }, it ? it.title || 'Без названия' : ''),
        h('div', { class: 'king-row' },
          left ? h('button', { class: 'btn primary', onClick: () => { newRound(); next(); } }, 'Найти следующее место') : h('span', { class: 'muted' }, 'Все места определены'),
          h('button', { class: 'btn ghost', onClick: () => { restart(); next(); } }, 'Начать заново')));
    }

    // Итог турнира «Царь горы (раунды)» без раскладки: победитель и его общая статистика
    function tourDone(b) {
      const it = b.items[R.champ];
      const img = it ? Img.forItem(it) : null;
      return h('div', { class: 'empty-state king-done tour-done' },
        img ? h('div', { class: 'tour-img' }, img) : h('div', { class: 'empty-ic' }, ic(G.trophy)),
        h('div', { class: 'muted' }, 'Победитель турнира'),
        h('div', { class: 'empty-title' }, it ? it.title || 'Без названия' : ''),
        it ? h('div', { class: 'muted small' }, h('span', null, 'Победы в турнирах'), ': ' + it.cups + ' · ', h('span', null, 'Очки'), ': ' + points(it)) : null,
        h('div', { class: 'king-row' }, h('button', { class: 'btn primary', onClick: () => { restart(); next(); } }, 'Новый турнир')));
    }

    // Игра с раскладкой окончена: первое место и сколько карточек легло в каждый тир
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
        h('div', { class: 'muted' }, 'Доска разложена по итогам игры'),
        h('div', { class: 'empty-title' }, first ? first.title || 'Без названия' : ''),
        h('div', { class: 'zone-sum' }, zones.map(z => h('span', { class: 'zone-sum-i' }, zonePill(z), ' ' + per.get(z)))),
        h('div', { class: 'king-row' },
          h('button', { class: 'btn primary', onClick: () => { if (onDone) onDone(); } }, 'Посмотреть доску'),
          h('button', { class: 'btn', onClick: () => { restart(); next(); } }, mode === 'tour' ? 'Новый турнир' : 'Начать заново'),
          origin ? h('button', { class: 'btn ghost', onClick: restoreBoard }, ic(G.undo), ' Вернуть доску как было') : null));
    }

    function render() {
      const b = board();
      if (!b) return;
      const ids = liveIds();
      const king = mode === 'king', tour = mode === 'tour';
      renderVariant();
      arena.innerHTML = '';
      keys.innerHTML = '';
      // U.append, а не встроенный append: пустые части (нет ничьей) пропускаются, а не печатаются словом «null»
      U.append(keys, [h('kbd', null, '←'), ' ', h('span', null, 'левая'), '  ', h('kbd', null, '→'), ' ', h('span', null, 'правая'), '  ',
        noDraw() ? null : [h('kbd', null, '↑'), ' ', h('span', null, 'ничья'), '  '],
        h('kbd', null, '↓'), ' ', h('span', null, 'пропустить'), '  ', h('kbd', null, 'Backspace'), ' ', h('span', null, 'отменить голос')]);
      if (!pair && isFinished()) {
        arena.appendChild(layoutDone(b));
      } else if (!pair && king && K && K.champ) {
        arena.appendChild(champion(b));
      } else if (!pair && tour && R && R.phase === 'done' && R.champ) {
        arena.appendChild(tourDone(b));
      } else if (!pair) {
        arena.appendChild(h('div', { class: 'empty-state' },
          h('div', { class: 'empty-ic' }, ic(G.bolt)),
          h('div', { class: 'empty-title' }, ids.length < 2 ? 'Нужно минимум 2 карточки' : 'Нет пары для сравнения'),
          h('div', { class: 'muted' }, 'Добавьте карточки на доску или выберите другую группу участников.')));
      } else {
        // корона - у того, кто держится: царь горы слева, в раундах - победитель прошлого раунда на своей стороне
        const crown = i => (king ? (i === 0 ? Math.max(1, K.streak) : 0) : tour && R.side === i ? R.streak : 0);
        const canSkip = king ? K.queue.length > 1 : tour ? R.queue.length > 0 : true;
        arena.append(fighter(pair[0], 'left', crown(0)),
          h('div', { class: 'vs' }, h('span', { class: 'vs-word' }, 'VS'),
            noDraw() ? null : h('button', { class: 'btn small', onClick: () => vote(0.5) }, 'Ничья'),
            canSkip ? h('button', { class: 'btn small ghost', onClick: skip }, 'Пропустить') : null,
            history.length ? h('button', { class: 'btn small ghost', onClick: undoVote }, ic(G.undo), ' Отменить') : null),
          fighter(pair[1], 'right', crown(1)));
      }
      const st = stats();
      progress.innerHTML = '';
      const label = king ? `Бой ${Math.min(st.total + 1, st.target)} из ${st.target}`
        : tour && R && R.phase === 'place' ? `Раунд за ${R.placeNo}-е место`
          : tour && R && R.finished ? 'Все места определены'
            : tour ? `Раунд ${Math.min(st.total + 1, st.target)} из ${st.target}` : `${st.total} из ~${st.target} боёв для уверенного рейтинга`;
      progress.append(h('div', { class: 'bar' }, h('div', { style: { width: st.pct + '%' } })), h('span', { class: 'muted small' }, label));

      side.innerHTML = '';
      const change = isChange();
      // список найденных мест; с раскладкой у каждого - тир, куда он ляжет
      const placesList = (order, now) => {
        const its = order.map(id => b.items[id]).filter(Boolean);
        const zones = change ? Store.planZones(b, ids.length) : null;
        return its.length ? h('ol', { class: 'rank-list' }, its.map((it, i) => h('li', { class: it.id === now ? 'now' : '' }, thumb(it),
          h('span', { class: 'rk-title' }, it.title || 'Без названия'), zones ? zonePill(zones[i]) : null)))
          : h('div', { class: 'muted small' }, 'Пока мест нет');
      };
      if (king && K) {
        side.append(h('div', { class: 'side-head' }, h('div', { class: 'side-title' }, 'Места'),
            h('div', { class: 'muted small' }, change ? 'Кто останется последним, занимает место и сразу ложится в свой тир. Игра идёт, пока неясно, кто в какой тир попадает.'
              : 'Победитель остаётся, проигравший выбывает. Кто останется последним, занимает место.')),
          placesList(K.places, K.champ),
          h('div', { class: 'king-stats muted small' },
            h('span', null, h('span', null, 'В очереди'), ': ' + K.queue.length),
            h('span', null, h('span', null, 'Выбыли'), ': ' + K.fights)),
          restoreBtn());
        if (onChange) onChange(st);
        return;
      }
      if (tour && R && change) {
        side.append(h('div', { class: 'side-head' }, h('div', { class: 'side-title' }, 'Места'),
            h('div', { class: 'muted small' }, 'После финала места разыгрывают только те, кто проиграл лишь карточкам, уже нашедшим место. Так решаются все споры на границах тиров.')),
          placesList(R.placed, R.placed[R.placed.length - 1]), restoreBtn());
        if (onChange) onChange(st);
        return;
      }
      if (tour) {
        // общая статистика турниров: очки за выборы и победы
        const top = ids.map(id => b.items[id]).sort((x, y) => points(y) - points(x) || y.cups - x.cups);
        side.append(h('div', { class: 'side-head' }, h('div', { class: 'side-title' }, 'Очки'),
            h('div', { class: 'muted small' }, 'Выбор в раунде: +1 очко, победа в турнире: +5.')),
          h('ol', { class: 'rank-list' }, top.slice(0, 60).map(it => h('li', { class: pair && pair.includes(it.id) ? 'now' : '' }, thumb(it),
            h('span', { class: 'rk-title' }, it.title || 'Без названия'),
            it.cups ? h('span', { class: 'rk-cups', title: I18n.tr('Победы в турнирах') }, ic(G.trophy), ' ' + it.cups) : null,
            h('span', { class: 'rk-score' }, String(points(it)))))));
        if (onChange) onChange(st);
        return;
      }
      const ranked = byRating(ids).map(id => b.items[id]);
      const zones = change ? Store.planZones(b, ranked.length) : null;
      side.append(h('div', { class: 'side-head' }, h('div', { class: 'side-title' }, 'Рейтинг'),
          h('div', { class: 'muted small' }, change ? 'Доска раскладывается по рейтингу после каждого голоса. Спорные пары на границах тиров попадаются чаще.' : 'Обновляется после каждого голоса.')),
        h('ol', { class: 'rank-list' }, ranked.slice(0, 60).map((it, i) =>
          h('li', { class: pair && pair.includes(it.id) ? 'now' : '' }, thumb(it), h('span', { class: 'rk-title' }, it.title || 'Без названия'),
            zones ? zonePill(zones[i]) : null, h('span', { class: 'rk-score' }, it.rating)))),
        restoreBtn());
      if (onChange) onChange(st);
    }

    renderVariant();
    if (mode === 'durak') applyMode(); else { restart(); next(); }
    // доска изменилась: если кого-то из пары уже нет, сразу показываем новую пару
    const refresh = () => { const b = board(); if (mode !== 'durak' && !voting && pair && b && pair.some(id => !b.items[id])) next(); };
    return { boardId, onKey, reset, distribute, stats, refresh,
      destroy: () => { if (durak) durak.destroy(); container.innerHTML = ''; } };
  }

  return { mount, pickPair };
})();
