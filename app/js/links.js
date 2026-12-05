'use strict';

const Links = (() => {
  const { h } = U;

  const MUSIC = new Set(['spotify', 'apple-music', 'youtube-music', 'yandex-music', 'soundcloud', 'deezer']);
  const WEB = { id: 'web', name: 'Other sites' };
  const named = s => ({ id: s.id, name: I18n.tr(s.name) });
  function service(url) {
    const id = U.linkInfo(url).id;
    return named(U.linkServices().find(s => s.id === id) || WEB);
  }

  const list = () => U.linkServices().concat([WEB]).map(named);

  const FIELDS = [
    ['artist', 'Artist or author'],
    ['album', 'Album'],
    ['label', 'Label'],
    ['genre', 'Genre'],
    ['duration', 'Duration'],
    ['description', 'Description'],
  ];

  const GAME_LABELS = { artist: 'Developer', label: 'Publisher' };
  const fieldLabel = (k, svc) => I18n.tr((svc === 'steam' && GAME_LABELS[k]) || (FIELDS.find(x => x[0] === k) || [k, k])[1]);

  function defaults(svc) {
    const music = MUSIC.has(svc);
    return { cover: true, date: music || svc === 'steam', withArtist: music, note: music ? ['album'] : [] };
  }
  const saved = svc => ((Store.get().settings.linkChoices || {})[svc]) || null;
  const choiceFor = svc => saved(svc) || defaults(svc);
  function saveChoice(svc, c) {
    const all = Object.assign({}, Store.get().settings.linkChoices);
    if (c) all[svc] = c; else delete all[svc];
    Store.setSyncedSetting('linkChoices', all);
  }

  const clean = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

  function normDate(s) {
    const t = clean(s);
    const iso = /^\d{4}(?:-\d{2}(?:-\d{2})?)?/.exec(t);
    const d = iso && U.parseDate(iso[0]);
    if (d) return d;
    const w = t.replace(/,/g, ' ').replace(/\s+/g, ' ').toLowerCase();
    const mon = x => MONTHS.indexOf(String(x).slice(0, 3)) + 1;
    let m = /^(\d{1,2}) ([a-z]+)\.? (\d{4})$/.exec(w) || /^([a-z]+)\.? (\d{1,2}) (\d{4})$/.exec(w);
    if (m) {
      const [day, x] = /^\d/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]];
      if (mon(x)) return U.parseDate(day + '.' + mon(x) + '.' + m[3]) || m[3];
    }
    m = /^([a-z]+)\.? (\d{4})$/.exec(w);
    if (m && mon(m[1])) return U.parseDate(mon(m[1]) + '.' + m[2]) || m[2];
    const y = /\b(1[89]\d\d|20\d\d)\b/.exec(t);
    return y ? y[1] : '';
  }

  const splitBy = t => { const p = /^(.*)\s+by\s+(.+)$/i.exec(t); return p ? [p[1], p[2]] : null; };

  function normDuration(v) {
    if (v == null || v === '') return '';
    let sec = null;
    if (typeof v === 'number' || /^\d+$/.test(String(v))) sec = +v;
    else {
      const m = /^P(?:T)?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i.exec(String(v).trim());
      if (m) sec = (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + Math.round(+m[3] || 0);
    }
    if (sec == null || !sec) return '';
    const hh = Math.floor(sec / 3600), mm = Math.floor(sec % 3600 / 60), ss = sec % 60;
    return (hh ? hh + ':' + String(mm).padStart(2, '0') : mm) + ':' + String(ss).padStart(2, '0');
  }
  const nameOf = v => (Array.isArray(v) ? v.map(nameOf).filter(Boolean).join(', ') : v && typeof v === 'object' ? clean(v.name || v['@value'] || '') : clean(v));
  const textOf = v => (Array.isArray(v) ? textOf(v[0]) : v && typeof v === 'object' ? clean(v['@value'] || '') : clean(v));
  const imgOf = v => (Array.isArray(v) ? imgOf(v[0]) : v && typeof v === 'object' ? imgOf(v.url || v.contentUrl || '') : clean(v));

  const LD_TYPES = /^(MusicRecording|MusicAlbum|MusicComposition|VideoObject|Movie|TVSeries|TVEpisode|VideoGame|Book|CreativeWork|Product|Recipe|Article|NewsArticle|BlogPosting)$/;
  function fromLd(blocks) {
    const found = [];
    const walk = o => {
      if (!o || typeof o !== 'object' || found.length > 20) return;
      if (Array.isArray(o)) { o.forEach(walk); return; }
      const t = [].concat(o['@type'] || []);
      if (t.some(x => LD_TYPES.test(String(x)))) found.push(o);
      if (o['@graph']) walk(o['@graph']);
    };
    for (const s of blocks || []) { try { walk(JSON.parse(s)); } catch (e) {  } }
    const o = found[0];
    if (!o) return {};
    return {
      title: textOf(o.name || o.headline || ''),
      artist: nameOf(o.byArtist || o.author || o.creator || o.director),
      album: nameOf(o.inAlbum),
      label: nameOf(o.recordLabel || (o.inAlbum && o.inAlbum.recordLabel)),
      date: normDate(textOf(o.datePublished || o.uploadDate || o.releaseDate || o.dateCreated || '')),
      duration: normDuration(o.duration || (o.timeRequired) || ''),
      genre: nameOf(o.genre),
      description: textOf(o.description || ''),
      cover: imgOf(o.image || o.thumbnailUrl),
    };
  }

  function fromPage(url, raw, svc) {
    const m = raw.meta || {};
    const g = (...keys) => { for (const k of keys) if (m[k]) return clean(m[k]); return ''; };
    const ld = fromLd(raw.jsonld);
    const rec = {
      title: ld.title || g('og:title', 'twitter:title') || clean(raw.title),
      artist: ld.artist || g('music:musician_description', 'og:audio:artist', 'author', 'article:author'),
      album: ld.album || g('music:album:title'),
      label: ld.label,
      date: ld.date || normDate(g('music:release_date', 'og:video:release_date', 'article:published_time', 'video:release_date', 'datepublished')),
      duration: ld.duration || normDuration(g('music:duration', 'video:duration', 'og:video:duration')),
      genre: ld.genre,
      description: ld.description || g('og:description', 'twitter:description', 'description'),
      cover: ld.cover || g('og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src'),
    };
    if (/^\/\//.test(rec.cover)) rec.cover = 'https:' + rec.cover;
    else if (rec.cover && !/^https?:/i.test(rec.cover)) { try { rec.cover = new URL(rec.cover, url).href; } catch (e) { rec.cover = ''; } }

    rec.title = rec.title.replace(/\s*(?:[-–—|]|\son)\s*(Apple Music|\u042f\u043d\u0434\u0435\u043a\u0441 \u041c\u0443\u0437\u044b\u043a\u0430|Yandex Music|SoundCloud|Deezer|Pinterest|YouTube)\s*$/i, '');
    if (svc === 'yandex-music' && !rec.artist) {
      const p = rec.title.replace(/\.\s*\u0421\u043b\u0443\u0448\u0430\u0442\u044c.*$/i, '').split(/\s+[—–-]\s+/);
      if (p.length >= 2) { rec.title = p[0]; rec.artist = p.slice(1).join(' - '); }
    }
    if ((svc === 'apple-music' || svc === 'soundcloud') && !rec.artist) {
      const p = splitBy(rec.title);
      if (p) [rec.title, rec.artist] = p;
    }
    if (svc === 'deezer' && !rec.artist) {
      const p = /^(.+?) - (?:song|album|track|single|ep)\b(?: - (\d{4}))?/i.exec(g('og:description'));
      if (p) { rec.artist = p[1]; if (!rec.date && p[2]) rec.date = p[2]; rec.description = ''; }
    }
    if (rec.description === rec.title) rec.description = '';
    return rec;
  }

  function fromOembed(j, svc, yt) {
    let artist = clean(j.author_name || '');
    if (svc === 'youtube-music') artist = artist.replace(/\s*-\s*Topic$/i, '');
    let title = clean(j.title || '');
    const p = svc === 'soundcloud' && splitBy(title);
    if (p) { title = p[0]; if (!artist) artist = p[1]; }
    return {
      title, artist,
      date: normDate(j.upload_date || ''),
      duration: normDuration(j.duration),
      description: clean(j.description || ''),
      cover: j.thumbnail_url || (yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : ''),
    };
  }

  async function apple(url) {
    const tr = /[?&]i=(\d+)/.exec(url), id = tr ? tr[1] : (/\/(\d{5,})(?:[?#/]|$)/.exec(url) || [])[1];
    if (!id) return null;
    const cc = (/music\.apple\.com\/([a-z]{2})\//i.exec(url) || [])[1] || 'us';
    try {
      const r = await fetch(`https://itunes.apple.com/lookup?id=${id}&country=${cc}`, { referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000) });
      const j = r.ok ? await r.json() : null;
      const x = j && j.results && j.results[0];
      if (!x) return null;
      const song = !!x.trackName;
      return {
        title: clean(x.trackName || x.collectionName), artist: clean(x.artistName), album: song ? clean(x.collectionName) : '',
        label: clean((x.copyright || '').replace(/^[℗©]\s*(\d{4}\s*)?/, '')), genre: clean(x.primaryGenreName), date: normDate(x.releaseDate),
        duration: x.trackTimeMillis ? normDuration(Math.round(x.trackTimeMillis / 1000)) : '',
        cover: (x.artworkUrl100 || '').replace(/\/\d+x\d+bb\./, '/600x600bb.'),
      };
    } catch (e) { return null; }
  }

  function toCard(rec, c, svc) {
    let title = clean(rec.title);
    const parts = title.toLowerCase().split(/\s+[-–—]\s+/);
    if (c.withArtist && rec.artist && !parts.includes(rec.artist.toLowerCase())) title = title ? title + ' - ' + rec.artist : rec.artist;
    const note = (c.note || []).filter(k => rec[k]).map(k => (k === 'description' ? rec[k] : fieldLabel(k, svc) + ': ' + rec[k])).join('\n');
    return { title, thumb: c.cover ? rec.cover || '' : '', date: c.date ? normDate(rec.date) : '', note };
  }

  function ask(svc, sample) {
    return new Promise(res => {
      const cur = choiceFor(svc.id);
      const st = Object.assign({}, cur, { note: new Set(cur.note || []) });
      const val = k => (sample ? sample[k] || '' : '');
      const has = k => !sample || !!val(k);
      const check = (label, on, set, preview) => {
        const cb = h('input', { type: 'checkbox', checked: on, onChange: e => set(e.target.checked) });
        return h('label', { class: 'show-row lf-row' }, cb, h('span', { class: 'lf-name' }, label), preview ? h('span', { class: 'lf-val muted', textContent: preview }) : null);
      };
      const rows = [];
      if (has('cover')) rows.push(h('div', { class: 'lf-cover-row' },
        check('Cover', st.cover, v => { st.cover = v; }, ''),
        sample && sample.cover ? h('img', { class: 'lf-thumb', src: U.safeUrl(sample.cover), alt: '', referrerPolicy: 'no-referrer' }) : null));
      if (has('date')) rows.push(check('Release date → card date', st.date, v => { st.date = v; }, val('date')));
      if (has('artist')) rows.push(check('Artist in the title: “Title - Artist”', st.withArtist, v => { st.withArtist = v; }, sample ? clean(sample.title) + ' - ' + val('artist') : ''));
      const noteRows = FIELDS.filter(([k]) => has(k)).map(([k]) => check(fieldLabel(k, svc.id), st.note.has(k), v => { if (v) st.note.add(k); else st.note.delete(k); }, val(k)));
      const remember = h('input', { type: 'checkbox', checked: true });
      let done = false;
      const finish = () => {
        if (done) return;
        done = true; m.close();
        const choice = Object.assign({}, st, { note: FIELDS.map(x => x[0]).filter(k => st.note.has(k)) });
        if (!sample || remember.checked) saveChoice(svc.id, choice);
        res(choice);
      };
      const m = UI.modal({
        title: svc.name, cls: 'small link-fields',
        body: [
          h('p', { class: 'muted' }, 'Check what goes into the card when you add links from this service.'),
          sample ? h('div', { class: 'lf-sample' }, h('b', { textContent: clean(sample.title) || '—' }), sample.artist ? h('span', { class: 'muted', textContent: ' · ' + sample.artist }) : null) : null,
          h('div', { class: 'show-list lf-list' }, rows),
          noteRows.length ? h('div', { class: 'lf-group' }, h('div', { class: 'set-group-title' }, 'Into the card description'), h('div', { class: 'show-list lf-list' }, noteRows)) : null,
          sample ? h('label', { class: 'show-row lf-row lf-remember' }, remember, h('span', null, 'Remember the choice for'), ' ' + svc.name) : null,
        ],
        footer: [h('div', { class: 'spacer' }),
          h('button', { class: 'btn primary', onClick: finish }, sample ? 'Add' : 'Save')],
        onClose: () => { if (!done) { done = true; res(null); } },
      });
    });
  }

  const resolveChoice = async (svc, sample) => saved(svc.id) || (await ask(svc, sample)) || defaults(svc.id);

  return { service, list, defaults, choiceFor, saved, saveChoice, toCard, ask, resolveChoice, fromPage, fromOembed, apple, normDate, fieldLabel };
})();

