'use strict';
/* Минимальная обёртка над IndexedDB: хранилища kv (состояние, настройки) и images (картинки как Blob). */
const DB = (() => {
  let dbp = null;
  let dead = false; // база удалена (полное удаление данных): больше не создаём её заново

  function open() {
    if (dead) return Promise.reject(new Error('Данные удалены'));
    if (!dbp) {
      dbp = new Promise((res, rej) => {
        const r = indexedDB.open('tierlists-app', 1);
        r.onupgradeneeded = () => {
          const d = r.result;
          if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
          if (!d.objectStoreNames.contains('images')) d.createObjectStore('images');
        };
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
        r.onblocked = () => rej(new Error('База данных заблокирована другой вкладкой'));
      });
    }
    return dbp;
  }

  async function tx(store, mode, fn) {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction(store, mode);
      const s = t.objectStore(store);
      let out;
      const r = fn(s);
      if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('Транзакция прервана'));
    });
  }

  async function getAllEntries(store) {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction(store, 'readonly');
      const s = t.objectStore(store);
      const keysReq = s.getAllKeys();
      const valsReq = s.getAll();
      t.oncomplete = () => res(keysReq.result.map((k, i) => [k, valsReq.result[i]]));
      t.onerror = () => rej(t.error);
    });
  }

  // Закрыть соединение и удалить базу целиком
  async function destroy() {
    dead = true;
    if (dbp) { try { (await dbp).close(); } catch (e) { /* ignore */ } dbp = null; }
    await new Promise(res => {
      const r = indexedDB.deleteDatabase('tierlists-app');
      r.onsuccess = r.onerror = r.onblocked = () => res();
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
