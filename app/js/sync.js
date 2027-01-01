'use strict';

const Sync = (() => {
  const STATE_FILE = 'tierlists-state.json';
  const listeners = new Set();
  const onStatus = fn => { listeners.add(fn); return () => listeners.delete(fn); };
  const emit = () => listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });

  async function makeBundle(boardIds) {
    const s = JSON.parse(JSON.stringify(Store.get()));
    if (boardIds) {
      s.boards = s.boards.filter(b => boardIds.includes(b.id));
      s.activeId = s.boards[0] && s.boards[0].id;
      const used = new Set();
      s.boards.forEach(b => Object.values(b.items).forEach(it => it.tags.forEach(t => used.add(t))));
      s.tags = s.tags.filter(t => used.has(t.id));
    }
    const refs = Store.referencedImages(s);
    const images = {};
    for (const id of refs) {
      const blob = await Img.getBlob(id);
      if (blob) images[id] = await U.blobToDataURL(blob);
    }
    return { app: 'tierlists', format: 1, exportedAt: Date.now(), state: s, images };
  }

  async function exportFile(boardIds) {
    const bundle = await makeBundle(boardIds);
    const name = boardIds && bundle.state.boards.length === 1
      ? U.fileName(bundle.state.boards[0].title)
      : 'tierlists-' + new Date().toISOString().slice(0, 10);
    U.download(name + '.tierlist.json', new Blob([JSON.stringify(bundle)], { type: 'application/json' }));
  }

  async function storeBundleImages(bundle) {
    for (const [id, data] of Object.entries(bundle.images || {})) {
      if (!U.validImgId(id) || Img.has(id)) continue;
      try { await Img.putRaw(id, await U.dataURLToBlob(data)); } catch (e) { console.warn('image', id, e); }
    }
  }

  const keepCopy = (...a) => Backup.make(...a).catch(e => console.warn('backup', e));

  async function importFile(file) {
    if (!file) [file] = await U.pickFiles('.json,application/json,.txt,text/plain', false);
    if (!file) return;
    let bundle;
    try { bundle = JSON.parse(await file.text()); } catch (e) { UI.toast('This file does not look like a tier list export', { type: 'error' }); return; }
    if (!bundle || !bundle.state || !Array.isArray(bundle.state.boards)) { UI.toast('The file has no boards', { type: 'error' }); return; }
    const n = bundle.state.boards.length;
    const how = await UI.choose(`The file has ${n} ${U.plural(n, 'board', 'boards', 'boards')}. How should it be imported?`, [
      { label: 'Add as new boards', value: 'add', hint: 'Current boards stay; tags are matched by name' },
      { label: 'Replace everything', value: 'replace', hint: 'All current data will be replaced with the file contents', cls: 'danger' },
    ], { title: 'Import' });
    if (!how) return;
    await storeBundleImages(bundle);
    if (how === 'add') { Store.importBoards(bundle.state); UI.toast('Boards imported: ' + n); }
    else { await keepCopy('before'); Store.replaceState(bundle.state, { edit: true }); UI.toast('Data replaced from file'); }
  }

  function makeProvider(key, name, backend) {
    const p = { key, name, status: 'off', message: '', lastSync: 0, busy: false, again: false, conflict: false, running: null };

    Object.defineProperties(p, Object.getOwnPropertyDescriptors(backend));

    for (const m of ['writeState', 'writeImage']) {
      const fn = p[m];
      if (typeof fn === 'function') p[m] = function (...a) { return wiping ? Promise.reject(new Error('wiping')) : fn.apply(this, a); };
    }
    return p;
  }

  async function pool(items, n, fn) {
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
  }

  const EMPTY = {};
  const parseState = t => (t == null ? null : t.trim() ? JSON.parse(t) : EMPTY);

  async function readRemote(p) {
    for (let i = 0; ; i++) {
      const s = await p.readState();
      if (s !== EMPTY) return s;
      if (i >= 12 || wiping || p.status === 'off') return null;
      await new Promise(r => setTimeout(r, 5000));
    }
  }

  const isBusy = async r => r.status === 429 || r.status === 500 || r.status === 502 || r.status === 503
    || (r.status === 403 && /rateLimitExceeded|userRateLimitExceeded/i.test(await r.clone().text()));

  async function patient(send, once = false) {
    for (let i = 0; ; i++) {
      const r = await send();
      if (i >= 4 || (once && r.status >= 500) || !(await isBusy(r))) return r;
      const after = Number(r.headers.get('Retry-After'));
      await new Promise(res => setTimeout(res, after > 0 && after <= 30 ? after * 1000 : 800 * 2 ** i + Math.random() * 400));
    }
  }

  const Folder = makeProvider('folder', 'Folder', {
    supported: typeof window.showDirectoryPicker === 'function',
    handle: null, imgIndex: null,
    async init() {
      if (!this.supported) return;
      try { this.handle = await DB.get('kv', 'folderHandle'); } catch (e) { this.handle = null; }
      if (!this.handle) return;
      const p = await this.handle.queryPermission({ mode: 'readwrite' });
      this.status = p === 'granted' ? 'ok' : 'needs-permission';
      this.lastSync = (await DB.get('kv', 'folder:lastSync')) || 0;
      emit();
    },
    get label() { return this.handle ? this.handle.name : ''; },
    async connect() {
      const handle = await window.showDirectoryPicker({ id: 'tierlists', mode: 'readwrite' });
      this.handle = handle; this.imgIndex = null;
      await DB.put('kv', 'folderHandle', handle);
      await DB.put('kv', 'folder:base', null);
      this.status = 'ok'; emit();
      return runSync(this, { interactive: true, first: true });
    },
    async reauth() {
      if (!this.handle) return;
      const p = await this.handle.requestPermission({ mode: 'readwrite' });
      this.status = p === 'granted' ? 'ok' : 'needs-permission'; emit();
      if (p === 'granted') return runSync(this, { interactive: true });
    },
    async disconnect() {
      this.handle = null; this.status = 'off'; this.imgIndex = null;
      await DB.del('kv', 'folderHandle'); emit();
    },
    ready() { return this.status === 'ok' || this.status === 'conflict' || this.status === 'error'; },
    async readState() {
      try {
        const fh = await this.handle.getFileHandle(STATE_FILE);
        const f = await fh.getFile();
        return parseState(await f.text());
      } catch (e) {
        if (e.name === 'NotFoundError') return null;
        throw e;
      }
    },
    async writeState(json) {
      const fh = await this.handle.getFileHandle(STATE_FILE, { create: true });
      const w = await fh.createWritable();
      await w.write(json); await w.close();
    },
    async imagesDir() { return this.handle.getDirectoryHandle('images', { create: true }); },
    async listImages() {
      const dir = await this.imagesDir();
      const idx = new Map();
      for await (const [fname, fh] of dir.entries()) {
        if (fh.kind !== 'file') continue;
        idx.set(Img.idOfName(fname), fh);
      }
      this.imgIndex = idx;
      return idx;
    },
    async writeImage(id, blob) {
      const dir = await this.imagesDir();
      const fh = await dir.getFileHandle(id + '.' + Img.extOf(blob), { create: true });
      const w = await fh.createWritable();
      await w.write(blob); await w.close();
      if (this.imgIndex) this.imgIndex.set(id, fh);
    },
    async readImage(id) {
      const fh = this.imgIndex && this.imgIndex.get(id);
      if (!fh) return null;
      const f = await fh.getFile();
      const ext = fh.name.split('.').pop().toLowerCase();
      return new Blob([await f.arrayBuffer()], { type: f.type || Img.typeOfExt(ext) });
    },
  });

  const Native = (() => {

    const wv = location.hostname === 'app.tierlist.example' && window.chrome && window.chrome.webview;
    let seq = 0;
    const pending = new Map();
    if (wv) {
      wv.addEventListener('message', e => {
        let m = e.data;
        try { if (typeof m === 'string') m = JSON.parse(m); } catch (err) { return; }
        const p = m && pending.get(m.id);
        if (!p) return;
        pending.delete(m.id);
        if (m.ok) p.res(m.result); else p.rej(new Error(m.error || 'App error'));
      });
    }

    const tauri = !wv && window.__TAURI__ && window.__TAURI__.core;
    const call = (cmd, args) => {
      if (tauri) return tauri.invoke('native', { cmd, args: args || {} }).catch(e => { throw new Error(String(e && e.message || e)); });
      return new Promise((res, rej) => {
        if (!wv) return rej(new Error('Available only in EasyTierLister.exe'));
        const id = ++seq;
        pending.set(id, { res, rej });
        wv.postMessage(JSON.stringify({ id, cmd, args: args || {} }));
      });
    };
    if (tauri) {

      window.open = url => { if (/^https?:/i.test(String(url))) call('openUrl', { url: String(url) }); return null; };

      const outside = e => {
        const a = e.target.closest && e.target.closest('a[href]');
        if (a && /^https?:/i.test(a.href) && a.origin !== location.origin) { e.preventDefault(); call('openUrl', { url: a.href }); }
      };
      document.addEventListener('click', outside, true);
      document.addEventListener('auxclick', outside, true);

      window.__TAURI__.event.listen('etl-close', () => {
        let r = 'close';
        try { r = typeof App !== 'undefined' && App.beforeClose ? App.beforeClose() : 'close'; } catch (e) { r = 'close'; }
        call(r === 'wait' ? 'closeWait' : 'closeNow').catch(() => {});
      });
    }
    return { available: !!(wv || tauri), platform: tauri ? 'tauri' : wv ? 'windows' : '', call };
  })();

  const Tg = (() => {
    const w = window.Telegram && window.Telegram.WebApp;
    const available = !!(w && w.initData);
    let session = '', sessionExp = 0;
    let sessionP = null;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const post = (path, body, auth) => fetch('/api/' + path, {
      method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth ? { Authorization: 'Bearer ' + auth } : {}), body: JSON.stringify(body || {}),
    });

    function ensureSession(force) {
      if (session && !force) return Promise.resolve(session);
      if (!sessionP) {
        sessionP = (async () => {
          const r = await post('session', { initData: w.initData });
          const j = await r.json().catch(() => ({}));

          if (r.status === 401) throw new Error(I18n.tr('Please reopen the Mini App'));
          if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
          session = j.session; sessionExp = j.exp * 1000;
          return session;
        })().finally(() => { sessionP = null; });
      }
      return sessionP;
    }

    async function renewIfOld() {
      if (!session || Date.now() < sessionExp - 3600 * 1000) return;
      try {
        const r = await post('session/renew', {}, session);
        if (r.ok) { const j = await r.json(); session = j.session; sessionExp = j.exp * 1000; }
      } catch (e) {  }
    }

    async function api(path, body) {
      const send = () => post(path, body, session);
      await ensureSession();
      await renewIfOld();
      let r = await send();
      if (r.status === 401) { await ensureSession(true); r = await send(); }
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
      return j;
    }

    let login = null;
    const loginFresh = () => !!login && Date.now() < login.exp * 1000 - 60 * 1000;
    async function prepareLogin() {
      if (loginFresh()) return;
      try { login = await api('google/login'); } catch (e) { login = null; }
    }

    async function confirmCode() {
      let msg = 'Enter the code from the page that opened after you signed in to Google';
      for (let i = 0; i < 5; i++) {
        const code = await UI.prompt(msg, '', { title: 'Confirmation code', ok: 'Confirm', placeholder: '123 456' });
        if (code == null) throw new Error(I18n.tr('Sign-in cancelled'));
        try { return await api('google/confirm', { code }); } catch (e) {
          if (/wrong code/.test(e.message)) { msg = 'Wrong code. Check it and try again'; continue; }
          throw new Error(I18n.tr(/expired|attempts/.test(e.message) ? 'The code has expired. Sign in with Google again' : e.message));
        }
      }
      throw new Error(I18n.tr('The code has expired. Sign in with Google again'));
    }

    async function call(cmd, args) {
      switch (cmd) {
        case 'googleStatus': { const st = await api('me'); if (!st.signedIn && st.configured) prepareLogin(); return st; }
        case 'googleToken': { const t = await api('google/token', { force: !!(args && args.force) }); return t.token ? t : null; }
        case 'googleSignOut': return api('google/signout');
        case 'spotifyMeta': return api('meta/spotify', { url: args && args.url });
        case 'steamMeta': return api('meta/steam', { id: args && args.id });
        case 'pageMeta': return api('meta/page', { url: args && args.url });
        case 'googleSignIn': {

          if (loginFresh()) w.openLink(login.url);
          else { const l = await api('google/login'); UI.gesture('Google sign-in is ready', 'Open', () => w.openLink(l.url)); }
          login = null;
          const t0 = Date.now();
          while (Date.now() - t0 < 10 * 60 * 1000) {
            await sleep(2500);
            const st = await api('me').catch(() => null);
            if (st && st.signedIn) return st;
            if (st && st.pending) return confirmCode();
          }
          throw new Error(I18n.tr('Sign-in was not finished within 10 minutes. Please try again.'));
        }
        default: throw new Error('Unsupported in Telegram: ' + cmd);
      }
    }

    const on = (name, fn) => { if (available && w.onEvent) { try { w.onEvent(name, fn); } catch (e) {  } } };
    if (available) {
      try {
        w.ready();
        w.expand();
        if (w.disableVerticalSwipes) w.disableVerticalSwipes();
      } catch (e) {  }
      document.documentElement.classList.add('in-telegram');

      const full = () => document.documentElement.classList.toggle('tg-full', !!w.isFullscreen);
      full();
      on('fullscreenChanged', full);
    }

    function paint() {
      if (!available) return;
      const css = getComputedStyle(document.documentElement);
      const bg = css.getPropertyValue('--bg').trim(), bar = css.getPropertyValue('--surface').trim();
      try {
        if (bg && w.setHeaderColor) w.setHeaderColor(bg);
        if (bg && w.setBackgroundColor) w.setBackgroundColor(bg);
        if (bar && w.setBottomBarColor) w.setBottomBarColor(bar);
      } catch (e) {  }
    }
    return { available, call, webApp: w, paint, prepareLogin, on };
  })();

  const GAuth = Native.available ? Native : (Tg.available ? Tg : null);

  const SEP = Native.platform === 'tauri' ? '/' : '\\';
  const join = (...p) => p.filter(Boolean).join(SEP).replace(/(?!^)[\\/]{2,}/g, SEP);

  const Disk = makeProvider('native', 'Folder', {
    supported: Native.available, path: '', imgIndex: null,
    async init() {
      if (!this.supported) return;
      this.path = (await DB.get('kv', 'native:path')) || '';
      this.lastSync = (await DB.get('kv', 'native:lastSync')) || 0;
      if (this.path) {
        try { this.status = (await Native.call('exists', { path: this.path })) ? 'ok' : 'error'; }
        catch (e) { this.status = 'error'; }
        if (this.status === 'error') this.message = 'Folder unavailable: ' + this.path;
      }
      emit();
    },
    get label() { return this.path; },
    get handle() { return !!this.path; },

    async connectPath(path) {
      await Native.call('ensureDir', { path });
      await Native.call('ensureDir', { path: join(path, 'images') });
      this.path = path; this.imgIndex = null;
      await DB.put('kv', 'native:path', path);
      await DB.put('kv', 'native:base', null);
      this.status = 'ok'; this.message = ''; emit();
      return runSync(this, { interactive: true, first: true });
    },
    async disconnect() {
      this.path = ''; this.status = 'off'; this.imgIndex = null;
      await DB.del('kv', 'native:path'); emit();
    },
    ready() { return !!this.path && (this.status === 'ok' || this.status === 'conflict' || this.status === 'error'); },
    async readState() {
      const t = await Native.call('readText', { path: join(this.path, STATE_FILE) });
      return parseState(t);
    },
    async writeState(json) { await Native.call('writeText', { path: join(this.path, STATE_FILE), text: json }); },
    async listImages() {
      const names = await Native.call('list', { path: join(this.path, 'images') });
      this.imgIndex = new Map((names || []).filter(n => !/\.tmp$/i.test(n)).map(n => [Img.idOfName(n), n]));
      return this.imgIndex;
    },
    async writeImage(id, blob) {
      const data = (await U.blobToDataURL(blob)).split(',')[1];
      const name = id + '.' + Img.extOf(blob);
      await Native.call('writeBase64', { path: join(this.path, 'images', name), data });
      if (this.imgIndex) this.imgIndex.set(id, name);
    },
    async readImage(id) {
      const name = this.imgIndex && this.imgIndex.get(id);
      if (!name) return null;
      const b64 = await Native.call('readBase64', { path: join(this.path, 'images', name) });
      if (!b64) return null;
      const type = Img.typeOfName(name);
      return (await fetch('data:' + type + ';base64,' + b64)).blob();
    },
    openInExplorer() { if (this.path) Native.call('openFolder', { path: this.path }).catch(() => {}); },
  });

  const API = 'https://www.googleapis.com/drive/v3/files';
  const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
  const FOLDER_NAME = 'EasyTierLister';
  const GDrive = makeProvider('gdrive', 'Google Drive', {
    clientId: '', token: null, tokenP: null, tokenExp: 0, tokenClient: null, folderId: null, stateId: null, imgIndex: null, auto: true,
    email: '', configured: false, stateCache: null,
    get signedIn() { return this.status !== 'off' && this.status !== 'needs-login'; },

    get native() { return !!GAuth; },
    get supported() { return !!GAuth || /^https?:$/.test(location.protocol); },
    async init() {
      this.auto = (await DB.get('kv', 'gdrive:auto')) !== false;
      this.lastSync = (await DB.get('kv', 'gdrive:lastSync')) || 0;
      if (this.native) {
        await this.refreshStatus();
        if (this.status === 'ok') runSync(this);
        return;
      }
      this.clientId = (await DB.get('kv', 'gdrive:clientId')) || '';
      const was = await DB.get('kv', 'gdrive:connected');
      if (was && this.clientId) { this.status = 'needs-login'; emit(); }
    },
    async refreshStatus() {
      try {
        const st = await GAuth.call('googleStatus');
        this.configured = !!st.configured;
        this.email = st.email || '';
        if (st.signedIn) { if (this.status === 'off' || this.status === 'needs-login') this.status = 'ok'; }
        else if (this.status !== 'off') this.status = (await DB.get('kv', 'gdrive:connected')) ? 'needs-login' : 'off';
      } catch (e) {
        this.configured = false;

        if (Tg.available && this.status === 'off' && await DB.get('kv', 'gdrive:connected')) { this.status = 'error'; this.message = e.message; }
      }
      emit();
    },
    async configure(json) {
      const st = await Native.call('googleConfig', { json });
      this.configured = !!st.configured;
      emit();
    },
    get label() { return this.email || (this.status === 'ok' ? 'folder “' + FOLDER_NAME + '»' : ''); },
    async setClientId(id) { this.clientId = id.trim(); await DB.put('kv', 'gdrive:clientId', this.clientId); this.tokenClient = null; emit(); },
    async setAuto(v) { this.auto = v; await DB.put('kv', 'gdrive:auto', v); emit(); },
    loadGis() {
      if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
      return new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client';
        s.onload = () => res();
        s.onerror = () => rej(new Error('Could not load Google Identity Services (no internet?)'));
        document.head.appendChild(s);
      });
    },
    async login() {
      if (this.native) {
        const st = await GAuth.call('googleSignIn', { lang: I18n.lang });
        this.email = st.email || '';
        this.token = null; this.resetRemote();
        await DB.put('kv', 'gdrive:connected', true);
        this.status = 'ok'; this.message = ''; emit();
        return runSync(this, { interactive: true, first: !(await DB.get('kv', 'gdrive:base')) });
      }
      if (!this.clientId) throw new Error('Enter an OAuth Client ID');
      await this.loadGis();
      await new Promise((res, rej) => {
        this.tokenClient = google.accounts.oauth2.initTokenClient({
          client_id: this.clientId,
          scope: 'https://www.googleapis.com/auth/drive.file',
          callback: r => {
            if (r.error) return rej(new Error(r.error_description || r.error));
            this.token = r.access_token;
            this.tokenExp = Date.now() + (r.expires_in - 60) * 1000;
            res();
          },
          error_callback: e => rej(new Error(e.message || e.type || 'Sign-in cancelled')),
        });
        this.tokenClient.requestAccessToken({ prompt: '' });
      });
      await DB.put('kv', 'gdrive:connected', true);
      this.status = 'ok'; emit();
      return runSync(this, { interactive: true, first: !(await DB.get('kv', 'gdrive:base')) });
    },

    async disconnect() {
      let err = null;
      if (this.native) { try { await GAuth.call('googleSignOut'); } catch (e) { err = e; } }
      else if (this.token && window.google) try { google.accounts.oauth2.revoke(this.token, () => {}); } catch (e) {  }
      this.token = null; this.email = ''; this.status = 'off';
      await this.resetRemote({ base: true });
      await DB.put('kv', 'gdrive:connected', false);
      emit();
      if (err) throw err;
    },
    ready() {
      if (this.native) return ['ok', 'conflict', 'error'].includes(this.status);
      if (!this.token) return false;
      if (Date.now() > this.tokenExp) { this.status = 'needs-login'; emit(); return false; }
      return true;
    },

    async resetRemote({ base = false } = {}) {
      this.folderId = this.stateId = null; this.imgIndex = null; this.stateCache = null;
      if (base) await DB.put('kv', 'gdrive:base', null);
    },

    ensureToken(force) {
      if (!this.native) return Promise.resolve();
      if (!force && this.token && Date.now() < this.tokenExp) return Promise.resolve();
      if (!this.tokenP) this.tokenP = this.fetchToken(force).finally(() => { this.tokenP = null; });
      return this.tokenP;
    },
    async fetchToken(force) {
      const t = await GAuth.call('googleToken', { force: !!force });
      if (!t) { this.token = null; if (this.status !== 'off') this.status = 'needs-login'; emit(); throw new Error('Sign in to Google again'); }
      this.token = t.token; this.tokenExp = t.exp;

      if (t.email && this.email && t.email !== this.email) await this.resetRemote({ base: true });
      if (t.email) this.email = t.email;
    },
    async req(url, opts = {}, retried = false) {
      await this.ensureToken();
      const used = this.token;
      const r = await patient(() => fetch(url, Object.assign({}, opts, { headers: Object.assign({ Authorization: 'Bearer ' + used }, opts.headers || {}) })), opts.method === 'POST');
      if (r.status === 401 && this.native && !retried) {

        if (this.token === used) await this.ensureToken(true);
        return this.req(url, opts, true);
      }
      if (r.status === 401) {
        this.token = null;
        if (!this.native) { this.status = 'needs-login'; emit(); }
        throw new Error('The Google session expired, sync again');
      }
      if (r.status === 403) {
        const txt = await r.text();

        if (/insufficient[^"]*scope|ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficientPermissions/i.test(txt)) {
          this.token = null;
          if (this.native) { try { await GAuth.call('googleSignOut'); } catch (e) {  } }
          this.status = 'needs-login'; emit();
          throw new Error(I18n.tr('Google did not grant access to Drive. Sign in again and tick every checkbox on the Google page, including access to Google Drive files.'));
        }
        throw new Error('Google Drive: 403 ' + txt.slice(0, 200));
      }
      if (!r.ok) throw new Error('Google Drive: ' + r.status + ' ' + (await r.text()).slice(0, 200));
      return r;
    },
    async list(q, order = '') {
      const files = [];
      let page = '';
      do {
        const u = API + '?spaces=drive&pageSize=1000&fields=nextPageToken,files(id,name,modifiedTime,size,parents)&q=' + encodeURIComponent(q) + (order ? '&orderBy=' + encodeURIComponent(order) : '') + (page ? '&pageToken=' + page : '');
        const j = await (await this.req(u)).json();
        files.push(...j.files);
        page = j.nextPageToken || '';
      } while (page);
      return files;
    },
    async create(name, mimeType, parent) {
      const body = { name, mimeType };
      if (parent) body.parents = [parent];
      return (await this.req(API + '?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
    },
    async upload(id, data, type) {
      await this.req(UPLOAD + '/' + id + '?uploadType=media', { method: 'PATCH', headers: { 'Content-Type': type }, body: data });
    },
    async ensureFolder() {
      if (this.folderId) return this.folderId;

      const q = FOLDER_NAME.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      const f = await this.list(`name='${q}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
      let id = f.length ? f[0].id : '';

      if (f.length > 1) {
        const mine = new Set(f.map(x => x.id));
        const live = (await this.list(`name='${STATE_FILE}' and trashed=false`, 'modifiedTime desc')).map(x => (x.parents || [])[0]).find(x => mine.has(x));
        if (live) id = live;
      }
      this.folderId = id || (await this.create(FOLDER_NAME, 'application/vnd.google-apps.folder')).id;
      return this.folderId;
    },
    async readState() {
      const known = this.folderId, q = id => `'${id}' in parents and name='${STATE_FILE}' and trashed=false`;

      let f = await this.list(q(await this.ensureFolder()), 'modifiedTime desc');

      if (!f.length && known) { this.folderId = null; const now = await this.ensureFolder();

        if (now !== known) { await this.resetRemote({ base: true }); this.folderId = now; f = await this.list(q(now), 'modifiedTime desc'); }
      }
      if (!f.length) { this.stateId = null; this.stateCache = null; return null; }
      this.stateId = f[0].id;

      const c = this.stateCache;
      if (!(c && c.id === f[0].id && c.mod === f[0].modifiedTime)) {
        this.stateCache = { id: f[0].id, mod: f[0].modifiedTime, json: await (await this.req(API + '/' + this.stateId + '?alt=media')).text() };
      }
      return parseState(this.stateCache.json);
    },
    async writeState(json) {
      const folder = await this.ensureFolder();
      this.stateCache = null;

      if (this.stateId) await this.upload(this.stateId, json, 'application/json');
      else this.stateId = (await this.createWith({ name: STATE_FILE, mimeType: 'application/json', parents: [folder] }, new Blob([json], { type: 'application/json' }))).id;
    },
    async listImages() {
      const folder = await this.ensureFolder();
      const files = await this.list(`'${folder}' in parents and name contains 'img_' and trashed=false`);

      files.filter(f => f.size === '0').forEach(f => this.req(API + '/' + f.id, { method: 'DELETE' }).catch(() => {}));
      this.imgIndex = new Map(files.filter(f => f.size !== '0').map(f => [Img.idOfName(f.name), f]));
      return this.imgIndex;
    },

    async createWith(meta, blob) {
      const type = meta.mimeType;
      const b = 'etl' + Math.random().toString(36).slice(2);
      const body = new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${type}\r\n\r\n`, blob, `\r\n--${b}--`]);
      return (await this.req(UPLOAD + '?uploadType=multipart&fields=id,name', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body })).json();
    },
    async writeImage(id, blob) {
      const folder = await this.ensureFolder();
      const f = await this.createWith({ name: id + '.' + Img.extOf(blob), mimeType: blob.type || 'application/octet-stream', parents: [folder] }, blob);
      if (this.imgIndex) this.imgIndex.set(id, { id: f.id, name: f.name });
    },
    async readImage(id) {
      const f = this.imgIndex && this.imgIndex.get(id);
      if (!f) return null;
      const r = await this.req(API + '/' + f.id + '?alt=media');
      const b = await r.blob();
      const ext = (f.name || '').split('.').pop().toLowerCase();
      return b.type && b.type !== 'application/octet-stream' ? b : new Blob([b], { type: Img.typeOfExt(ext) });
    },
  });

  const DROPBOX_KEY = '7p7lbuimmc774n2';
  const YANDEX_ID = 'ceb815077cad4ad19e641de1eda45a96';
  const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  function openExternal(url) {
    const w = Tg.available && Tg.webApp;
    if (!w) window.open(url, '_blank', 'noopener');
    else if (/^https:\/\/t\.me\//.test(url)) w.openTelegramLink(url);
    else w.openLink(url);
  }
  const httpError = async (svc, r) => new Error(svc + ': ' + r.status + ' ' + (await r.text()).slice(0, 200));

  function cloudProvider(key, name, api) {
    return makeProvider(key, name, Object.assign({
      auth: null, auto: true, imgIndex: null, stateCache: null, refreshP: null,
      get supported() { return !!api.clientId; },
      get signedIn() { return !!this.auth; },
      get label() { return (this.auth && this.auth.account) || ''; },
      async init() {
        if (!this.supported) return;
        this.auth = (await DB.get('kv', key + ':auth')) || null;
        this.auto = (await DB.get('kv', key + ':auto')) !== false;
        this.lastSync = (await DB.get('kv', key + ':lastSync')) || 0;
        if (this.auth) { this.status = 'ok'; emit(); runSync(this); }
      },
      async setAuto(v) { this.auto = v; await DB.put('kv', key + ':auto', v); emit(); },
      async saveAuth(a) { this.auth = a; await DB.put('kv', key + ':auth', a); },

      async login() {
        const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
        const url = await api.authUrl(verifier);

        if (!Tg.available) openExternal(url);
        const open = h('button', { class: 'btn', onClick: () => openExternal(url) }, I18n.tr('Open the sign-in page'));
        const code = await UI.prompt(api.codePrompt, '', { title: name, placeholder: '…', extra: open });
        if (!code || !code.trim()) return null;
        const a = await api.exchange(code.trim(), verifier);
        if (!a.account) a.account = await api.account(a).catch(() => '');

        const prev = await DB.get('kv', key + ':account');
        if (!a.account || prev !== a.account) await DB.put('kv', key + ':base', null);
        await DB.put('kv', key + ':account', a.account || '');
        await this.saveAuth(a);
        await DB.put('kv', 'storage:chosen', true);
        this.imgIndex = null; this.stateCache = null;
        this.status = 'ok'; this.message = ''; emit();
        return runSync(this, { interactive: true, first: !(await DB.get('kv', key + ':base')) });
      },
      async disconnect() {
        const a = this.auth;
        await this.saveAuth(null);

        try { await this.running; } catch (e) {  }
        this.status = 'off'; this.imgIndex = null; this.stateCache = null;
        await DB.put('kv', key + ':base', null);
        emit();
        if (a && api.revoke) api.revoke(a).catch(() => {});
      },
      ready() { return !!this.auth && ['ok', 'conflict', 'error'].includes(this.status); },

      async wipeRemote() { await api.removeAll(this.req.bind(this)); this.stateCache = null; this.imgIndex = null; },

      async token(force) {
        const a = this.auth;
        if (!a) throw new Error(I18n.tr('Please sign in again'));
        if (a.refresh && (force || (a.exp && Date.now() > a.exp - 60000))) {
          if (!this.refreshP) {
            this.refreshP = api.refresh(a)

              .then(n => { if (this.auth === a) return this.saveAuth(Object.assign({}, a, n)); })
              .catch(e => { if (e.status === 400 || e.status === 401) this.needsLogin(); throw e; })
              .finally(() => { this.refreshP = null; });
          }
          await this.refreshP;
        }
        if (!this.auth) throw new Error(I18n.tr('Please sign in again'));
        return this.auth.access;
      },

      needsLogin() { this.status = 'needs-login'; emit(); throw new Error(`${name}: please sign in again.`); },

      async req(url, opts = {}, allow = []) {
        const send = async force => { const t = await this.token(force); return patient(() => fetch(url, Object.assign({}, opts, { headers: Object.assign({ Authorization: api.authHeader(t) }, opts.headers || {}) }))); };
        let r = await send(false);

        if (r.status === 401 && this.auth && this.auth.refresh) r = await send(true);
        if (r.status === 401) this.needsLogin();
        if (!r.ok && !allow.includes(r.status)) throw await httpError(name, r);
        return r;
      },
      async readState() {
        const req = this.req.bind(this);

        const ver = await api.stat(req, STATE_FILE);
        if (!ver) { this.stateCache = null; return null; }
        if (!(this.stateCache && this.stateCache.ver === ver)) {
          const r = await api.download(req, STATE_FILE);
          if (!r) return null;
          this.stateCache = { ver, json: await r.text() };
        }
        return parseState(this.stateCache.json);
      },
      async writeState(json) {
        this.stateCache = null;
        const ver = await api.put(this.req.bind(this), STATE_FILE, new Blob([json], { type: 'application/json' }));
        if (ver) this.stateCache = { ver, json };
      },
      async listImages() {
        const files = await api.listAll(this.req.bind(this));
        this.imgIndex = new Map(files.filter(f => /^img_/.test(f.name) && f.size > 0).map(f => [Img.idOfName(f.name), f]));
        return this.imgIndex;
      },
      async writeImage(id, blob) {
        const n = id + '.' + Img.extOf(blob);
        await api.put(this.req.bind(this), n, blob);
        if (this.imgIndex) this.imgIndex.set(id, { name: n, size: blob.size });
      },
      async readImage(id) {
        const f = this.imgIndex && this.imgIndex.get(id);
        if (!f) return null;
        const r = await api.download(this.req.bind(this), f.name, f);
        if (!r) return null;
        return new Blob([await r.blob()], { type: Img.typeOfName(f.name) });
      },
    }));
  }

  const DBX = 'https://api.dropboxapi.com/', DBX_C = 'https://content.dropboxapi.com/2/files/';
  async function dbxToken(params) {
    const r = await fetch(DBX + 'oauth2/token', { method: 'POST', body: new URLSearchParams(Object.assign({ client_id: DROPBOX_KEY }, params)) });
    if (!r.ok) throw Object.assign(await httpError('Dropbox', r), { status: r.status });
    const j = await r.json();
    return { access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in || 14400) * 1000 };
  }
  const dbxJson = (req, path, body, allow) => req(DBX + '2/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, allow);
  const Dropbox = cloudProvider('dropbox', 'Dropbox', {
    clientId: DROPBOX_KEY,
    codePrompt: 'Allow access on the Dropbox page and paste the code it shows here',
    async authUrl(verifier) {
      const ch = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
      return 'https://www.dropbox.com/oauth2/authorize?' + new URLSearchParams({ client_id: DROPBOX_KEY, response_type: 'code', code_challenge: ch, code_challenge_method: 'S256', token_access_type: 'offline' });
    },
    exchange: (code, verifier) => dbxToken({ grant_type: 'authorization_code', code, code_verifier: verifier }),

    refresh: a => dbxToken({ grant_type: 'refresh_token', refresh_token: a.refresh }).then(n => ({ access: n.access, exp: n.exp })),
    authHeader: t => 'Bearer ' + t,
    async account(a) {
      const r = await fetch(DBX + '2/users/get_current_account', { method: 'POST', headers: { Authorization: 'Bearer ' + a.access } });
      return r.ok ? ((await r.json()).email || '') : '';
    },
    revoke: a => fetch(DBX + '2/auth/token/revoke', { method: 'POST', headers: { Authorization: 'Bearer ' + a.access } }),

    async listAll(req) {
      let j = await (await dbxJson(req, 'files/list_folder', { path: '', limit: 2000 })).json();
      const out = j.entries.slice();
      while (j.has_more) { j = await (await dbxJson(req, 'files/list_folder/continue', { cursor: j.cursor })).json(); out.push(...j.entries); }
      return out.filter(e => e['.tag'] === 'file').map(e => ({ name: e.name, size: e.size, ver: e.rev }));
    },
    async stat(req, n) {
      const r = await dbxJson(req, 'files/get_metadata', { path: '/' + n }, [409]);
      return r.status === 409 ? null : (await r.json()).rev;
    },
    async download(req, n) {
      const r = await req(DBX_C + 'download', { method: 'POST', headers: { 'Dropbox-API-Arg': JSON.stringify({ path: '/' + n }) } }, [409]);
      return r.status === 409 ? null : r;
    },
    async removeAll(req) {
      const names = (await this.listAll(req)).map(f => ({ path: '/' + f.name }));
      for (let i = 0; i < names.length; i += 1000) await dbxJson(req, 'files/delete_batch', { entries: names.slice(i, i + 1000) });
    },
    async put(req, n, blob) {
      const r = await req(DBX_C + 'upload', { method: 'POST', headers: { 'Dropbox-API-Arg': JSON.stringify({ path: '/' + n, mode: 'overwrite', mute: true }), 'Content-Type': 'application/octet-stream' }, body: blob });
      return (await r.json()).rev;
    },
  });

  const YD = 'https://cloud-api.yandex.net/v1/disk';
  const ydPath = n => encodeURIComponent('app:/' + n);

  async function ydHref(href, opts) {
    const r = await fetch(href, opts);
    if (!r.ok) throw await httpError('Yandex Disk', r);
    return r;
  }
  const Yandex = cloudProvider('ydisk', 'Yandex Disk', {
    clientId: YANDEX_ID,
    codePrompt: 'Allow access on the Yandex page and paste the token it shows here',
    async authUrl() { return 'https://oauth.yandex.ru/authorize?' + new URLSearchParams({ response_type: 'token', client_id: YANDEX_ID, force_confirm: 'yes' }); },

    async exchange(code) {
      const m = /access_token=([^&\s]+)/.exec(code);
      const access = (m ? decodeURIComponent(m[1]) : code).replace(/\s+/g, '');
      const r = await fetch(YD + '/?fields=user', { headers: { Authorization: 'OAuth ' + access } });
      if (!r.ok) throw new Error(I18n.tr('This token did not work. Copy the whole token from the Yandex page'));
      const u = (await r.json()).user || {};
      return { access, exp: 0, account: u.display_name || u.login || '' };
    },
    authHeader: t => 'OAuth ' + t,
    account: async () => '',

    async listAll(req) {
      const f = ['name', 'size', 'md5', 'type', 'file'].map(k => '_embedded.items.' + k).join(',');
      const r = await req(YD + '/resources?path=' + ydPath('') + '&limit=10000&fields=' + f, {}, [404]);
      if (r.status === 404) return [];
      return (((await r.json())._embedded || {}).items || []).filter(x => x.type === 'file').map(x => ({ name: x.name, size: x.size, ver: x.md5, url: x.file }));
    },
    async stat(req, n) {
      const r = await req(YD + '/resources?path=' + ydPath(n) + '&fields=md5', {}, [404]);
      return r.status === 404 ? null : (await r.json()).md5;
    },
    async download(req, n, f) {

      if (f && f.url) { const d = await fetch(f.url).catch(() => null); if (d && d.ok) return d; }
      const r = await req(YD + '/resources/download?path=' + ydPath(n), {}, [404]);
      return r.status === 404 ? null : ydHref((await r.json()).href);
    },
    removeAll: req => req(YD + '/resources?permanently=true&path=' + ydPath(''), { method: 'DELETE' }, [404]),
    async put(req, n, blob) {
      const r = await req(YD + '/resources/upload?overwrite=true&path=' + ydPath(n));
      await ydHref((await r.json()).href, { method: 'PUT', body: blob });
      return n === STATE_FILE ? this.stat(req, n) : null;
    },
  });

  const clouds = [Dropbox, Yandex].filter(p => p.supported);
  const providers = (Native.available ? [Disk, GDrive] : Tg.available ? [GDrive] : [Folder, GDrive]).concat(clouds);

  const LOOK_KEYS = Store.LOOK_KEYS.concat(Store.COVER_KEYS);
  let boardRules = {};
  const boardRule = id => boardRules[id] || 'all';
  async function setBoardRule(id, v) {
    const was = boardRule(id);
    if (v === 'all') delete boardRules[id]; else boardRules[id] = v;
    await DB.put('kv', 'boardSync', boardRules);

    if (was === 'off' && v !== 'off') Store.update(() => {}, { undo: false, board: id });
    emit();
  }
  const noRules = () => !Object.keys(boardRules).length;
  const byId = s => new Map(((s && s.boards) || []).map(b => [b.id, b]));

  const withLook = (b, other) => {
    if (boardRule(b.id) !== 'look' || !other) return b;
    const o = Object.assign({}, b);
    Store.takeKeys(o, other, LOOK_KEYS);
    return o;
  };

  function outgoing(local, remote) {
    if (noRules()) return local;
    const rb = byId(remote);
    const kept = withTags(local, remote, [...rb.values()].filter(b => boardRule(b.id) === 'off'));
    const boards = [];
    for (const b of local.boards) {
      if (boardRule(b.id) !== 'off') boards.push(withLook(b, rb.get(b.id)));
      else if (kept.boards.has(b.id)) boards.push(kept.boards.get(b.id));
    }

    const here = new Set(local.boards.map(b => b.id));
    kept.boards.forEach((r, id) => { if (!here.has(id)) boards.push(r); });
    return Object.assign({}, local, { boards, tags: kept.tags });
  }

  function withTags(s, other, boards) {
    const tags = (s.tags || []).slice(), have = new Set(tags.map(t => t.id)), map = {};
    const used = new Set(boards.flatMap(b => Object.values(b.items || {}).flatMap(it => (it && it.tags) || [])));
    for (const t of (other && other.tags) || []) {
      if (!used.has(t.id) || have.has(t.id)) continue;
      const same = tags.find(x => U.norm(x.name) === U.norm(t.name));
      if (same) map[t.id] = same.id; else tags.push(t);
    }
    if (!Object.keys(map).length) return { tags, boards: new Map(boards.map(b => [b.id, b])) };
    return { tags, boards: new Map(boards.map(b => {
      const items = {};
      for (const id in b.items) { const it = b.items[id]; items[id] = it && it.tags ? Object.assign({}, it, { tags: [...new Set(it.tags.map(x => map[x] || x))] }) : it; }
      return [b.id, Object.assign({}, b, { items })];
    })) };
  }

  function incoming(remote, local) {
    if (noRules()) return remote;
    const lb = byId(local);
    const boards = (remote.boards || []).filter(b => boardRule(b.id) !== 'off').map(b => withLook(b, lb.get(b.id)));
    const kept = withTags(remote, local, local.boards.filter(b => boardRule(b.id) === 'off'));
    local.boards.forEach((l, i) => { if (kept.boards.has(l.id)) boards.splice(Math.min(i, boards.length), 0, kept.boards.get(l.id)); });
    return Object.assign({}, remote, { boards, tags: kept.tags });
  }

  async function push(p, remote = null) {

    const s = outgoing(Store.get(), remote);

    const out = Object.assign({}, s, { boards: s.boards.filter(b => !Store.isStarter(b)) });
    if (!out.boards.find(b => b.id === out.activeId)) out.activeId = out.boards[0] ? out.boards[0].id : null;
    const json = JSON.stringify(out), stamp = s.updatedAt;

    const shared = x => JSON.stringify(Object.assign({}, x, { activeId: 0 })).replace(/"updatedAt":\d+/g, '');
    if (remote && shared(out) === shared(remote)) { await setBase(p, remote.updatedAt); return; }
    const refs = Store.referencedImages(out);
    const idx = await p.listImages();
    await pool([...refs].filter(id => !idx.has(id)), 4, async id => {
      const blob = await Img.getBlob(id);
      if (blob) await p.writeImage(id, blob);
    });
    await p.writeState(json);
    await setBase(p, stamp);
  }

  const lacking = s => [...Store.referencedImages(s)].filter(id => !Img.has(id));
  async function fetchImages(p, remote) {
    const need = lacking(remote);
    if (!need.length) return 0;
    await p.listImages();
    let got = 0;
    await pool(need, 4, async id => {
      try { const blob = await p.readImage(id); if (blob) { await Img.putRaw(id, blob); got++; } } catch (e) { console.warn('pull image', id, e); }
    });
    return got;
  }

  async function fetchMissing(p) {
    const key = lacking(Store.get()).sort().join();
    if (key !== p.missingKey) { p.missingKey = key; p.missingTries = 0; }
    if (!key || p.missingTries >= 8) return;
    p.missingTries++;
    const got = await fetchImages(p, Store.get());
    if (got) Store.update(() => {}, { undo: false, keepStamp: true, reason: 'images' });
  }

  async function addFromRemote(p, remote, quiet) {
    remote = incoming(remote, Store.get());
    await fetchImages(p, remote);
    const r = Store.addNewFrom(remote);
    if (!r.boards && !r.cards) { if (!quiet) UI.toast('Nothing new in the cloud'); }
    else UI.toast(`Added from the cloud: ${r.boards} boards, ${r.cards} cards`);
  }

  function fail(p, e, toast) {
    console.error(e);
    if (p.status !== 'needs-login') p.status = 'error';
    p.message = e.message;
    if (toast) UI.toast(p.name + ': ' + e.message, { type: 'error' });
  }

  function begin(p) {
    let done;
    p.busy = true;
    p.running = new Promise(r => { done = r; });
    emit();

    return () => {
      p.busy = false; done(); emit();
      if (p.again) { p.again = false; if (p.status !== 'off') setTimeout(() => runSync(p), 500); }
    };
  }

  const shrinks = (remote, local) => { const there = byId(remote); return local.boards.some(b => !there.has(b.id)) || Store.cardCount(remote) < Store.cardCount(local); };

  async function pull(p, remote, { careful = false, fresh = false } = {}) {
    const stamp = Store.get().updatedAt, next = incoming(remote, Store.get());
    await fetchImages(p, next);

    if (careful) await keepCopy('sync', Store.get(), shrinks(next, Store.get()));
    const local = Store.get();
    if (careful && local.updatedAt !== stamp) { p.again = true; return false; }

    const mine = Object.assign({}, incoming(remote, local), { settings: Object.assign({}, remote.settings, Store.deviceSettings(local, fresh)) });

    if ((mine.boards || []).some(b => b.id === local.activeId)) mine.activeId = local.activeId;
    Store.replaceState(Store.dropStarters(JSON.parse(JSON.stringify(mine))), { keepStamp: true });
    await setBase(p, remote.updatedAt);
    return true;
  }

  async function setBase(p, stamp) {
    await DB.put('kv', p.key + ':base', stamp);
    p.lastSync = Date.now();
    await DB.put('kv', p.key + ':lastSync', p.lastSync);
  }

  async function runSync(p, { interactive = false, first = false } = {}) {
    if (wiping || !p.ready()) { emit(); return wiping ? 'wiping' : 'not-ready'; }
    if (p.busy) { p.again = true; return 'busy'; }
    p.message = 'Syncing…';
    if (interactive) p.missingTries = 0;
    const end = begin(p);
    try {
      const remote = await readRemote(p);
      const local = Store.get();
      const base = await DB.get('kv', p.key + ':base');
      let result;

      const fresh = first || base == null;
      if (!remote) { await push(p); result = 'pushed'; }
      else if (remote.updatedAt === local.updatedAt) { await setBase(p, local.updatedAt); result = 'same'; }
      else if (fresh && !Store.hasRealBoards(remote)) { await push(p, remote); result = 'pushed'; }
      else if (fresh && !Store.hasRealBoards(local)) { await pull(p, remote, { fresh: true }); result = 'pulled'; }
      else {
        const remoteChanged = first || remote.updatedAt !== base;
        const localChanged = first || local.updatedAt !== base;
        if (!remoteChanged) { await push(p, remote); result = 'pushed'; }
        else if (!localChanged) {
          if (await pull(p, remote, { careful: true })) { result = 'pulled'; UI.toast(p.name + ': changes from another device loaded'); }
          else result = 'again';
        }
        else if (p.policy && !fresh) result = await applyChoice(p, remote, p.policy, true);
        else if (!interactive) { p.conflict = true; p.status = 'conflict'; result = 'conflict'; }
        else result = await resolveConflict(p, remote, first);
      }

      if (p.status === 'off') { await DB.put('kv', p.key + ':base', null); return 'off'; }
      if (result !== 'conflict') { p.conflict = false; p.status = 'ok'; await fetchMissing(p); }
      p.message = '';
      return result;
    } catch (e) {
      if (p.status === 'off') return 'off';
      fail(p, e, interactive);
      return 'error';
    } finally {
      end();
    }
  }

  const POLICIES = [
    ['add', 'Add new from the cloud'],
    ['merge', 'Merge'],
    ['pull', 'Load from the cloud'],
    ['push', 'Keep mine'],
  ];

  async function setPolicy(p, v) {
    p.policy = v || '';
    await DB.put('kv', p.key + ':policy', p.policy);
    emit();
  }

  async function resolveConflict(p, remote, first) {
    const rb = (remote.boards || []).length;
    const res = await UI.choose(
      first
        ? `“${p.name}” already has data (${rb} ${U.plural(rb, 'board', 'boards', 'boards')}, changed ${U.fmtTime(remote.updatedAt)}). What should we do?`
        : `Data changed both here and in “${p.name}” (there: ${U.fmtTime(remote.updatedAt)}). What should we do?`,
      [
        { label: 'Add new from the cloud', value: 'add', hint: ADD_NEW_HINT },
        { label: 'Merge', value: 'merge', hint: 'Each board takes its newest version, boards from both sides are kept' },
        { label: 'Load from the cloud', value: 'pull', hint: 'Local data will be replaced (undo with Ctrl+Z)' },
        { label: 'Keep mine', value: 'push', hint: 'Overwrite the cloud data with the current data', cls: 'danger' },
      ], { title: 'Sync', check: { label: 'Remember my choice and don’t ask again', checked: true } });
    if (!res) { p.conflict = true; p.status = 'conflict'; return 'conflict'; }
    if (res.checked) await setPolicy(p, res.value);
    return applyChoice(p, remote, res.value);
  }

  async function applyChoice(p, remote, choice, quiet) {

    if (choice === 'pull' || choice === 'merge') await keepCopy('before');
    if (choice !== 'pull') {
      await fetchImages(p, remote).catch(e => console.warn('backup images', e));
      await keepCopy('cloud', remote);
    }
    if (choice === 'pull') { await pull(p, remote); return 'pulled'; }
    if (choice === 'add') await addFromRemote(p, remote, quiet);
    if (choice === 'merge') {
      const mine = incoming(remote, Store.get());
      await fetchImages(p, mine);
      Store.replaceState(Store.mergeStates(Store.get(), mine));
    }
    await push(p, remote);
    return 'pushed';
  }

  const ADD_NEW_HINT = 'Everything here stays, and boards and cards that are only in the cloud get added. Cloud edits to shared boards are replaced with the ones from here';

  async function addNew(p) {
    if (!p.ready()) { UI.toast(p.name + ': ' + I18n.tr('not connected'), { type: 'error' }); return 'not-ready'; }
    if (p.busy) return 'busy';
    const end = begin(p);
    try {
      const remote = await readRemote(p);
      if (!remote || !Store.hasRealBoards(remote)) { UI.toast('The cloud is empty for now'); return 'empty'; }
      await addFromRemote(p, remote);
      await push(p, remote);
      p.conflict = false; p.status = 'ok'; p.message = '';
      return 'added';
    } catch (e) {
      fail(p, e, true);
      return 'error';
    } finally { end(); }
  }

  let wiping = false;

  async function wipeDrive() {
    const G = GDrive;
    const folders = await G.list(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    for (const f of folders) await G.req(API + '/' + f.id, { method: 'DELETE' });
    await G.resetRemote();
  }

  async function wipe(opts = {}) {
    wiping = true;

    await Promise.all(providers.map(p => p.running));
    const errors = [];
    const step = async (name, fn) => { try { await fn(); } catch (e) { console.error(e); errors.push(I18n.tr(name) + ': ' + e.message); } };
    if (opts.drive) {
      if (GDrive.ready()) await step('Google Drive', wipeDrive);
      else errors.push(I18n.tr('Google Drive') + ': ' + I18n.tr('Sign in to Google again'));
    }
    if (opts.folder) {
      if (Native.available && Disk.path) await step('Folder', () => Native.call('removeAppFiles', { path: Disk.path }));
      else if (!Native.available && Folder.handle && Folder.handle.removeEntry) {
        await step('Folder', async () => {
          try { await Folder.handle.removeEntry(STATE_FILE); } catch (e) { if (e.name !== 'NotFoundError') throw e; }

          try {
            const dir = await Folder.handle.getDirectoryHandle('images'), own = [];
            for await (const name of dir.keys()) if (/^img_/.test(name)) own.push(name);
            for (const name of own) await dir.removeEntry(name);
            await Folder.handle.removeEntry('images').catch(() => {});
          } catch (e) { if (e.name !== 'NotFoundError') throw e; }
        });
      }
    }
    if (opts.google && GDrive.status !== 'off') await step('Google', () => GDrive.disconnect());

    for (const c of clouds.filter(c => c.signedIn)) {
      if (opts['cloud:' + c.key]) await step(c.name, () => c.wipeRemote());
      await step(c.name, () => c.disconnect());
    }
    await step('Data', async () => { try { Store.flush(); } catch (e) {  } await DB.destroy(); });
    try { localStorage.clear(); sessionStorage.clear(); } catch (e) {  }
    return errors;
  }

  const schedulers = new Map();
  let hurry = false;
  function scheduleFor(p) {
    if (!schedulers.has(p.key)) schedulers.set(p.key, U.debounce(() => runSync(p), p.key === 'folder' ? 1500 : 6000));
    const d = schedulers.get(p.key), was = d.pending();
    d();
    if (hurry) d.flush();
    else if (!was) emit();
  }

  let checking = 0;
  function pendingWork() {
    if (checking) return true;
    return providers.some(p => { const d = schedulers.get(p.key); return p.status !== 'off' && (p.busy || p.again || (d && d.pending())); });
  }

  function flushNow() { hurry = checking > 0; schedulers.forEach(s => s.flush()); }

  const settled = (ms = 1500) => new Promise(res => {
    const t0 = Date.now();
    const tick = () => (!checking || Date.now() - t0 > ms ? res() : setTimeout(tick, 30));
    tick();
  });

  async function onLocalSaved() {
    checking++;
    try {
      for (const p of providers) {
        if (p.auto === false) continue;
        if (!p.ready() || p.conflict) continue;
        const base = await DB.get('kv', p.key + ':base');
        if (Store.get().updatedAt === base) continue;
        scheduleFor(p);
      }
    } finally {
      checking--;
      if (!checking) { hurry = false; emit(); }
    }
  }

  async function checkRemote() {
    for (const p of providers) {
      if (p.auto === false) continue;
      if (p.ready() && !p.busy && !p.conflict) await runSync(p);
    }
  }

  async function init() {
    boardRules = (await DB.get('kv', 'boardSync')) || {};
    for (const p of providers) p.policy = (await DB.get('kv', p.key + ':policy')) || '';
    if (Native.available) await Disk.init(); else if (!Tg.available) await Folder.init();
    await GDrive.init();
    for (const c of clouds) await c.init();
    Store.onSaved(onLocalSaved);
    if (Native.available ? Disk.ready() : Folder.ready()) runSync(Native.available ? Disk : Folder);
    let lastFocus = Date.now();
    window.addEventListener('focus', () => { if (Date.now() - lastFocus > 15000) { lastFocus = Date.now(); checkRemote(); } });
    setInterval(checkRemote, 90000);
  }

  function overallStatus() {
    const active = providers.filter(p => p.status !== 'off');
    if (!active.length) return 'local';
    if (active.some(p => p.busy)) return 'busy';
    if (active.some(p => p.status === 'conflict' || p.status === 'error' || p.status === 'needs-permission' || p.status === 'needs-login')) return 'warn';
    return 'ok';
  }

  return {
    init, onStatus, exportFile, importFile, makeBundle, Folder, GDrive, Disk, Dropbox, Yandex, clouds, Native, Tg, join, openExternal, providers, overallStatus, pendingWork, flushNow, settled, boardRule, setBoardRule, ruleFilters: { outgoing, incoming },
    sync: (p, interactive = true) => runSync(p, { interactive }), addNew, wipe, ADD_NEW_HINT, POLICIES, setPolicy,
  };
})();

