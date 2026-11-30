'use strict';
/* Битва карточек (вкладка «Битва»): попарные сравнения, рейтинг Elo, раскладка по тирам.
   Режимы: «Рейтинг» (Elo, подбор равных пар), «Царь горы (места)» (кто держится дольше всех, занимает очередное место),
   «Царь горы (раунды)» (турнир на выбывание: в каждом бою два случайных варианта, выбранный проходит в следующий раунд,
   соперник вылетает, последний оставшийся выигрывает) и «Дурак».
   У каждого режима, кроме «Дурака», два варианта: доска не меняется или карточки раскладываются по тирам по итогам игры.
   Сколько карточек в каком тире, задаёт план доски (Store.battlePlan). Места определяются по порядку и ровно до тех пор,
   пока не станет ясно, кто в какой тир попадает: спор на любой границе тиров решает отдельный бой или турнир за эти места. */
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
    // Царь горы (раунды): ids - участники, groups - места по группам сверху вниз (в группе - вылетевшие в одном раунде),
    // B - идущая сетка, gi - какую группу она решает, main - идёт основной турнир, champ - его победитель,
    // votes - боёв в этой игре, finished - доска разложена, игра окончена
    let R = null;
    let origin = null; // где лежали участники до начала игры, которая перекладывает карточки
    const noDraw = () => mode === 'king' || mode === 'tour'; // ничьих нет: кто-то должен вылететь
    const liveIds = () => { const b = board(); return b ? scope.ids.filter(id => b.items[id]) : []; };
    const byRating = ids => { const b = board(); return ids.filter(id => b.items[id]).sort((x, y) => b.items[y].rating - b.items[x].rating); };

    // Места известны для k карточек из n: дальше всё ясно, если оставшиеся по плану попадают в один и тот же тир
    function placesDone(k, n) {
      if (k >= n - 1) return true;
      return new Set(Store.planZones(board(), n).slice(k)).size <= 1;
    }
    const placedOrder = () => (mode === 'king' && K ? K.places : mode === 'tour' && R ? tourSlots() : []);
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

    /* ---------- Царь горы (раунды): турнир на выбывание ---------- */
    // Сетка: пары в раунде тянутся случайно, выбранный проходит в следующий раунд, соперник вылетает.
    // Нечётное число в раунде - один случайный проходит без боя. Остался один - он победил
    function newBracket(members) {
      const q = shuffle(members.slice()); // копия: группа в R.groups остаётся целой, пока за неё идёт сетка
      return { round: 1, rounds: Math.max(1, Math.ceil(Math.log2(Math.max(2, members.length)))), roundSize: q.length,
        fight: 0, queue: q, next: [], losers: [[]], pair: null, winner: null };
    }
    // Следующая пара сетки; раунд кончился - начинается следующий
    function draw(B) {
      for (;;) {
        if (B.queue.length >= 2) { B.pair = [B.queue.shift(), B.queue.shift()]; B.fight++; return; }
        if (B.queue.length === 1) B.next.push(B.queue.shift()); // проходит без боя
        if (B.next.length <= 1) { B.winner = B.next[0] || null; B.pair = null; return; }
        B.queue = shuffle(B.next); B.next = []; B.round++; B.roundSize = B.queue.length; B.fight = 0; B.losers.push([]);
      }
    }
    // Сколько боёв ещё осталось в сетке
    const bracketLeft = B => (B ? Math.max(0, B.queue.length + B.next.length + (B.pair ? 2 : 0) - 1) : 0);
    const groupsTotal = () => R.groups.reduce((a, g) => a + g.length, 0);
    const groupStart = i => R.groups.slice(0, i).reduce((a, g) => a + g.length, 0);
    // Группы мест сверху вниз: с какого места начинается (off), в какой тир по плану (zone),
    // делит ли её граница тиров (split) и решается ли она ещё (open - делит или за неё идёт сетка)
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
    // Копия для отмены хода: массивы копируются, сами id - общие
    const tourCopy = () => R && Object.assign({}, R, { groups: R.groups.map(g => g.slice()),
      B: R.B && Object.assign({}, R.B, { queue: R.B.queue.slice(), next: R.B.next.slice(), losers: R.B.losers.map(l => l.slice()), pair: R.B.pair && R.B.pair.slice() }) });
    function newTour() {
      const ids = liveIds();
      R = { groups: [ids.slice()], B: null, gi: 0, main: ids.length >= 2, champ: null, votes: 0, finished: false };
      if (ids.length < 2) return; // меньше двух - турнира нет, доску не трогаем («Нужно минимум 2 карточки»)
      R.B = newBracket(ids);
      draw(R.B);
    }
    // Сетка закончилась: её группа делится на места - победитель, потом вылетевшие в последнем раунде, в предпоследнем и так далее.
    // Победитель основной сетки получает кубок (даже если соперника в финале удалили), но только если был хоть один бой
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
    // С раскладкой: если идущую сетку за места граница тиров всё ещё делит - продолжаем её, иначе ищем первую такую группу
    // (например, двое полуфиналистов на местах 3 и 4, а в S - три места) и разыгрываем её. Таких групп нет - игра окончена
    function nextSplit() {
      if (groupsTotal() < 2) return; // раскладывать нечего
      const layout = groupLayout();
      if (!(R.B && layout[R.gi] && layout[R.gi].split)) {
        R.B = null;
        const k = layout.findIndex(x => x.split);
        if (k >= 0) { R.gi = k; R.B = newBracket(layout[k].g); draw(R.B); } else R.finished = true;
      }
      relayout();
    }
    // Места для раскладки: группы, чей тир уже ясен, - по рейтингу внутри группы; спорные пока на своих местах
    const tourSlots = () => (R ? groupLayout().flatMap(x => (x.open ? x.g.map(() => null) : byRating(x.g))) : []);
    // Карточки удалили посреди игры (здесь, отменой или с другого устройства): убираем их из групп и сетки, пару тянем заново.
    // Вызывается там, где доска могла измениться: перед ходом, при обновлении доски, после отмены и смены плана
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
    // Подпись боя: «Раунд 1 из 4 · бой 3 из 6», «Полуфинал», «Финал», за места - «Матч за 3-е место» или «Места 5–8 · …»
    function tourLabel() {
      if (!R) return '';
      if (R.finished) return 'Все места определены';
      const B = R.B;
      if (!B) return R.champ ? 'Победитель турнира' : '';
      const per = Math.floor(B.roundSize / 2);
      const round = B.roundSize === 2 ? 'Финал' : B.roundSize <= 4 ? 'Полуфинал' : `Раунд ${B.round} из ${B.rounds}` + (per > 1 ? ` · бой ${B.fight} из ${per}` : '');
      if (R.main) return round;
      const off = groupStart(R.gi), len = R.groups[R.gi].length;
      return len === 2 ? `Матч за ${off + 1}-е место` : `Места ${off + 1}–${off + len} · ` + round;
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
        // основной турнир окончен: ищем спорные места (или убеждаемся, что идущая сетка за места всё ещё нужна)
        pruneTour();
        if (!R.main) { R.finished = false; nextSplit(); } else relayout();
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
          h('p', { class: 'muted' }, 'Сколько карточек положить в каждый тир по итогам игры. Места определяются по порядку и только пока неясно, кто в какой тир попадает: если на границе тиров спор, за эти места играется отдельный матч или мини-турнир.'),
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
        // без раскладки - ровно n-1 боёв; с раскладкой могут добавиться бои за места, поэтому «~»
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
        // карточку могли удалить с доски: убираем её из круга
        if (K) { K.places = K.places.filter(id => b.items[id]); K.queue = K.queue.filter(id => b.items[id]); }
        if (K && !K.finished && K.king && !b.items[K.king]) {
          K.king = K.queue.shift() || null; K.streak = 0;
          // претендентов не осталось: новый царь сразу занимает место
          if (K.king && !K.queue.length && !K.champ) { crown(); afterCrown(); }
        }
        pair = K && !K.finished && K.king && K.queue.length ? [K.king, K.queue[0]] : null;
      } else if (mode === 'tour') {
        // карточку могли удалить с доски: пару тянем заново
        pruneTour();
        pair = R && R.B && R.B.pair ? R.B.pair.slice() : null;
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
        // выбранный проходит в следующий раунд, соперник вылетает; кто остался один в основной сетке - победитель турнира
        const B = R.B, w = score === 1 ? 0 : 1, winner = pair[w], loser = pair[1 - w];
        B.next.push(winner); B.losers[B.round - 1].push(loser); B.pair = null;
        draw(B);
        const ended = !B.pair;
        Store.recordBattle(pair[0], pair[1], score, { pick: true });
        R.votes++;
        if (ended) bracketDone();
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
      if (mode === 'tour') { R = snap.r; pruneTour(); relayout(); next(); return; }
      relayout();
      pair = snap.stats.map(s => s.id);
      render();
    }

    // пропустить: в царе горы претендент уходит в конец очереди
    function skip() {
      if (voting) return; // голос ещё засчитывается: следующая пара уже вытянута, её не трогаем
      if (mode === 'king') { if (K && K.queue.length > 1) K.queue.push(K.queue.shift()); }
      // раунды: правый вариант уходит в конец раунда, выходит другой из этого же раунда
      if (mode === 'tour' && R && R.B && R.B.pair && R.B.queue.length) {
        R.B.queue.push(R.B.pair[1]);
        R.B.pair[1] = R.B.queue.shift();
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
      } else if (!pair && tour && R && !R.B && R.champ) {
        arena.appendChild(tourDone(b));
      } else if (!pair) {
        arena.appendChild(h('div', { class: 'empty-state' },
          h('div', { class: 'empty-ic' }, ic(G.bolt)),
          h('div', { class: 'empty-title' }, ids.length < 2 ? 'Нужно минимум 2 карточки' : 'Нет пары для сравнения'),
          h('div', { class: 'muted' }, 'Добавьте карточки на доску или выберите другую группу участников.')));
      } else {
        // корона - у царя горы (слева); в раундах оба варианта случайные, короны нет
        const crown = i => (king && i === 0 ? Math.max(1, K.streak) : 0);
        const canSkip = king ? K.queue.length > 1 : tour ? !!(R.B && R.B.queue.length) : true;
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
        : tour ? tourLabel() : `${st.total} из ~${st.target} боёв для уверенного рейтинга`;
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
      if (tour && R && change && !R.main) {
        // места по группам: «1», «2», «3–4»…; у группы с ясным тиром - его значок, спорная разыгрывается
        const rows = groupLayout().map(({ g, off, zone, open }) => h('div', { class: 'pg-row' + (open ? ' open' : '') },
          h('span', { class: 'pg-place' }, g.length === 1 ? String(off + 1) : `${off + 1}–${off + g.length}`),
          // в большой группе (например, вылетевшие в первом раунде) показываем первые 8, остальные числом
          h('div', { class: 'pg-cards' }, (open ? g : byRating(g)).slice(0, 8).map(id => { const it = b.items[id]; return it ? h('span', { class: 'pg-card' }, thumb(it), h('span', { class: 'rk-title' }, it.title || 'Без названия')) : null; }),
            g.length > 8 ? h('span', { class: 'pg-more muted small' }, '+' + (g.length - 8)) : null),
          open ? h('span', { class: 'pg-open' }, '?') : zonePill(zone)));
        side.append(h('div', { class: 'side-head' }, h('div', { class: 'side-title' }, 'Места'),
            h('div', { class: 'muted small' }, 'Кто вылетел позже, тот выше. Если граница тиров проходит между вылетевшими в одном раунде, они разыгрывают эти места отдельно, например матч за 3-е место.')),
          h('div', { class: 'place-groups' }, rows), restoreBtn());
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
    // в «раундах» удалённую карточку из уже найденных мест убираем из панели сразу
    const refresh = () => {
      const b = board();
      if (mode === 'durak' || voting || !b) return;
      if (pair && pair.some(id => !b.items[id])) next();
      // удалили карточку из уже найденных мест: убираем её из списка мест сразу
      else if ((mode === 'tour' && R && R.groups.some(g => g.some(id => !b.items[id]))) || (mode === 'king' && K && K.places.some(id => !b.items[id]))) {
        if (K) K.places = K.places.filter(id => b.items[id]);
        pruneTour(); relayout(); render();
      }
    };
    return { boardId, onKey, reset, distribute, stats, refresh,
      destroy: () => { if (durak) durak.destroy(); container.innerHTML = ''; } };
  }

  return { mount, pickPair };
})();
