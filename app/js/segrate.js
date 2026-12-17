'use strict';

const Seg = (() => {
  const { h, ic, G } = U;
  const STEPS = [2, 5, 10, 15, 30];
  const COLORS = [['#2EBD6B', 'Great'], ['#9BD36A', 'Good'], ['#F2CF4A', 'Fine'], ['#F29A4A', 'Meh'], ['#E5534B', 'Bad']];
  const DEF_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

  const SYSTEM_KEYS = new Set([' ', '[', ']']);

  const usableKey = k => k.length === 1 && !SYSTEM_KEYS.has(k);
  const MAX_SEGS = 2000;

  function fmt(s) {
    s = Math.max(0, Math.round(s * 10) / 10);
    const m = Math.floor(s / 60), r = Math.round((s - m * 60) * 10) / 10;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }

  function parseDur(v) {
    const m = /^\s*(?:(\d{1,3}):)?(\d{1,5}(?:[.,]\d+)?)\s*$/.exec(String(v || ''));
    if (!m) return 0;
    return (m[1] ? +m[1] * 60 : 0) + parseFloat(m[2].replace(',', '.'));
  }
  const cfg = () => Object.assign({ step: 5, scheme: 'tiers', missed: 'skip', media: true, countdown: true, rating: false, keys: {} }, Store.get().settings.segRate || {});

  const K = 48;
  const newRating = (r, avg) => Math.round(r + K * (avg - 1 / (1 + Math.pow(10, (1000 - r) / 400))));
  const saveCfg = patch => Store.setSetting('segRate', Object.assign(cfg(), patch));
  const keyOf = e => (e.key.length === 1 ? e.key.toLowerCase() : e.key);
  const keyName = k => (!k ? '' : k === ' ' ? '␣' : k.toUpperCase());

  function valueColor(v) {
    const R = [229, 83, 75], Y = [242, 207, 74], Gn = [46, 189, 107];
    const [a, b, t] = v < 0.5 ? [R, Y, v * 2] : [Y, Gn, (v - 0.5) * 2];
    const mix = i => Math.round(a[i] + (b[i] - a[i]) * t);
    return `rgb(${mix(0)}, ${mix(1)}, ${mix(2)})`;
  }

  function buttons(scheme, b) {
    if (scheme === 'colors') return COLORS.map(([color, title], i) => ({ color, title, text: '', value: 1 - i / (COLORS.length - 1) }));
    if (scheme === 'numbers') return Array.from({ length: 10 }, (_, i) => ({ color: valueColor(i / 9), ink: '#111111', text: String(i + 1), value: i / 9 }));
    const n = b.tiers.length, inks = U.inkFor(b.tiers.map(t => t.color));
    return b.tiers.map((t, i) => ({ color: t.color, ink: t.textColor || inks[i], text: t.label, value: n > 1 ? 1 - i / (n - 1) : 1 }));
  }
  const keysFor = (scheme, n) => { const own = (cfg().keys || {})[scheme] || []; return Array.from({ length: n }, (_, i) => own[i] || DEF_KEYS[i] || ''); };
  const rateBtn = (x, fn) => h('button', { class: 'seg-rate', style: { '--c': x.color, '--fg': x.ink || '#111111' }, title: x.title || x.text || '', tabindex: fn ? null : '-1', onClick: fn || null }, x.text || '');

  const spotifyId = url => { const m = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?track\/([A-Za-z0-9]{10,40})/.exec(url || ''); return m ? m[1] : null; };
  const trackLink = it => (it.links || []).find(l => spotifyId(l.url)) || (it.links || [])[0] || null;
  const winMedia = () => Sync.Native.platform === 'windows';
  const playPause = () => Sync.Native.call('mediaPlayPause').catch(() => {});
  async function openTrack(url) {
    const id = spotifyId(url);

    if (id && winMedia()) { try { if (await Sync.Native.call('openSpotify', { uri: 'spotify:track:' + id })) return; } catch (e) {  } }
    Sync.openExternal(url);
  }

  function strip(data) {
    const n = data.scores.length;
    return h('div', { class: 'seg-strip static' + (n > 150 ? ' dense' : '') }, data.scores.map((v, i) =>
      h('div', { class: 'seg-cell' + (v == null ? ' empty' : ''), style: v == null ? null : { background: valueColor(v / 100) },
        title: fmt(i * data.step) + ' - ' + fmt(Math.min(data.dur, (i + 1) * data.step)) + (v == null ? '' : ' · ' + v + '%') })));
  }
  const summary = data => I18n.tr('Average rating') + ': ' + data.avg + '% · ' + fmt(data.dur) + ' · ' + I18n.tr('Segment length') + ': ' + fmt(data.step);

  function mount(container, { ids = [], env = {}, onState } = {}) {
    const boardId = Store.board().id;
    const B = () => Store.board(boardId);
    let queue = [], qi = 0, saved = 0, stage = 'setup', run = null, track = null, waitKey = null, raf = 0, timers = [];
    const root = h('div', { class: 'seg-panel' });
    container.innerHTML = '';
    container.appendChild(root);
    const notify = () => { if (onState) onState(); };

    function halt() {
      stopLoop();
      if (run && run.media && run.started && run.pausedAt == null && !run.done) playPause();
      if (run) run.done = true;
    }
    function stopLoop() { cancelAnimationFrame(raf); raf = 0; timers.forEach(clearTimeout); timers = []; }
    function show(...nodes) { root.innerHTML = ''; U.append(root, nodes); }
    const seg = (opts, value, onPick) => h('div', { class: 'segment small seg-choice' }, opts.map(([v, label]) =>
      h('button', { class: v === value ? 'on' : '', onClick: e => { e.currentTarget.parentNode.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === e.currentTarget)); onPick(v); } }, label)));
    const check = (on, onChange, label) => h('label', { class: 'show-row' }, h('input', { type: 'checkbox', checked: on, onChange: e => onChange(e.target.checked) }), h('span', null, label));

    function setup() {
      stage = 'setup';
      stopLoop();
      run = null;
      waitKey = null;
      if (!B()) return;
      if (!queue.length) { show(h('div', { class: 'empty' }, h('div', { class: 'empty-title' }, 'This set has no cards'), h('p', { class: 'muted' }, 'Choose another set above or make your own list.'))); return; }
      const it = B().items[queue[qi]];
      if (!it) { next(); return; }
      const c = cfg();
      const link = trackLink(it);

      const known = track && track.id === it.id && track.dur;
      track = { id: it.id, url: link ? link.url : '', dur: known || (it.segments && it.segments.dur) || 0 };
      let step = c.step === 'all' || +c.step > 0 ? c.step : 5;
      let scheme = ['tiers', 'colors', 'numbers'].includes(c.scheme) ? c.scheme : 'tiers';
      const stepSec = () => (step === 'all' ? track.dur : Math.min(Math.max(0.5, +step), track.dur || Infinity));

      const cover = h('div', { class: 'seg-cover' });
      if (it.image || it.imageUrl) { const im = h('img', { alt: '' }); Img.attach(im, it.image, it.imageUrl); cover.appendChild(im); } else cover.appendChild(ic(G.play));
      const durInp = h('input', { class: 'input seg-dur', inputmode: 'decimal', placeholder: '3:25', value: track.dur ? fmt(track.dur) : '', onInput: () => { track.dur = parseDur(durInp.value); update(); } });
      const durNote = h('span', { class: 'muted small' });
      const custom = h('input', { class: 'input seg-custom', type: 'number', min: '0.5', step: '0.5', inputmode: 'decimal', placeholder: I18n.tr('Custom length'),
        value: step === 'all' || STEPS.includes(+step) ? '' : String(step),
        onInput: () => { const v = parseFloat(custom.value); if (v > 0) { step = v; markSteps(); update(); } } });
      const chips = h('div', { class: 'seg-steps' }, [...STEPS.map(s => [s, String(s)]), ['all', 'Whole track']].map(([v, label]) =>
        h('button', { class: 'chip-btn', dataset: { v: String(v) }, onClick: () => { step = v; custom.value = ''; markSteps(); update(); } }, label)));
      const markSteps = () => chips.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.v === String(step)));
      const count = h('span', { class: 'muted small seg-count' });
      const startBtn = h('button', { class: 'btn primary', onClick: () => start() }, ic(G.play), ' ', h('span', null, 'Start'));
      function update() {
        const n = track.dur > 0 ? Math.ceil(track.dur / stepSec() - 1e-9) : 0;
        count.textContent = n ? I18n.tr('Segments') + ': ' + n + (n > MAX_SEGS ? ' · ' + I18n.tr('too many, make the segment longer') : '') : '';
        count.classList.toggle('bad', n > MAX_SEGS);

        const noTiers = scheme === 'tiers' && !B().tiers.length;
        if (noTiers) { count.textContent = I18n.tr('The board has no tiers: choose colors or numbers'); count.classList.add('bad'); }
        startBtn.disabled = !n || n > MAX_SEGS || noTiers;
      }

      const keysBox = h('div', { class: 'seg-keys' });
      function drawKeys() {
        waitKey = null;
        const bs = buttons(scheme, B()), ks = keysFor(scheme, bs.length);
        keysBox.innerHTML = '';
        U.append(keysBox, bs.map((x, i) => h('div', { class: 'seg-key' }, rateBtn(x, null),
          h('button', { class: 'kbd', title: I18n.tr('Assign another key'), onClick: e => rebind(i, e.currentTarget) }, keyName(ks[i]) || '-'))));
      }
      function rebind(i, el) {
        el.textContent = '…';
        el.classList.add('wait');
        waitKey = k => {
          waitKey = null;
          if (k && usableKey(k)) {
            const n = buttons(scheme, B()).length;
            const cur = keysFor(scheme, n);
            const j = cur.indexOf(k);
            if (j >= 0 && j !== i) cur[j] = cur[i];
            cur[i] = k;
            saveCfg({ keys: Object.assign({}, cfg().keys, { [scheme]: cur }) });
          } else if (k) UI.toast('This key controls the mode, choose another one');
          drawKeys();
        };
      }
      const resetKeys = h('button', { class: 'link-btn', onClick: () => { const keys = Object.assign({}, cfg().keys); delete keys[scheme]; saveCfg({ keys }); drawKeys(); } }, 'Restore defaults');

      const media = winMedia();
      show(
        h('div', { class: 'seg-head' }, cover, h('div', { class: 'seg-head-text' },
          h('div', { class: 'seg-title', textContent: it.title || I18n.tr('Untitled') }),
          queue.length > 1 ? h('div', { class: 'muted small' }, I18n.tr('Track') + ' ' + (qi + 1) + '/' + queue.length) : null,
          link ? h('button', { class: 'link-btn', onClick: () => openTrack(link.url) }, ic(G.link), ' ', h('span', null, spotifyId(link.url) ? 'Open in Spotify' : 'Open the link')) : null)),
        h('div', { class: 'field-label' }, 'Track length'),
        h('div', { class: 'row gap wrap' }, durInp, durNote),
        h('div', { class: 'field-label' }, 'Segment length, seconds'),
        h('div', { class: 'row gap wrap' }, chips, custom, count),
        h('div', { class: 'field-label' }, 'Rating buttons'),
        seg([['tiers', 'Board tiers'], ['colors', 'Colors'], ['numbers', 'Numbers 1-10']], scheme, v => { scheme = v; drawKeys(); update(); }),
        keysBox,
        h('div', { class: 'muted small' }, h('span', null, 'Click the key under a button to assign another one.'), ' ', resetKeys),
        h('div', { class: 'field-label' }, 'A segment without a rating'),
        seg([['skip', 'Don’t count it'], ['hold', 'Same as the previous one']], c.missed, v => saveCfg({ missed: v })),
        h('div', { class: 'field-label' }, 'Starting the track'),
        media ? check(c.media, v => saveCfg({ media: v }), 'Press “Play” in Windows') : check(c.countdown, v => saveCfg({ countdown: v }), 'Count down 3, 2, 1 before the start'),
        h('p', { class: 'muted small' }, media
          ? 'Open the track in Spotify, rewind it to the start and pause it. “Start” will play it together with the timer.'
          : 'During the countdown, start the track in Spotify from the very beginning.'),
        h('div', { class: 'field-label' }, 'Ranking'),
        check(c.rating, v => saveCfg({ rating: v }), 'Affect the card rating'),
        h('p', { class: 'muted small' }, 'The average rating of the track changes its rating like a battle: a high one raises it, a low one lowers it. You can see it in the Rating mode.'),
        h('div', { class: 'row gap wrap seg-actions' },
          queue.length > 1 ? h('button', { class: 'btn ghost', onClick: () => next() }, 'Skip track') : null,
          h('div', { class: 'spacer' }), startBtn));
      markSteps();
      drawKeys();
      update();

      if (!track.dur && track.url && env.meta) {
        durNote.textContent = I18n.tr('Getting the length…');
        const want = track;
        Promise.resolve(env.meta(track.url)).catch(() => null).then(rec => {
          if (track !== want || stage !== 'setup') return;
          const d = parseDur(rec && rec.duration);
          if (d > 0 && !track.dur) { track.dur = d; durInp.value = fmt(d); }
          durNote.textContent = track.dur ? '' : I18n.tr('Could not find it: enter it, for example 3:25');
          update();
        });
      } else if (!track.dur) durNote.textContent = I18n.tr('Enter the length, for example 3:25');

      function start() {
        if (startBtn.disabled) return;
        saveCfg({ step, scheme });
        const c2 = cfg();
        begin({ step: stepSec(), dur: track.dur, scheme, missed: c2.missed, media: media && c2.media, countdown: !media && c2.countdown });
      }
    }

    const now = () => performance.now() / 1000;
    const clock = () => (!run.started ? 0 : run.pausedAt != null ? run.pausedAt : Math.max(0, now() - run.t0 + run.offset));
    function begin(o) {
      stage = 'run';
      stopLoop();
      waitKey = null;
      const bs = buttons(o.scheme, B()), ks = keysFor(o.scheme, bs.length);
      const n = Math.ceil(o.dur / o.step - 1e-9);
      run = Object.assign({}, o, { bs, ks, n, scores: Array(n).fill(null), pick: Array(n).fill(null), held: Array(n).fill(false),
        t0: 0, offset: 0, pausedAt: null, started: false, done: false, cur: 0, target: null });
      const time = h('span', { class: 'seg-time' }, '0:00');
      const segNum = h('div', { class: 'muted seg-num' });
      const head = h('div', { class: 'seg-playhead' });
      const cells = Array.from({ length: n }, (_, i) => h('div', { class: 'seg-cell', title: fmt(i * o.step) + ' - ' + fmt(Math.min(o.dur, (i + 1) * o.step)), onClick: () => setTarget(i) }));
      const stripEl = h('div', { class: 'seg-strip' + (n > 150 ? ' dense' : '') }, cells, head);
      const rateEls = bs.map((x, i) => rateBtn(x, () => rate(i)));
      const pauseBtn = h('button', { class: 'btn', onClick: () => togglePause() });
      const cd = h('div', { class: 'seg-countdown hidden' });
      run.el = { time, segNum, head, cells, rateEls, pauseBtn, cd };
      const cur = B().items[track.id];
      show(h('div', { class: 'seg-run' }, cd,
        h('div', { class: 'seg-title', textContent: (cur && cur.title) || I18n.tr('Untitled') }),
        h('div', { class: 'seg-clock' }, time, h('span', { class: 'muted' }, ' / ' + fmt(o.dur))),
        segNum, stripEl,
        h('div', { class: 'seg-keys big' }, rateEls.map((b, i) => h('div', { class: 'seg-key' }, b, h('span', { class: 'kbd' }, keyName(ks[i]))))),
        h('div', { class: 'row gap wrap seg-ctl' },
          h('button', { class: 'btn ghost', title: I18n.tr('Move the timer half a second earlier'), onClick: () => nudge(-0.5) }, '-0.5'),
          pauseBtn,
          h('button', { class: 'btn ghost', title: I18n.tr('Move the timer half a second later'), onClick: () => nudge(0.5) }, '+0.5'),
          h('div', { class: 'spacer' }),
          h('button', { class: 'btn', onClick: () => finish() }, 'Finish')),
        h('p', { class: 'muted small' }, 'Space pauses, ← and → pick a segment, [ and ] shift the timer, Esc finishes.')));
      paintPause();
      markCells();
      if (o.countdown) countdown(3); else go();
    }
    function countdown(k) {
      run.el.cd.classList.remove('hidden');
      run.el.cd.textContent = String(k);
      if (k <= 0) { run.el.cd.classList.add('hidden'); go(); return; }
      timers.push(setTimeout(() => countdown(k - 1), 1000));
    }
    function go() {
      if (!run || stage !== 'run') return;
      run.started = true;
      run.t0 = now();
      if (run.media) playPause();
      paintPause();
      tick();
    }
    function tick() {
      if (!run || stage !== 'run' || run.done) return;
      const t = clock();
      if (t >= run.dur) { finish(true); return; }
      syncCur();
      run.el.time.textContent = fmt(Math.floor(t));
      run.el.head.style.left = (t / run.dur * 100) + '%';
      raf = requestAnimationFrame(tick);
    }

    function passed(from, to) {
      if (run.missed !== 'hold') return;
      for (let i = Math.max(1, from); i < to; i++) {
        if (run.scores[i] == null && run.scores[i - 1] != null) { run.scores[i] = run.scores[i - 1]; run.pick[i] = run.pick[i - 1]; run.held[i] = true; paintCell(i); }
      }
    }
    function paintCell(i) {
      const c = run.el.cells[i], p = run.pick[i];
      c.style.background = p == null ? '' : run.bs[p].color;
      c.classList.toggle('held', !!run.held[i]);
    }
    function markCells() {
      run.el.cells.forEach((c, i) => { c.classList.toggle('cur', i === run.cur); c.classList.toggle('tgt', i === run.target); c.classList.toggle('future', i > run.cur); });
      run.el.segNum.textContent = I18n.tr('Segment') + ' ' + ((run.target != null ? run.target : run.cur) + 1) + '/' + run.n + (run.target != null ? ' ←' : '');
    }

    function syncCur() {
      const cur = Math.min(run.n - 1, Math.floor(clock() / run.step));
      if (cur !== run.cur) { if (cur > run.cur) passed(run.cur, cur); run.cur = cur; if (run.target != null && run.target >= cur) run.target = null; markCells(); }
    }
    function setTarget(i) {
      if (!run || stage !== 'run') return;
      if (run.started) syncCur();
      if (i > run.cur) return;
      run.target = i === run.cur ? null : i;
      markCells();
    }
    function rate(k) {
      if (!run || stage !== 'run' || !run.started || run.done) return;
      syncCur();
      const i = run.target != null ? run.target : run.cur;
      run.scores[i] = run.bs[k].value;
      run.pick[i] = k;
      run.held[i] = false;
      paintCell(i);
      run.target = null;
      markCells();
      const b = run.el.rateEls[k];
      b.classList.remove('hit');
      void b.offsetWidth;
      b.classList.add('hit');
    }
    function togglePause() {
      if (!run || !run.started || run.done) return;
      if (run.pausedAt == null) { run.pausedAt = clock(); cancelAnimationFrame(raf); }
      else { run.t0 = now() - run.pausedAt + run.offset; run.pausedAt = null; tick(); }
      if (run.media) playPause();
      paintPause();
    }
    function paintPause() {
      const paused = run.pausedAt != null;
      run.el.pauseBtn.replaceChildren(ic(paused ? G.play : G.pause), ' ', h('span', null, paused ? 'Resume' : 'Pause'));
      run.el.pauseBtn.disabled = !run.started;
    }

    function nudge(d) {
      if (!run || !run.started) return;
      if (run.pausedAt != null) run.pausedAt = Math.max(0, run.pausedAt + d);
      else run.offset += d;
      if (run.pausedAt != null) { const t = run.pausedAt; run.el.time.textContent = fmt(Math.floor(t)); run.el.head.style.left = (t / run.dur * 100) + '%'; }
    }

    function finish(atEnd) {
      if (!run || stage !== 'run') return;
      if (!run.started) { stopLoop(); setup(); return; }
      stopLoop();

      if (!atEnd && run.media && run.pausedAt == null) playPause();
      run.done = true;
      if (atEnd) passed(run.cur, run.n);
      result();
    }

    function result() {
      stage = 'result';
      const r = run;
      const rated = r.scores.filter(v => v != null);
      if (!B()) return;
      const it = B().items[track.id];
      if (!rated.length || !it) {
        show(h('p', null, 'No segment was rated.'),
          h('div', { class: 'row gap wrap seg-actions' }, h('button', { class: 'btn', onClick: () => setup() }, 'Rate again'), h('div', { class: 'spacer' }), h('button', { class: 'btn primary', onClick: () => next() }, 'Resume')));
        return;
      }
      const avg = rated.reduce((a, b) => a + b, 0) / rated.length;
      const tiers = B().tiers;
      const ti = tiers.length ? U.clamp(Math.round((1 - avg) * (tiers.length - 1)), 0, tiers.length - 1) : -1;
      const data = { v: 1, step: r.step, dur: r.dur, scheme: r.scheme, scores: r.scores.map(v => (v == null ? null : Math.round(v * 100))), avg: Math.round(avg * 100), at: Date.now() };
      let best = -1, worst = -1;
      r.scores.forEach((v, i) => { if (v == null) return; if (best < 0 || v > r.scores[best]) best = i; if (worst < 0 || v < r.scores[worst]) worst = i; });
      const span = i => fmt(i * r.step) + ' - ' + fmt(Math.min(r.dur, (i + 1) * r.step));
      const inks = U.inkFor(tiers.map(t => t.color));
      const rateOn = cfg().rating;
      const r1 = rateOn ? newRating(it.rating, avg) : it.rating;
      const save = tierId => {
        Store.updateItem(track.id, rateOn ? { segments: data, rating: r1 } : { segments: data });
        if (tierId) Store.moveItem(track.id, tierId);
        saved++;
        UI.toast('Ratings saved');
        next();
      };
      const t = tiers[ti];
      show(
        h('div', { class: 'seg-result' },
          t ? h('div', { class: 'seg-big', style: { '--c': t.color, '--fg': t.textColor || inks[ti] } }, t.label) : h('div', { class: 'seg-big', style: { '--c': valueColor(avg), '--fg': '#111111' } }, data.avg + '%'),
          h('div', { class: 'seg-head-text' },
            h('div', { class: 'seg-title', textContent: it.title || I18n.tr('Untitled') }),
            h('div', null, I18n.tr('Average rating') + ': ' + data.avg + '%'),
            h('div', { class: 'muted small' }, I18n.tr('Segments rated') + ': ' + rated.length + '/' + r.n),
            rateOn ? h('div', { class: 'muted small' }, I18n.tr('Ranking') + ': ' + it.rating + ' → ' + r1) : null)),
        strip(data),
        h('div', { class: 'muted small' }, I18n.tr('Best moment') + ': ' + span(best) + ' · ' + I18n.tr('Worst moment') + ': ' + span(worst)),
        tiers.length ? h('div', { class: 'field-label' }, 'Put in a tier') : null,
        tiers.length ? h('div', { class: 'tier-pick seg-pick' }, tiers.map((x, i) => h('button', { class: 'tp' + (i === ti ? ' on' : ''), style: { '--c': x.color, '--fg': x.textColor || inks[i] }, textContent: x.label, onClick: () => save(x.id) }))) : null,
        h('div', { class: 'row gap wrap seg-actions' },
          h('button', { class: 'btn', onClick: () => save(null) }, 'Save without moving'),

          h('button', { class: 'btn ghost', onClick: () => setup() }, 'Rate again'),
          qi < queue.length - 1 ? h('button', { class: 'btn ghost', onClick: () => next() }, 'Skip track') : null));
    }
    function next() {
      qi++;
      notify();
      if (qi >= queue.length) { allDone(); return; }
      setup();
    }

    function allDone() {
      stage = 'done';
      run = null;
      show(h('div', { class: 'empty' }, h('div', { class: 'empty-title' }, 'All done in this set'),
        h('p', { class: 'muted' }, I18n.tr('Tracks saved') + ': ' + saved + '/' + queue.length),
        h('button', { class: 'btn', onClick: () => { qi = 0; saved = 0; notify(); setup(); } }, 'Go through it again')));
    }

    function onKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      const k = keyOf(e);

      if (stage === 'setup' && waitKey) { if (k.length > 1 && k !== 'Escape') return false; waitKey(k === 'Escape' ? null : k); return true; }
      if (stage !== 'run' || U.isTyping(e.target)) return false;
      if (k === 'Escape') { finish(false); return true; }
      if (k === ' ') { togglePause(); return true; }
      if (k === 'ArrowLeft') { setTarget(Math.max(0, (run.target != null ? run.target : run.cur) - 1)); return true; }
      if (k === 'ArrowRight') { if (run.target != null) setTarget(Math.min(run.cur, run.target + 1)); return true; }
      if (k === '[' || k === ']') { nudge(k === '[' ? -0.5 : 0.5); return true; }
      const i = run.ks.indexOf(k);
      if (i >= 0) { if (!e.repeat) rate(i); return true; }
      return false;
    }

    function setIds(list) {
      halt();
      queue = list.filter(id => B() && B().items[id]);
      qi = 0;
      saved = 0;
      setup();
      notify();
    }
    setIds(ids);
    return {
      onKey, setIds,
      info: () => ({ saved, pos: Math.min(qi, queue.length), total: queue.length }),
      destroy: () => { halt(); container.innerHTML = ''; },
    };
  }

  return { mount, strip, summary, valueColor, parseDur, fmt };
})();

