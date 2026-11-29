'use strict';
/* Подкидной дурак против бота или друга. Колода на 24, 36 или 52 карты (по 4 на достоинство): верхние тиры
   (или первые карточки доски, пока тиры не заполнены) дают старшие карты, масть подбирается по цвету обложки. */
const Durak = (() => {
  const { h, ic, G, shuffle, pickRandom } = U;
  const RANKS = ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2']; // 0 - туз
  // порядок мастей совпадает с цветами в colorScores: красный, чёрный, синий, зелёный
  // Масти рисуем векторно: символы ♥♠ на iPhone превращаются в эмодзи
  const SUITS = [
    { tone: 'red', d: ['M12 21C10.6 19.7 2.5 13.9 2.5 8.4 2.5 5.4 4.8 3 7.6 3c1.8 0 3.4.9 4.4 2.4C13 3.9 14.6 3 16.4 3c2.8 0 5.1 2.4 5.1 5.4 0 5.5-8.1 11.3-9.5 12.6z'] },
    { tone: 'black', d: ['M12 2C9.5 5.5 3.5 9 3.5 13.3c0 2.6 2 4.5 4.5 4.5 1.6 0 3-.8 4-2 1 1.2 2.4 2 4 2 2.5 0 4.5-1.9 4.5-4.5C20.5 9 14.5 5.5 12 2z', 'M11 15h2c0 2.8.9 4.8 2.6 6.5H8.4C10.1 19.8 11 17.8 11 15z'] },
    { tone: 'blue', d: ['M12 2.3a4 4 0 1 1 0 8 4 4 0 1 1 0-8z', 'M7.2 8.7a4 4 0 1 1 0 8 4 4 0 1 1 0-8z', 'M16.8 8.7a4 4 0 1 1 0 8 4 4 0 1 1 0-8z', 'M9.5 9h5v5h-5z', 'M11 13h2c0 3.4.9 6 2.8 8.5H8.2C10.1 19 11 16.4 11 13z'] },
    { tone: 'green', d: ['M12 2.2 19.6 12 12 21.8 4.4 12z'] },
  ];
  const SVG = 'http://www.w3.org/2000/svg';
  function suitIcon(i) {
    const s = document.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('class', 'dk-suit-ic suit-' + SUITS[i].tone);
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
  // Настоящие колоды: 24 (от девятки), 36 (от шестёрки), 52 (от двойки)
  const SIZES = [24, 36, 52];
  const MIN_CARDS = SIZES[0], MAX_CARDS = SIZES[SIZES.length - 1], PER_TIER = 4, HAND = 6;
  const TURN_MS = 60000; // минута на ход: не успел - проиграл
  const PROTO = 2;       // версия игры с другом: 2 - «Бито» жмут оба и минута на ход (1.80)
  // ближайшая настоящая колода не больше n карт (меньше 24 - всё равно 24, картинки повторятся)
  const fitSize = n => SIZES.filter(s => s <= n).pop() || MIN_CARDS;
  let pickStrongest = false; // запоминается, пока приложение открыто
  let wantSize = 36;          // сколько карт в колоде выбрал игрок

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
    // колода больше 24 карт - только если на неё хватает карточек
    const size = fitSize(byTiers ? placed : all);
    return { ok: all > 0, byTiers, all, placed, size };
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
    const n = fitSize(size);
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
    const ranks = allocate(tiers.map(t => t.length), fitSize(Math.min(size, placed)) / PER_TIER);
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
  async function buildDeck(b, strongest, size, groups = buildGroups(b, strongest, size)) {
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

  let gameSeq = 0;
  function newGame(deckCards) {
    const deck = shuffle(deckCards.map(c => Object.assign({}, c)));
    // all - вся колода; outCards - вышедшие в «бито»; known[p] - карты игрока p, которые видел соперник (забранные со стола, козырь со дна)
    // ver растёт при каждом изменении: отложенные ходы проверяют, что партия не изменилась; id - номер раздачи (новая раздача - новый id)
    const g = { id: ++gameSeq, deck, all: deck.slice(), trump: deck[0].suit, trumpCard: deck[0], hands: [[], []], table: [], outCards: [], known: [new Set(), new Set()],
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
  const defender = g => 1 - g.attacker;
  // ok[p] - игрок p нажал «Бито»: карты уходят, только когда нажмут оба.
  // legacy - соперник старой версии (1.76) «Бито» не жмёт: за защитника оно уже нажато, хватает нажатия атакующего
  const resetOk = g => { g.ok = [false, false]; if (g.legacy) g.ok[defender(g)] = true; };
  function startBout(g) { g.table = []; g.taking = false; resetOk(g); g.limit = Math.min(HAND, g.hands[1 - g.attacker].length); }
  const unbeaten = g => g.table.filter(p => !p.d).length;
  const allBeaten = g => g.table.length > 0 && !unbeaten(g);
  const tableCards = g => g.table.flatMap(p => (p.d ? [p.a, p.d] : [p.a]));
  // Чей сейчас ход: атакующий (заходит, подкидывает, «Забирай»), защитник (бьёт или берёт) или null.
  // Всё отбито: ход того, кто ещё не нажал «Бито» - сначала атакующего (он может и подкинуть), потом защитника
  function actor(g) {
    if (g.result) return null;
    if (!g.table.length || g.taking) return g.attacker;
    if (unbeaten(g)) return defender(g);
    return g.ok[g.attacker] ? defender(g) : g.attacker;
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
    resetOk(g);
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
    resetOk(g);
    g.ver++;
    finishIfDecided(g);
    return true;
  }
  const setTaking = g => { g.taking = true; resetOk(g); g.ver++; };
  // «Бито» (всё отбито - жмут оба, карты уходят после второго) или «Забирай» (жмёт атакующий)
  function pressDone(g, p) {
    if (g.result || !g.table.length) return false;
    if (g.taking) { if (p !== g.attacker) return false; endBout(g); return true; }
    if (!allBeaten(g) || g.ok[p]) return false;
    g.ok[p] = true;
    g.ver++;
    if (g.ok[0] && g.ok[1]) endBout(g);
    return true;
  }
  // Всё отбито, колода пуста и у кого-то кончились карты: подкинуть нечего, партия решена - ход заканчивается сам
  function finishIfDecided(g) {
    if (g.result || g.taking || !allBeaten(g) || g.deck.length || (g.hands[0].length && g.hands[1].length)) return false;
    endBout(g);
    return true;
  }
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
      outCards: g.outCards.slice(), known: [new Set(g.known[0]), new Set(g.known[1])], ok: g.ok.slice(), // «Бито» в прогнозах не трогает настоящую партию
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
    } else if (!unbeaten(g)) out.push({ t: 'pass' }); // всё отбито, атакующий нажал «Бито» - соглашаемся
    else {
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
    return pressDone(g, actor(g)); // pass: «Бито» или «Забирай»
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
      return c ? attack(g, c) : pressDone(g, p); // подкинуть нечего - «Бито» или «Забирай»
    }
    if (!unbeaten(g)) return pressDone(g, p); // атакующий нажал «Бито» - соглашаемся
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
    // гость старой версии (без двойного «Бито» и таймера): «Бито» в одно нажатие, его ход не ограничен
    const oldPeer = () => !!net && net.role === 'host' && net.peerProto < PROTO;

    const root = h('div', { class: 'dk' });
    container.innerHTML = '';
    container.appendChild(root);

    function item(id) {
      if (isGuest()) { const f = net.faces.get(id); return { id, title: f ? f.t : '' }; }
      const b = board();
      return (b && b.items[id]) || { id, title: '?' };
    }
    // Лицо карты: картинка, а без неё - название на цветной плашке
    const face = (it, img) => h('div', { class: 'dk-art' + (img ? '' : ' empty'), style: img ? null : { '--hue': U.hashHue(it.title || it.id) } },
      img || h('span', { textContent: it.title || '' }));
    // Картинка карты: у гостя - присланная уменьшенная копия
    function art(c) {
      if (isGuest()) { const f = net.faces.get(c.id); return f && f.img ? h('img', { src: f.img, alt: '', draggable: 'false' }) : null; }
      return Img.forItem(item(c.id));
    }

    // Элемент карты создаётся один раз за партию и дальше только переставляется:
    // картинки не грузятся заново при каждом ходе
    let cardEls = new Map();
    const elCard = new WeakMap();
    function cardEl(c) {
      let el = cardEls.get(c);
      if (el) return el;
      const it = item(c.id);
      const corner = pos => h('span', { class: 'dk-corner ' + pos }, h('b', null, RANKS[c.rank]), suitIcon(c.suit));
      el = h('button', { class: 'dk-card', title: it.title || '', onClick: e => onCard(c, e.currentTarget) },
        face(it, art(c)), corner('tl'), corner('br'),
        h('div', { class: 'dk-name', textContent: it.title || '' }));
      cardEls.set(c, el);
      elCard.set(el, c);
      return el;
    }
    // карта на своём месте: suit-* задаёт цвет обводки, остальное - роль (в руке, на столе…); сдвиг от перетаскивания снимается
    function placed(c, cls) {
      const el = cardEl(c);
      el.className = `dk-card suit-${SUITS[c.suit].tone} ${cls || ''}`;
      el.style.translate = '';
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
    // opts: [значение, подпись, подсказка-если-недоступно]
    const seg = (opts, cur, set) => h('div', { class: 'segment small' }, opts.map(([v, label, off]) =>
      h('button', { class: v === cur ? 'on' : '', disabled: !!off, title: off || null, onClick: () => { set(v); renderSetup(); } }, label)));
    const row = (label, ...rest) => h('div', { class: 'dk-row' }, h('span', { class: 'dk-label muted' }, label), ...rest);

    /* ---------- подготовка ---------- */
    function joinBox() {
      const codeInp = h('input', { class: 'input dk-code-input', placeholder: 'Код', maxLength: '6', autocomplete: 'off', spellcheck: 'false',
        onInput: e => { e.target.value = normCode(e.target.value); },
        onKeydown: e => { if (e.key === 'Enter') join(codeInp.value); } });
      return h('div', { class: 'dk-friend-col' },
        h('b', null, 'Войти по коду'),
        h('div', { class: 'row gap' }, codeInp, h('button', { class: 'btn', onClick: () => join(codeInp.value) }, 'Присоединиться')));
    }

    // Превью колоды: старшие карты веером и какие тиры какие достоинства дают
    function preview(b, groups) {
      const tierColor = {};
      b.tiers.forEach(t => { tierColor[t.label] = t.color; });
      const top = groups.slice(0, 5);
      const fan = h('div', { class: 'dk-fan' }, top.map((gr, i) => {
        const it = b.items[gr.ids[0]] || { id: gr.ids[0], title: '' };
        return h('div', { class: 'dk-card dk-pv', style: { '--i': i - (top.length - 1) / 2 } },
          face(it, Img.forItem(it)), h('span', { class: 'dk-corner tl' }, h('b', null, RANKS[gr.rank])));
      }));
      const byTier = [];
      groups.forEach(gr => { const last = byTier[byTier.length - 1]; if (last && last.tier === gr.tier) last.ranks.push(RANKS[gr.rank]); else byTier.push({ tier: gr.tier, ranks: [RANKS[gr.rank]] }); });
      return h('div', { class: 'dk-preview' }, fan,
        h('div', { class: 'dk-map' }, byTier.map(x => h('span', { class: 'dk-map-i' },
          h('i', { style: { background: tierColor[x.tier] || 'var(--line-3)' } }), h('b', { textContent: x.tier }), h('span', null, x.ranks.join(' '))))));
    }

    // Какие карточки пойдут в колоду: при «Случайных» выбор делается один раз - превью показывает ровно ту колоду, что раздастся
    let setupCache = null;
    function setupGroups(b, strongest, size) {
      const key = [b.id, size, strongest, ordered(b).join(',')].join('|');
      if (!setupCache || setupCache.key !== key) setupCache = { key, groups: buildGroups(b, strongest, size) };
      return setupCache.groups;
    }
    // Колода для раздачи - ровно та, что была в превью; следующий показ подготовки выберет карточки заново
    function newDeck(size, strongest) {
      const groups = setupGroups(board(), strongest, size);
      setupCache = null;
      return buildDeck(board(), strongest, size, groups);
    }

    function renderSetup() {
      const b = board();
      const st = check(b);
      root.className = 'dk';
      root.innerHTML = '';
      if (!st.ok) {
        root.appendChild(h('div', { class: 'empty-state' },
          h('div', { class: 'empty-ic' }, ic(G.bolt)),
          h('div', { class: 'empty-title' }, 'Добавьте карточки, чтобы собрать колоду'),
          h('div', { class: 'muted' }, 'Или войдите в комнату друга по коду.')));
        root.appendChild(h('div', { class: 'dk-setup card-box' }, h('div', { class: 'dk-friend' }, joinBox())));
        return;
      }
      const size = Math.min(wantSize, st.size);
      const friend = opponent === 'friend';
      // выбор «случайные / самые сильные» есть, только если карточек больше, чем карт; спрятан - не влияет
      const spare = (st.byTiers ? st.placed : st.all) > size;
      const strongest = spare && pickStrongest;
      const groups = setupGroups(b, strongest, size);
      const need = n => I18n.tr('Нужно карточек на доске') + ': ' + n;
      const left = h('div', { class: 'dk-opts' },
        h('div', { class: 'dk-head' }, h('div', { class: 'side-title' }, 'Дурак'), h('span', { class: 'muted small' }, 'Подкидной')),
        row('Соперник', seg([['bot', 'Бот'], ['friend', 'Друг']], opponent, v => { opponent = v; })),
        row('Колода', seg(SIZES.map(s => [s, String(s), s <= st.size ? '' : need(s)]), size, v => { wantSize = v; })),
        friend ? null : row('Бот', h('div', { class: 'dk-level' }, seg(Object.entries(LEVELS).map(([k, v]) => [k, v[0]]), level, v => { level = v; }),
          h('span', { class: 'muted small' }, LEVELS[level][1]))),
        spare ? row('Из тира', seg([[false, 'Случайные'], [true, 'Самые сильные']], pickStrongest, v => { pickStrongest = v; })) : null,
        !st.byTiers && b.tiers.some(t => t.items.length) ? h('div', { class: 'dk-note muted small' }, 'Пока не во всех тирах по 4 карточки, старшинство идёт по порядку на доске.') : null,
        st.all < size ? h('div', { class: 'dk-note muted small' }, 'Карточек меньше, чем карт: картинки повторяются.') : null,
        friend
          ? h('div', { class: 'dk-friend' },
            h('div', { class: 'dk-friend-col' },
              h('b', null, 'Создать комнату'),
              h('span', { class: 'muted small' }, 'Другу придут названия и картинки карт.'),
              h('button', { class: 'btn primary', onClick: () => createRoom(size, strongest) }, 'Создать комнату')),
            joinBox())
          : h('button', { class: 'btn primary big dk-go', onClick: () => deal(true, size, strongest) }, 'Раздать карты'));
      root.appendChild(h('div', { class: 'dk-setup card-box' }, left, preview(b, groups)));
    }

    async function deal(rebuild, size, strongest = pickStrongest) {
      if (busy || isGuest()) return;
      if (!check(board()).ok) { game = null; render(); return; }
      busy = true;
      try {
        if (rebuild || !deck) { root.innerHTML = ''; root.appendChild(loading('Собираю колоду…')); deck = await newDeck(size || wantSize, strongest); }
        if (!alive) return;
        game = newGame(deck.cards);
        if (oldPeer()) { game.legacy = true; resetOk(game); }
        target = null; cardEls = new Map(); backTpl = null;
      } finally { busy = false; }
      render();
      const top = container.parentElement && container.parentElement.querySelector('.battle-top');
      (top || root).scrollIntoView({ block: 'start' });
      if (net) sendState(); else botTurn();
    }

    /* ---------- игра с другом ---------- */
    async function createRoom(size, strongest = pickStrongest) {
      if (busy) return;
      const name = await App.askNickname();
      if (!name || !alive) return;
      busy = true;
      root.innerHTML = '';
      root.appendChild(loading('Собираю колоду…'));
      try {
        deck = await newDeck(size, strongest);
        deck.cards.forEach((c, k) => { c.k = k; });
        const pack = await Online.packDeck(board(), deck.cards);
        const j = await Online.call('create', { name, deck: pack });
        if (!alive) { Online.call('leave', { code: j.code, token: j.token }).catch(() => {}); return; }
        setNet({ role: 'host', code: j.code, token: j.token, peer: '', online: false, peerProto: 1 });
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
        net.conn.send({ t: 'hello', p: PROTO }).catch(() => {});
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
        id: g.id, v: g.ver, hand: g.hands[seat].map(K), opp: g.hands[1 - seat].length,
        table: g.table.map(p => [K(p.a), p.d ? K(p.d) : -1]),
        deck: g.deck.length, trump: g.trump, trumpCard: K(g.trumpCard), out: g.outCards.length,
        attacker: g.attacker === seat ? 0 : 1, taking: g.taking, limit: g.limit,
        ok: [!!g.ok[seat], !!g.ok[1 - seat]], left: deadline ? Math.max(0, deadline - Date.now()) : 0,
        timeout: g.timeout == null ? null : g.timeout === seat ? 0 : 1,
        result: !g.result ? null : g.result === 'draw' ? 'draw' : ((g.result === 'win') === (seat === 0) ? 'win' : 'lose'),
      };
    }
    // Состояние для гостя. Связь моргнула - повторяем, пока это состояние ещё актуально (иначе оба ждали бы друг друга)
    function sendState() {
      if (!net || net.role !== 'host' || !net.peer) return;
      const n0 = net, g0 = game, v0 = game && game.ver;
      const msg = () => (g0 ? { t: 'state', s: viewFor(g0, 1) } : { t: 'wait' }); // при каждой попытке - свежий остаток времени
      const current = () => alive && net === n0 && game === g0 && (!g0 || g0.ver === v0);
      const attempt = tries => n0.conn.send(msg()).catch(() => {
        if (tries < 8) setTimeout(() => { if (current()) attempt(tries + 1); }, Math.min(8000, 1000 * (tries + 1)));
      });
      attempt(0);
    }
    // Гость сам переспрашивает состояние, если долго ждёт соперника: потерянное сообщение не подвесит игру
    const resync = setInterval(() => {
      if (!alive || !isGuest() || net.waiting) return;
      if (!game || (!game.result && actor(game) !== me)) net.conn.send({ t: 'hello', p: PROTO }).catch(() => {});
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
        result: ['win', 'lose', 'draw'].includes(v.result) ? v.result : null, remote: true,
        id: Number.isInteger(v.id) ? v.id : null, ver: Number.isInteger(v.v) && v.v >= 0 ? v.v : 0,
        // хозяин старой версии не ждёт «Бито» от защитника: за защитника оно уже «нажато»
        ok: Array.isArray(v.ok) ? [!!v.ok[0], !!v.ok[1]] : [v.attacker === 1, false], timeout: v.timeout === 0 || v.timeout === 1 ? v.timeout : null,
        deadline: Number.isFinite(v.left) && v.left > 0 ? Date.now() + Math.min(v.left, TURN_MS) : 0,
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
        } else if (m.t === 'hello') {
          // версию можно только поднять: гость не отключит себе таймер, притворившись старым посреди партии
          const proto = Math.max(net.peerProto, Number.isInteger(m.p) ? m.p : 1);
          if (proto !== net.peerProto) {
            net.peerProto = proto;
            if (game && game.legacy && !oldPeer()) { game.legacy = false; if (!allBeaten(game)) resetOk(game); render(); } // гостю нужны «Бито» и таймер
          }
          sendState();
        }
        else if (m.t === 'act') applyRemote(m.a);
      } else if (m.t === 'state') {
        net.waiting = false;
        const key = JSON.stringify(Object.assign({}, m.s, { left: 0 })); // оставшееся время меняется при каждой отправке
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
      if (!g || g.result || !a || typeof a !== 'object') { sendState(); return; }
      const c = Number.isInteger(a.k) ? g.hands[1].find(x => x.k === a.k) : null;
      const turn = actor(g) === 1;
      let ok = false;
      if (a.t === 'a' && c && turn && g.attacker === 1) ok = attack(g, c);
      else if (a.t === 'd' && c && turn && g.attacker === 0 && Number.isInteger(a.i)) ok = defend(g, c, g.table[a.i]);
      else if (a.t === 'take' && turn && g.attacker === 0 && !g.taking && unbeaten(g)) { setTaking(g); ok = true; }
      else if (a.t === 'pass') ok = pressDone(g, 1); // «Бито» жмут оба, «Забирай» - атакующий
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
    const myTurnToDefend = () => game && actor(game) === me && game.attacker === opp && unbeaten(game) > 0;
    const after = () => {
      render();
      if (!net) botTurn();
      else { sendState(); autoFinish(); }
    };

    // Ход бота. Когда всё отбито, бот подкидывает или жмёт «Бито», но карты уходят, только когда «Бито» нажмёте и вы
    function botTurn() {
      if (net || !game || game.result) return;
      if (actor(game) !== opp) { autoFinish(); return; }
      // вы взяли - бот не спешит, чтобы метку «Вы берёте» было видно
      later(() => { if (autoStep(game, opp, level)) after(); else { render(); autoFinish(); } }, game.taking ? 1200 : 650);
    }

    // соперник берёт, а подкинуть нечего: «Забирай» нажимается само (метку «Соперник берёт» видно)
    function autoFinish() {
      if (!myTurnToAttack() || !game.taking || !game.table.length || game.hands[me].some(c => canAttack(game, c))) return;
      later(done, 1200);
    }

    // Подсказки (слова и подсветка подходящих карт) - только на самом лёгком уровне; на остальных - только кнопки
    const hints = () => level === 'easy' && !net;
    function refuse(el, text) {
      if (hints() || !motionOk()) { UI.toast(text); return; }
      el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); // карта коротко дрогнет
    }

    // Нажатие на карту: из руки - сыграть; неотбитая карта на столе - выбрать, какую бить
    function onCard(c, el) {
      if (!game || game.result) return;
      if (game.hands[me].includes(c)) return play(c, el);
      const pair = game.table.find(p => p.a === c);
      if (pair && !pair.d && myTurnToDefend()) { target = pair; render(); }
    }
    // true - карта сыграна здесь же (у гостя ход уходит хозяину и вернётся новым состоянием)
    function play(c, el) {
      if (isGuest() && net.waiting) return false;
      if (myTurnToAttack()) {
        if (!canAttack(game, c)) { refuse(el, game.table.length ? 'Подкинуть можно только карту того же достоинства, что на столе' : 'Сейчас так нельзя'); return false; }
        if (isGuest()) { sendAct({ t: 'a', k: c.k }); return false; }
        attack(game, c);
        after();
        return true;
      }
      if (myTurnToDefend()) {
        const pair = (target && !target.d && game.table.includes(target)) ? target : game.table.find(p => !p.d);
        if (!canDefend(game, c, pair)) { refuse(el, 'Этой картой не побить'); return false; }
        if (isGuest()) { sendAct({ t: 'd', k: c.k, i: game.table.indexOf(pair) }); return false; }
        defend(game, c, pair);
        target = null;
        after();
        return true;
      }
      return false;
    }
    /* ---------- перетаскивание карты из руки на стол ---------- */
    // На карту на столе - побить именно её; просто на стол - сходить или побить первую неотбитую
    // drag.lit - подсвеченное место, куда упадёт карта (меняется, только когда курсор перешёл на другое место)
    let drag = null, suppressClick = false;
    const dropAt = (x, y) => {
      const n = document.elementFromPoint(x, y); // сама карта под пальцем не мешает: у неё pointer-events: none
      const pairEl = n && n.closest('.dk-pair');
      return { felt: n && n.closest('.dk-felt'), pairEl, pair: pairEl && game ? game.table[+pairEl.dataset.i] : null };
    };
    function markDrop() {
      if (!drag) return;
      drag.raf = 0;
      const at = dropAt(drag.px, drag.py);
      const el = at.pairEl && !at.pair.d && myTurnToDefend() ? at.pairEl : at.felt || null;
      if (el === drag.lit) return;
      if (drag.lit) drag.lit.classList.remove('drop');
      if (el) el.classList.add('drop');
      drag.lit = el;
    }
    function dragMove(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < 8) return;
        drag.moved = true;
        drag.el.classList.add('dragging');
      }
      e.preventDefault();
      drag.el.style.translate = `${dx}px ${dy}px`;
      drag.px = e.clientX; drag.py = e.clientY;
      if (!drag.raf) drag.raf = requestAnimationFrame(markDrop); // поиск места - не чаще раза за кадр
    }
    function cancelDrag() {
      if (drag) { cancelAnimationFrame(drag.raf); if (drag.lit) drag.lit.classList.remove('drop'); }
      drag = null;
      window.removeEventListener('pointermove', dragMove);
      window.removeEventListener('pointerup', dragEnd);
      window.removeEventListener('pointercancel', dragEnd);
    }
    function dragEnd(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag;
      cancelDrag();
      if (!d.moved) return; // просто нажатие - сработает обычный click
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 60);
      const at = e.type === 'pointerup' && game ? dropAt(e.clientX, e.clientY) : {};
      if (at.felt && at.pair && !at.pair.d && myTurnToDefend()) target = at.pair;
      if (at.felt && play(d.c, d.el)) return; // сыграна: перерисовка унесла карту на стол
      // не сыграна: карта возвращается в руку
      const tr = d.el.style.translate;
      d.el.classList.remove('dragging');
      d.el.style.translate = '';
      if (tr && motionOk()) d.el.animate([{ translate: tr }, { translate: '0 0' }], { duration: 260, easing: EASE });
    }
    root.addEventListener('pointerdown', e => {
      if (e.button !== 0 || drag || !game || game.result) return;
      const el = e.target.closest && e.target.closest('.dk-hand .dk-card');
      const c = el && elCard.get(el);
      if (!c || !(myTurnToAttack() || myTurnToDefend())) return;
      drag = { el, c, id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      window.addEventListener('pointermove', dragMove, { passive: false });
      window.addEventListener('pointerup', dragEnd);
      window.addEventListener('pointercancel', dragEnd);
    });
    // после перетаскивания браузер ещё пришлёт click - он уже не нужен
    root.addEventListener('click', e => { if (suppressClick) { e.stopPropagation(); e.preventDefault(); } }, true);

    // «Бито» (всё отбито - жмут оба) или «Забирай» (жмёт атакующий, когда соперник берёт)
    const canDone = () => !!game && !game.result && game.table.length > 0 &&
      (game.taking ? myTurnToAttack() : allBeaten(game) && !game.ok[me]);
    function done() {
      if (!canDone()) return;
      if (isGuest()) { sendAct({ t: 'pass' }); return; }
      pressDone(game, me);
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
          h('p', { class: 'muted' }, 'Отправьте код другу: «Дурак» → «Друг» → «Войти по коду».'),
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

    /* ---------- минута на ход ---------- */
    // Ход человека (ваш или друга) ограничен минутой; бота не ждём. Время ведёт хозяин партии, гость видит присланное
    let deadline = 0, turnKey = '', timerId = null;
    function syncTimer() {
      const g = game;
      if (isGuest()) return;
      if (!g || g.result) { deadline = 0; return; }
      if (g.id !== timerId) { timerId = g.id; turnKey = ''; } // новая раздача - отсчёт заново
      const who = actor(g);
      if (who !== me && !(net && who === opp && !g.legacy)) { deadline = 0; turnKey = ''; return; }
      const key = g.ver + ':' + who;
      if (key !== turnKey) { turnKey = key; deadline = Date.now() + TURN_MS; }
    }
    const currentDeadline = () => (isGuest() ? (game && game.deadline) || 0 : deadline);
    const clock = ms => { const sec = Math.ceil(ms / 1000); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
    // текст отсчёта меняется раз в секунду - пишем, только когда изменился
    function paintTimer(el, dl) {
      const left = Math.max(0, dl - Date.now()), text = clock(left);
      if (el.lastChild.textContent !== text) el.lastChild.textContent = text;
      el.classList.toggle('low', left < 10000);
    }
    function timeUp(p) {
      const g = game;
      g.result = p === me ? 'lose' : 'win';
      g.timeout = p;
      g.ver++;
      after();
    }
    const ticker = setInterval(() => {
      if (!alive || !game || game.result) return;
      const dl = currentDeadline();
      if (!dl) return;
      const el = root.querySelector('.dk-timer');
      if (el) paintTimer(el, dl);
      if (!isGuest() && Date.now() > dl) { const who = actor(game); if (who != null) timeUp(who); }
    }, 250);

    /* ---------- анимации: карты летят с прежнего места на новое ---------- */
    const motionOk = () => U.motion() === 'full' && typeof Element.prototype.animate === 'function';
    const EASE = 'cubic-bezier(.2,.75,.25,1)';
    const centerOf = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
    // Что было на экране при прошлой отрисовке стола: партия, номер хода, сколько карт у соперника и в отбое, где стоял каждая карта
    let shown = null;
    function snapshot() {
      if (!game || !motionOk()) return null;
      const cards = new Map();
      if (shown) cardEls.forEach((el, c) => {
        if (!el.isConnected) return;
        const p = centerOf(el);
        cards.set(c, { x: p.x, y: p.y, w: el.offsetWidth, el, table: shown.table.has(c) });
      });
      return Object.assign({ cards }, shown);
    }
    // Карта, которая ушла со стола (в отбой или в руку соперника), летит туда копией
    function ghost(s, to, scale, delay) {
      const el = s.el.cloneNode(true);
      el.removeAttribute('title');
      el.className = s.el.className.replace(/\b(ok|dim|shake|dragging)\b/g, '') + ' dk-ghost';
      el.style.cssText = '';
      el.style.setProperty('--cw', s.w + 'px');
      Object.assign(el.style, { left: (s.x - s.w / 2) + 'px', top: (s.y - s.w * 0.7) + 'px' });
      document.body.appendChild(el);
      const a = el.animate([
        { translate: '0 0', scale: '1', rotate: '0deg', opacity: 1 },
        { translate: `${to.x - s.x}px ${to.y - s.y}px`, scale: String(scale), rotate: (Math.random() * 40 - 20).toFixed(0) + 'deg', opacity: 0.15 },
      ], { duration: 460, delay, easing: EASE, fill: 'both' });
      a.onfinish = a.oncancel = () => el.remove();
    }
    function animateFrom(snap) {
      if (!snap || !game || !motionOk()) return;
      const g = game;
      // новая раздача - новый номер; хозяин старой версии номера не шлёт - тогда счётчик ходов начался заново
      const fresh = snap.ver == null || (g.id != null ? snap.id !== g.id : g.ver < snap.ver);
      const w = parseFloat(root.style.getPropertyValue('--dk-w')) || 96;
      // сначала все замеры, потом все анимации: запуск анимации сбрасывает раскладку, замер после него стоил бы пересчёта
      const deckAt = centerOf(root.querySelector('.dk-stack') || root.querySelector('.dk-trump-only'));
      const oppAt = centerOf(root.querySelector('.dk-backs'));
      const outAt = centerOf(root.querySelector('.dk-out') || root.querySelector('.dk-side'));
      const onScreen = [];
      cardEls.forEach((el, c) => { if (el.isConnected) onScreen.push({ el, c, now: centerOf(el), nw: el.offsetWidth || w }); });
      const backs = [...root.querySelectorAll('.dk-backs .dk-card')];
      const added = fresh ? backs.length : Math.max(0, backs.length - snap.opp);
      const newBacks = deckAt ? backs.slice(backs.length - added).map(el => ({ el, now: centerOf(el) })) : [];
      const tableNow = new Set(tableCards(g));
      let drawn = 0;
      onScreen.forEach(({ el, c, now, nw }) => {
        let from = fresh ? null : snap.cards.get(c), delay = 0, spin = 0;
        if (!from) {
          // новая на экране: в руку - из колоды, на стол - из руки соперника
          const toHand = g.hands[me].includes(c) || c === g.trumpCard;
          const src = toHand ? deckAt : oppAt;
          if (!src) return;
          from = { x: src.x, y: src.y, w: nw * 0.75 };
          if (toHand) delay = Math.min(6, drawn++) * 70;
          else spin = Math.random() * 30 - 15;
        } else {
          if (Math.abs(from.x - now.x) < 2 && Math.abs(from.y - now.y) < 2 && Math.abs(from.w - nw) < 2) return;
          if (tableNow.has(c) && !from.table) spin = Math.random() * 30 - 15; // брошена на стол
        }
        el.animate([
          { translate: `${from.x - now.x}px ${from.y - now.y}px`, scale: String(from.w / nw), rotate: spin.toFixed(0) + 'deg' },
          { translate: '0 0', scale: '1', rotate: '0deg' },
        ], { duration: 440, delay, easing: EASE, fill: 'backwards' });
      });
      if (!fresh) {
        // карты, которых больше нет на экране: «бито» - в отбой, иначе их забрал соперник
        const toOut = g.outCards.length > snap.out;
        let k = 0;
        snap.cards.forEach((s, c) => {
          const el = cardEls.get(c);
          if (el && el.isConnected) return;
          const out = toOut && s.table;
          const to = out ? outAt : oppAt;
          if (to) ghost(s, to, (out ? 0.8 : 0.5) * w / s.w, Math.min(6, k++) * 45);
        });
      }
      // рубашки, которые соперник добрал из колоды
      newBacks.forEach(({ el, now }, i) => {
        el.animate([{ translate: `${deckAt.x - now.x}px ${deckAt.y - now.y}px`, opacity: 0.4 }, { translate: '0 0', opacity: 1 }],
          { duration: 420, delay: (fresh ? i * 70 + 35 : i * 70), easing: EASE, fill: 'backwards' });
      });
    }

    function render() {
      if (!alive) return;
      const snap = snapshot();
      if (drag) cancelDrag(); // карта под пальцем встанет на своё место: placed() снимет сдвиг
      root.innerHTML = '';
      if (!game) { shown = null; root.className = 'dk'; root.removeAttribute('style'); if (net) renderRoom(); else renderSetup(); return; }
      root.className = 'dk dk-game';
      const g = game;
      syncTimer();
      const waits = actor(g);
      const myTurn = waits === me;
      let status = null;
      const actionsEl = [], marks = [];
      if (!g.result && !g.taking && allBeaten(g)) {
        // всё отбито: «Бито» жмут оба, атакующий может и подкинуть
        if (!g.ok[me]) actionsEl.push(h('button', { class: 'btn primary big', onClick: done }, 'Бито'));
        else marks.push(h('span', { class: 'dk-mark' }, 'Ждём соперника…'));
        if (g.ok[opp] && !g.ok[me] && !g.legacy) marks.push(h('span', { class: 'dk-mark ok' }, ic(G.check), h('span', null, 'Соперник: бито')));
        if (hints() && !g.ok[me]) status = g.attacker === me ? 'Соперник отбился. Подкиньте карту или нажмите «Бито»' : 'Вы отбились. Нажмите «Бито»';
      } else if (myTurnToAttack()) {
        if (hints()) status = !g.table.length ? 'Ваш ход: выберите карту' : g.taking ? 'Соперник берёт. Можно подкинуть ещё' : null;
        if (g.taking && g.table.length) actionsEl.push(h('button', { class: 'btn primary big', onClick: done }, 'Забирай'));
      } else if (myTurnToDefend()) {
        if (hints()) status = 'Отбивайтесь или нажмите «Беру»';
        if (!g.taking) actionsEl.push(h('button', { class: 'btn big', onClick: take }, 'Беру'));
      }
      // минута на ход: отсчёт у того, кого ждём
      const dl = currentDeadline();
      const timerEl = dl && !g.result ? h('span', { class: 'dk-timer' }, ic(G.speed), h('span')) : null;
      if (timerEl) paintTimer(timerEl, dl);
      // в игре с другом чей ход видно и по подсветке, но коротко подписываем: соперник может долго думать
      if (!g.result && net) status = myTurn ? 'Ваш ход' : 'Ход соперника';

      const playable = c => (myTurnToAttack() ? canAttack(g, c) : myTurnToDefend() ? g.table.some(p => canDefend(g, c, p)) : false);

      // соперник: рубашки веером, имя и сколько карт; пока он думает - точки
      const who = net
        ? [h('i', { class: 'dk-online' + (net.online ? ' on' : ''), title: 'В сети' }), h('span', { textContent: net.peer || '?' })]
        : [h('span', null, LEVELS[level][0])];
      const oppN = g.hands[opp].length;
      const oppFan = h('div', { class: 'dk-backs' }, g.hands[opp].slice(0, 16).map((_, i, a) => {
        const el = back('mini');
        el.style.setProperty('--i', i - (a.length - 1) / 2);
        return el;
      }));
      const oppTurn = !g.result && waits === opp;
      const oppBox = h('div', { class: 'dk-opp' + (oppTurn ? ' turn' : '') }, oppFan,
        h('span', { class: 'dk-who' }, who, h('b', null, String(oppN)), oppTurn ? (timerEl || h('span', { class: 'dk-dots' }, h('i'), h('i'), h('i'))) : null));

      let tail;
      if (!net) tail = g.result ? null : h('button', { class: 'btn ghost small', onClick: reset }, 'Новая игра');
      else if (!g.result) tail = h('button', { class: 'btn ghost small', onClick: askLeave }, 'Выйти из игры');

      // слева колода: козырь лежит поперёк под стопкой, на стопке - сколько карт осталось; справа - отбой
      const deckBox = h('div', { class: 'dk-deck' },
        g.deck.length
          ? h('div', { class: 'dk-stack' }, placed(g.trumpCard, 'small dk-trump'), g.deck.length > 1 ? back('small dk-pile', g.deck.length) : null)
          : h('div', { class: 'dk-trump-only', title: I18n.tr('Козырь') }, suitIcon(g.trump), h('span', { class: 'muted small' }, 'Козырь')));
      const outBox = h('div', { class: 'dk-side' }, g.outCards.length ? h('div', { class: 'dk-out', title: I18n.tr('Бито') + ': ' + g.outCards.length },
        [0, 1, 2].slice(0, Math.min(3, Math.ceil(g.outCards.length / 4))).map(k => back('small dk-out-' + k)),
        h('span', { class: 'dk-count' }, String(g.outCards.length))) : null);

      const table = h('div', { class: 'dk-table' + (g.table.length ? '' : ' empty') + (g.taking ? ' taking' : '') },
        g.table.map((p, i) => h('div', { class: 'dk-pair' + (p === target ? ' target' : ''), dataset: { i: String(i) } }, placed(p.a), p.d ? placed(p.d, 'dk-cover') : null)));
      // кто-то нажал «Беру»: заметная метка у кнопок, пока ход не закончен
      const takeMark = g.taking && !g.result
        ? h('div', { class: 'dk-take' }, ic(G.down), h('span', null, g.attacker === me ? 'Соперник берёт' : 'Вы берёте'))
        : null;

      // итог партии - поверх стола
      let result = null;
      if (g.result) {
        const title = g.result === 'win' ? 'Вы выиграли!' : g.result === 'lose' ? 'Вы остались в дураках' : 'Ничья';
        const why = g.timeout === me ? 'Время на ход вышло' : g.timeout === opp ? 'У соперника вышло время' : null;
        let btns;
        if (!net) btns = [h('button', { class: 'btn primary big', onClick: () => deal(false) }, 'Сыграть ещё'), h('button', { class: 'btn big', onClick: reset }, 'Сменить колоду')];
        else if (net.role === 'host') btns = [h('button', { class: 'btn primary big', onClick: () => deal(false) }, 'Сыграть ещё'), h('button', { class: 'btn ghost', onClick: leaveRoom }, 'Выйти из игры')];
        else btns = [h('span', { class: 'muted small' }, 'Новую партию начнёт соперник'), h('button', { class: 'btn ghost', onClick: leaveRoom }, 'Выйти из игры')];
        result = h('div', { class: 'dk-result ' + g.result }, h('div', { class: 'dk-status end' }, title), why ? h('div', { class: 'muted' }, why) : null,
          h('div', { class: 'row gap wrap dk-result-btns' }, btns));
      }

      const hand = h('div', { class: 'dk-hand' + (myTurn ? ' turn' : '') }, g.hands[me].map((c, i, a) => {
        // какой картой можно ходить, подсвечиваем только на «Безобидном»
        const el = placed(c, g.result || !hints() ? '' : playable(c) ? 'ok' : 'dim');
        el.style.setProperty('--i', i - (a.length - 1) / 2);
        return el;
      }));

      root.append(
        h('div', { class: 'dk-top' }, oppBox, tail),
        h('div', { class: 'dk-felt' }, deckBox, table, outBox, result),
        h('div', { class: 'dk-bar' }, myTurn ? timerEl : null, takeMark, marks, status ? h('span', { class: 'dk-status' }, status) : null, actionsEl),
        hand);
      fit();
      animateFrom(snap);
      shown = { id: g.id, ver: g.ver, opp: g.hands[opp].length, out: g.outCards.length, table: new Set(tableCards(g)) };
    }

    // Размер карт - по окну: стол целиком помещается по высоте, рука - по ширине.
    // force=false (изменился размер) - пересчёт, только если размер правда другой
    const sc = container.closest('#board-scroll');
    let lastSize = '';
    function fit(force = true) {
      if (!game || !root.isConnected) return;
      const top = container.parentElement && container.parentElement.querySelector('.battle-top');
      const viewH = sc ? sc.clientHeight : window.innerHeight;
      const W = root.clientWidth || container.clientWidth;
      const size = W + 'x' + viewH;
      if (!force && size === lastSize) return;
      lastSize = size;
      const above = top ? root.getBoundingClientRect().top - top.getBoundingClientRect().top : 0;
      const H = Math.max(320, viewH - above - 24);
      // по высоте: соперник (0.7w) + стол (не меньше 1.6w) + рука (1.4w) + кнопки и отступы;
      // по ширине: делитель плавно растёт от телефона (рука внахлёст, карты крупнее) к широкому окну
      const div = 5.2 + 5.3 * U.clamp((W - 480) / 420, 0, 1);
      const w = Math.round(U.clamp(Math.min((H - 168) / 3.7, W / div), 44, 140));
      root.style.setProperty('--dk-w', w + 'px');
      root.style.setProperty('--dk-h', H + 'px');
      root.classList.toggle('tiny', w < 78);
      root.classList.toggle('narrow', W < 560);
      // веер руки (рука во всю ширину, внутри 12px по краям): карты заходят друг на друга, только если иначе не помещаются
      const hand = root.querySelector('.dk-hand');
      const n = hand ? hand.children.length : 0;
      if (n > 1) {
        const step = U.clamp((W - 24 - w) / (n - 1), 6, w + 10);
        hand.style.setProperty('--step', step.toFixed(1) + 'px');
        hand.style.setProperty('--tilt', Math.min(3.2, 20 / n).toFixed(2) + 'deg');
      }
      // стол: пары в один ряд, а если не влезают - карты на столе мельче (на узком экране - два ряда)
      const table = root.querySelector('.dk-table');
      if (table) {
        const pairs = Math.max(1, table.children.length);
        const tw = table.clientWidth, th = table.clientHeight;
        const PAIR_W = 1.8, PAIR_H = 2.05; // пара с накрывающей картой - в ширинах карты
        let t = Math.min(w, tw / (pairs * PAIR_W), th / PAIR_H);
        if (t < w * 0.7 && pairs > 2) t = Math.max(t, Math.min(w, tw / (Math.ceil(pairs / 2) * PAIR_W), th / (2 * PAIR_H)));
        table.style.setProperty('--dk-tw', Math.max(34, Math.floor(t)) + 'px');
      }
    }
    // ширина - по контейнеру, высота окна - по области прокрутки; пересчёт - в следующем кадре
    // (fit меняет высоту стола, и пересчёт прямо в наблюдателе зациклил бы его в том же кадре)
    let fitFrame = 0;
    const ro = typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => { if (!fitFrame) fitFrame = requestAnimationFrame(() => { fitFrame = 0; fit(false); }); })
      : null;
    if (ro) { ro.observe(container); if (sc) ro.observe(sc); }

    function onKey(e) {
      if (U.isTyping(e.target) || !game) return false;
      if (e.key === 'Enter' || e.key === ' ') {
        if (canDone()) { done(); return true; }
        if (myTurnToDefend()) { take(); return true; }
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
        clearInterval(ticker);
        cancelDrag();
        if (ro) ro.disconnect();
        cancelAnimationFrame(fitFrame);
        dropNet();
        container.innerHTML = '';
      },
    };
  }

  // mount - для «Битвы»; остальное нужно автотестам движка
  return { mount, online, confirmLeave, newGame, autoStep, beats, allocate, buildDeck, check, buildGroups, pressDone, finishIfDecided, actor, canAttack };
})();
