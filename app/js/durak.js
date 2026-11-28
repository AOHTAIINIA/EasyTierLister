'use strict';
/* Подкидной дурак против бота или друга. Колода из 24-52 карт (по 4 на достоинство): верхние тиры
   (или первые карточки доски, пока тиры не заполнены) дают старшие карты, масть подбирается по цвету обложки. */
const Durak = (() => {
  const { h, ic, G, shuffle, pickRandom } = U;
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
  // Уровни бота: ключ -> [название, описание]
  const LEVELS = {
    easy: ['Безобидный', 'Ходит как попало и часто берёт'],
    amateur: ['Любитель', 'Играет просто и иногда ошибается'],
    pro: ['Опытный', 'Бережёт козыри и подкидывает с умом'],
    master: ['Мастер', 'Помнит вышедшие карты, а в конце игры знает ваши'],
  };
  let level = 'amateur';
  const MIN_CARDS = 24, MAX_CARDS = 52, PER_TIER = 4, HAND = 6;
  // Сколько достоинств в колоде: 6 (24 карты, от девятки) … 13 (52 карты, от двойки)
  const rankCount = placed => Math.min(RANKS.length, Math.floor(Math.min(placed, MAX_CARDS) / PER_TIER));
  let pickStrongest = false; // запоминается, пока приложение открыто
  let wantSize = MAX_CARDS;   // сколько карт в колоде выбрал игрок (ползунок)

  /* ================= колода ================= */
  // Карточки доски по порядку: тиры сверху вниз (в тире слева направо), потом неразобранные
  const ordered = b => b.tiers.flatMap(t => t.items.filter(id => b.items[id])).concat(b.pool.filter(id => b.items[id]));
  // byTiers: старшинство по тирам (в каждом тире есть 4 карточки и всего их хватает на колоду);
  // иначе достоинства идут просто по порядку карточек. Играть можно с любым числом карточек
  function check(b) {
    const counts = b.tiers.map(t => t.items.filter(id => b.items[id]).length);
    const placed = counts.reduce((a, n) => a + n, 0);
    const all = ordered(b).length;
    const byTiers = b.tiers.length > 0 && placed >= MIN_CARDS && counts.every(n => n >= PER_TIER);
    return { ok: all > 0, byTiers, all, size: Math.max(MIN_CARDS, rankCount(byTiers ? placed : all) * PER_TIER) };
  }

  // n карточек из списка: первые (самые сильные) или случайные, но в прежнем порядке
  function pickN(list, n, strongest) {
    if (strongest) return list.slice(0, n);
    const keep = new Set(shuffle(list.slice()).slice(0, n));
    return list.filter(id => keep.has(id));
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
  // По порядку: первые четыре карточки - тузы, следующие - короли и т. д.
  // Если карточек меньше, чем карт, картинки повторяются, но сильная карточка остаётся старшей картой
  function orderGroups(b, strongest, size) {
    const list = ordered(b);
    if (!list.length) return [];
    const n = Math.max(MIN_CARDS, Math.min(MAX_CARDS, Math.floor(size / PER_TIER) * PER_TIER));
    let pick = list;
    if (list.length > n) pick = pickN(list, n, strongest);
    const where = {};
    b.tiers.forEach(t => t.items.forEach(id => { where[id] = t.label; }));
    const groups = [];
    for (let r = 0; r < n / PER_TIER; r++) {
      const ids = [];
      for (let k = 0; k < PER_TIER; k++) ids.push(pick[Math.floor((r * PER_TIER + k) * pick.length / n)]);
      groups.push({ rank: r, tier: where[ids[0]] || I18n.tr('Не разобрано'), ids });
    }
    return groups;
  }

  function buildGroups(b, strongest, size = MAX_CARDS) {
    if (!check(b).byTiers) return orderGroups(b, strongest, size);
    const tiers = b.tiers.map(t => t.items.filter(id => b.items[id]));
    const placed = tiers.reduce((a, x) => a + x.length, 0);
    const ranks = allocate(tiers.map(t => t.length), rankCount(Math.min(size, placed)));
    const used = new Set(), groups = [];
    let r = 0;
    tiers.forEach((ids, ti) => {
      const need = ranks[ti] * PER_TIER;
      if (!need) return;
      const own = ids.filter(id => !used.has(id));
      let pick = pickN(own, need, strongest);
      // не хватило: самые сильные из тиров ниже, а если и там пусто - самые слабые из тиров выше
      const free = list => list.filter(id => !used.has(id) && !pick.includes(id));
      if (pick.length < need) pick = pick.concat(free(tiers.slice(ti + 1).flat()).slice(0, need - pick.length));
      if (pick.length < need) pick = pick.concat(free(tiers.slice(0, ti).flat()).reverse().slice(0, need - pick.length));
      pick.forEach(id => used.add(id));
      for (let k = 0; k < ranks[ti]; k++) groups.push({ rank: r++, tier: b.tiers[ti].label, ids: pick.slice(k * PER_TIER, (k + 1) * PER_TIER) });
    });
    return groups;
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
  // Цвет обложки считается один раз: при следующей раздаче берётся из памяти
  const colorCache = new Map();
  let pixelCanvas = null;
  async function colorScores(it) {
    const key = it.id + '|' + (it.image || '') + '|' + (it.imageUrl || '');
    if (colorCache.has(key)) return colorCache.get(key);
    const s = [0, 0, 0, 0];
    let data = null;
    try {
      const src = await Img.srcFor(it);
      if (src) {
        const im = await Img.load(src, { cors: true, timeout: 1500 }); // медленный сайт не задерживает раздачу
        if (!pixelCanvas) { pixelCanvas = document.createElement('canvas'); pixelCanvas.width = pixelCanvas.height = 24; }
        const g = pixelCanvas.getContext('2d', { willReadFrequently: true });
        g.clearRect(0, 0, 24, 24);
        g.drawImage(im, 0, 0, 24, 24);
        data = g.getImageData(0, 0, 24, 24).data; // у чужих картинок без CORS бросит исключение
      }
    } catch (e) { data = null; }
    if (data) for (let i = 0; i < data.length; i += 4) { const [hh, ss, vv] = hsv(data[i], data[i + 1], data[i + 2]); addPixel(s, hh, ss, vv, data[i + 3] / 255); }
    else addPixel(s, U.hashHue(it.title || it.id), 0.7, 0.62, 1); // без обложки - цвет плашки карточки
    const sum = s.reduce((a, x) => a + x, 0) || 1;
    const out = s.map(x => x / sum);
    colorCache.set(key, out);
    return out;
  }

  const PERMS = (() => { const out = []; const go = (a, rest) => { if (!rest.length) out.push(a); rest.forEach((x, i) => go(a.concat(x), rest.filter((_, j) => j !== i))); }; go([], [0, 1, 2, 3]); return out; })();

  // Колода: каждой карточке четвёрки - масть, ближе всего к её цвету; спорные достаются как придётся
  async function buildDeck(b, strongest, size) {
    const groups = buildGroups(b, strongest, size);
    const cards = [];
    // цвета всех обложек считаем сразу, параллельно
    const all = await Promise.all(groups.map(gr => Promise.all(gr.ids.map(id => colorScores(b.items[id])))));
    groups.forEach((gr, gi) => {
      const scores = all[gi];
      let best = null, bestV = -1;
      for (const p of shuffle(PERMS.slice())) {
        const v = p.reduce((a, suit, i) => a + (scores[i] ? scores[i][suit] : 0), 0);
        if (v > bestV) { bestV = v; best = p; }
      }
      gr.ids.forEach((id, i) => cards.push({ id, rank: gr.rank, suit: best[i], v: 14 - gr.rank, tier: gr.tier }));
    });
    return { cards, groups };
  }

  /* ================= правила ================= */
  const beats = (d, a, trump) => (d.suit === a.suit ? d.v > a.v : d.suit === trump && a.suit !== trump);
  const sortHand = (hand, trump) => hand.sort((x, y) => (x.suit === trump) - (y.suit === trump) || x.suit - y.suit || x.v - y.v);

  function newGame(deckCards) {
    const deck = shuffle(deckCards.map(c => Object.assign({}, c)));
    // all - вся колода; outCards - вышедшие в «бито»; known[p] - карты игрока p, которые видел соперник (забранные со стола, козырь со дна)
    // ver растёт при каждом изменении: отложенные ходы проверяют, что партия не изменилась
    const g = { deck, all: deck.slice(), trump: deck[0].suit, trumpCard: deck[0], hands: [[], []], table: [], outCards: [], known: [new Set(), new Set()],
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
  const tableCards = g => g.table.flatMap(p => (p.d ? [p.a, p.d] : [p.a]));
  // Чей сейчас ход: атакующий (заходит, подкидывает, «бито»/«забирай»), защитник (бьёт или берёт) или null
  function actor(g) {
    if (g.result) return null;
    if (!g.table.length || !unbeaten(g) || g.taking) return g.attacker;
    return defender(g);
  }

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
  // Можно ли картой c побить пару pair (защитник ещё не берёт, пара не отбита)
  const canDefend = (g, c, pair) => !g.taking && !!pair && !pair.d && beats(c, pair.a, g.trump);
  function defend(g, c, pair) {
    const hand = g.hands[defender(g)];
    if (!canDefend(g, c, pair) || !hand.includes(c)) return false;
    hand.splice(hand.indexOf(c), 1);
    g.known[defender(g)].delete(c);
    pair.d = c;
    g.ver++;
    return true;
  }
  const setTaking = g => { g.taking = true; g.ver++; };
  const canEndBout = g => g.taking || allBeaten(g);
  // Конец хода: защитник забирает стол (если берёт) или карты уходят в «бито»
  function endBout(g) {
    g.ver++;
    const d = defender(g), took = g.taking, cards = tableCards(g);
    if (took) { g.hands[d].push(...cards); cards.forEach(c => g.known[d].add(c)); sortHand(g.hands[d], g.trump); }
    else g.outCards.push(...cards);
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
    const fixed = new Set([...s.hands[p], ...s.outCards, ...tableCards(s), ...keep]);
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
    if (actor(g) !== p) return out;
    if (p === g.attacker) {
      g.hands[p].forEach(c => { if (canAttack(g, c)) out.push({ t: 'a', c }); });
      if (g.table.length) out.push({ t: 'pass' });
    } else {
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
    endBout(g); // pass: «бито» или «забирай»
    return true;
  }
  // Доиграть партию за обоих «опытными» ходами; 1 - победил p, 0.5 - ничья
  function playout(s, p) {
    for (let i = 0; i < 500 && !s.result; i++) if (!(autoStep(s, s.attacker, 'pro') || autoStep(s, 1 - s.attacker, 'pro'))) break;
    if (s.result === 'draw') return 0.5;
    return s.result === (p === 0 ? 'win' : 'lose') ? 1 : 0;
  }
  // До 80 раскладов, но не дольше ~30 мс на ход, чтобы на телефоне интерфейс не замирал
  function masterAction(g, p, runs = 80, budgetMs = 30) {
    const acts = actions(g, p);
    if (acts.length <= 1) return acts[0] || null;
    const score = acts.map(() => 0);
    const until = performance.now() + budgetMs;
    for (let n = 0; n < runs && (n < 8 || performance.now() < until); n++) {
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
        const plain = cand.filter(c => c.suit !== g.trump);
        const pool = plain.length ? plain : cand;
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
    if (actor(g) !== p) return false;
    if (lvl === 'master') { const act = masterAction(g, p); return act ? applyAction(g, act) : false; }
    if (p === g.attacker) {
      const c = botAttackCard(g, p, lvl);
      if (c) return attack(g, c);
      if (canEndBout(g)) { endBout(g); return true; }
      return false;
    }
    const pair = g.table.find(x => !x.d);
    const c = botDefendCard(g, p, pair.a, lvl);
    if (c) return defend(g, c, pair);
    setTaking(g);
    return true;
  }

  /* ================= интерфейс ================= */
  const CODE_RE = /^[A-Z2-9]{6}$/;
  let opponent = 'bot'; // на экране подготовки: 'bot' или 'friend'
  let liveNet = null;   // идёт игра с другом (уход с «Битвы» её закончит - приложение спросит)
  const online = () => !!liveNet;
  // Подтверждение выхода из игры с другом: кнопка «Выйти из игры», уход с «Битвы», смена режима
  const confirmLeave = () => UI.confirm('Выйти из игры? Партия закончится и у соперника.', { ok: 'Выйти из игры', danger: true });
  const normCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  function mount(container) {
    const boardId = Store.board().id;
    const board = () => Store.board(boardId);
    let deck = null, game = null, target = null, busy = false, alive = true;
    // Игра с другом. role 'host' - создал комнату и ведёт партию (он место 0), 'guest' - зашёл по коду.
    // У гостя game - вид партии от хозяина: своя рука, стол, сколько карт у соперника и в колоде
    let net = null;
    const setNet = v => { net = liveNet = v; };
    const timers = new Set();
    // Отложенное действие выполняется, только если партия с тех пор не изменилась
    // (игрок успел нажать «Бито», начал новую игру и т. п.)
    const later = (fn, ms) => {
      const g0 = game, v0 = game && game.ver;
      const t = setTimeout(() => { timers.delete(t); if (alive && game === g0 && g0 && g0.ver === v0) fn(); }, ms);
      timers.add(t);
    };
    const isGuest = () => !!net && net.role === 'guest';

    const root = h('div', { class: 'dk' });
    container.innerHTML = '';
    container.appendChild(root);

    function item(id) {
      if (isGuest()) { const f = net.faces.get(id); return { id, title: f ? f.t : '' }; }
      const b = board();
      return (b && b.items[id]) || { id, title: '?' };
    }
    // Картинка карты: у гостя - присланная уменьшенная копия
    function art(c) {
      if (isGuest()) { const f = net.faces.get(c.id); return f && f.img ? h('img', { src: f.img, alt: '', draggable: 'false' }) : null; }
      return Img.forItem(item(c.id));
    }

    // Элемент карты создаётся один раз за партию и дальше только переставляется:
    // картинки не грузятся заново при каждом ходе
    let cardEls = new Map();
    function cardEl(c) {
      let el = cardEls.get(c);
      if (el) return el;
      const it = item(c.id);
      const img = art(c);
      const corner = pos => h('span', { class: 'dk-corner ' + pos }, h('b', null, RANKS[c.rank]), suitIcon(c.suit));
      el = h('button', { class: 'dk-card', title: it.title || '', onClick: e => onCard(c, e.currentTarget) },
        h('div', { class: 'dk-art' + (img ? '' : ' empty'), style: img ? null : { '--hue': U.hashHue(it.title || it.id) } }, img || h('span', { textContent: it.title || '' })),
        corner('tl'), corner('br'),
        h('div', { class: 'dk-name', textContent: it.title || '' }));
      cardEls.set(c, el);
      return el;
    }
    // карта на своём месте: suit-* задаёт цвет обводки, остальное - роль (в руке, на столе…)
    function placed(c, cls) {
      const el = cardEl(c);
      el.className = `dk-card suit-${SUITS[c.suit].tone} ${cls || ''}`;
      return el;
    }
    // Рубашка: обложка доски (у гостя - присланная), а если её нет - знак приложения. Собирается один раз и копируется
    let backTpl = null;
    function back(cls, count) {
      if (!backTpl) {
        backTpl = h('div', { class: 'dk-card dk-back' });
        const b = isGuest() ? null : board();
        if (isGuest() && net.back) { backTpl.classList.add('has-cover'); backTpl.appendChild(h('img', { src: net.back, alt: '', draggable: 'false' })); }
        else if (b && b.cover) { const img = h('img', { alt: '', draggable: 'false' }); Img.attach(img, b.cover); backTpl.classList.add('has-cover'); backTpl.appendChild(img); }
        else { const logo = U.logoMark(); if (logo) backTpl.appendChild(logo); }
      }
      const el = backTpl.cloneNode(true);
      if (cls) el.classList.add(...cls.split(' '));
      if (count != null) el.appendChild(h('span', { class: 'dk-count' }, String(count)));
      return el;
    }
    const loading = text => h('div', { class: 'empty-state' }, h('div', { class: 'muted' }, text));
    const seg = (opts, cur, set) => h('div', { class: 'segment small' }, opts.map(([v, label]) =>
      h('button', { class: v === cur ? 'on' : '', onClick: () => { set(v); renderSetup(); } }, label)));

    /* ---------- подготовка ---------- */
    function joinBox() {
      const codeInp = h('input', { class: 'input dk-code-input', placeholder: 'Код', maxLength: '6', autocomplete: 'off', spellcheck: 'false',
        onInput: e => { e.target.value = normCode(e.target.value); },
        onKeydown: e => { if (e.key === 'Enter') join(codeInp.value); } });
      return h('div', { class: 'dk-friend-col' },
        h('b', null, 'Войти по коду'),
        h('span', { class: 'muted small' }, 'Код пришлёт друг, который создал комнату.'),
        h('div', { class: 'row gap' }, codeInp, h('button', { class: 'btn', onClick: () => join(codeInp.value) }, 'Присоединиться')));
    }

    function renderSetup() {
      const b = board();
      const st = check(b);
      root.innerHTML = '';
      if (!st.ok) {
        root.appendChild(h('div', { class: 'empty-state' },
          h('div', { class: 'empty-ic' }, ic(G.bolt)),
          h('div', { class: 'empty-title' }, 'Добавьте карточки, чтобы собрать колоду'),
          h('div', { class: 'muted' }, 'А сыграть колодой друга можно и сейчас: войдите в его комнату по коду.')));
        root.appendChild(h('div', { class: 'dk-setup card-box' }, h('div', { class: 'dk-friend' }, joinBox())));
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
      const friend = opponent === 'friend';
      root.appendChild(h('div', { class: 'dk-setup card-box' },
        h('div', { class: 'side-title' }, 'Дурак'),
        h('p', { class: 'muted' }, 'Подкидной дурак против бота или друга. Колода собирается из карточек доски: карточки сверху становятся старшими картами, а масть подбирается по цвету обложки.'),
        h('div', { class: 'field-inline' }, h('span', { class: 'muted' }, 'Соперник'), seg([['bot', 'Бот'], ['friend', 'Друг']], opponent, v => { opponent = v; })),
        h('div', { class: 'dk-size' }, h('span', { class: 'muted' }, 'Карт в колоде'), sizeOut, slider, h('span', { class: 'muted small' }, MIN_CARDS + '-' + st.size)),
        h('div', { class: 'dk-suits' }, SUITS.map((s, i) => h('span', { class: 'dk-suit' }, suitIcon(i), h('span', null, s.name), h('span', { class: 'muted' }, ' · '), h('span', { class: 'muted' }, s.color)))),
        friend ? null : h('div', { class: 'field-inline dk-level' }, h('span', { class: 'muted' }, 'Бот'), seg(Object.entries(LEVELS).map(([k, v]) => [k, v[0]]), level, v => { level = v; })),
        friend ? null : h('div', { class: 'muted small' }, LEVELS[level][1]),
        h('div', { class: 'field-inline' }, h('span', { class: 'muted' }, 'Карточки из тира'), seg([[false, 'Случайные'], [true, 'Самые сильные']], pickStrongest, v => { pickStrongest = v; })),
        st.byTiers ? null : h('div', { class: 'dk-note muted small' }, 'Пока не в каждом тире есть 4 карточки, старшинство идёт по порядку: первые четыре карточки сверху - тузы, следующие - короли и так далее. Когда карточек в тирах хватит, старшие карты дадут верхние тиры.'),
        st.all < size ? h('div', { class: 'dk-note muted small' }, 'Карточек меньше, чем карт в колоде, поэтому картинки повторяются.') : null,
        h('div', { class: 'dk-map' }, byTier.map(x => h('span', { class: 'chip' }, h('b', null, x.tier), ' → ' + x.ranks.join(' ')))),
        friend
          ? h('div', { class: 'dk-friend' },
            h('div', { class: 'dk-friend-col' },
              h('b', null, 'Создать комнату'),
              h('span', { class: 'muted small' }, 'Колода соберётся из этой доски. Другу придут названия и уменьшенные картинки карт.'),
              h('button', { class: 'btn primary', onClick: () => createRoom(size) }, 'Создать комнату')),
            joinBox())
          : h('button', { class: 'btn primary big', onClick: () => deal(true, size) }, 'Раздать карты')));
    }

    async function deal(rebuild, size) {
      if (busy || isGuest()) return;
      if (!check(board()).ok) { game = null; render(); return; }
      busy = true;
      try {
        if (rebuild || !deck) { root.innerHTML = ''; root.appendChild(loading('Собираю колоду…')); deck = await buildDeck(board(), pickStrongest, size || wantSize); }
        if (!alive) return;
        game = newGame(deck.cards);
        target = null; cardEls = new Map(); backTpl = null;
      } finally { busy = false; }
      render();
      const top = container.parentElement && container.parentElement.querySelector('.battle-top');
      (top || root).scrollIntoView({ block: 'start' });
      if (net) sendState(); else botTurn();
    }

    /* ---------- игра с другом ---------- */
    async function createRoom(size) {
      if (busy) return;
      const name = await App.askNickname();
      if (!name || !alive) return;
      busy = true;
      root.innerHTML = '';
      root.appendChild(loading('Собираю колоду…'));
      try {
        deck = await buildDeck(board(), pickStrongest, size);
        deck.cards.forEach((c, k) => { c.k = k; });
        const pack = await Online.packDeck(board(), deck.cards);
        const j = await Online.call('create', { name, deck: pack });
        if (!alive) { Online.call('leave', { code: j.code, token: j.token }).catch(() => {}); return; }
        setNet({ role: 'host', code: j.code, token: j.token, peer: '', online: false });
        net.conn = Online.connect({ code: j.code, token: j.token }, onNet, onPeer);
        game = null;
      } catch (e) {
        UI.toast(Online.errorText(e), { type: 'error' });
        setNet(null);
      } finally { busy = false; }
      render();
    }

    async function join(raw) {
      if (busy) return;
      const code = normCode(raw);
      if (!CODE_RE.test(code)) { UI.toast('Код комнаты - 6 букв и цифр'); return; }
      const name = await App.askNickname();
      if (!name || !alive) return;
      busy = true;
      try {
        const j = await Online.call('join', { code, name });
        const d = Online.parseDeck(j.deck);
        if (!d) {
          Online.call('leave', { code, token: j.token }).catch(() => {}); // место в комнате не держим
          throw new Error(I18n.tr('Комната прислала неверную колоду'));
        }
        if (!alive) { Online.call('leave', { code, token: j.token }).catch(() => {}); return; }
        setNet({ role: 'guest', code, token: j.token, peer: Online.cleanName(j.host), online: true, faces: d.faces, back: d.back, cards: d.cards, waiting: false, lastKey: '' });
        cardEls = new Map(); backTpl = null; game = null; target = null;
        net.conn = Online.connect({ code, token: j.token }, onNet, onPeer);
        net.conn.send({ t: 'hello' }).catch(() => {});
      } catch (e) {
        UI.toast(Online.errorText(e), { type: 'error' });
      } finally { busy = false; }
      render();
    }

    // Закончить игру с другом на этом экране: закрыть соединение и забыть партию
    function dropNet() {
      if (net && net.conn) net.conn.close();
      setNet(null); game = null; target = null; cardEls = new Map(); backTpl = null;
    }
    function leaveRoom() { dropNet(); render(); }
    async function askLeave() {
      if (game && !game.result && !(await confirmLeave())) return;
      leaveRoom();
    }

    // Что видит гость: его рука, стол, сколько карт у соперника и в колоде. Места меняются: гость у себя - игрок 0
    function viewFor(g, seat) {
      const K = c => c.k;
      return {
        v: g.ver, hand: g.hands[seat].map(K), opp: g.hands[1 - seat].length,
        table: g.table.map(p => [K(p.a), p.d ? K(p.d) : -1]),
        deck: g.deck.length, trump: g.trump, trumpCard: K(g.trumpCard), out: g.outCards.length,
        attacker: g.attacker === seat ? 0 : 1, taking: g.taking, limit: g.limit,
        result: !g.result ? null : g.result === 'draw' ? 'draw' : ((g.result === 'win') === (seat === 0) ? 'win' : 'lose'),
      };
    }
    // Состояние для гостя. Связь моргнула - повторяем, пока это состояние ещё актуально (иначе оба ждали бы друг друга)
    function sendState() {
      if (!net || net.role !== 'host' || !net.peer) return;
      const n0 = net, g0 = game, v0 = game && game.ver;
      const msg = game ? { t: 'state', s: viewFor(game, 1) } : { t: 'wait' };
      const current = () => alive && net === n0 && game === g0 && (!g0 || g0.ver === v0);
      const attempt = tries => n0.conn.send(msg).catch(() => {
        if (tries < 8) setTimeout(() => { if (current()) attempt(tries + 1); }, Math.min(8000, 1000 * (tries + 1)));
      });
      attempt(0);
    }
    // Гость сам переспрашивает состояние, если долго ждёт соперника: потерянное сообщение не подвесит игру
    const resync = setInterval(() => {
      if (!alive || !isGuest() || net.waiting) return;
      if (!game || (!game.result && actor(game) !== me)) net.conn.send({ t: 'hello' }).catch(() => {});
    }, 12000);
    // Вид партии от хозяина - в объект, с которым умеют работать правила и отрисовка
    function fromView(v) {
      if (!v || !Array.isArray(v.hand) || !Array.isArray(v.table)) return null;
      const C = k => (Number.isInteger(k) ? net.cards[k] : undefined);
      const n = x => Math.max(0, Math.min(60, Number.isInteger(x) ? x : 0));
      const hand = v.hand.map(C);
      const table = v.table.map(p => ({ a: C(Array.isArray(p) ? p[0] : -1), d: Array.isArray(p) && p[1] >= 0 ? C(p[1]) : null }));
      const trumpCard = C(v.trumpCard);
      if (hand.some(c => !c) || table.some(p => !p.a || p.d === undefined) || !trumpCard) return null;
      const blank = len => Array.from({ length: n(len) }, () => ({}));
      return {
        hands: [hand, blank(v.opp)], table, deck: blank(v.deck), trump: Number.isInteger(v.trump) && v.trump >= 0 && v.trump < 4 ? v.trump : trumpCard.suit,
        trumpCard, outCards: blank(v.out), attacker: v.attacker === 1 ? 1 : 0, taking: !!v.taking, limit: n(v.limit),
        result: ['win', 'lose', 'draw'].includes(v.result) ? v.result : null, ver: n(v.v), remote: true,
      };
    }

    function onPeer(p) {
      if (!net) return;
      if (p) { if (p.name) net.peer = Online.cleanName(p.name); net.online = !!p.online; } else net.online = false;
      const dot = root.querySelector('.dk-online');
      if (dot) dot.classList.toggle('on', net.online);
    }
    function onNet(m) {
      if (!net || !alive || !m || typeof m !== 'object') return;
      if (m.t === 'closed' || m.t === 'left') {
        const who = net.peer;
        dropNet();
        UI.toast(m.t === 'left' && who ? h('span', null, h('span', { textContent: who }), ': ', h('span', null, 'вышел из игры')) : 'Комната закрыта');
        render();
        return;
      }
      if (net.role === 'host') {
        if (m.t === 'joined') {
          net.peer = Online.cleanName(m.name) || '?';
          net.online = true;
          UI.toast(h('span', null, h('span', { textContent: net.peer }), ': ', h('span', null, 'в игре')));
          if (!game) deal(false); else sendState();
        } else if (m.t === 'hello') sendState();
        else if (m.t === 'act') applyRemote(m.a);
      } else if (m.t === 'state') {
        net.waiting = false;
        const key = JSON.stringify(m.s);
        if (key === net.lastKey) return; // то же, что уже на экране (ответ на переспрос)
        const g = fromView(m.s);
        if (!g) return;
        net.lastKey = key;
        const was = target ? target.a : null;
        game = g;
        target = was ? game.table.find(p => p.a === was && !p.d) || null : null;
        render();
        autoFinish();
      } else if (m.t === 'wait') { game = null; render(); }
    }

    // Ход гостя: хозяин проверяет его своими правилами и присылает новое состояние
    function applyRemote(a) {
      const g = game;
      if (!g || g.result || !a || typeof a !== 'object' || actor(g) !== 1) { sendState(); return; }
      const c = Number.isInteger(a.k) ? g.hands[1].find(x => x.k === a.k) : null;
      let ok = false;
      if (a.t === 'a' && c && g.attacker === 1) ok = attack(g, c);
      else if (a.t === 'd' && c && g.attacker === 0 && Number.isInteger(a.i)) ok = defend(g, c, g.table[a.i]);
      else if (a.t === 'take' && g.attacker === 0 && !g.taking) { setTaking(g); ok = true; }
      else if (a.t === 'pass' && g.attacker === 1 && g.table.length && canEndBout(g)) { endBout(g); ok = true; }
      if (!ok) { sendState(); return; }
      if (target && !game.table.includes(target)) target = null;
      after();
    }
    function sendAct(a) {
      if (!net || net.waiting) return;
      net.waiting = true;
      const g0 = game;
      net.conn.send({ t: 'act', a }).catch(e => { if (net) net.waiting = false; UI.toast(Online.errorText(e), { type: 'error' }); });
      // ответ не пришёл - разрешаем нажать снова
      setTimeout(() => { if (net && game === g0) net.waiting = false; }, 6000);
    }

    /* ---------- ходы ---------- */
    const me = 0, opp = 1;
    const myTurnToAttack = () => game && actor(game) === me && game.attacker === me;
    const myTurnToDefend = () => game && actor(game) === me && game.attacker === opp;
    const after = () => {
      render();
      if (!net) botTurn();
      else { sendState(); autoFinish(); }
    };

    function botTurn() {
      if (net || !game || game.result) return;
      if (actor(game) !== opp) { autoFinish(); return; }
      later(() => { if (autoStep(game, opp, level)) after(); else { render(); autoFinish(); } }, 650);
    }

    // мне подкинуть нечего: заканчиваем ход сами, чтобы не нажимать лишний раз
    function autoFinish() {
      if (!myTurnToAttack() || !game.table.length || game.hands[me].some(c => canAttack(game, c))) return;
      if (canEndBout(game)) later(done, 700);
    }

    // Подсказки словами - только на самом лёгком уровне; на остальных всё видно по подсветке карт и кнопкам
    const hints = () => level === 'easy' && !net;
    function refuse(el, text) {
      if (hints() || U.motion() !== 'full') { UI.toast(text); return; }
      el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); // карта коротко дрогнет
    }

    // Нажатие на карту: из руки - сыграть; неотбитая карта на столе - выбрать, какую бить
    function onCard(c, el) {
      if (!game || game.result) return;
      if (game.hands[me].includes(c)) return play(c, el);
      const pair = game.table.find(p => p.a === c);
      if (pair && !pair.d && myTurnToDefend()) { target = pair; render(); }
    }
    function play(c, el) {
      if (isGuest() && net.waiting) return;
      if (myTurnToAttack()) {
        if (!canAttack(game, c)) { refuse(el, game.table.length ? 'Подкинуть можно только карту того же достоинства, что на столе' : 'Сейчас так нельзя'); return; }
        if (isGuest()) { sendAct({ t: 'a', k: c.k }); return; }
        attack(game, c);
        after(); return;
      }
      if (myTurnToDefend()) {
        const pair = (target && !target.d && game.table.includes(target)) ? target : game.table.find(p => !p.d);
        if (!canDefend(game, c, pair)) { refuse(el, 'Этой картой не побить'); return; }
        if (isGuest()) { sendAct({ t: 'd', k: c.k, i: game.table.indexOf(pair) }); return; }
        defend(game, c, pair);
        target = null;
        after();
      }
    }
    function done() { // «Бито» или «Забирай»
      if (!myTurnToAttack() || !game.table.length || !canEndBout(game)) return;
      if (isGuest()) { sendAct({ t: 'pass' }); return; }
      endBout(game);
      after();
    }
    function take() {
      if (!myTurnToDefend() || game.taking) return;
      if (isGuest()) { sendAct({ t: 'take' }); return; }
      setTaking(game);
      after();
    }
    const reset = () => { game = null; render(); };

    /* ---------- отрисовка ---------- */
    function renderRoom() {
      if (net.role === 'host') {
        root.appendChild(h('div', { class: 'dk-setup card-box dk-room' },
          h('div', { class: 'side-title' }, 'Игра с другом'),
          h('p', { class: 'muted' }, 'Отправьте этот код другу. Он открывает «Дурак», выбирает соперника «Друг» и вводит код.'),
          h('div', { class: 'dk-code', textContent: net.code }),
          h('div', { class: 'row gap wrap' },
            h('button', { class: 'btn', onClick: () => { U.copyText(net.code).then(() => UI.toast('Код скопирован')).catch(() => UI.toast(net.code)); } }, ic(G.copy), ' Скопировать код'),
            h('button', { class: 'btn ghost', onClick: leaveRoom }, 'Отмена')),
          h('div', { class: 'muted small' }, 'Ждём соперника…')));
      } else {
        root.appendChild(h('div', { class: 'dk-setup card-box dk-room' },
          h('div', { class: 'side-title' }, 'Игра с другом'),
          h('p', null, h('span', { class: 'muted' }, 'Соперник'), ': ', h('b', { textContent: net.peer || '?' })),
          h('div', { class: 'muted' }, 'Ждём, когда соперник раздаст карты…'),
          h('div', { class: 'row gap wrap' }, h('button', { class: 'btn ghost', onClick: leaveRoom }, 'Выйти из игры'))));
      }
    }

    function render() {
      if (!alive) return;
      root.innerHTML = '';
      if (!game) { if (net) renderRoom(); else renderSetup(); return; }
      const g = game;
      let status, actionsEl = [];
      if (g.result) status = g.result === 'win' ? 'Вы выиграли!' : g.result === 'lose' ? 'Вы остались в дураках' : 'Ничья';
      else if (myTurnToAttack()) {
        status = !g.table.length ? 'Ваш ход: выберите карту' : g.taking ? 'Соперник берёт. Можно подкинуть ещё' : 'Соперник отбился. Подкиньте карту или нажмите «Бито»';
        if (g.table.length) actionsEl.push(h('button', { class: 'btn primary', onClick: done }, g.taking ? 'Забирай' : 'Бито'));
      } else if (myTurnToDefend()) {
        status = 'Отбивайтесь или нажмите «Беру»';
        if (!g.taking) actionsEl.push(h('button', { class: 'btn', onClick: take }, 'Беру'));
      } else status = net ? 'Ход соперника' : 'Бот думает…';
      // итог партии показываем всегда; пояснения - новичкам, а в игре с другом - короткое «чей ход»
      if (!g.result && !hints()) status = net ? (actor(g) === me ? 'Ваш ход' : 'Ход соперника') : null;

      const playable = c => (myTurnToAttack() ? canAttack(g, c) : myTurnToDefend() ? g.table.some(p => canDefend(g, c, p)) : false);

      const who = net
        ? [h('i', { class: 'dk-online' + (net.online ? ' on' : ''), title: 'В сети' }), h('span', { textContent: net.peer || '?' })]
        : [h('span', null, 'Бот'), ' · ', h('span', null, LEVELS[level][0])];
      const oppHand = h('div', { class: 'dk-bot' },
        h('div', { class: 'dk-backs' }, g.hands[opp].slice(0, 12).map(() => back('mini'))),
        h('span', { class: 'muted small dk-who' }, who, ': ' + g.hands[opp].length));

      // колода: козырь лежит поперёк под стопкой, на стопке - сколько карт осталось
      const deckBox = h('div', { class: 'dk-deck' },
        g.deck.length ? h('div', { class: 'dk-stack' }, placed(g.trumpCard, 'small dk-trump'),
          g.deck.length > 1 ? back('small dk-top', g.deck.length) : null)
          : h('div', { class: 'dk-trump-only' }, suitIcon(g.trump)));

      const table = h('div', { class: 'dk-table' + (g.table.length ? '' : ' empty') },
        g.table.map(p => h('div', { class: 'dk-pair' + (p === target ? ' target' : '') }, placed(p.a), p.d ? placed(p.d, 'dk-cover') : null)));
      const info = h('span', { class: 'dk-info muted small' },
        h('span', null, 'Козырь'), ' ', suitIcon(g.trump, 'inline'),
        g.outCards.length ? [' · ', h('span', null, 'Сброс'), ': ' + g.outCards.length] : null);

      const hand = h('div', { class: 'dk-hand' }, g.hands[me].map(c => placed(c, playable(c) ? 'ok' : 'dim')));

      let tail;
      if (!net) {
        tail = g.result ? [h('button', { class: 'btn primary', onClick: () => deal(false) }, 'Сыграть ещё'), h('button', { class: 'btn', onClick: reset }, 'Сменить колоду')]
          : h('button', { class: 'btn ghost', onClick: reset }, 'Новая игра');
      } else if (g.result && net.role === 'host') {
        tail = [h('button', { class: 'btn primary', onClick: () => deal(false) }, 'Сыграть ещё'), h('button', { class: 'btn ghost', onClick: leaveRoom }, 'Выйти из игры')];
      } else if (g.result) {
        tail = [h('span', { class: 'muted small' }, 'Новую партию начнёт соперник'), h('button', { class: 'btn ghost', onClick: leaveRoom }, 'Выйти из игры')];
      } else tail = h('button', { class: 'btn ghost', onClick: askLeave }, 'Выйти из игры');

      root.append(
        oppHand,
        h('div', { class: 'dk-mid' }, deckBox, table),
        h('div', { class: 'dk-bar' }, status ? h('span', { class: 'dk-status' + (g.result ? ' end' : '') }, status) : null, info, h('div', { class: 'spacer' }), actionsEl, tail),
        hand);
    }

    function onKey(e) {
      if (U.isTyping(e.target) || !game) return false;
      if (e.key === 'Enter' || e.key === ' ') {
        if (myTurnToDefend()) { take(); return true; }
        if (myTurnToAttack() && game.table.length) { done(); return true; }
      }
      return false;
    }

    render();
    return {
      onKey,
      destroy: () => {
        alive = false;
        timers.forEach(clearTimeout);
        clearInterval(resync);
        dropNet();
        container.innerHTML = '';
      },
    };
  }

  // mount - для «Битвы»; остальное нужно автотестам движка
  return { mount, online, confirmLeave, newGame, autoStep, beats, allocate, buildDeck, check, buildGroups };
})();
