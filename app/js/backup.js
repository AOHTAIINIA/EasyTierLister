'use strict';

const Backup = (() => {

  const KEEP = { day: 7, before: 4, sync: 4, cloud: 3, hand: 5 };
  const LIST = 'backups', key = at => 'backup:' + at;
  const HOUR = 3600 * 1000;

  const EVERY = { day: 20 * HOUR, sync: HOUR };

  let list = null;

  const inTurn = U.inTurn();

  let loading = null;
  const load = () => loading || (loading = U.retry(() => DB.get('kv', LIST)).then(
    l => { list = (Array.isArray(l) ? l : []).filter(x => x && Number.isFinite(x.at) && KEEP[x.kind]); },
    e => { loading = null; throw e; }));

  const pack = async text => (typeof CompressionStream === 'function' ? new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).blob() : text);
  const unpack = async x => (typeof x === 'string' ? x : new Response(x.stream().pipeThrough(new DecompressionStream('gzip'))).text());

  function init() {
    setTimeout(daily, 8000);
    setInterval(daily, HOUR);
    return load();
  }

  async function saveList(all) {
    const seen = {};
    const drop = all.filter(x => { seen[x.kind] = (seen[x.kind] || 0) + 1; return seen[x.kind] > KEEP[x.kind]; });
    list = all.filter(x => !drop.includes(x));
    await DB.put('kv', LIST, list);
    for (const x of drop) await DB.del('kv', key(x.at));
  }

  const make = (kind, s = Store.get(), always = false) => inTurn(async () => {
    await load();
    if (!s || !Store.hasRealBoards(s)) return null;
    if (!always && list.some(x => x.kind === kind && Date.now() - x.at < EVERY[kind])) return null;
    const same = list.find(x => x.stamp === s.updatedAt);
    if (same) {

      if (kind === 'hand' && same.kind !== 'hand') { same.kind = 'hand'; await saveList(list); }
      return same;
    }
    const at = Math.max(Date.now(), list.length ? list[0].at + 1 : 0);
    const e = { at, kind, stamp: s.updatedAt, boards: s.boards.length, cards: Store.cardCount(s), imgs: [...Store.referencedImages(s)] };
    await DB.put('kv', key(at), await pack(JSON.stringify(s)));
    await saveList([e, ...list]);
    return e;
  });

  const daily = () => make('day').catch(e => console.warn('backup', e));

  const remove = at => inTurn(async () => {
    await load();
    list = list.filter(x => x.at !== at);
    await DB.put('kv', LIST, list);
    await DB.del('kv', key(at));
  });

  async function restore(at, add) {
    const raw = await DB.get('kv', key(at));
    if (!raw) throw new Error(I18n.tr('This backup no longer exists'));
    const s = JSON.parse(await unpack(raw));
    if (add) { Store.importBoards(s); return; }
    await make('before').catch(() => {});

    s.settings = Object.assign({}, s.settings, Store.deviceSettings(Store.get()));
    Store.replaceState(s, { edit: true });
  }

  const images = async () => { await load(); return new Set(list.flatMap(x => x.imgs || [])); };

  return { init, make, remove, restore, images, list: () => (list || []).slice() };
})();

