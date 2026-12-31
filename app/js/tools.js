'use strict';

const Tools = (() => {
  const { h, ic, G } = U;
  const nameOf = it => it.title || I18n.tr('Untitled');

  function asText(b) {
    let n = 0;
    const line = t => t.label + ': ' + (t.items.filter(id => b.items[id]).map(id => (b.numbers === true ? ++n + '. ' : '') + nameOf(b.items[id])).join(', ') || '-');
    return [b.title, b.subtitle].filter(Boolean).join('\n') + '\n\n' + b.tiers.map(line).join('\n');
  }
  function copyText(b) {
    U.copyText(asText(b)).then(() => UI.toast('List copied: paste it anywhere with Ctrl+V'), () => UI.toast('Could not copy', { type: 'error' }));
  }

  function barRow(label, n, max, total, color, dot) {
    const pct = total ? Math.round(n / total * 100) : 0;
    return h('div', { class: 'st-row' },
      h('span', { class: 'st-name' }, dot ? h('i', { class: 'st-dot', style: { background: dot } }) : null, h('span', { class: 'st-label', ownTitle: label }, h('bdi', { own: label }))),
      h('span', { class: 'st-bar' }, n ? h('i', { style: { width: Math.max(1, n / max * 100) + '%', background: color || null } }) : null),
      h('b', { class: 'st-num', textContent: String(n) }), h('span', { class: 'st-pct muted small', textContent: pct + '%' }));
  }
  const section = (title, ...kids) => h('section', { class: 'st-sec' }, h('h3', null, title), kids);
  const tile = (label, value, note) => h('div', { class: 'st-tile' }, h('span', { class: 'muted small' }, label), h('b', { textContent: String(value) }), note ? h('span', { class: 'muted small', textContent: note }) : null);

  function byYears(items) {
    const years = items.map(it => U.dateYear(it.date)).filter(Boolean);
    if (years.length < 3) return null;
    const lo = Math.min(...years), hi = Math.max(...years), step = hi - lo > 12 ? 10 : 1;
    const from = Math.floor(lo / step) * step, groups = [];
    if ((hi - from) / step > 30) return null;
    for (let y = from; y <= hi; y += step) groups.push({ label: step === 1 ? String(y) : y + '-' + String((y + 9) % 100).padStart(2, '0'), n: years.filter(v => v >= y && v < y + step).length });
    return { groups, total: years.length };
  }

  function stats(b) {
    const items = Object.values(b.items), total = items.length;
    const placed = total - b.pool.filter(id => b.items[id]).length;
    const share = n => (total ? Math.round(n / total * 100) + '%' : '');
    const count = fn => items.filter(fn).length;
    const fights = Math.round(items.reduce((a, it) => a + it.battles, 0) / 2);
    const notes = count(it => it.note.trim()), links = count(it => it.links.length);
    const body = [h('div', { class: 'st-tiles' },
      tile('Cards', total), tile('Sorted', placed, share(placed)), tile('With a description', notes, share(notes)), tile('With a link', links, share(links)), tile('Battles played', fights))];
    if (!total) body.push(h('p', { class: 'muted' }, 'No cards on the board yet.'));

    const tiers = b.tiers.map(t => ({ t, n: t.items.filter(id => b.items[id]).length }));
    if (total && tiers.length) {
      const max = Math.max(1, ...tiers.map(x => x.n));
      body.push(section('By tier', tiers.map(x => barRow(x.t.label, x.n, max, placed, x.t.color, x.t.color))));
    }
    const years = byYears(items);
    const topTags = Object.entries(Store.tagCounts(b)).map(([id, n]) => ({ t: Store.tag(id), n })).filter(x => x.t).sort((x, y) => y.n - x.n);
    const cols = [];
    if (years) { const max = Math.max(...years.groups.map(x => x.n)); cols.push(section('By year', years.groups.map(x => barRow(x.label, x.n, max, years.total)))); }
    if (topTags.length) cols.push(section('By tag', topTags.slice(0, 10).map(x => barRow('#' + x.t.name, x.n, topTags[0].n, total, null, x.t.color)),
      topTags.length > 10 ? h('div', { class: 'muted small' }, 'More tags: ' + (topTags.length - 10)) : null));
    const rated = items.filter(it => it.battles > 0).sort((x, y) => y.rating - x.rating).slice(0, 10);
    if (rated.length) cols.push(section('Best in battles', h('ol', { class: 'rank-list' }, rated.map(it => h('li', null, Img.thumb(it), h('span', { class: 'rk-title', own: nameOf(it) }), h('span', { class: 'rk-score', textContent: String(it.rating) }))))));
    if (cols.length) body.push(h('div', { class: 'st-cols' }, cols));
    UI.modal({ title: 'Board statistics', cls: 'stats-modal', wide: true, body: [h('div', { class: 'muted', own: b.title }), body] });
  }

  function twins() {
    const boardId = Store.board().id, skip = new Set();
    const box = h('div', { class: 'tw-list' });
    const allBtn = h('button', { class: 'btn primary', onClick: () => join(shown()) }, 'Merge all');
    const keyOf = g => g.slice().sort().join();
    const shown = () => Store.findTwins(Store.board()).filter(g => !skip.has(keyOf(g)));
    function join(groups) {
      const extra = groups.reduce((a, g) => a + g.length - 1, 0);
      if (!extra) return;
      Store.mergeTwins(groups);
      UI.toast('Cards merged: ' + extra, { action: UI.undo() });
    }
    function draw() {
      const b = Store.board(), groups = shown();
      box.innerHTML = '';
      allBtn.classList.toggle('hidden', groups.length < 2);
      if (!groups.length) { box.appendChild(h('div', { class: 'gr-empty muted' }, 'No duplicate cards')); return; }
      U.append(box, groups.slice(0, 100).map(g => h('div', { class: 'tw-group' },
        h('div', { class: 'tw-cards' }, g.map((id, i) => UI.cardTile(b, id, () => App.openItem(id), { note: i ? null : h('span', { class: 'muted small' }, 'stays') }))),
        h('div', { class: 'tw-btns' }, h('button', { class: 'btn small', onClick: () => join([g]) }, 'Merge'),
          h('button', { class: 'btn small ghost', onClick: () => { skip.add(keyOf(g)); draw(); } }, 'They are different')))));
    }

    const later = U.debounce(draw, 250);
    const off = Store.on(() => { if (Store.board().id !== boardId) m.close(); else if (UI.top() === m) draw(); else later(); });
    const m = UI.modal({ title: 'Duplicate cards', cls: 'twins-modal', wide: true, onClose: () => { off(); later.cancel(); },
      body: [h('p', { class: 'muted small' }, 'The title or link matches. After merging, the card that stands higher stays: it takes the tags, links and descriptions of the others.'), box],
      footer: [h('div', { class: 'spacer' }), h('button', { class: 'btn', onClick: () => m.close() }, 'Close'), allBtn] });
    draw();
  }

  function random(found) {
    const boardId = Store.board().id, B = () => Store.board(boardId);

    const scopes = Battle.buildScopes(B(), found && { label: 'Found by the filter', ids: found }, 1).filter(s => !s.key.startsWith('tag:'));
    const pick = h('select', { class: 'input select', onChange: () => roll() }, scopes.map((s, i) => h('option', { value: String(i) }, s.label)));
    const pic = h('div', { class: 'rnd-pic', dataset: { shape: B().cardShape || 'square' } }), title = h('div', { class: 'rnd-title' }), place = h('div', { class: 'rnd-place' });
    const openBtn = h('button', { class: 'btn', onClick: () => { const id = cur; m.close(); if (id && B().items[id]) App.openItem(id); } }, 'Open card');
    let cur = null, timer = 0;
    function show(id, last) {
      const b = B(), it = b.items[id];
      if (!it) return;
      pic.replaceChildren(Img.forItem(it) || h('span', { class: 'rnd-ph', style: { '--hue': U.hashHue(it.title || it.id) }, own: nameOf(it) }));
      title.replaceChildren(U.raw(nameOf(it)));
      place.replaceChildren(...(last ? [UI.placeBadge(b, id)] : []));
      pic.classList.toggle('hit', last);
    }
    function roll() {
      clearTimeout(timer);
      const ids = scopes[+pick.value].get(B());
      openBtn.disabled = !ids.length;
      if (!ids.length) { cur = null; pic.replaceChildren(); place.replaceChildren(); title.replaceChildren(h('span', { class: 'muted' }, 'No cards here')); return; }

      let left = U.motion() === 'full' && ids.length > 2 ? 11 : 0;
      const step = () => {
        const other = ids.length > 1 ? ids.filter(id => id !== cur) : ids;
        cur = U.pickRandom(other);
        show(cur, left === 0);
        if (left-- > 0) timer = setTimeout(step, 45 + (11 - left) * 11);
      };
      step();
    }
    const again = h('button', { class: 'btn primary', onClick: () => roll() }, ic(G.shuffle), ' Again');
    const m = UI.modal({ title: 'Random card', cls: 'small rnd-modal', onClose: () => clearTimeout(timer),
      body: [scopes.length > 1 ? h('label', { class: 'field-inline' }, h('span', { class: 'muted' }, 'From'), pick) : null, pic, title, place],
      footer: [openBtn, h('div', { class: 'spacer' }), again] });
    roll();
    setTimeout(() => again.focus(), 0);
  }

  return { asText, copyText, stats, twins, random };
})();

