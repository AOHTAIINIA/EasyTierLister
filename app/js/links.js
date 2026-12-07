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

  const TFIELDS = ['title', 'artist', 'album', 'label', 'genre', 'duration', 'year', 'description'];
  const TLABELS = { title: 'Title|name', year: 'Year' };
  const tlabel = (k, svc) => (TLABELS[k] ? I18n.tr(TLABELS[k]) : fieldLabel(k, svc));
  const F = k => ({ f: k }), T = t => ({ t });

  function defaults(svc) {
    const music = MUSIC.has(svc);
    return {
      v: 2, cover: true, date: music || svc === 'steam',
      title: music ? [F('title'), T(' - '), F('artist')] : [F('title')],
      note: music ? [[T(fieldLabel('album', svc) + ': '), F('album')]] : [],
    };
  }

  function upgrade(c, svc) {
    if (!c) return defaults(svc);
    if (c.v === 2 && Array.isArray(c.title)) return c;
    return {
      v: 2, cover: c.cover !== false, date: !!c.date,
      title: c.withArtist ? [F('title'), T(' - '), F('artist')] : [F('title')],
      note: (c.note || []).map(k => (k === 'description' ? [F('description')] : [T(fieldLabel(k, svc) + ': '), F(k)])),
    };
  }
  const saved = svc => { const c = (Store.get().settings.linkChoices || {})[svc]; return c ? upgrade(c, svc) : null; };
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

  const fieldValue = (rec, k) => (k === 'year' ? (normDate(rec.date) || '').slice(0, 4) : k === 'title' ? clean(rec.title) : clean(rec[k]));

  function renderLine(blocks, rec) {
    const vals = blocks.map(b => (b.f ? fieldValue(rec, b.f) : null));

    const ti = blocks.findIndex(b => b.f === 'title'), ai = blocks.findIndex(b => b.f === 'artist');
    if (ti >= 0 && ai >= 0 && vals[ai] && vals[ti].toLowerCase().split(/\s+[-–—]\s+/).includes(vals[ai].toLowerCase())) vals[ai] = '';
    const hasField = blocks.some(b => b.f);
    if (hasField && !vals.some(v => v)) return '';
    let out = '';
    blocks.forEach((b, i) => {
      if (b.f) { out += vals[i]; return; }
      let l = i - 1, r = i + 1;
      while (l >= 0 && !blocks[l].f) l--;
      while (r < blocks.length && !blocks[r].f) r++;
      if ((l < 0 || vals[l]) && (r >= blocks.length || vals[r])) out += b.t;
    });
    return out.replace(/\s+/g, ' ').trim();
  }

  function toCard(rec, c, svc) {
    c = upgrade(c, svc);
    const title = renderLine(c.title, rec) || clean(rec.title);
    const note = c.note.map(line => renderLine(line, rec)).filter(Boolean).join('\n');
    return { title, thumb: c.cover ? rec.cover || '' : '', date: c.date ? normDate(rec.date) : '', note };
  }

  function describe(c, svc) {
    c = upgrade(c, svc);
    const line = blocks => blocks.map(b => (b.f ? '[' + tlabel(b.f, svc) + ']' : b.t)).join('').trim();
    return [line(c.title), ...c.note.map(line).filter(Boolean).map(x => I18n.tr('description') + ': ' + x),
      c.cover ? I18n.tr('cover') : null, c.date ? I18n.tr('date') : null].filter(Boolean).join(' · ');
  }

  const SEPS = [' - ', ' · ', ', ', ' / ', ': ', ' (', ')'];
  function ask(svc, sample) {
    return new Promise(res => {
      const cur = choiceFor(svc.id);
      const st = { cover: cur.cover, date: cur.date, title: cur.title.slice(), note: cur.note.map(l => l.slice()) };
      let active = 'title';
      const zoneList = id => (id === 'title' ? st.title : st.note[+id.slice(5)]);
      const val = k => (sample ? fieldValue(sample, k) : '');
      const fieldsHere = TFIELDS.filter(k => !sample || val(k));

      const blockEl = (b, extra = {}) => h('span', Object.assign({ class: 'lf-block ' + (b.f ? 'is-field f-' + b.f : 'is-text') }, extra),
        b.f ? tlabel(b.f, svc.id) : h('span', { class: 'lf-text', textContent: b.t.replace(/ /g, '\u00a0') || '\u00a0' }));
      const box = h('div', { class: 'lf-builder' });
      const result = h('div', { class: 'lf-result' });

      let drag = null;
      function startDrag(e, block, from, index) {
        if (e.button > 0) return;
        const x0 = e.clientX, y0 = e.clientY, src = e.currentTarget;
        drag = { block, from, index, moved: false, src, x0, y0, ghost: null, target: null, at: 0 };
        const move = ev => {
          if (!drag) return;
          if (!drag.moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
          if (!drag.moved) {
            drag.moved = true;
            drag.ghost = blockEl(block, { class: src.className + ' lf-ghost' });
            document.body.appendChild(drag.ghost);
            if (from) src.classList.add('lf-dragging');
          }
          drag.ghost.style.transform = `translate(${ev.clientX + 8}px, ${ev.clientY + 8}px)`;
          markTarget(ev.clientX, ev.clientY);
        };
        const up = ev => {
          document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
          const d = drag; drag = null;
          if (!d) return;
          if (d.ghost) d.ghost.remove();
          clearMarks();
          if (!d.moved) { tap(d); return; }
          if (ev.type === 'pointercancel') { draw(); return; }
          if (d.from) zoneList(d.from).splice(d.index, 1);
          if (d.target) {
            let at = d.at;
            if (d.from === d.target && d.index < at) at--;
            zoneList(d.target).splice(at, 0, Object.assign({}, d.block));
            active = d.target;
          }
          draw();
        };

        document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
      }

      function tap(d) {
        if (d.from) zoneList(d.from).splice(d.index, 1);
        else if (d.block.custom) {
          return UI.prompt('Own text', '', { title: 'Text' }).then(v => { if (v) { zoneList(active).push(T(v)); draw(); } });
        } else zoneList(active).push(Object.assign({}, d.block));
        draw();
      }
      function clearMarks() { box.querySelectorAll('.lf-zone.over').forEach(z => z.classList.remove('over')); box.querySelectorAll('.lf-caret').forEach(c => c.remove()); }
      function markTarget(x, y) {
        clearMarks();
        drag.ghost.style.visibility = 'hidden';
        const under = document.elementFromPoint(x, y);
        drag.ghost.style.visibility = '';
        const zone = under && under.closest && under.closest('.lf-zone');
        drag.target = zone && box.contains(zone) ? zone.dataset.zone : null;
        if (!zone || !drag.target) return;
        zone.classList.add('over');
        const kids = [...zone.querySelectorAll(':scope > .lf-block')];
        let at = kids.length;
        for (let i = 0; i < kids.length; i++) {
          const r = kids[i].getBoundingClientRect();
          if (y < r.top || (y <= r.bottom && x < r.left + r.width / 2)) { at = i; break; }
        }
        drag.at = at;
        const caret = h('span', { class: 'lf-caret' });
        if (kids[at]) zone.insertBefore(caret, kids[at]); else zone.appendChild(caret);
      }

      function zoneEl(id, blocks, placeholder) {
        const z = h('div', { class: 'lf-zone' + (active === id ? ' active' : ''), dataset: { zone: id }, onClick: e => { if (e.target === z) { active = id; draw(); } } },
          blocks.map((b, i) => blockEl(b, { title: I18n.tr('Drag, or tap to remove'), onPointerdown: e => startDrag(e, b, id, i) })));
        if (!blocks.length) z.appendChild(h('span', { class: 'lf-ph muted small' }, placeholder));
        return z;
      }
      function draw() {
        const cover = sample && sample.cover;
        box.innerHTML = '';
        U.append(box, [

          h('div', { class: 'lf-card' },
            h('button', { class: 'lf-cover' + (st.cover ? ' on' : ''), title: I18n.tr('Cover'), onClick: () => { st.cover = !st.cover; draw(); } },
              cover && st.cover ? h('img', { src: U.safeUrl(sample.cover), alt: '', referrerPolicy: 'no-referrer' }) : h('span', { class: 'muted small' }, st.cover ? 'Cover' : 'No cover')),
            h('div', { class: 'lf-card-main' },
              h('div', { class: 'lf-label muted small' }, 'Title|name'),
              zoneEl('title', st.title, 'Drag blocks here'),
              h('label', { class: 'lf-date' }, h('input', { type: 'checkbox', checked: st.date, onChange: e => { st.date = e.target.checked; renderResult(); } }),
                h('span', null, 'Release date as the card date'), sample && val('year') ? h('span', { class: 'muted small' }, ' (' + (normDate(sample.date) || '') + ')') : null),
              h('div', { class: 'lf-label muted small' }, 'Description'),
              st.note.map((line, i) => h('div', { class: 'lf-line' }, zoneEl('note:' + i, line, 'Empty line'),
                h('button', { class: 'icon-btn sm', title: I18n.tr('Remove line'), onClick: () => { st.note.splice(i, 1); if (active === 'note:' + i) active = 'title'; draw(); } }, '✕'))),
              h('button', { class: 'btn small ghost', onClick: () => { st.note.push([]); active = 'note:' + (st.note.length - 1); draw(); } }, '+ ', h('span', null, 'Description line')))),

          h('div', { class: 'lf-label muted small' }, 'Blocks'),
          h('div', { class: 'lf-palette' },
            fieldsHere.map(k => h('span', { class: 'lf-pal-item' }, blockEl(F(k), { onPointerdown: e => startDrag(e, F(k), null, 0) }),
              sample ? h('span', { class: 'lf-pal-val muted small', textContent: val(k) }) : null))),
          h('div', { class: 'lf-palette' },
            SEPS.map(t => blockEl(T(t), { onPointerdown: e => startDrag(e, T(t), null, 0) })),
            h('span', { class: 'lf-block is-text lf-custom', onPointerdown: e => startDrag(e, Object.assign(T(''), { custom: true }), null, 0) }, '+ ', h('span', null, 'Own text'))),
          h('div', { class: 'muted small' }, 'Drag a block into the title or a description line. On a phone you can just tap it: the block goes into the selected line. Tap a block in a line to remove it.'),
        ]);
        renderResult();
      }
      function renderResult() {
        result.innerHTML = '';
        if (!sample) return;
        const c = toCard(sample, { v: 2, cover: st.cover, date: st.date, title: st.title, note: st.note }, svc.id);
        U.append(result, [h('div', { class: 'lf-label muted small' }, 'Result'),
          h('div', { class: 'lf-res-title', textContent: c.title || '—' }),
          c.date ? h('div', { class: 'muted small', textContent: c.date }) : null,
          c.note ? h('div', { class: 'lf-res-note muted', textContent: c.note }) : null]);
      }
      const remember = h('input', { type: 'checkbox', checked: true });
      let done = false;
      const finish = () => {
        if (done) return;
        done = true; m.close();
        const choice = { v: 2, cover: st.cover, date: st.date, title: st.title.length ? st.title : [F('title')], note: st.note.filter(l => l.length) };
        if (!sample || remember.checked) saveChoice(svc.id, choice);
        res(choice);
      };
      draw();
      const m = UI.modal({
        title: svc.name, cls: 'link-fields',
        body: [box, result, sample ? h('label', { class: 'show-row lf-remember' }, remember, h('span', null, 'Remember the choice for'), ' ' + svc.name) : null],
        footer: [
          h('button', { class: 'btn ghost', onClick: () => { const d = defaults(svc.id); Object.assign(st, { cover: d.cover, date: d.date, title: d.title, note: d.note }); active = 'title'; draw(); } }, 'Restore defaults'),
          h('div', { class: 'spacer' }),
          h('button', { class: 'btn primary', onClick: finish }, sample ? 'Add' : 'Save')],
        onClose: () => { if (!done) { done = true; res(null); } },
      });
    });
  }

  const resolveChoice = async (svc, sample) => saved(svc.id) || (await ask(svc, sample)) || defaults(svc.id);

  return { service, list, defaults, choiceFor, saved, saveChoice, toCard, describe, ask, resolveChoice, fromPage, fromOembed, apple, normDate, fieldLabel };
})();

