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

  const LABELS = { title: 'Title|name', artist: 'Artist or author', album: 'Album', label: 'Label', genre: 'Genre', duration: 'Duration', year: 'Year', description: 'Description' };
  const GAME_LABELS = { artist: 'Developer', label: 'Publisher' };
  const TFIELDS = Object.keys(LABELS);
  const fieldLabel = (k, svc) => I18n.tr((svc === 'steam' && GAME_LABELS[k]) || LABELS[k] || k);
  const F = k => ({ f: k }), T = t => ({ t });
  const titleLine = withArtist => (withArtist ? [F('title'), T(' - '), F('artist')] : [F('title')]);
  const noteLine = (k, svc) => (k === 'description' ? [F(k)] : [T(fieldLabel(k, svc) + ': '), F(k)]);

  function upgrade(c, svc) {
    if (c.v === 2 && Array.isArray(c.title)) return Array.isArray(c.lines) ? c : Object.assign({}, c, { lines: (c.note || []).filter(Array.isArray) });
    return { v: 2, cover: c.cover !== false, date: !!c.date, title: titleLine(c.withArtist), lines: (c.note || []).map(k => noteLine(k, svc)) };
  }

  const OLD_KEYS = ['artist', 'album', 'label', 'genre', 'duration', 'description'];
  const legacy = c => ({
    withArtist: c.title.some(b => b.f === 'artist'),
    note: c.lines.map(l => (l.find(b => b.f) || {}).f).filter(k => OLD_KEYS.includes(k)),
  });

  function defaults(svc) {
    const music = MUSIC.has(svc);
    return upgrade({ cover: true, date: music || svc === 'steam', withArtist: music, note: music ? ['album'] : [] }, svc);
  }

  const saved = svc => { const c = (Store.get().settings.linkChoices || {})[svc]; return c ? upgrade(c, svc) : null; };
  const choiceFor = svc => saved(svc) || defaults(svc);
  function saveChoice(svc, c) {
    const all = Object.assign({}, Store.get().settings.linkChoices);
    if (c) all[svc] = Object.assign({}, c, legacy(c)); else delete all[svc];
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
      const r = await fetch(`https://itunes.apple.com/lookup?id=${id}&country=${cc}`, { referrerPolicy: 'no-referrer', signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined });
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

  const fieldValue = (rec, k) => (k === 'year' ? (normDate(rec.date) || '').slice(0, 4) : clean(rec[k]));

  function renderLine(blocks, rec) {
    const vals = blocks.map(b => (b.f ? fieldValue(rec, b.f) : null));

    const ti = blocks.findIndex(b => b.f === 'title'), ai = blocks.findIndex(b => b.f === 'artist');
    if (ti >= 0 && ai >= 0 && vals[ai] && vals[ti].toLowerCase().split(/\s+[-–—]\s+/).includes(vals[ai].toLowerCase())) vals[ai] = '';
    if (blocks.some(b => b.f) && !vals.some(v => v)) return '';

    let out = '', gap = '', shown = false, seenField = false, lastEmpty = false;
    blocks.forEach((b, i) => {
      if (!b.f) { gap += b.t; return; }
      lastEmpty = !vals[i];
      if (lastEmpty) { gap = ''; seenField = true; return; }
      if (shown || !seenField) out += gap;
      out += vals[i]; gap = ''; shown = true; seenField = true;
    });
    if (!seenField || !lastEmpty) out += gap;
    return out.replace(/\s+/g, ' ').trim();
  }

  function toCard(rec, c) {
    const title = renderLine(c.title, rec) || clean(rec.title);
    const note = c.lines.map(line => renderLine(line, rec)).filter(Boolean).join('\n');
    return { title, thumb: c.cover ? rec.cover || '' : '', date: c.date ? normDate(rec.date) : '', note };
  }

  function describe(c, svc) {
    const line = blocks => blocks.map(b => (b.f ? '[' + fieldLabel(b.f, svc) + ']' : b.t)).join('').trim();
    return [line(c.title), ...c.lines.map(line).filter(Boolean).map(x => I18n.tr('description') + ': ' + x),
      c.cover ? I18n.tr('cover') : null, c.date ? I18n.tr('date') : null].filter(Boolean).join(' · ');
  }

  const SEPS = [' - ', ' · ', ', ', ' / ', ': ', ' (', ')'];
  function ask(svc, sample) {
    return new Promise(res => {
      const copy = c => ({ v: 2, cover: c.cover, date: c.date, title: c.title.slice(), lines: c.lines.map(l => l.slice()) });
      let st = copy(choiceFor(svc.id));
      let active = 'title';
      const zoneList = id => (id === 'title' ? st.title : st.lines[+id.slice(5)]);

      const lineAfterRemove = (cur, i) => { const j = cur === 'title' ? -1 : +cur.slice(5); return j === i ? 'title' : j > i ? 'note:' + (j - 1) : cur; };
      const val = k => (sample ? fieldValue(sample, k) : '');
      const fieldsHere = TFIELDS.filter(k => !sample || val(k));

      const blockEl = (b, extra = {}) => h('span', Object.assign({ class: 'lf-block ' + (b.f ? 'is-field f-' + b.f : 'is-text') }, extra),
        b.f ? fieldLabel(b.f, svc.id) : h('span', { class: 'lf-text', own: b.t || ' ' }));
      const box = h('div', { class: 'lf-builder' });
      const result = h('div', { class: 'lf-result' });

      let drag = null;
      function startDrag(e, block, from, index) {
        if (e.button > 0) return;
        const x0 = e.clientX, y0 = e.clientY, src = e.currentTarget;
        drag = { block, from, index, moved: false, ghost: null, target: null, at: 0 };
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
          if (!d.target) { draw(); return; }
          let at = d.at;
          if (d.from === d.target && d.index < at) at--;
          active = d.target;

          if (d.block.custom) askText(t => zoneList(d.target).splice(at, 0, T(t)));
          else { zoneList(d.target).splice(at, 0, Object.assign({}, d.block)); draw(); }
        };

        document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
      }

      function tap(d) {
        if (d.from) zoneList(d.from).splice(d.index, 1);
        else if (d.block.custom) return askText(t => zoneList(active).push(T(t)));
        else zoneList(active).push(Object.assign({}, d.block));
        draw();
      }
      const askText = put => UI.prompt('Own text', '', { title: 'Text' }).then(v => { if (v) put(v); draw(); });
      function clearMarks() { box.querySelectorAll('.lf-zone.over').forEach(z => z.classList.remove('over')); box.querySelectorAll('.lf-caret').forEach(c => c.remove()); }
      function markTarget(x, y) {
        clearMarks();
        const under = document.elementFromPoint(x, y);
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
        const z = h('div', { class: 'lf-zone' + (active === id ? ' active' : ''), dataset: { zone: id }, onClick: e => { if (!e.target.closest('.lf-block')) { active = id; draw(); } } },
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
              st.lines.map((line, i) => h('div', { class: 'lf-line' }, zoneEl('note:' + i, line, 'Empty line'),
                h('button', { class: 'icon-btn sm', title: I18n.tr('Remove line'), onClick: () => { st.lines.splice(i, 1); active = lineAfterRemove(active, i); draw(); } }, '✕'))),
              h('button', { class: 'btn small ghost', onClick: () => { st.lines.push([]); active = 'note:' + (st.lines.length - 1); draw(); } }, '+ ', h('span', null, 'Description line')))),

          h('div', { class: 'lf-label muted small' }, 'Blocks'),
          h('div', { class: 'lf-palette' },
            fieldsHere.map(k => h('span', { class: 'lf-pal-item' }, blockEl(F(k), { onPointerdown: e => startDrag(e, F(k), null, 0) }),
              sample ? h('span', { class: 'lf-pal-val muted small', own: val(k) }) : null))),
          h('div', { class: 'lf-palette' },
            SEPS.map(t => blockEl(T(t), { onPointerdown: e => startDrag(e, T(t), null, 0) })),
            h('span', { class: 'lf-block is-text', onPointerdown: e => startDrag(e, Object.assign(T(''), { custom: true }), null, 0) }, '+ ', h('span', null, 'Own text'))),
          h('div', { class: 'muted small' }, 'Drag a block into the title or a description line. On a phone you can just tap it: the block goes into the selected line. Tap a block in a line to remove it.'),
        ]);
        renderResult();
      }
      function renderResult() {
        result.innerHTML = '';
        if (!sample) return;
        const c = toCard(sample, st);
        U.append(result, [h('div', { class: 'lf-label muted small' }, 'Result'),
          h('div', { class: 'lf-res-title', own: c.title || '—' }),
          c.date ? h('div', { class: 'muted small', textContent: c.date }) : null,
          c.note ? h('div', { class: 'lf-res-note muted', own: c.note }) : null]);
      }
      const remember = h('input', { type: 'checkbox', checked: true });
      let done = false;
      const finish = () => {
        if (done) return;
        done = true; m.close();
        const choice = { v: 2, cover: st.cover, date: st.date, title: st.title.length ? st.title : [F('title')], lines: st.lines.filter(l => l.length) };
        if (!sample || remember.checked) saveChoice(svc.id, choice);
        res(choice);
      };
      draw();
      const m = UI.modal({
        title: svc.name, cls: 'link-fields',
        body: [box, result, sample ? h('label', { class: 'show-row lf-remember' }, remember, h('span', null, 'Remember the choice for'), ' ' + svc.name) : null],
        footer: [
          h('button', { class: 'btn ghost', onClick: () => { st = copy(defaults(svc.id)); active = 'title'; draw(); } }, 'Restore defaults'),
          h('div', { class: 'spacer' }),
          h('button', { class: 'btn primary', onClick: finish }, sample ? 'Add' : 'Save')],
        onClose: () => { if (!done) { done = true; res(null); } },
      });
    });
  }

  const resolveChoice = async (svc, sample) => saved(svc.id) || (await ask(svc, sample)) || defaults(svc.id);

  return { service, list, defaults, choiceFor, saved, saveChoice, toCard, describe, ask, resolveChoice, fromPage, fromOembed, apple, normDate };
})();

