'use strict';

const DB = (() => {
  let dbp = null;
  let dead = false;

  function open() {
    if (dead) return Promise.reject(new Error('Data deleted'));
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

          d.onversionchange = () => { d.close(); dbp = null; dead = true; };

          d.onclose = () => { if (dbp === p) dbp = null; };
          res(d);
        };
        r.onerror = () => { if (dbp === p) dbp = null; rej(r.error); };
        r.onblocked = () => { if (dbp === p) dbp = null; rej(new Error('The database is locked by another tab')); };
      });
    }
    return dbp;
  }

  const isLost = e => !!e && (e.name === 'InvalidStateError' || /clos|lost/i.test(e.message || ''));

  async function run(store, mode, body) {
    for (let attempt = 0; ; attempt++) {
      const d = await open();
      try {
        return await new Promise((res, rej) => {
          const t = d.transaction(store, mode);
          const done = body(t.objectStore(store));

          if (mode === 'readwrite' && t.commit) t.commit();
          t.oncomplete = () => res(done());
          t.onerror = e => rej((e.target && e.target.error) || t.error || new Error('Transaction aborted'));
          t.onabort = () => rej(t.error || new Error('Transaction aborted'));
        });
      } catch (e) {
        if (attempt || dead || !isLost(e)) throw e;
        if (dbp && (await dbp.catch(() => null)) === d) dbp = null;
        try { d.close(); } catch (x) {  }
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

  async function destroy() {
    dead = true;
    if (dbp) { try { (await dbp).close(); } catch (e) {  } dbp = null; }
    await new Promise((res, rej) => {
      const r = indexedDB.deleteDatabase('tierlists-app');
      let timer = null;
      r.onsuccess = () => { clearTimeout(timer); res(); };
      r.onerror = () => { clearTimeout(timer); rej(r.error || new Error('Transaction aborted')); };

      r.onblocked = () => { timer = setTimeout(() => rej(new Error('The database is locked by another tab')), 5000); };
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

