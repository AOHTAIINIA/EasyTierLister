'use strict';
/* Битва карточек (вкладка «Битва»): попарные сравнения, рейтинг Elo, раскладка по тирам.
   Режимы: «Рейтинг» (Elo, подбор равных пар) и «Царь горы» (победитель остаётся, проигравший выбывает). */
const Battle = (() => {
  const { h, ic, G } = U;
  let lastMode = 'elo'; // режим запоминается, пока приложение открыто
  const kingHere = new Set(); // доски, где игрок решил играть в царя горы без копии

  // Царь горы перекладывает карточки по тирам: на доске с раскладкой предлагаем играть в копии.
  // true - играем здесь, false - отмена или создана копия (битва откроется уже на ней)
  async function kingOnThisBoard(b) {
    if (kingHere.has(b.id) || !b.tiers.some(t => t.items.length)) return true;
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

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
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
    { const b0 = board(); if (mode === 'king' && !kingHere.has(b0.id) && b0.tiers.some(t => t.items.length)) mode = 'elo'; }
    let voting = false; // голос принят, ждём следующую пару: повторные нажатия не считаем
    // Царь горы: places - найденные места (1-е, 2-е…), king - текущий царь, queue - кто ещё не бился в этом круге
    let K = null;

    function newRound() {
      const placed = new Set(K ? K.places : []);
      const ids = shuffle(liveIds().filter(id => !placed.has(id)));
      K = { places: K ? K.places : [], king: ids[0] || null, queue: ids.slice(1), out: 0, streak: 0, fights: 0, champ: null };
      // осталась одна карточка: её место определено без боя
      if (K.king && !K.queue.length && K.places.length) { K.places.push(K.king); K.champ = K.king; }
    }
    const restart = () => { K = null; history.length = 0; if (mode === 'king') newRound(); };

    const scopeSel = h('select', { class: 'input select', onChange: () => { scope = scopes[+scopeSel.value]; restart(); next(); } },
      scopes.map((s, i) => h('option', { value: String(i) }, `${s.label} (${s.ids.length})`)));
    const modeSeg = h('div', { class: 'segment small' }, [['elo', 'Рейтинг'], ['king', 'Царь горы'], ['durak', 'Дурак']].map(([v, label]) =>
      h('button', { class: v === mode ? 'on' : '', dataset: { mode: v }, onClick: async () => {
        if (mode === v) return;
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
      if (dk) { if (!durak) durak = Durak.mount(durakBox, { onChange: () => onChange && onChange(stats()) }); if (onChange) onChange(stats()); }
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
      if (mode === 'durak') return durak ? durak.stats() : { game: true, deck: 0, playing: false };
      const b = board();
      const ids = liveIds();
      const n = ids.length;
      if (mode === 'king' && K) {
        const target = K.fights + K.queue.length;
        return { n, total: K.fights, target, exact: true, rounds, pct: target ? Math.round(K.fights / target * 100) : 100 };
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
          if (K.king && !K.queue.length && !K.champ) { K.places.push(K.king); K.champ = K.king; }
        }
        pair = K && K.king && K.queue.length ? [K.king, K.queue[0]] : null;
      } else pair = pickPair(liveIds(), board().items, last);
      voting = false;
      render();
    }

    function vote(score) {
      if (!pair || voting || (mode === 'king' && score === 0.5)) return; // у царя горы ничьих нет
      voting = true;
      const b = board();
      history.push({ stats: pair.map(id => { const it = b.items[id]; return { id, rating: it.rating, wins: it.wins, losses: it.losses, draws: it.draws, battles: it.battles }; }),
        k: K && JSON.parse(JSON.stringify(K)) });
      Store.recordBattle(pair[0], pair[1], score); // голоса царя горы тоже уточняют рейтинг
      rounds++;
      if (mode === 'king') {
        const winner = score === 1 ? pair[0] : pair[1];
        K.queue.shift(); K.out++; K.fights++;
        if (winner === K.king) K.streak++; else { K.king = winner; K.streak = 1; }
        if (!K.queue.length) { K.places.push(K.king); K.champ = K.king; }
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
      pair = snap.stats.map(s => s.id);
      render();
    }

    // пропустить: в царе горы претендент уходит в конец очереди
    function skip() {
      if (mode === 'king') { if (K && K.queue.length > 1) K.queue.push(K.queue.shift()); }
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
      const hasImg = !!(it.image || it.imageUrl);
      const img = hasImg ? h('img', { alt: '', draggable: 'false' }) : null;
      if (img) Img.attach(img, it.image, it.imageUrl);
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
            h('span', { class: 'muted' }, `${it.rating} · ${it.wins}-${it.losses}`)),
          tags.length ? h('div', { class: 'f-tags' }, tags.map(t => h('span', { class: 'tag', style: { '--c': t.color } }, '#' + t.name))) : null,
          it.note ? h('div', { class: 'f-note' }, it.note.length > 220 ? it.note.slice(0, 220) + '…' : it.note) : null,
          li ? h('a', { class: 'f-link', href: U.safeUrl(it.links[0].url), target: '_blank', rel: 'noopener noreferrer', onClick: e => e.stopPropagation() }, ic(G.link), ' ' + li.service) : null));
    }

    // Положить найденное место в тир: после карточек, занявших места выше, иначе в начало тира
    function placeInTier(id, tierId) {
      const tier = board().tiers.find(t => t.id === tierId);
      if (!tier) return;
      const higher = new Set(K.places.slice(0, K.places.indexOf(id)));
      const list = tier.items.filter(x => x !== id);
      let index = 0;
      list.forEach((x, i) => { if (higher.has(x)) index = i + 1; });
      Store.moveItem(id, tierId, index + (tier.items.indexOf(id) >= 0 && tier.items.indexOf(id) < index ? 1 : 0));
    }

    // Итог круга царя горы: место, тир, следующий круг
    function champion(b) {
      const id = K.champ, it = b.items[id], place = K.places.indexOf(id) + 1;
      const left = liveIds().filter(x => !K.places.includes(x)).length;
      const tierSel = h('select', { class: 'input select' }, b.tiers.map(t => h('option', { value: t.id }, t.label)));
      const loc = Store.locate(b, id);
      if (loc && loc.tier) tierSel.value = loc.tier.id;
      return h('div', { class: 'king-done' },
        h('div', { class: 'empty-ic' }, ic(G.starFill)),
        h('div', { class: 'muted' }, h('span', null, 'Место'), ' ' + place),
        h('div', { class: 'empty-title' }, it ? it.title || 'Без названия' : ''),
        it ? h('div', { class: 'king-row' }, tierSel,
          h('button', { class: 'btn', onClick: () => { placeInTier(id, tierSel.value); UI.toast('Карточка положена в тир'); } }, 'Положить в тир')) : null,
        h('div', { class: 'king-row' },
          left ? h('button', { class: 'btn primary', onClick: () => { newRound(); next(); } }, 'Найти следующее место') : h('span', { class: 'muted' }, 'Все места определены'),
          h('button', { class: 'btn ghost', onClick: () => { restart(); next(); } }, 'Начать заново')));
    }

    function render() {
      const b = board();
      if (!b) return;
      const ids = liveIds();
      const king = mode === 'king';
      arena.innerHTML = '';
      keys.innerHTML = '';
      keys.append(h('kbd', null, '←'), ' ', h('span', null, 'левая'), '  ', h('kbd', null, '→'), ' ', h('span', null, 'правая'), '  ',
        king ? null : [h('kbd', null, '↑'), ' ', h('span', null, 'ничья'), '  '],
        h('kbd', null, '↓'), ' ', h('span', null, 'пропустить'), '  ', h('kbd', null, 'Backspace'), ' ', h('span', null, 'отменить голос'));
      if (!pair && king && K && K.champ) {
        arena.appendChild(champion(b));
      } else if (!pair) {
        arena.appendChild(h('div', { class: 'empty-state' },
          h('div', { class: 'empty-ic' }, ic(G.bolt)),
          h('div', { class: 'empty-title' }, ids.length < 2 ? 'Нужно минимум 2 карточки' : 'Нет пары для сравнения'),
          h('div', { class: 'muted' }, 'Добавьте карточки на доску или выберите другую группу участников.')));
      } else {
        arena.append(fighter(pair[0], 'left', king ? Math.max(1, K.streak) : 0),
          h('div', { class: 'vs' }, h('span', { class: 'vs-word' }, 'VS'),
            king ? null : h('button', { class: 'btn small', onClick: () => vote(0.5) }, 'Ничья'),
            !king || K.queue.length > 1 ? h('button', { class: 'btn small ghost', onClick: skip }, 'Пропустить') : null,
            history.length ? h('button', { class: 'btn small ghost', onClick: undoVote }, ic(G.undo), ' Отменить') : null),
          fighter(pair[1], 'right'));
      }
      const st = stats();
      progress.innerHTML = '';
      progress.append(
        h('div', { class: 'bar' }, h('div', { style: { width: st.pct + '%' } })),
        h('span', { class: 'muted small' }, king ? `Бой ${Math.min(st.total + 1, st.target)} из ${st.target}` : `${st.total} из ~${st.target} боёв для уверенного рейтинга`));

      side.innerHTML = '';
      if (king && K) {
        const thumb = it => {
          const hasImg = !!(it.image || it.imageUrl);
          const th = hasImg ? h('img', { alt: '' }) : h('span', { class: 'th-empty', style: { '--hue': U.hashHue(it.title || it.id) } });
          if (hasImg) Img.attach(th, it.image, it.imageUrl);
          return th;
        };
        const places = K.places.map(id => b.items[id]).filter(Boolean);
        side.append(h('div', { class: 'side-head' }, h('div', { class: 'side-title' }, 'Места'),
            h('div', { class: 'muted small' }, 'Победитель остаётся, проигравший выбывает. Кто останется последним, занимает место.')),
          places.length ? h('ol', { class: 'rank-list' }, places.map(it => h('li', { class: it.id === K.champ ? 'now' : '' }, thumb(it), h('span', { class: 'rk-title' }, it.title || 'Без названия'))))
            : h('div', { class: 'muted small' }, 'Пока мест нет'),
          h('div', { class: 'king-stats muted small' },
            h('span', null, h('span', null, 'В очереди'), ': ' + K.queue.length),
            h('span', null, h('span', null, 'Выбыли'), ': ' + K.out)));
        if (onChange) onChange(st);
        return;
      }
      const ranked = ids.map(id => b.items[id]).sort((x, y) => y.rating - x.rating);
      side.append(h('div', { class: 'side-head' }, h('div', { class: 'side-title' }, 'Рейтинг'), h('div', { class: 'muted small' }, 'Обновляется после каждого голоса.')),
        h('ol', { class: 'rank-list' }, ranked.slice(0, 60).map(it => {
          const hasImg = !!(it.image || it.imageUrl);
          const th = hasImg ? h('img', { alt: '' }) : h('span', { class: 'th-empty', style: { '--hue': U.hashHue(it.title || it.id) } });
          if (hasImg) Img.attach(th, it.image, it.imageUrl);
          return h('li', { class: pair && pair.includes(it.id) ? 'now' : '' }, th, h('span', { class: 'rk-title' }, it.title || 'Без названия'), h('span', { class: 'rk-score' }, it.rating));
        })));
      if (onChange) onChange(st);
    }

    if (mode === 'durak') applyMode(); else { restart(); next(); }
    return { boardId, onKey, reset, distribute, stats,
      newGame: () => { if (durak) durak.newGame(); },
      destroy: () => { if (durak) durak.destroy(); container.innerHTML = ''; } };
  }

  return { mount, pickPair };
})();
