'use strict';
/*
  Умный фильтр.
  Синтаксис (можно комбинировать, пробел = И):
    слово            - поиск в названии, заметке, тегах, ссылках (с поправкой на опечатки)
    "точная фраза"   - фраза целиком
    -слово / !слово  - исключить
    #тег  tag:тег    - есть тег (по началу названия), #"тег с пробелами"
    tier:S  тир:S,A  - в тире (tier:none - неразобранные)
    has:link|note|image|tag|battle   no:...   (есть:ссылка, нет:заметка)
    site:youtube     - ссылка на сайт/сервис
    rating>1100  wins>=3  losses<2  battles=0   (рейтинг, победы, поражения, битвы)
    title:слово  note:слово  - искать только в названии / заметке
    A | B   или  A OR B  /  A ИЛИ B  - любое из условий
*/
const Filter = (() => {
  const KEY_ALIASES = {
    tier: 'tier', 'тир': 'tier', t: 'tier', 'место': 'tier',
    tag: 'tag', 'тег': 'tag', tags: 'tag', 'теги': 'tag',
    has: 'has', 'есть': 'has', is: 'has',
    no: 'no', 'нет': 'no', 'без': 'no',
    site: 'site', 'сайт': 'site', link: 'site', 'ссылка': 'site', url: 'site',
    rating: 'rating', 'рейтинг': 'rating', elo: 'rating', 'эло': 'rating',
    wins: 'wins', 'победы': 'wins', 'побед': 'wins',
    losses: 'losses', 'поражения': 'losses',
    battles: 'battles', 'битвы': 'battles', 'боев': 'battles',
    title: 'title', 'название': 'title', name: 'title', 'имя': 'title',
    note: 'note', 'заметка': 'note', 'описание': 'note', 'почему': 'note',
  };
  const HAS_ALIASES = {
    link: 'link', links: 'link', 'ссылка': 'link', 'ссылки': 'link', url: 'link',
    note: 'note', 'заметка': 'note', 'описание': 'note', 'текст': 'note',
    image: 'image', img: 'image', 'картинка': 'image', 'фото': 'image', 'обложка': 'image', pic: 'image',
    tag: 'tag', tags: 'tag', 'тег': 'tag', 'теги': 'tag',
    battle: 'battle', 'битва': 'battle', 'рейтинг': 'battle',
  };
  const NUM_KEYS = new Set(['rating', 'wins', 'losses', 'battles']);
  const POOL_WORDS = new Set(['none', 'pool', 'нет', 'неразобрано', 'неразобранное', 'без', '-']);

  function tokenize(q) {
    const out = [];
    let i = 0;
    while (i < q.length) {
      while (i < q.length && /\s/.test(q[i])) i++;
      if (i >= q.length) break;
      let tok = '', qpos = -1, inQ = false;
      while (i < q.length && (inQ || !/\s/.test(q[i]))) {
        if (q[i] === '"' || q[i] === '«' || q[i] === '»') {
          if (qpos < 0) qpos = tok.length;
          inQ = q[i] === '"' ? !inQ : q[i] === '«';
        } else tok += q[i];
        i++;
      }
      out.push({ raw: tok, quoted: qpos === 0 || (qpos === 1 && /^[-!]/.test(tok)) });
    }
    return out;
  }

  function parseTerm(tk) {
    let raw = tk.raw;
    let neg = false;
    if (raw.length > 1 && (raw[0] === '-' || raw[0] === '!')) { neg = true; raw = raw.slice(1); }
    if (!raw) return null;
    if (tk.quoted) return { type: 'text', v: U.norm(raw), neg, exact: true };
    if (raw[0] === '#' && raw.length > 1) return { type: 'tag', v: U.norm(raw.slice(1)), neg };
    const m = /^([a-zа-яё]+)(:|>=|<=|>|<|=)(.*)$/i.exec(raw);
    if (m) {
      const key = KEY_ALIASES[U.norm(m[1])];
      const op = m[2], val = m[3];
      if (key && NUM_KEYS.has(key) && op !== ':' && val !== '' && !isNaN(+val)) return { type: 'num', key, op, v: +val, neg };
      if (key && NUM_KEYS.has(key) && op === ':' && val !== '' && !isNaN(+val)) return { type: 'num', key, op: '=', v: +val, neg };
      if (key && op === ':' && val !== '') {
        if (key === 'has' || key === 'no') {
          const what = HAS_ALIASES[U.norm(val)] || U.norm(val);
          return { type: 'has', v: what, neg: key === 'no' ? !neg : neg };
        }
        if (key === 'tier') return { type: 'tier', v: val.split(',').map(U.norm).filter(Boolean), neg };
        if (key === 'tag') return { type: 'tag', v: U.norm(val), neg };
        if (key === 'site') return { type: 'site', v: U.norm(val), neg };
        if (key === 'title' || key === 'note') return { type: 'field', key, v: U.norm(val), neg };
      }
    }
    return { type: 'text', v: U.norm(raw), neg };
  }

  function parse(q) {
    const tokens = tokenize(q || '');
    const groups = [[]];
    for (const tk of tokens) {
      if (!tk.quoted && (tk.raw === '|' || tk.raw === 'OR' || tk.raw === 'ИЛИ' || tk.raw === 'или' || tk.raw === 'or')) { groups.push([]); continue; }
      // поддержка "a|b" без пробелов
      if (!tk.quoted && tk.raw.includes('|') && tk.raw.length > 1) {
        const parts = tk.raw.split('|');
        parts.forEach((p, i) => { if (i > 0) groups.push([]); const t = parseTerm({ raw: p, quoted: false }); if (t) groups[groups.length - 1].push(t); });
        continue;
      }
      const t = parseTerm(tk);
      if (t) groups[groups.length - 1].push(t);
    }
    const alts = groups.filter(g => g.length);
    return { alts, empty: alts.length === 0 };
  }

  function fuzzyWord(word, hayWords) {
    if (word.length < 4) return false;
    const max = word.length >= 7 ? 2 : 1;
    for (const w of hayWords) {
      if (Math.abs(w.length - word.length) > max + 2) continue;
      if (U.levenshtein(word, w.slice(0, word.length + 1), max) <= max) return true;
      if (U.levenshtein(word, w, max) <= max) return true;
    }
    return false;
  }

  // Контекст для элемента: подготовленные строки (кэшируем на время одного прогона)
  function prep(item, ctx) {
    const tagNames = item.tags.map(id => { const t = ctx.tagsById[id]; return t ? U.norm(t.name) : ''; }).filter(Boolean);
    const title = U.norm(item.title);
    const note = U.norm(item.note);
    const links = item.links.map(l => U.norm(l.url + ' ' + (l.title || '') + ' ' + U.linkInfo(l.url).service));
    const tierLabel = ctx.tierOf[item.id] != null ? U.norm(ctx.tierOf[item.id]) : null;
    const hay = [title, note, tagNames.join(' '), links.join(' '), tierLabel || ''].join(' \u0001 ');
    const words = (title + ' ' + tagNames.join(' ')).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    return { title, note, tagNames, links, tierLabel, hay, words };
  }

  function testTerm(t, item, p) {
    switch (t.type) {
      case 'text': {
        if (p.hay.includes(t.v)) return true;
        if (t.exact) return false;
        const parts = t.v.split(' ');
        if (parts.length > 1) return parts.every(x => p.hay.includes(x) || fuzzyWord(x, p.words));
        return fuzzyWord(t.v, p.words);
      }
      case 'field': return (t.key === 'title' ? p.title : p.note).includes(t.v);
      case 'tag': return p.tagNames.some(n => n === t.v || n.startsWith(t.v));
      case 'tier':
        return t.v.some(v => (POOL_WORDS.has(v) ? p.tierLabel == null : p.tierLabel === v));
      case 'site': return p.links.some(l => l.includes(t.v));
      case 'has':
        switch (t.v) {
          case 'link': return item.links.length > 0;
          case 'note': return !!item.note.trim();
          case 'image': return !!(item.image || item.imageUrl);
          case 'tag': return item.tags.length > 0;
          case 'battle': return item.battles > 0;
          default: return false;
        }
      case 'num': {
        const x = item[t.key] || 0;
        switch (t.op) {
          case '>': return x > t.v; case '<': return x < t.v;
          case '>=': return x >= t.v; case '<=': return x <= t.v;
          default: return x === t.v;
        }
      }
    }
    return true;
  }

  function makeCtx(board) {
    const tagsById = {};
    Store.get().tags.forEach(t => { tagsById[t.id] = t; });
    const tierOf = {};
    board.tiers.forEach(t => t.items.forEach(id => { tierOf[id] = t.label; }));
    return { tagsById, tierOf };
  }

  // Возвращает Set подходящих id (или null, если фильтр пуст)
  function run(q, board) {
    const parsed = typeof q === 'string' ? parse(q) : q;
    if (parsed.empty) return null;
    const ctx = makeCtx(board);
    const out = new Set();
    for (const id in board.items) {
      const item = board.items[id];
      const p = prep(item, ctx);
      const ok = parsed.alts.some(g => g.every(t => testTerm(t, item, p) !== t.neg));
      if (ok) out.add(id);
    }
    return out;
  }

  // Подсказки для последнего набираемого токена
  function suggest(q, board) {
    const m = /(\S*)$/.exec(q);
    const last = m ? m[1] : '';
    const neg = /^[-!]/.test(last) ? last[0] : '';
    const body = neg ? last.slice(1) : last;
    const out = [];
    const withPrefix = (prefix, val) => neg + prefix + (/\s/.test(val) ? '"' + val + '"' : val);
    const tags = Store.get().tags;

    if (body.startsWith('#') || /^(tag|тег):/i.test(body)) {
      const prefix = body.startsWith('#') ? '#' : body.slice(0, body.indexOf(':') + 1);
      const v = U.norm(body.slice(prefix.length).replace(/"/g, ''));
      const counts = {};
      Object.values(board.items).forEach(it => it.tags.forEach(t => { counts[t] = (counts[t] || 0) + 1; }));
      tags.filter(t => U.norm(t.name).startsWith(v)).sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0)).slice(0, 8)
        .forEach(t => out.push({ insert: withPrefix(prefix, t.name), label: '#' + t.name, hint: (counts[t.id] || 0) + ' на доске', color: t.color }));
    } else if (/^(tier|тир|место):/i.test(body)) {
      const prefix = body.slice(0, body.indexOf(':') + 1);
      board.tiers.forEach(t => out.push({ insert: withPrefix(prefix, t.label), label: 'тир ' + t.label, hint: t.items.length + ' шт.', color: t.color }));
      out.push({ insert: neg + prefix + 'none', label: 'неразобранные', hint: board.pool.length + ' шт.' });
    } else if (/^(has|no|есть|нет):/i.test(body)) {
      const prefix = body.slice(0, body.indexOf(':') + 1);
      [['link', 'есть ссылка'], ['note', 'есть описание'], ['image', 'есть картинка'], ['tag', 'есть теги'], ['battle', 'участвовал в битве']]
        .forEach(([k, l]) => out.push({ insert: neg + prefix + k, label: prefix + k, hint: l }));
    } else if (/^(site|сайт):/i.test(body)) {
      const prefix = body.slice(0, body.indexOf(':') + 1);
      const hosts = {};
      Object.values(board.items).forEach(it => it.links.forEach(l => { const s = U.linkInfo(l.url).host; if (s) hosts[s] = (hosts[s] || 0) + 1; }));
      Object.entries(hosts).sort((a, b) => b[1] - a[1]).slice(0, 8).forEach(([hst, n]) => out.push({ insert: neg + prefix + hst.split('.')[0], label: hst, hint: n + ' ссылок' }));
    } else if (!q.trim()) {
      [['#', 'по тегу'], ['tier:', 'по тиру'], ['has:link', 'со ссылкой'], ['no:note', 'без описания'], ['rating>1100', 'по рейтингу битв'], ['site:', 'по сайту'], ['"', 'точная фраза']]
        .forEach(([ins, hint]) => out.push({ insert: ins, label: ins, hint, partial: true }));
    }
    return { token: last, items: out };
  }

  return { parse, run, suggest, tokenize };
})();
