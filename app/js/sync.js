'use strict';
/*
  Синхронизация и резервные копии.
  1) Экспорт/импорт одного файла .tierlist.json (состояние + картинки в base64).
  2) Папка на диске (File System Access API, Chrome/Edge). Если выбрать папку внутри
     Google Drive / OneDrive / Яндекс Диска / Dropbox для компьютера - облако синхронизирует её само.
  3) Google Drive напрямую через API (нужен свой OAuth Client ID и запуск через start-server.bat).
  Схема хранения у провайдеров: tierlists-state.json + отдельный файл на каждую картинку.
*/
const Sync = (() => {
  const STATE_FILE = 'tierlists-state.json';
  const listeners = new Set();
  const onStatus = fn => { listeners.add(fn); return () => listeners.delete(fn); };
  const emit = () => listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });

  /* ================= Экспорт / импорт ================= */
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
      ? bundle.state.boards[0].title.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60)
      : 'tierlists-' + new Date().toISOString().slice(0, 10);
    U.download(name + '.tierlist.json', new Blob([JSON.stringify(bundle)], { type: 'application/json' }));
  }

  async function storeBundleImages(bundle) {
    for (const [id, data] of Object.entries(bundle.images || {})) {
      if (!U.validImgId(id) || Img.has(id)) continue;
      try { await Img.putRaw(id, await U.dataURLToBlob(data)); } catch (e) { console.warn('image', id, e); }
    }
  }

  async function importFile() {
    const [file] = await U.pickFiles('.json,application/json,.txt,text/plain', false);
    if (!file) return;
    let bundle;
    try { bundle = JSON.parse(await file.text()); } catch (e) { UI.toast('Файл не похож на экспорт тирлистов', { type: 'error' }); return; }
    if (!bundle || !bundle.state || !Array.isArray(bundle.state.boards)) { UI.toast('В файле нет досок', { type: 'error' }); return; }
    const n = bundle.state.boards.length;
    const how = await UI.choose(`В файле ${n} ${U.plural(n, 'доска', 'доски', 'досок')}. Как импортировать?`, [
      { label: 'Добавить как новые доски', value: 'add', hint: 'Текущие доски останутся, теги сопоставятся по названию' },
      { label: 'Заменить всё', value: 'replace', hint: 'Все текущие данные будут заменены содержимым файла', cls: 'danger' },
    ], { title: 'Импорт' });
    if (!how) return;
    await storeBundleImages(bundle);
    if (how === 'add') { Store.importBoards(bundle.state); UI.toast('Импортировано досок: ' + n); }
    else { Store.replaceState(bundle.state); UI.toast('Данные заменены из файла'); }
  }

  /* ================= Провайдеры ================= */
  function makeProvider(key, name, backend) {
    const p = { key, name, status: 'off', message: '', lastSync: 0, busy: false, again: false, conflict: false, running: null };
    // копируем дескрипторы, чтобы геттеры (label, supported…) оставались живыми
    Object.defineProperties(p, Object.getOwnPropertyDescriptors(backend));
    // во время полного удаления в хранилище ничего не пишем: одна проверка на все пути записи
    for (const m of ['writeState', 'writeImage']) {
      const fn = p[m];
      if (typeof fn === 'function') p[m] = function (...a) { return wiping ? Promise.reject(new Error('wiping')) : fn.apply(this, a); };
    }
    return p;
  }

  // Выполнить fn для каждого элемента, не больше n одновременно
  async function pool(items, n, fn) {
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
  }

  /* ---------- Папка (File System Access API) ---------- */
  const Folder = makeProvider('folder', 'Папка', {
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
        return JSON.parse(await f.text());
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
        idx.set(fname.replace(/\.[^.]+$/, ''), fh);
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

  /* ---------- Папка на диске через приложение EasyTierLister.exe (мост WebView2) ---------- */
  const Native = (() => {
    // мост к EasyTierLister.exe есть только на его внутреннем адресе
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
        if (m.ok) p.res(m.result); else p.rej(new Error(m.error || 'Ошибка приложения'));
      });
    }
    const call = (cmd, args) => new Promise((res, rej) => {
      if (!wv) return rej(new Error('Доступно только в EasyTierLister.exe'));
      const id = ++seq;
      pending.set(id, { res, rej });
      wv.postMessage(JSON.stringify({ id, cmd, args: args || {} }));
    });
    return { available: !!wv, call };
  })();

  /* ---------- Telegram Mini App: вход в Google и ключи доступа через наш сервер ---------- */
  const Tg = (() => {
    const w = window.Telegram && window.Telegram.WebApp;
    const available = !!(w && w.initData);
    let session = '', sessionExp = 0; // sessionExp - когда сессия истечёт (говорит сервер)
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
          // данные запуска Telegram живут сутки: дальше поможет только открыть мини-приложение заново
          if (r.status === 401) throw new Error(I18n.tr('Откройте мини-приложение заново'));
          if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
          session = j.session; sessionExp = j.exp * 1000;
          return session;
        })().finally(() => { sessionP = null; });
      }
      return sessionP;
    }
    // приложение открыто долго: продлеваем сессию за час до срока
    async function renewIfOld() {
      if (!session || Date.now() < sessionExp - 3600 * 1000) return;
      try {
        const r = await post('session/renew', {}, session);
        if (r.ok) { const j = await r.json(); session = j.session; sessionExp = j.exp * 1000; }
      } catch (e) { /* не вышло - сработает обычный путь через initData */ }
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

    // Ссылку на вход получаем заранее: Telegram открывает браузер только прямо в ответ на нажатие
    let login = null; // { url, exp } - ссылка на вход и когда она истечёт (говорит сервер)
    const loginFresh = () => !!login && Date.now() < login.exp * 1000 - 60 * 1000;
    async function prepareLogin() {
      if (loginFresh()) return;
      try { login = await api('google/login'); } catch (e) { login = null; }
    }

    // Вход завершён в браузере: ждём код со страницы Google, без него привязка не включится
    async function confirmCode() {
      let msg = 'Введите код со страницы, которая открылась после входа в Google';
      for (let i = 0; i < 5; i++) {
        const code = await UI.prompt(msg, '', { title: 'Код подтверждения', ok: 'Подтвердить', placeholder: '123 456' });
        if (code == null) throw new Error(I18n.tr('Вход отменён'));
        try { return await api('google/confirm', { code }); } catch (e) {
          if (/wrong code/.test(e.message)) { msg = 'Неверный код. Проверьте и введите ещё раз'; continue; }
          throw new Error(I18n.tr(/expired|attempts/.test(e.message) ? 'Код устарел. Войдите через Google ещё раз' : e.message));
        }
      }
      throw new Error(I18n.tr('Код устарел. Войдите через Google ещё раз'));
    }

    async function call(cmd, args) {
      switch (cmd) {
        case 'googleStatus': { const st = await api('me'); if (!st.signedIn && st.configured) prepareLogin(); return st; }
        case 'googleToken': { const t = await api('google/token', { force: !!(args && args.force) }); return t.token ? t : null; }
        case 'googleSignOut': return api('google/signout');
        case 'googleSignIn': {
          // Google не пускает вход внутри встроенных браузеров - открываем обычный.
          // Telegram открывает браузер только сразу по нажатию: если ссылки ещё нет, просим нажать ещё раз
          if (loginFresh()) w.openLink(login.url);
          else { const l = await api('google/login'); UI.gesture('Вход через Google готов', 'Открыть', () => w.openLink(l.url)); }
          login = null;
          const t0 = Date.now();
          while (Date.now() - t0 < 10 * 60 * 1000) {
            await sleep(2500);
            const st = await api('me').catch(() => null);
            if (st && st.signedIn) return st;
            if (st && st.pending) return confirmCode();
          }
          throw new Error(I18n.tr('Вход не завершён за 10 минут. Попробуйте ещё раз.'));
        }
        default: throw new Error('Unsupported in Telegram: ' + cmd);
      }
    }

    if (available) {
      try {
        w.ready();
        w.expand();
        if (w.disableVerticalSwipes) w.disableVerticalSwipes();
      } catch (e) { /* старые клиенты Telegram */ }
      document.documentElement.classList.add('in-telegram');
    }
    // Окрасить шапку, фон и нижнюю полосу Telegram в цвета текущей темы, чтобы не было чужих полос
    function paint() {
      if (!available) return;
      const css = getComputedStyle(document.documentElement);
      const bg = css.getPropertyValue('--bg').trim(), bar = css.getPropertyValue('--surface').trim();
      try {
        if (bg && w.setHeaderColor) w.setHeaderColor(bg);
        if (bg && w.setBackgroundColor) w.setBackgroundColor(bg);
        if (bar && w.setBottomBarColor) w.setBottomBarColor(bar);
      } catch (e) { /* старые клиенты Telegram */ }
    }
    return { available, call, webApp: w, paint, prepareLogin };
  })();

  // Кто выдаёт ключи Google: оболочка exe или наш сервер для Telegram
  const GAuth = Native.available ? Native : (Tg.available ? Tg : null);

  const join = (...p) => p.filter(Boolean).join('\\').replace(/\\{2,}/g, '\\');

  const Disk = makeProvider('native', 'Папка', {
    supported: Native.available, path: '', imgIndex: null,
    async init() {
      if (!this.supported) return;
      this.path = (await DB.get('kv', 'native:path')) || '';
      this.lastSync = (await DB.get('kv', 'native:lastSync')) || 0;
      if (this.path) {
        try { this.status = (await Native.call('exists', { path: this.path })) ? 'ok' : 'error'; }
        catch (e) { this.status = 'error'; }
        if (this.status === 'error') this.message = 'Папка недоступна: ' + this.path;
      }
      emit();
    },
    get label() { return this.path; },
    get handle() { return !!this.path; },
    // Подключить папку: создаётся при необходимости, затем первая синхронизация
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
      return t ? JSON.parse(t) : null;
    },
    async writeState(json) { await Native.call('writeText', { path: join(this.path, STATE_FILE), text: json }); },
    async listImages() {
      const names = await Native.call('list', { path: join(this.path, 'images') });
      this.imgIndex = new Map((names || []).filter(n => !/\.tmp$/i.test(n)).map(n => [n.replace(/\.[^.]+$/, ''), n]));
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
      const type = Img.typeOfExt(name.split('.').pop().toLowerCase());
      return (await fetch('data:' + type + ';base64,' + b64)).blob();
    },
    openInExplorer() { if (this.path) Native.call('openFolder', { path: this.path }).catch(() => {}); },
  });

  /* ---------- Google Drive API ---------- */
  const API = 'https://www.googleapis.com/drive/v3/files';
  const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
  const FOLDER_NAME = 'EasyTierLister';
  const GDrive = makeProvider('gdrive', 'Google Диск', {
    clientId: '', token: null, tokenP: null, tokenExp: 0, tokenClient: null, folderId: null, stateId: null, imgIndex: null, auto: true,
    email: '', configured: false, stateCache: null,
    get signedIn() { return this.status !== 'off' && this.status !== 'needs-login'; },
    // В EasyTierLister.exe вход делает само приложение (браузер + постоянный ключ), в браузере - Google Identity Services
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
      } catch (e) { this.configured = false; }
      emit();
    },
    async configure(json) {
      const st = await Native.call('googleConfig', { json });
      this.configured = !!st.configured;
      emit();
    },
    get label() { return this.email || (this.status === 'ok' ? 'папка «' + FOLDER_NAME + '»' : ''); },
    async setClientId(id) { this.clientId = id.trim(); await DB.put('kv', 'gdrive:clientId', this.clientId); this.tokenClient = null; emit(); },
    async setAuto(v) { this.auto = v; await DB.put('kv', 'gdrive:auto', v); emit(); },
    loadGis() {
      if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
      return new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client';
        s.onload = () => res();
        s.onerror = () => rej(new Error('Не удалось загрузить Google Identity Services (нет интернета?)'));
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
      if (!this.clientId) throw new Error('Укажите OAuth Client ID');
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
          error_callback: e => rej(new Error(e.message || e.type || 'Вход отменён')),
        });
        this.tokenClient.requestAccessToken({ prompt: '' });
      });
      await DB.put('kv', 'gdrive:connected', true);
      this.status = 'ok'; emit();
      return runSync(this, { interactive: true, first: !(await DB.get('kv', 'gdrive:base')) });
    },
    // Локально выходим всегда; ошибку выхода на сервере/у Google сообщаем вызывающему
    async disconnect() {
      let err = null;
      if (this.native) { try { await GAuth.call('googleSignOut'); } catch (e) { err = e; } }
      else if (this.token && window.google) try { google.accounts.oauth2.revoke(this.token, () => {}); } catch (e) { /* ignore */ }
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
    // Забыть всё, что известно о папке на Диске; base - заодно и точку последней синхронизации
    async resetRemote({ base = false } = {}) {
      this.folderId = this.stateId = null; this.imgIndex = null; this.stateCache = null;
      if (base) await DB.put('kv', 'gdrive:base', null);
    },
    // Ключ доступа. Параллельные запросы (картинки идут по 4) ждут один и тот же запрос ключа
    ensureToken(force) {
      if (!this.native) return Promise.resolve();
      if (!force && this.token && Date.now() < this.tokenExp) return Promise.resolve();
      if (!this.tokenP) this.tokenP = this.fetchToken(force).finally(() => { this.tokenP = null; });
      return this.tokenP;
    },
    async fetchToken(force) {
      const t = await GAuth.call('googleToken', { force: !!force });
      if (!t) { this.token = null; this.status = 'needs-login'; emit(); throw new Error('Войдите в Google снова'); }
      this.token = t.token; this.tokenExp = t.exp;
      // на другом устройстве вошли в другой аккаунт: папка и файлы прошлого Диска здесь больше не годятся
      if (t.email && this.email && t.email !== this.email) await this.resetRemote({ base: true });
      if (t.email) this.email = t.email;
    },
    async req(url, opts = {}, retried = false) {
      await this.ensureToken();
      const used = this.token;
      const r = await fetch(url, Object.assign({}, opts, { headers: Object.assign({ Authorization: 'Bearer ' + used }, opts.headers || {}) }));
      if (r.status === 401 && this.native && !retried) {
        // ключ уже не годится (доступ отозвали или сменили пароль): просим новый и пробуем ещё раз.
        // Если другой запрос уже получил новый ключ - просто повторяем с ним
        if (this.token === used) await this.ensureToken(true);
        return this.req(url, opts, true);
      }
      if (r.status === 401) {
        this.token = null;
        if (!this.native) { this.status = 'needs-login'; emit(); }
        throw new Error('Сессия Google истекла, синхронизируйте ещё раз');
      }
      if (r.status === 403) {
        const txt = await r.text();
        // вход есть, но без разрешения на Диск (галочка на странице Google не отмечена) - нужно войти заново
        if (/insufficient[^"]*scope|ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficientPermissions/i.test(txt)) {
          this.token = null;
          if (this.native) { try { await GAuth.call('googleSignOut'); } catch (e) { /* ignore */ } }
          this.status = 'needs-login'; emit();
          throw new Error(I18n.tr('Google не дал доступ к Диску. Войдите ещё раз и на странице Google отметьте все галочки, включая доступ к файлам Google Диска.'));
        }
        throw new Error('Google Drive: 403 ' + txt.slice(0, 200));
      }
      if (!r.ok) throw new Error('Google Drive: ' + r.status + ' ' + (await r.text()).slice(0, 200));
      return r;
    },
    async list(q) {
      const files = [];
      let page = '';
      do {
        const u = API + '?spaces=drive&pageSize=1000&fields=nextPageToken,files(id,name,modifiedTime,size)&q=' + encodeURIComponent(q) + (page ? '&pageToken=' + page : '');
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
      // в запросе Google Drive строка в кавычках: экранируем \ и '
      const q = FOLDER_NAME.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      const f = await this.list(`name='${q}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
      this.folderId = f.length ? f[0].id : (await this.create(FOLDER_NAME, 'application/vnd.google-apps.folder')).id;
      return this.folderId;
    },
    async readState() {
      const folder = await this.ensureFolder();
      const f = await this.list(`'${folder}' in parents and name='${STATE_FILE}' and trashed=false`);
      if (!f.length) { this.stateId = null; this.stateCache = null; return null; }
      this.stateId = f[0].id;
      // файл не менялся с прошлого чтения: не скачиваем его заново (проверка каждые 90 секунд)
      const c = this.stateCache;
      if (!(c && c.id === f[0].id && c.mod === f[0].modifiedTime)) {
        this.stateCache = { id: f[0].id, mod: f[0].modifiedTime, json: await (await this.req(API + '/' + this.stateId + '?alt=media')).text() };
      }
      return JSON.parse(this.stateCache.json);
    },
    async writeState(json) {
      const folder = await this.ensureFolder();
      if (!this.stateId) this.stateId = (await this.create(STATE_FILE, 'application/json', folder)).id;
      this.stateCache = null;
      await this.upload(this.stateId, json, 'application/json');
    },
    async listImages() {
      const folder = await this.ensureFolder();
      const files = await this.list(`'${folder}' in parents and name contains 'img_' and trashed=false`);
      // пустой файл остаётся от оборванной загрузки старых версий: удаляем его, картинка загрузится заново
      files.filter(f => f.size === '0').forEach(f => this.req(API + '/' + f.id, { method: 'DELETE' }).catch(() => {}));
      this.imgIndex = new Map(files.filter(f => f.size !== '0').map(f => [f.name.replace(/\.[^.]+$/, ''), f]));
      return this.imgIndex;
    },
    // Один запрос (файл и его имя вместе): при обрыве не остаётся пустого файла
    async writeImage(id, blob) {
      const folder = await this.ensureFolder();
      const type = blob.type || 'application/octet-stream';
      const meta = { name: id + '.' + Img.extOf(blob), mimeType: type, parents: [folder] };
      const b = 'etl' + Math.random().toString(36).slice(2);
      const body = new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${type}\r\n\r\n`, blob, `\r\n--${b}--`]);
      const f = await (await this.req(UPLOAD + '?uploadType=multipart&fields=id,name', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body })).json();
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

  // В приложении .exe папкой управляет само приложение; в браузере - File System Access API
  const providers = Native.available ? [Disk, GDrive] : Tg.available ? [GDrive] : [Folder, GDrive];

  /* ================= Алгоритм синхронизации =================
     base - отметка updatedAt на момент последней успешной синхронизации.
     Удалённое изменилось, локальное нет → загрузить. Локальное изменилось, удалённое нет → выгрузить.
     Изменились оба → конфликт (спросить или показать баннер). */
  async function push(p) {
    // Снимок берётся сразу: правки, сделанные пока идёт загрузка, уйдут следующей синхронизацией
    const s = Store.get();
    // стартовую доску, которую ещё не трогали, в облако не отправляем
    const out = Object.assign({}, s, { boards: s.boards.filter(b => !Store.isStarter(b)) });
    if (!out.boards.find(b => b.id === out.activeId)) out.activeId = out.boards[0] ? out.boards[0].id : null;
    const json = JSON.stringify(out), stamp = s.updatedAt, refs = Store.referencedImages(out);
    const idx = await p.listImages();
    await pool([...refs].filter(id => !idx.has(id)), 4, async id => {
      const blob = await Img.getBlob(id);
      if (blob) await p.writeImage(id, blob);
    });
    await p.writeState(json);
    await setBase(p, stamp);
  }

  // Скачать картинки, на которые ссылается состояние из облака
  async function fetchImages(p, remote) {
    await p.listImages();
    await pool([...Store.referencedImages(remote)].filter(id => !Img.has(id)), 4, async id => {
      try { const blob = await p.readImage(id); if (blob) await Img.putRaw(id, blob); } catch (e) { console.warn('pull image', id, e); }
    });
  }

  // Добавить из облака то, чего тут нет (здешнее не меняется). quiet - не сообщать, если добавлять нечего
  async function addFromRemote(p, remote, quiet) {
    await fetchImages(p, remote);
    const r = Store.addNewFrom(remote);
    if (!r.boards && !r.cards) { if (!quiet) UI.toast('В облаке нет ничего нового'); }
    else UI.toast(`Из облака добавлено: досок ${r.boards}, карточек ${r.cards}`);
  }

  function fail(p, e, toast) {
    console.error(e);
    if (p.status !== 'needs-login') p.status = 'error';
    p.message = e.message;
    if (toast) UI.toast(p.name + ': ' + e.message, { type: 'error' });
  }

  // Отметить провайдер занятым; вернуть функцию «закончили». wipe() ждёт p.running
  function begin(p) {
    let done;
    p.busy = true;
    p.running = new Promise(r => { done = r; });
    emit();
    return () => { p.busy = false; done(); emit(); };
  }

  async function pull(p, remote) {
    await fetchImages(p, remote);
    Store.replaceState(Store.dropStarters(JSON.parse(JSON.stringify(remote))), { keepStamp: true });
    await setBase(p, remote.updatedAt);
  }

  async function setBase(p, stamp) {
    await DB.put('kv', p.key + ':base', stamp);
    p.lastSync = Date.now();
    await DB.put('kv', p.key + ':lastSync', p.lastSync);
  }

  async function runSync(p, { interactive = false, first = false } = {}) {
    if (wiping) return 'wiping';
    if (!p.ready()) return 'not-ready';
    if (p.busy) { p.again = true; return 'busy'; }
    p.message = 'Синхронизация…';
    const end = begin(p);
    try {
      const remote = await p.readState();
      const local = Store.get();
      const base = await DB.get('kv', p.key + ':base');
      let result;
      // первая синхронизация устройства: пустую сторону просто заполняем; дальше решает сравнение с base
      const fresh = first || base == null;
      if (!remote) { await push(p); result = 'pushed'; }
      else if (remote.updatedAt === local.updatedAt) { await setBase(p, local.updatedAt); result = 'same'; }
      else if (fresh && !Store.hasRealBoards(remote)) { await push(p); result = 'pushed'; }
      else if (fresh && !Store.hasRealBoards(local)) { await pull(p, remote); result = 'pulled'; }
      else {
        const remoteChanged = first || remote.updatedAt !== base;
        const localChanged = first || local.updatedAt !== base;
        if (!remoteChanged) { await push(p); result = 'pushed'; }
        else if (!localChanged) { await pull(p, remote); result = 'pulled'; UI.toast(p.name + ': загружены изменения с другого устройства'); }
        else if (p.policy) result = await applyChoice(p, remote, p.policy, true); // выбрано раз и навсегда - не спрашиваем
        else if (!interactive) { p.conflict = true; p.status = 'conflict'; result = 'conflict'; }
        else result = await resolveConflict(p, remote, first);
      }
      if (result !== 'conflict') { p.conflict = false; p.status = 'ok'; }
      p.message = '';
      return result;
    } catch (e) {
      fail(p, e, interactive);
      return 'error';
    } finally {
      end();
      if (p.again) { p.again = false; setTimeout(() => runSync(p), 500); }
    }
  }

  // Способы решить расхождение (их же можно запомнить в настройках хранилища)
  const POLICIES = [
    ['add', 'Добавить новое из облака'],
    ['merge', 'Объединить'],
    ['pull', 'Загрузить из облака'],
    ['push', 'Оставить мои'],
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
        ? `В «${p.name}» уже есть данные (${rb} ${U.plural(rb, 'доска', 'доски', 'досок')}, изменены ${U.fmtTime(remote.updatedAt)}). Что сделать?`
        : `Данные изменились и здесь, и в «${p.name}» (там: ${U.fmtTime(remote.updatedAt)}). Как поступить?`,
      [
        { label: 'Добавить новое из облака', value: 'add', hint: ADD_NEW_HINT },
        { label: 'Объединить', value: 'merge', hint: 'У каждой доски возьмётся более свежая версия, доски с обеих сторон останутся' },
        { label: 'Загрузить из облака', value: 'pull', hint: 'Локальные данные будут заменены (можно отменить Ctrl+Z)' },
        { label: 'Оставить мои', value: 'push', hint: 'Перезаписать данные в облаке текущими', cls: 'danger' },
      ], { title: 'Синхронизация', check: { label: 'Запомнить выбор и больше не спрашивать', checked: true } });
    if (!res) { p.conflict = true; p.status = 'conflict'; return 'conflict'; }
    if (res.checked) await setPolicy(p, res.value);
    return applyChoice(p, remote, res.value);
  }

  async function applyChoice(p, remote, choice, quiet) {
    if (choice === 'pull') { await pull(p, remote); return 'pulled'; }
    if (choice === 'add') await addFromRemote(p, remote, quiet);
    if (choice === 'merge') {
      await fetchImages(p, remote);
      Store.replaceState(Store.mergeStates(Store.get(), remote));
    }
    await push(p);
    return 'pushed';
  }

  const ADD_NEW_HINT = 'Здесь всё останется, из облака добавятся доски и карточки, которых тут нет. Правки общих досок в облаке заменятся здешними';

  // Кнопка «Добавить новое из облака»: здешнее не трогаем, добавляем то, чего тут нет, и сразу выгружаем результат
  async function addNew(p) {
    if (!p.ready()) { UI.toast(p.name + ': ' + I18n.tr('не подключено'), { type: 'error' }); return 'not-ready'; }
    if (p.busy) return 'busy';
    const end = begin(p);
    try {
      const remote = await p.readState();
      if (!remote || !Store.hasRealBoards(remote)) { UI.toast('В облаке пока пусто'); return 'empty'; }
      await addFromRemote(p, remote);
      await push(p);
      p.conflict = false; p.status = 'ok'; p.message = '';
      return 'added';
    } catch (e) {
      fail(p, e, true);
      return 'error';
    } finally { end(); }
  }

  /* ================= Полное удаление данных ================= */
  let wiping = false;

  // Удалить папку «EasyTierLister» на Google Диске вместе со всем содержимым
  async function wipeDrive() {
    const G = GDrive;
    const folders = await G.list(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    for (const f of folders) await G.req(API + '/' + f.id, { method: 'DELETE' });
    await G.resetRemote();
  }

  // opts: { drive, google, folder } - что удалить кроме данных внутри приложения (они удаляются всегда)
  async function wipe(opts = {}) {
    wiping = true;
    // дождаться синхронизации, которая уже шла: её запись в хранилище теперь отклоняется
    await Promise.all(providers.map(p => p.running));
    const errors = [];
    const step = async (name, fn) => { try { await fn(); } catch (e) { console.error(e); errors.push(I18n.tr(name) + ': ' + e.message); } };
    if (opts.drive) {
      if (GDrive.ready()) await step('Google Диск', wipeDrive);
      else errors.push(I18n.tr('Google Диск') + ': ' + I18n.tr('Войдите в Google снова'));
    }
    if (opts.folder) {
      if (Native.available && Disk.path) await step('Папка', () => Native.call('removeAppFiles', { path: Disk.path }));
      else if (!Native.available && Folder.handle && Folder.handle.removeEntry) {
        await step('Папка', async () => {
          try { await Folder.handle.removeEntry(STATE_FILE); } catch (e) { if (e.name !== 'NotFoundError') throw e; }
          try { await Folder.handle.removeEntry('images', { recursive: true }); } catch (e) { if (e.name !== 'NotFoundError') throw e; }
        });
      }
    }
    if (opts.google && GDrive.status !== 'off') await step('Google', () => GDrive.disconnect());
    await step('Данные', async () => { try { Store.flush(); } catch (e) { /* ignore */ } await DB.destroy(); });
    try { localStorage.clear(); sessionStorage.clear(); } catch (e) { /* ignore */ }
    return errors;
  }

  /* ================= Автосинхронизация ================= */
  const schedulers = new Map();
  function scheduleFor(p) {
    if (!schedulers.has(p.key)) schedulers.set(p.key, U.debounce(() => runSync(p), p.key === 'folder' ? 1500 : 6000));
    schedulers.get(p.key)();
  }

  async function onLocalSaved() {
    for (const p of providers) {
      if (p.key === 'gdrive' && !p.auto) continue;
      if (!p.ready() || p.conflict) continue;
      const base = await DB.get('kv', p.key + ':base');
      if (Store.get().updatedAt === base) continue;
      scheduleFor(p);
    }
  }

  async function checkRemote() {
    for (const p of providers) {
      if (p.key === 'gdrive' && !p.auto) continue;
      if (p.ready() && !p.busy && !p.conflict) await runSync(p);
    }
  }

  async function init() {
    for (const p of providers) p.policy = (await DB.get('kv', p.key + ':policy')) || '';
    if (Native.available) await Disk.init(); else if (!Tg.available) await Folder.init();
    await GDrive.init();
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
    init, onStatus, exportFile, importFile, makeBundle, Folder, GDrive, Disk, Native, Tg, join, providers, overallStatus,
    sync: (p, interactive = true) => runSync(p, { interactive }), addNew, wipe, ADD_NEW_HINT, POLICIES, setPolicy,
  };
})();
