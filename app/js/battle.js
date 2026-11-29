'use strict';
/* Битва карточек (вкладка «Битва»): попарные сравнения, рейтинг Elo, раскладка по тирам.
   Режимы: «Рейтинг» (Elo, подбор равных пар), «Царь горы (места)» (кто держится дольше всех, занимает очередное место),
   «Царь горы (раунды)» (турнир на выбывание: победитель раунда остаётся, последний оставшийся выигрывает) и «Дурак». */
const Battle = (() => {
  const { h, ic, G, shuffle } = U;
  // Очки турниров: выбор в раунде +1, победа во всём турнире +CUP_POINTS (победа весит больше)
  const CUP_POINTS = 5;
  const points = it => (it.picks || 0) + CUP_POINTS * (it.cups || 0);
  let lastMode = 'elo'; // режим запоминается, пока приложение открыто
  const kingHere = new Set(); // доски, где игрок решил играть в царя горы без копии
  // Можно ли сразу играть в царя горы: доска без раскладки или игрок уже согласился играть на ней
  const kingAllowed = b => kingHere.has(b.id) || !b.tiers.some(t => t.items.length);

  // Царь горы перекладывает карточки по тирам: на доске с раскладкой предлагаем играть в копии.
  // true - играем здесь, false - отмена или создана копия (битва откроется уже на ней)
  async function kingOnThisBoard(b) {
    if (kingAllowed(b)) return true;
    const c = await UI.choose('Царь горы может переложить карточки по тирам. Сыграть в копии доски, чтобы текущая раскладка не пострадала?', [
      { label: 'Играть в копии', value: 'copy', hint: 'Появится копия доски, эта останется как есть' },
      { label: 'Играть на этой доске', value: 'here', hint: 'Найденные места можно будет положить в тиры прямо здесь' },
    ], { title: 'Царь горы' });
    if (c === 'here') { kingHere.add(b.id); return true; }
    if (c === 'copy') {
      lastMode = 'king';
      const id = Store.duplicateBoard(b.id);
      kingHere.add(id);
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
    const scopes = buildScopes(board(), scopeIds, scopeLabel);
    let scope = scopes[0];
    let pair = null, last = null;
    const history = [];
    let rounds = 0;
    let mode = lastMode;
    if (mode === 'king' && !kingAllowed(board())) mode = 'elo';
    let voting = false; // голос принят, ждём следующую пару: повторные нажатия не считаем
    // Царь горы: places - найденные места (1-е, 2-е…), king - текущий царь, queue - кто ещё не бился в этом круге
    let K = null;
    // Царь горы (раунды): pair - кто сейчас на поле, side - где стоит победитель прошлого раунда (null - первый раунд),
    // queue - кто ещё не выходил, round/total - раунд и сколько их всего, streak - побед подряд, champ - победитель турнира
    let R = null;
    const noDraw = () => mode === 'king' || mode === 'tour'; // ничьих нет: кто-то должен вылететь
    function newTour() {
      const ids = shuffle(liveIds());
      R = { pair: ids.length >= 2 ? ids.slice(0, 2) : null, side: null, queue: ids.slice(2), round: 1, total: Math.max(0, ids.length - 1), streak: 0, champ: null };
    }
    const tourCopy = () => R && Object.assign({}, R, { pair: R.pair && R.pair.slice(), queue: R.queue.slice() });

    // царь занимает очередное место
    const crown = () => { K.places.push(K.king); K.champ = K.king; };
    function newRound() {
      const places = K ? K.places : [];
      const ids = shuffle(liveIds().filter(id => !places.includes(id)));
      K = { places, king: ids[0] || null, queue: ids.slice(1), streak: 0, fights: 0, champ: null };
      // осталась одна карточка: её место определено без боя
      if (K.king && !K.queue.length && places.length) crown();
    }
    const restart = () => { K = null; R = null; history.length = 0; if (mode === 'king') newRound(); if (mode === 'tour') newTour(); };

    const scopeSel = h('select', { class: 'input select', onChange: () => { scope = scopes[+scopeSel.value]; restart(); next(); } },
      scopes.map((s, i) => h('option', { value: String(i) }, `${s.label} (${s.ids.length})`)));
    const modeSeg = h('div', { class: 'segment small battle-modes' }, [['elo', 'Рейтинг'], ['king', 'Царь горы (места)'], ['tour', 'Царь горы (раунды)'], ['durak', 'Дурак']].map(([v, label]) =>
      h('button', { class: v === mode ? 'on' : '', dataset: { mode: v }, onClick: async () => {
        if (mode === v) return;
        if (mode === 'durak' && Durak.online() && !(await Durak.confirmLeave())) return;
        if (v === 'king' && !(await kingOnThisBoard(board()))) return;
        mode = lastMode = v;
        modeSeg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.mode === v));
        applyMode();
      } }, label)));
    // Дурак - отдельная игра со своей разметкой: прячем участников, прогресс и арену
    let durak = null;
    const durakBox = h('div', { class: 'durak-wrap hidden' });
    function applyMode() {
      const dk = mode === 'durak';
      [scopeField, progress, layout].forEach(el => el.classList.toggle('hidden', dk));
      durakBox.classList.toggle('hidden', !dk);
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
    container.append(h('div', { class: 'battle-top' }, modeSeg, scopeField, progress), layout, durakBox);

    const liveIds = () => { const b = board(); return b ? scope.ids.filter(id => b.items[id]) : []; };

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
        const done = R.champ ? R.total : R.round - 1;
        return { n, total: done, target: R.total, exact: true, rounds, pct: R.total ? Math.round(done / R.total * 100) : 100 };
      }
      const total = Math.round(ids.reduce((a, id) => a + b.items[id].battles, 0) / 2);
      const target = Math.max(1, Math.ceil(n * Math.log2(Math.max(2, n)) * 0.75));
      return { n, total, target, rounds, pct: Math.min(100, Math.round(total / target * 100)) };
    }

    function next() {
      last = pair;
      if (mode === 'king') {
        // карточку могли удалить с доски: убираем её из круга
        const b = board();
        if (K) K.queue = K.queue.filter(id => b.items[id]);
        if (K && K.king && !b.items[K.king]) {
          K.king = K.queue.shift() || null; K.streak = 0;
          // претендентов не осталось: новый царь сразу занимает место
          if (K.king && !K.queue.length && !K.champ) crown();
        }
        pair = K && K.king && K.queue.length ? [K.king, K.queue[0]] : null;
      } else if (mode === 'tour') {
        // карточку могли удалить с доски: на её место выходит следующий из очереди
        const b = board();
        if (R && !R.champ) {
          // каждый удалённый участник - на один раунд меньше
          const gone = R.queue.filter(id => !b.items[id]).length + (R.pair ? R.pair.filter(id => !b.items[id]).length : 0);
          R.total = Math.max(0, R.total - gone);
          R.queue = R.queue.filter(id => b.items[id]);
          if (R.pair && R.side != null && !b.items[R.pair[R.side]]) { R.side = null; R.streak = 0; } // удалили того, кто держался
          if (R.pair) R.pair = R.pair.map(id => (b.items[id] ? id : R.queue.shift() || null));
          if (R.pair && R.pair.filter(Boolean).length < 2) { R.champ = R.pair.find(Boolean) || null; R.pair = null; }
        }
        pair = R && !R.champ && R.pair ? R.pair.slice() : null;
      } else pair = pickPair(liveIds(), board().items, last);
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
        // выбранный остаётся на своём месте, на место проигравшего выходит следующий; очередь кончилась - он победил в турнире
        const w = score === 1 ? 0 : 1, winner = pair[w];
        const final = !R.queue.length;
        Store.recordBattle(pair[0], pair[1], score, { pick: true, cup: final ? winner : null });
        R.streak = R.side === w ? R.streak + 1 : 1;
        R.side = w;
        if (final) { R.champ = winner; R.pair = null; } else { R.pair[1 - w] = R.queue.shift(); R.round++; }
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
        if (!K.queue.length) crown();
      }
      const el = arena.querySelector(score === 1 ? '.fighter.left' : score === 0 ? '.fighter.right' : '.vs');
      if (el) el.classList.add('picked');
      setTimeout(next, 170);
    }

    function undoVote() {
      const snap = history.pop();
      if (!snap) return;
      Store.restoreStats(snap.stats);
      rounds = Math.max(0, rounds - 1);
      if (mode === 'king') { K = snap.k; next(); return; }
      if (mode === 'tour') { R = snap.r; next(); return; }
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
      const mode = await UI.choose(`Разложить ${ids.length} карточек по ${b.tiers.length} тирам по рейтингу битв?`, [
        { label: 'Поровну', value: 'equal', hint: 'В каждом тире примерно одинаковое количество' },
        { label: 'Пирамида', value: 'pyramid', hint: 'Мало в верхнем тире, больше в нижних' },
        { label: 'Колокол', value: 'bell', hint: 'Больше всего в середине, по краям только особые' },
      ], { title: 'Раскладка по тирам' });
      if (!mode) return;
      Store.distribute(ids, mode);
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

    // Положить найденное место в тир: после карточек, занявших места выше, иначе в начало тира
    function placeInTier(id, tierId) {
      const tier = board().tiers.find(t => t.id === tierId);
      if (!tier) return;
      const higher = new Set(K.places.slice(0, K.places.indexOf(id)));
      let index = 0;
      tier.items.forEach((x, i) => { if (higher.has(x)) index = i + 1; });
      Store.moveItem(id, tierId, index);
    }

    // Миниатюра в списке справа: картинка или цветная плашка
    const thumb = it => Img.forItem(it, { draggable: null }) || h('span', { class: 'th-empty', style: { '--hue': U.hashHue(it.title || it.id) } });

    // Итог круга царя горы: место, тир, следующий круг
    function champion(b) {
      const id = K.champ, it = b.items[id], place = K.places.indexOf(id) + 1;
      const left = liveIds().filter(x => !K.places.includes(x)).length;
      const tierSel = h('select', { class: 'input select' }, b.tiers.map(t => h('option', { value: t.id }, t.label)));
      const loc = Store.locate(b, id);
      if (loc && loc.tier) tierSel.value = loc.tier.id;
      return h('div', { class: 'empty-state king-done' },
        h('div', { class: 'empty-ic' }, ic(G.starFill)),
        h('div', { class: 'muted' }, h('span', null, 'Место'), ' ' + place),
        h('div', { class: 'empty-title' }, it ? it.title || 'Без названия' : ''),
        it ? h('div', { class: 'king-row' }, tierSel,
          h('button', { class: 'btn', onClick: () => { placeInTier(id, tierSel.value); UI.toast('Карточка положена в тир'); } }, 'Положить в тир')) : null,
        h('div', { class: 'king-row' },
          left ? h('button', { class: 'btn primary', onClick: () => { newRound(); next(); } }, 'Найти следующее место') : h('span', { class: 'muted' }, 'Все места определены'),
          h('button', { class: 'btn ghost', onClick: () => { restart(); next(); } }, 'Начать заново')));
    }

    // Итог турнира «Царь горы (раунды)»: победитель и его общая статистика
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

    function render() {
      const b = board();
      if (!b) return;
      const ids = liveIds();
      const king = mode === 'king', tour = mode === 'tour';
      arena.innerHTML = '';
      keys.innerHTML = '';
      // U.append, а не встроенный append: пустые части (нет ничьей) пропускаются, а не печатаются словом «null»
      U.append(keys, [h('kbd', null, '←'), ' ', h('span', null, 'левая'), '  ', h('kbd', null, '→'), ' ', h('span', null, 'правая'), '  ',
        noDraw() ? null : [h('kbd', null, '↑'), ' ', h('span', null, 'ничья'), '  '],
        h('kbd', null, '↓'), ' ', h('span', null, 'пропустить'), '  ', h('kbd', null, 'Backspace'), ' ', h('span', null, 'отменить голос')]);
      if (!pair && king && K && K.champ) {
        arena.appendChild(champion(b));
      } else if (!pair && tour && R && R.champ) {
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
      progress.append(
        h('div', { class: 'bar' }, h('div', { style: { width: st.pct + '%' } })),
        h('span', { class: 'muted small' }, king ? `Бой ${Math.min(st.total + 1, st.target)} из ${st.target}`
          : tour ? `Раунд ${Math.min(st.total + 1, st.target)} из ${st.target}` : `${st.total} из ~${st.target} боёв для уверенного рейтинга`));

      side.innerHTML = '';
      if (king && K) {
        const places = K.places.map(id => b.items[id]).filter(Boolean);
        side.append(h('div', { class: 'side-head' }, h('div', { class: 'side-title' }, 'Места'),
            h('div', { class: 'muted small' }, 'Победитель остаётся, проигравший выбывает. Кто останется последним, занимает место.')),
          places.length ? h('ol', { class: 'rank-list' }, places.map(it => h('li', { class: it.id === K.champ ? 'now' : '' }, thumb(it), h('span', { class: 'rk-title' }, it.title || 'Без названия'))))
            : h('div', { class: 'muted small' }, 'Пока мест нет'),
          h('div', { class: 'king-stats muted small' },
            h('span', null, h('span', null, 'В очереди'), ': ' + K.queue.length),
            h('span', null, h('span', null, 'Выбыли'), ': ' + K.fights)));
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
      const ranked = ids.map(id => b.items[id]).sort((x, y) => y.rating - x.rating);
      side.append(h('div', { class: 'side-head' }, h('div', { class: 'side-title' }, 'Рейтинг'), h('div', { class: 'muted small' }, 'Обновляется после каждого голоса.')),
        h('ol', { class: 'rank-list' }, ranked.slice(0, 60).map(it =>
          h('li', { class: pair && pair.includes(it.id) ? 'now' : '' }, thumb(it), h('span', { class: 'rk-title' }, it.title || 'Без названия'), h('span', { class: 'rk-score' }, it.rating)))));
      if (onChange) onChange(st);
    }

    if (mode === 'durak') applyMode(); else { restart(); next(); }
    // доска изменилась: если кого-то из пары уже нет, сразу показываем новую пару
    const refresh = () => { const b = board(); if (mode !== 'durak' && !voting && pair && b && pair.some(id => !b.items[id])) next(); };
    return { boardId, onKey, reset, distribute, stats, refresh,
      destroy: () => { if (durak) durak.destroy(); container.innerHTML = ''; } };
  }

  return { mount, pickPair };
})();
