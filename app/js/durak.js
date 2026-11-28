'use strict';
/* Подкидной дурак против бота. Колода из 24-52 карточек доски (по 4 на достоинство):
   верхние тиры дают старшие карты, масть в каждой четвёрке подбирается по главному цвету обложки. */
const Durak = (() => {
  const { h, ic, G } = U;
  const RANKS = ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2']; // 0 - туз
  // порядок мастей совпадает с цветами в colorScores: красный, чёрный, синий, зелёный
  // Масти рисуем векторно: символы ♥♠ на iPhone превращаются в эмодзи
  const SUITS = [
    { tone: 'red', name: 'Черви', color: 'красные', d: ['M12 21C10.6 19.7 2.5 13.9 2.5 8.4 2.5 5.4 4.8 3 7.6 3c1.8 0 3.4.9 4.4 2.4C13 3.9 14.6 3 16.4 3c2.8 0 5.1 2.4 5.1 5.4 0 5.5-8.1 11.3-9.5 12.6z'] },
    { tone: 'black', name: 'Пики', color: 'чёрные', d: ['M12 2C9.5 5.5 3.5 9 3.5 13.3c0 2.6 2 4.5 4.5 4.5 1.6 0 3-.8 4-2 1 1.2 2.4 2 4 2 2.5 0 4.5-1.9 4.5-4.5C20.5 9 14.5 5.5 12 2z', 'M11 15h2c0 2.8.9 4.8 2.6 6.5H8.4C10.1 19.8 11 17.8 11 15z'] },
    { tone: 'blue', name: 'Трефы', color: 'синие', d: ['M12 2.3a4 4 0 1 1 0 8 4 4 0 1 1 0-8z', 'M7.2 8.7a4 4 0 1 1 0 8 4 4 0 1 1 0-8z', 'M16.8 8.7a4 4 0 1 1 0 8 4 4 0 1 1 0-8z', 'M9.5 9h5v5h-5z', 'M11 13h2c0 3.4.9 6 2.8 8.5H8.2C10.1 19 11 16.4 11 13z'] },
    { tone: 'green', name: 'Бубны', color: 'зелёные', d: ['M12 2.2 19.6 12 12 21.8 4.4 12z'] },
  ];
  const SVG = 'http://www.w3.org/2000/svg';
  function suitIcon(i, cls) {
    const s = document.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('class', 'dk-suit-ic suit-' + SUITS[i].tone + (cls ? ' ' + cls : ''));
    s.setAttribute('aria-hidden', 'true');
    SUITS[i].d.forEach(d => { const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', d); p.setAttribute('fill', 'currentColor'); s.appendChild(p); });
    return s;
  }
  // Уровни бота
  const LEVELS = [
    ['easy', 'Безобидный', 'Ходит как попало и часто берёт'],
    ['amateur', 'Любитель', 'Играет просто и иногда ошибается'],
    ['pro', 'Опытный', 'Бережёт козыри и подкидывает с умом'],
    ['master', 'Мастер', 'Помнит вышедшие карты, а в конце игры знает ваши'],
  ];
  let level = 'amateur';
  const MIN_CARDS = 24, MAX_CARDS = 52, PER_TIER = 4, HAND = 6;
  // Сколько достоинств в колоде: 6 (24 карты, от девятки) … 13 (52 карты, от двойки)
  const rankCount = placed => Math.min(RANKS.length, Math.floor(Math.min(placed, MAX_CARDS) / PER_TIER));
  let pickStrongest = false; // запоминается, пока приложение открыто
  let wantSize = MAX_CARDS;   // сколько карт в колоде выбрал игрок (ползунок)

  const pickRandom = a => a[Math.floor(Math.random() * a.length)];
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const wait = ms => new Promise(r => setTimeout(r, ms));

  /* ================= колода ================= */
  function check(b) {
    const counts = b.tiers.map(t => t.items.filter(id => b.items[id]).length);
    const placed = counts.reduce((a, n) => a + n, 0);
    const short = b.tiers.filter((t, i) => counts[i] < PER_TIER).map(t => t.label);
    return { ok: placed >= MIN_CARDS && !short.length && b.tiers.length > 0, placed, short, size: rankCount(placed) * PER_TIER };
  }

  // Сколько из R достоинств получает каждый тир: минимум одно, остальные - по размеру тира
  function allocate(sizes, R = RANKS.length) {
    const n = sizes.length;
    if (n >= R) return sizes.map((_, i) => (i < R ? 1 : 0));
    const out = sizes.map(() => 1);
    const total = sizes.reduce((a, s) => a + s, 0) || 1;
    for (let left = R - n; left > 0; left--) {
      let best = 0, bestD = -Infinity;
      sizes.forEach((s, i) => {
        // кому по размеру положено больше; тиры, которым не хватит своих карточек, - в последнюю очередь
        const d = s / total * R - out[i] - (s < (out[i] + 1) * PER_TIER ? 100 : 0);
        if (d > bestD) { bestD = d; best = i; }
      });
      out[best]++;
    }
    return out;
  }

  // Группы по 4 карточки на каждое достоинство, от туза к двойке
  function buildGroups(b, strongest, size = MAX_CARDS) {
    const tiers = b.tiers.map(t => t.items.filter(id => b.items[id]));
    const placed = tiers.reduce((a, x) => a + x.length, 0);
    const ranks = allocate(tiers.map(t => t.length), rankCount(Math.min(size, placed)));
    const used = new Set(), groups = [];
    let r = 0;
    tiers.forEach((ids, ti) => {
      const need = ranks[ti] * PER_TIER;
      if (!need) return;
      const own = ids.filter(id => !used.has(id));
      let pick = strongest ? own.slice(0, need) : shuffle(own.slice()).slice(0, need).sort((x, y) => ids.indexOf(x) - ids.indexOf(y));
      // не хватило: самые сильные из тиров ниже, а если и там пусто - самые слабые из тиров выше
      const free = list => list.filter(id => !used.has(id) && !pick.includes(id));
      if (pick.length < need) pick = pick.concat(free(tiers.slice(ti + 1).flat()).slice(0, need - pick.length));
      if (pick.length < need) pick = pick.concat(free(tiers.slice(0, ti).flat()).reverse().slice(0, need - pick.length));
      pick.forEach(id => used.add(id));
      for (let k = 0; k < ranks[ti]; k++) groups.push({ rank: r++, tier: b.tiers[ti].label, ids: pick.slice(k * PER_TIER, (k + 1) * PER_TIER) });
    });
    return groups;
  }

  function loadImg(src) {
    return new Promise((res, rej) => {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.referrerPolicy = 'no-referrer';
      const timer = setTimeout(() => rej(new Error('timeout')), 1500); // медленный сайт не задерживает раздачу
      im.onload = () => { clearTimeout(timer); res(im); };
      im.onerror = e => { clearTimeout(timer); rej(e); };
      im.src = src;
    });
  }

  // Насколько обложка красная, чёрная, синяя и зелёная (в порядке SUITS)
  function addPixel(s, hue, sat, val, w) {
    if (val < 0.22 || (sat < 0.18 && val < 0.45)) { s[1] += w; return; } // чёрный и тёмно-серый
    if (sat < 0.2) return;                                                // белый и серый ни к чему не тянут
    const k = sat * w;
    if (hue >= 340 || hue < 20) s[0] += k;
    else if (hue < 45) s[0] += k * 0.7;                 // оранжевый
    else if (hue < 70) { s[0] += k * 0.3; s[3] += k * 0.3; } // жёлтый
    else if (hue < 170) s[3] += k;                      // зелёный
    else if (hue < 200) { s[3] += k * 0.5; s[2] += k * 0.5; } // бирюзовый
    else if (hue < 260) s[2] += k;                      // синий
    else if (hue < 300) { s[2] += k * 0.6; s[0] += k * 0.3; } // фиолетовый
    else s[0] += k * 0.7;                               // розовый
  }
  function hsv(r, g, b) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let hue = 0;
    if (d) hue = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(hue * 60 + 360) % 360, mx ? d / mx : 0, mx / 255];
  }
  async function colorScores(it) {
    const s = [0, 0, 0, 0];
    let data = null;
    try {
      const src = (it.image && await Img.url(it.image)) || it.imageUrl;
      if (src) {
        const im = await loadImg(src);
        const c = document.createElement('canvas'); c.width = c.height = 24;
        const g = c.getContext('2d');
        g.drawImage(im, 0, 0, 24, 24);
        data = g.getImageData(0, 0, 24, 24).data; // у чужих картинок без CORS бросит исключение
      }
    } catch (e) { data = null; }
    if (data) for (let i = 0; i < data.length; i += 4) { const [hh, ss, vv] = hsv(data[i], data[i + 1], data[i + 2]); addPixel(s, hh, ss, vv, data[i + 3] / 255); }
    else addPixel(s, U.hashHue(it.title || it.id), 0.7, 0.62, 1); // без обложки - цвет плашки карточки
    const sum = s.reduce((a, x) => a + x, 0) || 1;
    return s.map(x => x / sum);
  }

  const PERMS = (() => { const out = []; const go = (a, rest) => { if (!rest.length) out.push(a); rest.forEach((x, i) => go(a.concat(x), rest.filter((_, j) => j !== i))); }; go([], [0, 1, 2, 3]); return out; })();

  // Колода: каждой карточке четвёрки - масть, ближе всего к её цвету; спорные достаются как придётся
  async function buildDeck(b, strongest, size) {
    const groups = buildGroups(b, strongest, size);
    const cards = [];
    // цвета всех обложек считаем сразу, параллельно
    const all = await Promise.all(groups.map(gr => Promise.all(gr.ids.map(id => colorScores(b.items[id])))));
    for (const [gi, gr] of groups.entries()) {
      const scores = all[gi];
      let best = null, bestV = -1;
      for (const p of shuffle(PERMS.slice())) {
        const v = p.reduce((a, suit, i) => a + (scores[i] ? scores[i][suit] : 0), 0);
        if (v > bestV) { bestV = v; best = p; }
      }
      gr.ids.forEach((id, i) => cards.push({ id, rank: gr.rank, suit: best[i], v: 14 - gr.rank, tier: gr.tier }));
    }
    return { cards, groups };
  }

  /* ================= правила ================= */
  const beats = (d, a, trump) => (d.suit === a.suit ? d.v > a.v : d.suit === trump && a.suit !== trump);
  const sortHand = (hand, trump) => hand.sort((x, y) => (x.suit === trump) - (y.suit === trump) || x.suit - y.suit || x.v - y.v);

  function newGame(deckCards) {
    const deck = shuffle(deckCards.map(c => Object.assign({}, c)));
    // all - вся колода; outCards - вышедшие в «бито»; known[p] - карты игрока p, которые видел соперник (забранные со стола, козырь со дна)
    const g = { deck, all: deck.slice(), trump: deck[0].suit, trumpCard: deck[0], hands: [[], []], table: [], out: 0, outCards: [], known: [new Set(), new Set()],
      attacker: 0, taking: false, limit: HAND, result: null, ver: 0 };
    draw(g, 0); draw(g, 1);
    // первым ходит тот, у кого младший козырь
    const low = p => Math.min(99, ...g.hands[p].filter(c => c.suit === g.trump).map(c => c.v));
    g.attacker = low(0) < low(1) ? 0 : low(1) < low(0) ? 1 : (Math.random() < 0.5 ? 0 : 1);
    startBout(g);
    return g;
  }
  function draw(g, p) {
    while (g.hands[p].length < HAND && g.deck.length) {
      const c = g.deck.pop();
      if (c === g.trumpCard) g.known[p].add(c); // козырь со дна видели оба
      g.hands[p].push(c);
    }
    sortHand(g.hands[p], g.trump);
  }
  function startBout(g) { g.table = []; g.taking = false; g.limit = Math.min(HAND, g.hands[1 - g.attacker].length); }
  const defender = g => 1 - g.attacker;
  const unbeaten = g => g.table.filter(p => !p.d).length;
  const allBeaten = g => g.table.length > 0 && !unbeaten(g);

  function canAttack(g, c) {
    if (g.result || g.table.length >= g.limit) return false;
    if (!g.taking && unbeaten(g) >= g.hands[defender(g)].length) return false; // отбиваться уже нечем
    if (!g.table.length) return true;
    return g.table.some(p => p.a.v === c.v || (p.d && p.d.v === c.v));
  }
  function attack(g, c) {
    const hand = g.hands[g.attacker];
    if (!hand.includes(c) || !canAttack(g, c)) return false;
    hand.splice(hand.indexOf(c), 1);
    g.known[g.attacker].delete(c);
    g.table.push({ a: c, d: null });
    g.ver++;
    return true;
  }
  function defend(g, c, pair) {
    const hand = g.hands[defender(g)];
    if (g.taking || !pair || pair.d || !hand.includes(c) || !beats(c, pair.a, g.trump)) return false;
    hand.splice(hand.indexOf(c), 1);
    g.known[defender(g)].delete(c);
    pair.d = c;
    g.ver++;
    return true;
  }
  const setTaking = g => { g.taking = true; g.ver++; };
  function endBout(g, took) {
    g.ver++;
    const d = defender(g);
    const cards = g.table.flatMap(p => (p.d ? [p.a, p.d] : [p.a]));
    if (took) { g.hands[d].push(...cards); cards.forEach(c => g.known[d].add(c)); sortHand(g.hands[d], g.trump); }
    else { g.out += cards.length; g.outCards.push(...cards); }
    draw(g, g.attacker); draw(g, d);
    if (!took) g.attacker = d; // отбился - ходит он; взял - ходит тот же
    if (!g.deck.length) {
      const e0 = !g.hands[0].length, e1 = !g.hands[1].length;
      if (e0 && e1) g.result = 'draw';
      else if (e0) g.result = 'win';
      else if (e1) g.result = 'lose';
    }
    startBout(g);
  }

  /* ================= бот ================= */
  const cheapFirst = g => (x, y) => (x.suit === g.trump) - (y.suit === g.trump) || x.v - y.v;

  /* ---------- Мастер: перебирает ходы и доигрывает партию много раз ---------- */
  function cloneGame(g) {
    return Object.assign({}, g, {
      deck: g.deck.slice(), hands: [g.hands[0].slice(), g.hands[1].slice()], table: g.table.map(x => ({ a: x.a, d: x.d })),
      outCards: g.outCards.slice(), known: [new Set(g.known[0]), new Set(g.known[1])],
    });
  }
  // Разложить неизвестные игроку p карты случайно, но так, как могло быть на самом деле:
  // его рука, «бито», стол и карты, которые соперник забрал на глазах, известны; козырь лежит на дне
  function determinize(g, p) {
    const s = cloneGame(g), opp = 1 - p;
    const keep = s.hands[opp].filter(c => s.known[opp].has(c));
    const trumpInDeck = s.deck.length > 0 && s.deck[0] === s.trumpCard;
    const fixed = new Set([...s.hands[p], ...s.outCards, ...s.table.flatMap(x => (x.d ? [x.a, x.d] : [x.a])), ...keep]);
    if (trumpInDeck) fixed.add(s.trumpCard);
    const unknown = shuffle(s.all.filter(c => !fixed.has(c)));
    const need = s.hands[opp].length - keep.length;
    s.hands[opp] = keep.concat(unknown.slice(0, need));
    s.deck = (trumpInDeck ? [s.trumpCard] : []).concat(unknown.slice(need));
    return s;
  }
  // Все возможные действия игрока p сейчас
  function actions(g, p) {
    const out = [];
    if (g.result) return out;
    if (p === g.attacker && (!g.table.length || !unbeaten(g) || g.taking)) {
      g.hands[p].forEach(c => { if (canAttack(g, c)) out.push({ t: 'a', c }); });
      if (g.table.length) out.push({ t: 'pass' });
    } else if (p !== g.attacker && !g.taking && unbeaten(g)) {
      const i = g.table.findIndex(x => !x.d);
      g.hands[p].forEach(c => { if (beats(c, g.table[i].a, g.trump)) out.push({ t: 'd', c, i }); });
      out.push({ t: 'take' });
    }
    return out;
  }
  function applyAction(g, act) {
    if (act.t === 'a') return attack(g, act.c);
    if (act.t === 'd') return defend(g, act.c, g.table[act.i]);
    if (act.t === 'take') { setTaking(g); return true; }
    endBout(g, g.taking); // pass: «бито» или «забирай»
    return true;
  }
  // Доиграть партию за обоих «опытными» ходами; 1 - победил p, 0.5 - ничья
  function playout(s, p) {
    for (let i = 0; i < 500 && !s.result; i++) if (!(autoStep(s, s.attacker, 'pro') || autoStep(s, 1 - s.attacker, 'pro'))) break;
    if (s.result === 'draw') return 0.5;
    return s.result === (p === 0 ? 'win' : 'lose') ? 1 : 0;
  }
  function masterAction(g, p, runs = 80) {
    const acts = actions(g, p);
    if (acts.length <= 1) return acts[0] || null;
    const score = acts.map(() => 0);
    for (let n = 0; n < runs; n++) {
      const base = determinize(g, p); // один и тот же расклад для всех вариантов - честное сравнение
      acts.forEach((act, k) => { const s = cloneGame(base); applyAction(s, act); score[k] += playout(s, p); });
    }
    let best = 0;
    score.forEach((v, k) => { if (v > score[best]) best = k; });
    return acts[best];
  }

  // Чем ходить или что подкинуть (null - нечего или жалко)
  function botAttackCard(g, p, lvl = 'pro') {
    const cand = g.hands[p].filter(c => canAttack(g, c)).sort(cheapFirst(g));
    if (!cand.length) return null;
    const first = !g.table.length;
    if (lvl === 'easy') return first || Math.random() < 0.4 ? pickRandom(cand) : null;
    if (lvl === 'amateur' && Math.random() < 0.2) return first ? pickRandom(cand) : null; // иногда ошибается
    if (first) {
      if (lvl === 'pro') {
        // заходит с пары младших карт: потом будет что подкинуть
        const pool = cand.filter(c => c.suit !== g.trump).length ? cand.filter(c => c.suit !== g.trump) : cand;
        const pair = pool.find(c => c.v <= pool[0].v + 2 && pool.filter(x => x.v === c.v).length > 1);
        return pair || pool[0];
      }
      return cand[0];
    }
    if (!g.deck.length) return cand[0]; // в конце игры подкидывает всё, что можно
    const c = cand[0];
    const maxV = lvl === 'amateur' ? 11 : 12;
    return c.suit !== g.trump && c.v <= maxV ? c : null; // козыри и старшие карты бережёт
  }

  // Чем бить карту (null - лучше взять)
  function botDefendCard(g, p, att, lvl = 'pro') {
    const opts = g.hands[p].filter(c => beats(c, att, g.trump)).sort(cheapFirst(g));
    if (!opts.length) return null;
    if (lvl === 'easy') return Math.random() < 0.35 ? null : pickRandom(opts);
    if (lvl === 'amateur') return Math.random() < 0.1 ? null : opts[0];
    const c = opts[0];
    if (!g.deck.length) return c; // в конце игры брать невыгодно
    const trumpOnPlain = c.suit === g.trump && att.suit !== g.trump;
    // пока колода большая, старшие козыри на мелочь не тратит
    if (trumpOnPlain && c.v >= 12 && g.deck.length > 10 && att.v < 10) return null;
    return c;
  }

  // Один шаг игрока p (бот или автоигра в тестах). true - что-то сделал
  function autoStep(g, p, lvl = 'pro') {
    if (g.result) return false;
    if (lvl === 'master') { const act = masterAction(g, p); return act ? applyAction(g, act) : false; }
    if (p === g.attacker) {
      if (!g.table.length || unbeaten(g) === 0 || g.taking) {
        const c = botAttackCard(g, p, lvl);
        if (c) return attack(g, c);
        if (g.taking) { endBout(g, true); return true; }
        if (allBeaten(g)) { endBout(g, false); return true; }
      }
      return false;
    }
    if (g.taking || !unbeaten(g)) return false;
    const pair = g.table.find(x => !x.d);
    const c = botDefendCard(g, p, pair.a, lvl);
    if (c) return defend(g, c, pair);
    setTaking(g);
    return true;
  }

  /* ================= интерфейс ================= */
  function mount(container, { onChange } = {}) {
    const boardId = Store.board().id;
    const board = () => Store.board(boardId);
    let deck = null, game = null, target = null, busy = false, alive = true;
    const timers = new Set();
    // Отложенное действие выполняется, только если партия с тех пор не изменилась
    // (игрок успел нажать «Бито», начал новую игру и т. п.)
    const later = (fn, ms) => {
      const g0 = game, v0 = game && game.ver;
      const t = setTimeout(() => { timers.delete(t); if (alive && game === g0 && g0 && g0.ver === v0) fn(); }, ms);
      timers.add(t);
    };

    const root = h('div', { class: 'dk' });
    container.innerHTML = '';
    container.appendChild(root);

    function item(id) { const b = board(); return (b && b.items[id]) || { id, title: '?' }; }

    function cardEl(c, { cls = '', onClick, small } = {}) {
      const it = item(c.id);
      const hasImg = !!(it.image || it.imageUrl);
      const img = hasImg ? h('img', { alt: '', draggable: 'false' }) : null;
      if (img) Img.attach(img, it.image, it.imageUrl);
      const corner = pos => h('span', { class: 'dk-corner ' + pos }, h('b', null, RANKS[c.rank]), suitIcon(c.suit));
      return h(onClick ? 'button' : 'div', { class: `dk-card suit-${SUITS[c.suit].tone}${small ? ' small' : ''} ${cls}`, title: it.title || '', onClick },
        h('div', { class: 'dk-art' + (img ? '' : ' empty'), style: img ? null : { '--hue': U.hashHue(it.title || it.id) } }, img || h('span', null, it.title || '')),
        corner('tl'), corner('br'),
        h('div', { class: 'dk-name' }, it.title || ''));
    }
    // Рубашка: обложка доски, а если её нет - знак приложения
    function back(cls, count) {
      const b = board();
      const el = h('div', { class: 'dk-card dk-back ' + (cls || '') });
      if (b && b.cover) { const img = h('img', { alt: '', draggable: 'false' }); Img.attach(img, b.cover); el.classList.add('has-cover'); el.appendChild(img); }
      else { const logo = document.querySelector('.brand .logo-mark'); if (logo) el.appendChild(logo.cloneNode(true)); }
      if (count != null) el.appendChild(h('span', { class: 'dk-count' }, String(count)));
      return el;
    }

    /* ---------- подготовка ---------- */
    function renderSetup() {
      const b = board();
      const st = check(b);
      root.innerHTML = '';
      if (!st.ok) {
        root.appendChild(h('div', { class: 'empty-state' },
          h('div', { class: 'empty-ic' }, ic(G.bolt)),
          h('div', { class: 'empty-title' }, 'Для дурака нужно больше карточек'),
          h('div', { class: 'muted' }, 'Нужно минимум 24 карточки в тирах и минимум 4 карточки в каждом тире.'),
          h('div', { class: 'muted' }, h('span', null, 'Сейчас в тирах'), ': ' + st.placed + ' / ' + MIN_CARDS),
          st.short.length ? h('div', { class: 'muted' }, h('span', null, 'Мало карточек в тирах'), ': ' + st.short.join(', ')) : null));
        if (onChange) onChange();
        return;
      }
      const size = Math.max(MIN_CARDS, Math.min(wantSize, st.size));
      const groups = buildGroups(b, pickStrongest, size);
      const byTier = [];
      groups.forEach(gr => { const last = byTier[byTier.length - 1]; if (last && last.tier === gr.tier) last.ranks.push(RANKS[gr.rank]); else byTier.push({ tier: gr.tier, ranks: [RANKS[gr.rank]] }); });
      // ползунок: от 24 до стольких, сколько позволяет доска (не больше 52), шаг 4
      const sizeOut = h('b', null, String(size));
      const slider = h('input', { type: 'range', class: 'dk-range', min: String(MIN_CARDS), max: String(st.size), step: String(PER_TIER), value: String(size),
        disabled: st.size <= MIN_CARDS,
        onInput: e => { sizeOut.textContent = e.target.value; },
        onChange: e => { wantSize = +e.target.value; renderSetup(); } });
      const levelSeg = h('div', { class: 'segment small' }, LEVELS.map(([v, label]) =>
        h('button', { class: v === level ? 'on' : '', onClick: () => { level = v; renderSetup(); } }, label)));
      const pickSeg = h('div', { class: 'segment small' }, [[false, 'Случайные'], [true, 'Самые сильные']].map(([v, label]) =>
        h('button', { class: v === pickStrongest ? 'on' : '', onClick: () => { pickStrongest = v; renderSetup(); } }, label)));
      root.appendChild(h('div', { class: 'dk-setup card-box' },
        h('div', { class: 'side-title' }, 'Дурак'),
        h('p', { class: 'muted' }, 'Подкидной дурак против бота. Колода собирается из карточек этой доски: верхние тиры становятся старшими картами, а масть подбирается по цвету обложки.'),
        h('div', { class: 'dk-size' }, h('span', { class: 'muted' }, 'Карт в колоде'), sizeOut, slider, h('span', { class: 'muted small' }, MIN_CARDS + '-' + st.size)),
        h('div', { class: 'dk-suits' }, SUITS.map((s, i) => h('span', { class: 'dk-suit' }, suitIcon(i), h('span', null, s.name), h('span', { class: 'muted' }, ' · '), h('span', { class: 'muted' }, s.color)))),
        h('div', { class: 'field-inline dk-level' }, h('span', { class: 'muted' }, 'Бот'), levelSeg),
        h('div', { class: 'muted small' }, LEVELS.find(l => l[0] === level)[2]),
        h('div', { class: 'field-inline' }, h('span', { class: 'muted' }, 'Карточки из тира'), pickSeg),
        h('div', { class: 'dk-map' }, byTier.map(x => h('span', { class: 'chip' }, h('b', null, x.tier), ' → ' + x.ranks.join(' ')))),
        h('button', { class: 'btn primary big', onClick: () => deal(true, size) }, 'Раздать карты')));
      if (onChange) onChange();
    }

    async function deal(rebuild, size) {
      if (busy) return;
      if (!check(board()).ok) { game = null; render(); return; } // меньше 24 карточек - игра не запускается
      busy = true;
      try {
        if (rebuild || !deck) { root.innerHTML = ''; root.appendChild(h('div', { class: 'empty-state' }, h('div', { class: 'muted' }, 'Собираю колоду…'))); deck = await buildDeck(board(), pickStrongest, size || wantSize); }
        if (!alive) return;
        game = newGame(deck.cards);
        target = null;
      } finally { busy = false; }
      render();
      const top = container.parentElement && container.parentElement.querySelector('.battle-top');
      (top || root).scrollIntoView({ block: 'start' });
      botTurn();
    }

    /* ---------- ходы ---------- */
    const me = 0, bot = 1;
    const myTurnToAttack = () => game && !game.result && game.attacker === me && (!game.table.length || !unbeaten(game) || game.taking);
    const myTurnToDefend = () => game && !game.result && game.attacker === bot && !game.taking && unbeaten(game) > 0;

    function botTurn() {
      if (!game || game.result) return;
      const botActs = (game.attacker === bot && (!game.table.length || !unbeaten(game) || game.taking)) || (game.attacker === me && unbeaten(game) > 0 && !game.taking);
      if (!botActs) { autoFinish(); return; }
      later(() => {
        if (autoStep(game, bot, level)) {
          render();
          botTurn();
        } else { render(); autoFinish(); }
      }, 650);
    }

    // мне подкинуть нечего: заканчиваем ход сами, чтобы не нажимать лишний раз
    function autoFinish() {
      if (!game || game.result || game.attacker !== me) return;
      if (!game.table.length) return;
      const can = game.hands[me].some(c => canAttack(game, c));
      if (can) return;
      if (game.taking) later(() => { endBout(game, true); render(); botTurn(); }, 700);
      else if (allBeaten(game)) later(() => { endBout(game, false); render(); botTurn(); }, 700);
    }

    // Подсказки словами - только на самом лёгком уровне; на остальных всё видно по подсветке карт и кнопкам
    const hints = () => level === 'easy';
    function refuse(el, text) {
      if (hints() || document.documentElement.dataset.motion !== 'full') { UI.toast(text); return; }
      if (!el) return;
      el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); // карта коротко дрогнет
    }

    function play(c, el) {
      if (!game || game.result) return;
      if (myTurnToAttack()) {
        if (!attack(game, c)) { refuse(el, game.table.length ? 'Подкинуть можно только карту того же достоинства, что на столе' : 'Сейчас так нельзя'); return; }
        render(); botTurn(); return;
      }
      if (myTurnToDefend()) {
        const pair = (target && !target.d && game.table.includes(target)) ? target : game.table.find(p => !p.d);
        if (!defend(game, c, pair)) { refuse(el, 'Этой картой не побить'); return; }
        target = null;
        render(); botTurn(); return;
      }
    }
    function done() { // «Бито» или «Готово» (бот берёт)
      if (!game || game.attacker !== me || !game.table.length) return;
      if (game.taking) endBout(game, true);
      else if (allBeaten(game)) endBout(game, false);
      else return;
      render(); botTurn();
    }
    function take() {
      if (!myTurnToDefend()) return;
      setTaking(game);
      render(); botTurn();
    }

    /* ---------- отрисовка ---------- */
    function render() {
      if (!alive) return;
      if (!game) { renderSetup(); return; }
      const g = game;
      root.innerHTML = '';
      let status, actions = [];
      if (g.result) status = g.result === 'win' ? 'Вы выиграли!' : g.result === 'lose' ? 'Вы остались в дураках' : 'Ничья';
      else if (myTurnToAttack()) {
        status = !g.table.length ? 'Ваш ход: выберите карту' : g.taking ? 'Бот берёт. Можно подкинуть ещё' : 'Бот отбился. Подкиньте карту или нажмите «Бито»';
        if (g.table.length) actions.push(h('button', { class: 'btn primary', onClick: done }, g.taking ? 'Забирай' : 'Бито'));
      } else if (myTurnToDefend()) {
        status = 'Отбивайтесь или нажмите «Беру»';
        actions.push(h('button', { class: 'btn', onClick: take }, 'Беру'));
      } else status = 'Бот думает…';
      if (!g.result && !hints()) status = null; // итог партии показываем всегда, пояснения - только новичкам

      const playable = c => (myTurnToAttack() ? canAttack(g, c) : myTurnToDefend() ? g.table.some(p => !p.d && beats(c, p.a, g.trump)) : false);

      const botHand = h('div', { class: 'dk-bot' },
        h('div', { class: 'dk-backs' }, g.hands[bot].slice(0, 12).map(() => back('mini'))),
        h('span', { class: 'muted small' }, h('span', null, 'Бот'), ' · ', h('span', null, LEVELS.find(l => l[0] === level)[1]), ': ' + g.hands[bot].length));

      // колода: козырь лежит поперёк под стопкой, на стопке - сколько карт осталось
      const deckBox = h('div', { class: 'dk-deck' },
        g.deck.length ? h('div', { class: 'dk-stack' }, cardEl(g.trumpCard, { cls: 'dk-trump', small: true }),
          g.deck.length > 1 ? back('small dk-top', g.deck.length) : null)
          : h('div', { class: 'dk-trump-only' }, suitIcon(g.trump)));

      const table = h('div', { class: 'dk-table' + (g.table.length ? '' : ' empty') },
        g.table.map(p => h('div', { class: 'dk-pair' + (p === target ? ' target' : '') },
          cardEl(p.a, { onClick: myTurnToDefend() && !p.d ? () => { target = p; render(); } : null }),
          p.d ? cardEl(p.d, { cls: 'dk-cover' }) : null)));
      const info = h('span', { class: 'dk-info muted small' },
        h('span', null, 'Козырь'), ' ', suitIcon(g.trump, 'inline'),
        g.out ? [' · ', h('span', null, 'Сброс'), ': ' + g.out] : null);

      const hand = h('div', { class: 'dk-hand' }, g.hands[me].map(c => cardEl(c, { cls: playable(c) ? 'ok' : 'dim', onClick: e => play(c, e.currentTarget) })));

      root.append(
        botHand,
        h('div', { class: 'dk-mid' }, deckBox, table),
        h('div', { class: 'dk-bar' }, status ? h('span', { class: 'dk-status' + (g.result ? ' end' : '') }, status) : null, info, h('div', { class: 'spacer' }), actions,
          g.result ? [h('button', { class: 'btn primary', onClick: () => deal(false) }, 'Сыграть ещё'), h('button', { class: 'btn', onClick: () => { game = null; render(); } }, 'Сменить колоду')]
            : h('button', { class: 'btn ghost', onClick: () => { game = null; render(); } }, 'Новая игра')),
        hand);
      if (onChange) onChange();
    }

    function onKey(e) {
      if (U.isTyping(e.target) || !game) return false;
      if (e.target && e.target.closest && e.target.closest('button, a, select, .dk-hand')) return false;
      if (e.key === 'Enter' || e.key === ' ') {
        if (myTurnToDefend()) { take(); return true; }
        if (myTurnToAttack() && game.table.length) { done(); return true; }
      }
      return false;
    }

    render();
    return {
      onKey,
      stats: () => ({ game: true, deck: game ? game.deck.length : 0, playing: !!game }),
      newGame: () => { game = null; render(); },
      destroy: () => { alive = false; timers.forEach(clearTimeout); container.innerHTML = ''; },
    };
  }

  return { mount, check, allocate, buildGroups, buildDeck, colorScores, newGame, attack, defend, endBout, autoStep, beats, canAttack, LEVELS };
})();
