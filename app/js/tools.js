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

  const KEYS = [...'1234567890'].map(x => 'Digit' + x).concat([...'QWERTYUIOPASDFGHJKLZXCVBNM'].map(x => 'Key' + x));
  const SIGNS = { Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backquote: '`' };
  const keyFits = code => KEYS.includes(code) || Object.keys(SIGNS).includes(code);
  let caps = null;
  try { navigator.keyboard.getLayoutMap().then(m => { caps = m; }, () => {}); } catch (e) {  }
  function keyName(code) {
    if (code.startsWith('Digit')) return code.slice(-1);
    const x = String((caps && caps.get(code)) || SIGNS[code] || code.slice(-1)), up = x.toUpperCase();
    return up.length === x.length ? up : x;
  }
  function tierKeys() {
    const own = Store.get().settings.rateKeys;
    return Array.isArray(own) && own.length === KEYS.length && own.every(keyFits) && new Set(own).size === own.length ? own : KEYS;
  }

  function codeOf(e) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return '';
    const pad = /^\d$/.test(e.key) && /^Numpad(\d)$/.exec(e.code || '');
    return pad ? 'Digit' + pad[1] : e.code || '';
  }

  function rate(found) {
    const boardId = Store.board().id, B = () => Store.board(boardId), only = found && new Set(found);
    const unsorted = () => B().pool.filter(id => B().items[id] && (!only || only.has(id)));
    let queue = unsorted(), at = 0, sig = '';
    if (!queue.length) { UI.toast(only && B().pool.some(id => B().items[id]) ? 'Nothing found' : 'There are no unsorted cards'); return; }
    const start = Store.level(), steps = [];
    const hidden = () => Object.assign({}, Store.get().settings.rateHide);
    let labels = [], asking = -1;
    const fill = h('div'), count = h('span', { class: 'muted small rate-count' }), stage = h('div', { class: 'rate-stage' });
    const back = h('button', { class: 'btn nav-btn', title: 'Previous card (←)', onClick: () => go(-1) }, ic(G.back), h('span', { class: 'lbl' }, ' Prev'));
    const open = h('button', { class: 'btn ghost', onClick: () => { const id = queue[at]; m.close(); App.openItem(id); } }, 'Open card');
    const skip = h('button', { class: 'btn', title: 'Next card (→)', onClick: () => go(1) }, h('span', null, 'Skip'), ' ', ic(G.fwd));
    const setup = h('button', { class: 'icon-btn sm', title: 'Set up', onClick: e => options(e.currentTarget) }, ic(G.settings));

    function options(anchor) {
      const box = (k, label) => UI.check(label, !hidden()[k], on => Store.setSetting('rateHide', Object.assign(hidden(), { [k]: !on })));
      const own = tierKeys() !== KEYS;
      UI.menu(anchor, [
        { header: 'What cards show' },
        { el: h('div', { class: 'show-list' }, box('image', 'Cover'), box('tags', 'Tags'), box('date', 'Date')) },
        own ? 'sep' : null,
        own ? { icon: G.keyboard, label: 'Restore the standard keys', onClick: () => Store.setSetting('rateKeys', null) } : null,
      ], { align: 'right' });
    }

    function ask(i) {
      asking = i;
      paintKeys();
      if (i >= 0) labels[i].focus({ preventScroll: true });
    }
    function answer(e, i) {
      if (asking !== i || e.key === 'Tab') return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') { ask(-1); return; }
      const code = codeOf(e);
      if (!keyFits(code)) return;
      const next = tierKeys().slice(), j = next.indexOf(code);
      if (j >= 0) next[j] = next[i];
      next[i] = code;
      asking = -1;
      Store.setSetting('rateKeys', next.join() === KEYS.join() ? null : next);
      paintKeys();
    }
    function paintKeys() {
      const keys = tierKeys();
      labels.forEach((x, i) => { x.textContent = i === asking ? '…' : keyName(keys[i]); x.classList.toggle('on', i === asking); });
      count.replaceChildren(asking < 0 ? U.raw(Math.min(at + 1, queue.length) + ' / ' + queue.length) : h('span', null, 'Press a key, Esc to keep the old one'));
    }

    function go(d) { asking = -1; at = U.clamp(at + d, 0, queue.length); draw(d); }
    function put(zone) {
      const id = queue[at], loc = Store.locate(B(), id);
      if (loc && loc.zone !== zone) { Store.moveItem(id, zone, null); steps.push(id); }
      go(1);
    }

    function undo() {
      if (!steps.length || Store.level() <= start || !Store.undo()) return;
      at = Math.max(0, queue.indexOf(steps.pop()));
      draw(-1);
    }
    function finish(b) {
      const rest = unsorted().length;
      stage.replaceChildren(h('div', { class: 'empty-state' }, h('div', { class: 'empty-ic' }, ic(G.check)),
        h('div', { class: 'empty-title' }, rest ? I18n.tr('Still unsorted') + ': ' + rest : 'All cards are sorted'),
        h('div', { class: 'king-row' },
          rest ? h('button', { class: 'btn', onClick: () => { queue = unsorted(); at = 0; draw(1); } }, 'Back to the skipped ones') : null,
          Store.isBlind(b) ? h('button', { class: 'btn' + (rest ? '' : ' primary'), onClick: () => { m.close(); App.toggleBlind(); } }, 'Show the tiers') : null,
          rest || Store.isBlind(b) ? null : h('button', { class: 'btn primary', onClick: () => m.close() }, 'Done'))));
    }

    function draw(d = 0) {
      const b = B(), live = id => !!b.items[id];
      at = queue.slice(0, at).filter(live).length;
      queue = queue.filter(live);
      const id = queue[at], it = b.items[id], end = !it;
      const hide = hidden(), next = JSON.stringify([id, at, queue.length, it && [it.title, it.image, it.imageUrl, it.date, it.tags, it.links[0]], b.tiers.map(x => [x.label, x.color, x.textColor]), b.pool.includes(id), hide]);
      if (next === sig && !end) return;
      sig = next;
      asking = -1;
      fill.style.width = at / queue.length * 100 + '%';
      labels = [];
      paintKeys();
      back.disabled = !at;
      [open, skip].forEach(x => x.classList.toggle('hidden', end));
      if (end) { finish(b); return; }
      const tags = hide.tags || App.hidden(b, 'tags') ? [] : it.tags.map(x => Store.tag(x)).filter(Boolean), date = hide.date || App.hidden(b, 'date') ? '' : Store.dateText(it);
      const url = !App.hidden(b, 'links') && it.links[0] ? U.safeUrl(it.links[0].url) : '';
      const keys = App.tierPickButtons(b, id, put, steps.includes(id));
      if (b.pool.includes(id)) keys.pop();

      const rows = Math.ceil(b.tiers.length / 9), short = b.tierNames === false || b.tiers.every(x => x.label.length < 4);
      stage.style.setProperty('--more', (rows - 1) * 74 + 'px');
      labels = b.tiers.slice(0, KEYS.length).map((x, i) => h('button', { type: 'button', class: 'rate-kbd', tabindex: '-1', title: 'Change the key',
        onClick: () => ask(i), onKeydown: e => answer(e, i), onBlur: () => { if (asking === i) ask(-1); } }));
      const img = hide.image ? null : Img.forItem(it), focused = [...stage.querySelectorAll('.tp')].findIndex(x => x.matches(':focus-visible'));
      stage.replaceChildren(

        h('div', { class: 'rnd-pic rate-pic' + (img ? '' : ' no-pic'), dataset: { shape: img ? b.cardShape || 'square' : 'wide' } }, img || h('span', { class: 'rnd-ph rnd-title', style: { '--hue': U.hashHue(it.title || it.id) }, own: nameOf(it) })),
        img ? h('div', { class: 'rnd-title', own: nameOf(it) }) : '',
        h('div', { class: 'rate-meta' }, date ? h('span', { class: 'muted small', textContent: date }) : null,
          tags.map(x => h('span', { class: 'tag', style: { '--c': x.color } }, U.tagText(x.name))),
          url ? h('a', { class: 'link-btn', href: url, target: '_blank', rel: 'noopener noreferrer' }, ic(G.link), ' ', h('span', null, 'Open the link')) : null),
        h('div', { class: 'rate-keys', style: rows > 1 && short ? { maxWidth: Math.ceil(b.tiers.length / rows) * (b.tierNames === false ? 52 : 62) + 'px' } : null }, keys.map((x, i) => h('div', { class: 'rate-key' }, x, labels[i]))));
      paintKeys();
      if (focused >= 0) (keys[focused] || keys[0]).focus({ preventScroll: true });
      if (d && U.motion() !== 'off') stage.animate([{ opacity: 0, transform: `translateX(${d * 26}px)` }, { opacity: 1, transform: 'none' }], { duration: 170, easing: 'ease-out' });
      if (!hide.image) queue.slice(at + 1, at + 3).forEach(x => Img.forItem(b.items[x]));
    }
    const off = Store.on(() => { if (Store.get().boards.some(x => x.id === boardId)) { draw(); paintKeys(); } else m.close(); });
    const m = UI.modal({ title: 'One card at a time', cls: 'rate-modal', onClose: () => off(),
      body: [h('div', { class: 'rate-top' }, h('div', { class: 'bar' }, fill), count, setup), stage],
      footer: [back, open, skip] });
    m.onKey = e => {
      if (UI.isMenuOpen()) return false;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyZ') { undo(); return true; }
      const code = codeOf(e), tier = B().tiers[tierKeys().indexOf(code)];
      if (tier && queue[at]) { put(tier.id); return true; }

      if (code === 'Digit0' || e.key === (U.isRtl() ? 'ArrowLeft' : 'ArrowRight')) { go(1); return true; }
      if (/^Arrow(Left|Right)$/.test(e.key) || e.key === 'Backspace') { go(-1); return true; }
      return false;
    };
    draw();
  }

  return { asText, copyText, stats, twins, random, rate };
})();

