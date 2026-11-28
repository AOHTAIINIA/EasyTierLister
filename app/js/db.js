'use strict';
/* Минимальная обёртка над IndexedDB: хранилища kv (состояние, настройки) и images (картинки как Blob). */
const DB = (() => {
  let dbp = null;
  let dead = false; // база удалена (полное удаление данных): больше не создаём её заново

  function open() {
    if (dead) return Promise.reject(new Error('Данные удалены'));
    if (!dbp) {
      const p = dbp = new Promise((res, rej) => {
        const r = indexedDB.open('tierlists-app', 1);
        r.onupgradeneeded = () => {
          const d = r.result;
          if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
          if (!d.objectStoreNames.contains('images')) d.createObjectStore('images');
        };
        r.onsuccess = () => {
          const d = r.result;
          // другая вкладка удаляет базу: закрываем соединение, чтобы не мешать
          d.onversionchange = () => { d.close(); dbp = null; dead = true; };
          // система закрыла соединение (iOS делает так, пока приложение в фоне): в следующий раз откроем заново
          d.onclose = () => { if (dbp === p) dbp = null; };
          res(d);
        };
        r.onerror = () => { if (dbp === p) dbp = null; rej(r.error); };
        r.onblocked = () => rej(new Error('База данных заблокирована другой вкладкой'));
      });
    }
    return dbp;
  }

  // Соединение закрыто системой или потеряно (WebKit: «connection is closing», «server lost»)
  const isLost = e => !!e && (e.name === 'InvalidStateError' || /clos|lost/i.test(e.message || ''));

  // Выполнить транзакцию; если соединение закрыто, открыть базу заново и повторить один раз
  async function run(store, mode, body) {
    for (let attempt = 0; ; attempt++) {
      const d = await open();
      try {
        return await new Promise((res, rej) => {
          const t = d.transaction(store, mode);
          const done = body(t.objectStore(store));
          t.oncomplete = () => res(done());
          t.onerror = () => rej(t.error);
          t.onabort = () => rej(t.error || new Error('Транзакция прервана'));
        });
      } catch (e) {
        if (attempt || dead || !isLost(e)) throw e;
        if (dbp && (await dbp.catch(() => null)) === d) dbp = null;
        try { d.close(); } catch (x) { /* уже закрыто */ }
      }
    }
  }

  function tx(store, mode, fn) {
    return run(store, mode, s => { const r = fn(s); return () => (r ? r.result : undefined); });
  }

  function getAllEntries(store) {
    return run(store, 'readonly', s => {
      const keys = s.getAllKeys(), vals = s.getAll();
      return () => keys.result.map((k, i) => [k, vals.result[i]]);
    });
  }

  // Закрыть соединение и удалить базу целиком
  async function destroy() {
    dead = true;
    if (dbp) { try { (await dbp).close(); } catch (e) { /* ignore */ } dbp = null; }
    await new Promise((res, rej) => {
      const r = indexedDB.deleteDatabase('tierlists-app');
      let timer = null;
      r.onsuccess = () => { clearTimeout(timer); res(); };
      r.onerror = () => { clearTimeout(timer); rej(r.error || new Error('Транзакция прервана')); };
      // базу держит другая вкладка: ждём, пока она закроется, иначе сообщаем об ошибке
      r.onblocked = () => { timer = setTimeout(() => rej(new Error('База данных заблокирована другой вкладкой')), 5000); };
    });
  }

  return {
    destroy,
    get: (store, key) => tx(store, 'readonly', s => s.get(key)),
    put: (store, key, val) => tx(store, 'readwrite', s => s.put(val, key)),
    del: (store, key) => tx(store, 'readwrite', s => s.delete(key)),
    keys: store => tx(store, 'readonly', s => s.getAllKeys()),
    entries: getAllEntries,
  };
})();
