'use strict';
/* Битва карточек (вкладка «Битва»): попарные сравнения, рейтинг Elo, раскладка по тирам. */
const Battle = (() => {
  const { h, ic, G } = U;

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

    const scopeSel = h('select', { class: 'input select', onChange: () => { scope = scopes[+scopeSel.value]; history.length = 0; next(); } },
      scopes.map((s, i) => h('option', { value: String(i) }, `${s.label} (${s.ids.length})`)));
    const arena = h('div', { class: 'arena' });
    const side = h('div', { class: 'battle-side card-box' });
    const progress = h('div', { class: 'battle-progress' });

    container.innerHTML = '';
    container.append(
      h('div', { class: 'battle-top' },
        h('div', { class: 'field-inline' }, h('span', { class: 'muted' }, 'Участники'), scopeSel),
        progress),
      h('div', { class: 'battle-layout' }, h('div', { class: 'arena-wrap' }, arena,
        h('div', { class: 'battle-keys' },
          h('kbd', null, '←'), ' левая  ', h('kbd', null, '→'), ' правая  ', h('kbd', null, '↑'), ' ничья  ',
          h('kbd', null, '↓'), ' пропустить  ', h('kbd', null, 'Backspace'), ' отменить голос')), side));

    const liveIds = () => { const b = board(); return b ? scope.ids.filter(id => b.items[id]) : []; };

    function stats() {
      const b = board();
      const ids = liveIds();
      const n = ids.length;
      const total = Math.round(ids.reduce((a, id) => a + b.items[id].battles, 0) / 2);
      const target = Math.max(1, Math.ceil(n * Math.log2(Math.max(2, n)) * 0.75));
      return { n, total, target, rounds, pct: Math.min(100, Math.round(total / target * 100)) };
    }

    function next() { last = pair; pair = pickPair(liveIds(), board().items, last); render(); }

    function vote(score) {
      if (!pair) return;
      const b = board();
      history.push(pair.map(id => { const it = b.items[id]; return { id, rating: it.rating, wins: it.wins, losses: it.losses, draws: it.draws, battles: it.battles }; }));
      Store.recordBattle(pair[0], pair[1], score);
      rounds++;
      const el = arena.querySelector(score === 1 ? '.fighter.left' : score === 0 ? '.fighter.right' : '.vs');
      if (el) el.classList.add('picked');
      setTimeout(next, 170);
    }

    function undoVote() {
      const snap = history.pop();
      if (!snap) return;
      Store.restoreStats(snap);
      rounds = Math.max(0, rounds - 1);
      pair = snap.map(s => s.id);
      render();
    }

    async function reset() {
      const ids = liveIds();
      if (!await UI.confirm(`Сбросить рейтинг и статистику битв у ${ids.length} карточек?`, { ok: 'Сбросить', danger: true })) return;
      Store.resetRatings(ids);
      history.length = 0; rounds = 0;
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
      if (U.isTyping(e.target)) return false;
      if (e.key === 'ArrowLeft' || e.key === '1') { vote(1); return true; }
      if (e.key === 'ArrowRight' || e.key === '2') { vote(0); return true; }
      if (e.key === 'ArrowUp' || e.key === '=') { vote(0.5); return true; }
      if (e.key === 'ArrowDown' || e.key === ' ') { next(); return true; }
      if (e.key === 'Backspace') { undoVote(); return true; }
      return false;
    }

    function fighter(id, cls) {
      const it = board().items[id];
      const hasImg = !!(it.image || it.imageUrl);
      const img = hasImg ? h('img', { alt: '', draggable: 'false' }) : null;
      if (img) Img.attach(img, it.image, it.imageUrl);
      const tags = it.tags.map(t => Store.tag(t)).filter(Boolean);
      const loc = Store.locate(board(), id);
      const li = it.links[0] ? U.linkInfo(it.links[0].url) : null;
      return h('button', { class: 'fighter ' + cls, onClick: () => vote(cls === 'left' ? 1 : 0) },
        h('div', { class: 'f-img' + (img ? '' : ' empty'), style: img ? null : { '--hue': U.hashHue(it.title || it.id) } }, img || h('span', null, it.title || 'Без названия')),
        h('div', { class: 'f-info' },
          h('div', { class: 'f-title' }, it.title || 'Без названия'),
          h('div', { class: 'f-meta' },
            loc && loc.tier ? h('span', { class: 'pill-badge', style: { '--c': loc.tier.color } }, loc.tier.label) : h('span', { class: 'pill-badge muted-b' }, 'не разобрано'),
            h('span', { class: 'muted' }, `${it.rating} · ${it.wins}-${it.losses}`)),
          tags.length ? h('div', { class: 'f-tags' }, tags.map(t => h('span', { class: 'tag', style: { '--c': t.color } }, '#' + t.name))) : null,
          it.note ? h('div', { class: 'f-note' }, it.note.length > 220 ? it.note.slice(0, 220) + '…' : it.note) : null,
          li ? h('a', { class: 'f-link', href: U.safeUrl(it.links[0].url), target: '_blank', rel: 'noopener noreferrer', onClick: e => e.stopPropagation() }, ic(G.link), ' ' + li.service) : null));
    }

    function render() {
      const b = board();
      if (!b) return;
      const ids = liveIds();
      arena.innerHTML = '';
      if (!pair) {
        arena.appendChild(h('div', { class: 'empty-state' },
          h('div', { class: 'empty-ic' }, ic(G.bolt)),
          h('div', { class: 'empty-title' }, ids.length < 2 ? 'Нужно минимум 2 карточки' : 'Нет пары для сравнения'),
          h('div', { class: 'muted' }, 'Добавьте карточки на доску или выберите другую группу участников.')));
      } else {
        arena.append(fighter(pair[0], 'left'),
          h('div', { class: 'vs' }, h('span', { class: 'vs-word' }, 'VS'),
            h('button', { class: 'btn small', onClick: () => vote(0.5) }, 'Ничья'),
            h('button', { class: 'btn small ghost', onClick: next }, 'Пропустить'),
            history.length ? h('button', { class: 'btn small ghost', onClick: undoVote }, ic(G.undo), ' Отменить') : null),
          fighter(pair[1], 'right'));
      }
      const st = stats();
      progress.innerHTML = '';
      progress.append(
        h('div', { class: 'bar' }, h('div', { style: { width: st.pct + '%' } })),
        h('span', { class: 'muted small' }, `${st.total} из ~${st.target} боёв для уверенного рейтинга`));

      const ranked = ids.map(id => b.items[id]).sort((x, y) => y.rating - x.rating);
      side.innerHTML = '';
      side.append(h('div', { class: 'side-head' }, h('div', { class: 'side-title' }, 'Рейтинг'), h('div', { class: 'muted small' }, 'Обновляется после каждого голоса.')),
        h('ol', { class: 'rank-list' }, ranked.slice(0, 60).map(it => {
          const hasImg = !!(it.image || it.imageUrl);
          const th = hasImg ? h('img', { alt: '' }) : h('span', { class: 'th-empty', style: { '--hue': U.hashHue(it.title || it.id) } });
          if (hasImg) Img.attach(th, it.image, it.imageUrl);
          return h('li', { class: pair && pair.includes(it.id) ? 'now' : '' }, th, h('span', { class: 'rk-title' }, it.title || 'Без названия'), h('span', { class: 'rk-score' }, it.rating));
        })));
      if (onChange) onChange(st);
    }

    next();
    return { boardId, onKey, reset, distribute, stats, destroy: () => { container.innerHTML = ''; } };
  }

  return { mount, pickPair };
})();
