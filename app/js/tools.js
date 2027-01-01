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

  function showPic(it) {
    const img = Img.forItem(it, { class: 'big-pic' });
    if (!img) return;
    const m = UI.modal({ title: h('span', { own: nameOf(it) }), cls: 'pic-modal', body: [img], onClose: () => removeEventListener('resize', fit) });

    function fit() {
      const w = img.naturalWidth, hgt = img.naturalHeight, pad = (el, ...k) => k.reduce((n, x) => n + (parseFloat(getComputedStyle(el)['padding' + x]) || 0), 0);
      if (!w || !hgt) return;
      const wide = innerWidth - pad(m.overlay, 'Left', 'Right') - pad(m.body, 'Left', 'Right') - 4;
      const high = innerHeight - m.box.querySelector('.modal-head').offsetHeight - [m.overlay, m.box, m.body].reduce((n, x) => n + pad(x, 'Top', 'Bottom'), 0) - 4;
      img.style.width = Math.round(w * Math.min(wide / w, Math.min(high, 720) / hgt)) + 'px';
    }
    addEventListener('resize', fit);
    img.addEventListener('load', fit);
    fit();
    m.body.addEventListener('click', () => m.close());
    m.onKey = e => { if (e.repeat || (e.key !== ' ' && e.key !== 'Enter') || U.isActivation(e)) return false; m.close(); return true; };
  }

  const ACTS = { listen: ['Listen', G.play], watch: ['Watch', G.play], photo: ['Photo', G.pic] };

  function rate(found, again) {
    const boardId = Store.board().id, B = () => Store.board(boardId), only = found && new Set(found), conf = () => Store.get().settings;
    const unsorted = () => (again ? [] : B().pool.filter(id => B().items[id] && (!only || only.has(id))));
    const placeOf = id => (Store.locate(B(), id) || {}).zone, was = new Map((again || []).map(id => [id, placeOf(id)]));
    const order = ids => (again || conf().rateMix === true ? U.shuffle(ids.slice()) : ids);
    let base = again ? again.filter(id => B().items[id]) : unsorted();
    let queue = order(base), at = 0, sig = '';
    if (!queue.length) { UI.toast(only && B().pool.some(id => B().items[id]) ? 'Nothing found' : 'There are no unsorted cards'); return; }
    const start = Store.level(), steps = [], rated = new Set();
    const hidden = () => Object.assign({}, conf().rateHide);
    const blur = () => ([1, 2].includes(conf().rateBlur) ? conf().rateBlur : 0);

    const masked = () => !!again && !Store.isBlind(B()), paintBlur = () => { m.overlay.dataset.blur = String(masked() ? 2 : blur()); };
    let playing = null, opening = null;
    let labels = [], asking = -1;
    const fill = h('div'), count = h('span', { class: 'muted small rate-count' }), stage = h('div', { class: 'rate-stage' });
    const back = h('button', { class: 'btn nav-btn', title: 'Previous card (←)', onClick: e => step(e, -1) }, ic(G.back), h('span', { class: 'lbl' }, ' Prev'));
    const open = h('button', { class: 'btn ghost', onClick: () => { const id = queue[at]; m.close(); App.openItem(id); } }, 'Open card');
    const skip = h('button', { class: 'btn', title: 'Next card (→)', onClick: e => step(e, 1) }, h('span', null, 'Skip'), ' ', ic(G.fwd));
    const setup = h('button', { class: 'icon-btn sm', title: 'Set up', onClick: e => options(e.currentTarget) }, ic(G.settings));

    function options(anchor) {
      const box = (k, label) => UI.check(label, !hidden()[k], on => Store.setSetting('rateHide', Object.assign(hidden(), { [k]: !on })));

      const own = tierKeys() !== KEYS, blurless = masked() || matchMedia('(max-width: 600px)').matches;
      UI.menu(anchor, [
        { header: 'What cards show' },
        { el: h('div', { class: 'show-list' }, box('image', 'Cover'), box('tags', 'Tags'), box('date', 'Date'), box('color', 'Color')) },
        again ? null : 'sep',
        again ? null : { el: h('div', { class: 'show-list' }, UI.check('Random order', conf().rateMix === true, on => { Store.setSetting('rateMix', on); remix(); })) },
        blurless ? null : 'sep',
        blurless ? null : { el: h('div', { class: 'show-list fields-modes' }, h('div', { class: 'show-row' }, h('span', { class: 'show-label' }, 'Board blur'),
          UI.seg([[0, 'No'], [1, 'Slight'], [2, 'Strong']], blur(), v => Store.setSetting('rateBlur', v)))) },
        own ? 'sep' : null,
        own ? { icon: G.keyboard, label: 'Restore the standard keys', onClick: () => Store.setSetting('rateKeys', null) } : null,
      ], { align: 'right' });
    }

    function remix() {
      const rest = new Set(queue.slice(at + 1));
      queue = queue.slice(0, at + 1).concat(order(base.filter(id => rest.has(id))));
    }

    function linksOf(it) {
      if (!it || App.hidden(B(), 'links')) return [];
      return it.links.map(l => U.safeUrl(l.url)).filter(Boolean).slice(0, 3).map(url => {
        const act = U.linkAction(url);
        return { url, act, info: U.linkInfo(url), app: Seg.winMedia() && !!Seg.spotifyId(url), pic: act === 'photo' && !!(it.image || it.imageUrl) };
      });
    }

    const mainLink = list => list.find(l => l.app) || list.find(l => l.act) || list[0] || null;
    let opened = '', openedAt = 0;
    function follow(l) {
      if (!l) return;
      const id = queue[at];
      if (l.pic) { showPic(B().items[id]); return; }
      if (!l.app) {
        if (opened === l.url && Date.now() - openedAt < 1200) return;
        opened = l.url;
        openedAt = Date.now();
        Sync.openExternal(l.url);
        return;
      }

      if (playing === id) { Seg.playPause(); return; }
      if (opening === id) return;
      playing = null;
      opening = id;
      Seg.openTrack(l.url).then(inApp => { if (opening !== id) return; opening = null; if (inApp) playing = id; }, () => { opening = null; });
    }
    function linkButtons(it) {
      const list = linksOf(it), main = mainLink(list);

      const page = (l, tip, ...kids) => h('a', Object.assign({ class: 'link-btn', href: l.url, target: '_blank', rel: 'noopener noreferrer',
        onClick: e => { if (e.detail) e.currentTarget.blur(); if (Sync.Tg.available) { e.preventDefault(); Sync.openExternal(l.url); } } }, tip), kids);
      return list.flatMap(l => {
        const [word, icon] = ACTS[l.act] || ['Open', G.link], unknown = !l.info.host || l.info.service === l.info.host;
        const label = unknown && !l.act && list.length === 1 ? [h('span', null, 'Open the link')] : [h('span', { class: 'act' }, h('span', null, word), ' · '), h('span', null, l.info.service)];
        const tip = { ownTitle: (l === main ? I18n.tr('Space works too') + '\n' : '') + l.url };
        if (!l.app && !l.pic) return [page(l, tip, ic(icon), ' ', label)];
        return [h('button', Object.assign({ type: 'button', class: 'link-btn', onClick: e => { if (e.detail) e.currentTarget.blur(); follow(l); } }, tip), ic(icon), ' ', label),
          page(l, { title: 'Open the link', 'aria-label': 'Open the link' }, ic(G.link))];
      });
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

    function step(e, d) { if (e.detail) e.currentTarget.blur(); go(d); }
    function go(d) { asking = -1; at = U.clamp(at + d, 0, queue.length); draw(d); }
    function put(zone) {
      const id = queue[at], now = placeOf(id);
      rated.add(id);
      const moved = !!now && now !== zone;
      if (moved) Store.moveItem(id, zone, null);
      steps.push([id, moved]);
      go(1);
    }

    function undo() {
      if (!steps.length) return;
      const [id, moved] = steps[steps.length - 1];
      if (moved && (Store.level() <= start || !Store.undo())) return;
      steps.pop();
      if (!steps.some(x => x[0] === id)) rated.delete(id);
      if (!queue.includes(id)) queue.splice(at, 0, id);
      at = queue.indexOf(id);
      draw(-1);
    }

    function summary(b) {
      const moved = [...was].filter(([id, zone]) => b.items[id] && placeOf(id) !== zone), secret = Store.isBlind(b);
      const pill = zone => { const x = b.tiers.find(v => v.id === zone); return x ? UI.tierPill(b, x) : h('span', { class: 'muted small' }, 'Unsorted'); };
      stage.replaceChildren(h('div', { class: 'empty-state' }, h('div', { class: 'empty-ic' }, ic(G.check)),
        h('div', { class: 'empty-title' }, moved.length ? I18n.tr('Changed place') + ': ' + moved.length + ' / ' + was.size : 'Nothing changed place'),
        moved.length && !secret ? h('div', { class: 'rate-moved' }, moved.map(([id, zone]) => h('div', { class: 'rate-moved-row' },
          h('span', { class: 'rate-moved-name', own: nameOf(b.items[id]) }), pill(zone), U.raw(U.arrow()), pill(placeOf(id))))) : null,
        h('div', { class: 'king-row' }, secret ? h('button', { class: 'btn', onClick: () => { m.close(); App.toggleBlind(); } }, 'Show the tiers') : null,
          h('button', { class: 'btn primary', onClick: () => m.close() }, 'Done'))));
    }
    function finish(b) {
      if (again) { summary(b); return; }
      const rest = unsorted().length;
      stage.replaceChildren(h('div', { class: 'empty-state' }, h('div', { class: 'empty-ic' }, ic(G.check)),
        h('div', { class: 'empty-title' }, rest ? I18n.tr('Still unsorted') + ': ' + rest : 'All cards are sorted'),
        h('div', { class: 'king-row' },
          rest ? h('button', { class: 'btn', onClick: () => { base = unsorted(); queue = order(base); at = 0; draw(1); } }, 'Back to the skipped ones') : null,
          Store.isBlind(b) ? h('button', { class: 'btn' + (rest ? '' : ' primary'), onClick: () => { m.close(); App.toggleBlind(); } }, 'Show the tiers') : null,
          rest || Store.isBlind(b) ? null : h('button', { class: 'btn primary', onClick: () => m.close() }, 'Done'))));
    }

    function draw(d = 0) {
      const b = B(), live = id => !!b.items[id];
      at = queue.slice(0, at).filter(live).length;
      queue = queue.filter(live);
      const id = queue[at], it = b.items[id], end = !it;
      const hide = hidden(), next = JSON.stringify([id, at, queue.length, it && [it.title, it.image, it.imageUrl, it.date, it.tags, it.links.slice(0, 3)], b.tiers.map(x => [x.label, x.color, x.textColor]), placeOf(id), rated.has(id), hide]);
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
      const keys = App.tierPickButtons(b, id, put, rated.has(id));
      if (b.pool.includes(id)) keys.pop();
      if (again && !rated.has(id)) keys.forEach(x => x.classList.remove('on'));

      const rows = Math.ceil(b.tiers.length / 9), short = b.tierNames === false || b.tiers.every(x => x.label.length < 4);
      stage.style.setProperty('--more', (rows - 1) * 74 + 'px');
      labels = b.tiers.slice(0, KEYS.length).map((x, i) => h('button', { type: 'button', class: 'rate-kbd', tabindex: '-1', title: 'Change the key',
        onClick: () => ask(i), onKeydown: e => answer(e, i), onBlur: () => { if (asking === i) ask(-1); } }));
      const img = hide.image ? null : Img.forItem(it), focused = [...stage.querySelectorAll('.tp')].findIndex(x => x.matches(':focus-visible'));
      stage.replaceChildren(

        h('div', { class: 'rnd-pic rate-pic' + (img ? '' : ' no-pic'), dataset: { shape: img ? b.cardShape || 'square' : 'wide' }, title: img ? 'Enlarge' : null, onClick: img ? () => showPic(it) : null }, img || h('span', { class: 'rnd-ph rnd-title' + (hide.color ? ' plain' : ''), style: Object.assign({ '--hue': U.hashHue(it.title || it.id) }, U.phVars(it.title)), own: nameOf(it) })),
        img ? h('div', { class: 'rnd-title', own: nameOf(it) }) : '',
        h('div', { class: 'rate-meta' + (linksOf(it).length > 1 ? ' many' : '') }, date ? h('span', { class: 'muted small', textContent: date }) : null,
          tags.map(x => h('span', { class: 'tag', style: { '--c': x.color } }, U.tagText(x.name))),
          linkButtons(it)),
        h('div', { class: 'rate-keys', style: rows > 1 && short ? { maxWidth: Math.ceil(b.tiers.length / rows) * (b.tierNames === false ? 52 : 62) + 'px' } : null }, keys.map((x, i) => h('div', { class: 'rate-key' }, x, labels[i]))));
      paintKeys();
      if (focused >= 0) (keys[focused] || keys[0]).focus({ preventScroll: true });
      if (d && U.motion() !== 'off') stage.animate([{ opacity: 0, transform: `translateX(${d * 26}px)` }, { opacity: 1, transform: 'none' }], { duration: 170, easing: 'ease-out' });
      if (!hide.image) queue.slice(at + 1, at + 3).forEach(x => Img.forItem(b.items[x]));
    }
    const off = Store.on(() => { if (Store.get().boards.some(x => x.id === boardId)) { draw(); paintKeys(); paintBlur(); } else m.close(); });
    const release = App.calmBoard();
    const m = UI.modal({ title: 'One card at a time', cls: 'rate-modal', onClose: () => { off(); release(); },
      body: [h('div', { class: 'rate-top' }, h('div', { class: 'bar' }, fill), count, setup), stage],
      footer: [back, open, skip] });
    m.onKey = e => {
      if (UI.isMenuOpen()) return false;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyZ') { undo(); return true; }
      const code = codeOf(e), tier = B().tiers[tierKeys().indexOf(code)];
      if (tier && queue[at]) { put(tier.id); return true; }
      if (e.code === 'Space' && !U.isActivation(e)) { if (codeOf(e)) follow(mainLink(linksOf(B().items[queue[at]]))); return true; }

      if (code === 'Digit0' || e.key === (U.isRtl() ? 'ArrowLeft' : 'ArrowRight')) { go(1); return true; }
      if (/^Arrow(Left|Right)$/.test(e.key) || e.key === 'Backspace') { go(-1); return true; }
      return false;
    };
    paintBlur();
    draw();
  }

  return { asText, copyText, stats, twins, random, rate };
})();

