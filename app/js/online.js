'use strict';

const Online = (() => {
  const SERVER = 'https://easytierlister.bothost.tech';
  const NAME_MAX = 24;
  const IMG_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;

  function base() {
    try {
      const o = localStorage.getItem('etl-online-url');
      if (o && /^https?:\/\/[^/]+$/.test(o)) return o;
    } catch (e) {  }
    if (typeof Sync !== 'undefined' && Sync.Tg.available) return location.origin;
    return SERVER;
  }

  const cleanName = v => String(v || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);

  async function call(path, body, signal) {
    let r;
    try {
      r = await fetch(base() + '/api/room/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      const err = new Error(I18n.tr('No connection to the game server')); err.code = 'offline'; throw err;
    }
    let j = null;
    try { j = await r.json(); } catch (e) {  }
    if (!r.ok) {
      const err = new Error((j && j.error) || ('HTTP ' + r.status));
      err.status = r.status; err.code = (j && j.code) || '';
      throw err;
    }
    return j || {};
  }

  function errorText(e) {
    const map = {
      not_found: 'Room not found. Check the code', full: 'Two players are already in this room', rate: 'Too many attempts, wait a few minutes',
      busy: 'The game server is busy, try again later', too_big: 'The deck is too large', offline: 'No connection to the game server',
    };
    return I18n.tr(map[e && e.code] || (e && e.message) || 'Error');
  }

  function connect({ code, token }, onEvent, onPeer) {
    let after = 0, alive = true, ctrl = null, fails = 0;

    const bye = () => {
      if (!alive) return;
      alive = false;
      try { fetch(base() + '/api/room/leave', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ code, token }) }); } catch (e) {  }
    };
    window.addEventListener('pagehide', bye);
    (async () => {
      while (alive) {
        try {
          ctrl = new AbortController();
          const j = await call('poll', { code, token, after }, ctrl.signal);
          if (!alive) break;
          fails = 0;
          if (j.peer) onPeer(j.peer);
          for (const e of j.events || []) {
            if (!e || typeof e.seq !== 'number') continue;
            after = Math.max(after, e.seq);
            onEvent(e.m);
          }
          if (j.closed) { alive = false; onEvent({ t: 'closed' }); }
        } catch (e) {
          if (!alive) break;
          if (e.status === 404 || e.status === 403) { alive = false; onEvent({ t: 'closed' }); break; }
          fails++;
          if (fails > 1) onPeer(null);
          await new Promise(r => setTimeout(r, Math.min(8000, 700 * fails)));
        }
      }
    })();
    return {
      send: msg => call('send', { code, token, msg }),
      close: () => {
        window.removeEventListener('pagehide', bye);
        if (!alive) return;
        alive = false;
        if (ctrl) ctrl.abort();
        call('leave', { code, token }).catch(() => {});
      },
    };
  }

  async function thumb(src, w = 180, hh = 252, q = 0.72) {
    if (!src) return '';
    try {
      const im = await Img.load(src, { cors: true, timeout: 5000 });
      const c = document.createElement('canvas');
      c.width = w; c.height = hh;
      Img.drawCover(c.getContext('2d'), im, 0, 0, w, hh);
      return c.toDataURL('image/jpeg', q);
    } catch (e) { return ''; }
  }

  async function packDeck(b, cards) {
    const faces = {};
    const ids = [...new Set(cards.map(c => c.id))];
    const [back] = await Promise.all([
      b.cover ? Img.url(b.cover).then(thumb) : '',
      ...ids.map(async id => {
        const it = b.items[id];
        faces[id] = { t: String((it && it.title) || '').slice(0, 120), img: await thumb(await Img.srcFor(it)) };
      }),
    ]);
    return { cards: cards.map(c => [c.id, c.rank, c.suit]), faces, back };
  }

  function parseDeck(d) {
    if (!d || !Array.isArray(d.cards) || d.cards.length < 4 || d.cards.length > 52) return null;
    const cards = [];
    for (let k = 0; k < d.cards.length; k++) {
      const x = d.cards[k];
      if (!Array.isArray(x) || typeof x[0] !== 'string' || !x[0] || x[0].length > 80) return null;
      const rank = x[1], suit = x[2];
      if (!Number.isInteger(rank) || rank < 0 || rank > 12 || !Number.isInteger(suit) || suit < 0 || suit > 3) return null;
      cards.push({ id: x[0], rank, suit, v: 14 - rank, k });
    }
    const src = d.faces && typeof d.faces === 'object' ? d.faces : {};
    const faces = new Map();
    for (const c of cards) {
      if (faces.has(c.id)) continue;
      const f = Object.prototype.hasOwnProperty.call(src, c.id) ? src[c.id] : null;
      faces.set(c.id, {
        t: f && typeof f.t === 'string' ? f.t.slice(0, 120) : '',
        img: f && typeof f.img === 'string' && f.img.length < 400000 && IMG_RE.test(f.img) ? f.img : '',
      });
    }
    const back = typeof d.back === 'string' && d.back.length < 400000 && IMG_RE.test(d.back) ? d.back : '';
    return { cards, faces, back };
  }

  return { call, connect, packDeck, parseDeck, cleanName, errorText, NAME_MAX };
})();

