'use strict';
/* Картинки: сжатие, хранение в IndexedDB, кэш object URL. */
const Img = (() => {
  const urls = new Map();   // id -> objectURL
  const blobs = new Map();  // id -> Blob
  const pending = new Map();

  // Загрузить картинку. cors - чтобы потом читать пиксели (чужие сайты без Referer); timeout - не ждать медленный сайт
  function load(src, { cors = false, timeout = 0 } = {}) {
    return new Promise((res, rej) => {
      const im = new Image();
      if (cors && !src.startsWith('blob:')) { im.crossOrigin = 'anonymous'; im.referrerPolicy = 'no-referrer'; }
      const timer = timeout ? setTimeout(() => rej(new Error('timeout')), timeout) : null;
      im.onload = () => { clearTimeout(timer); res(im); };
      im.onerror = () => { clearTimeout(timer); rej(new Error('Не удалось прочитать картинку')); };
      im.src = src;
    });
  }

  // Уменьшаем до maxSize по большей стороне и перекодируем в WebP (или JPEG)
  async function compress(blob, maxSize = 560, quality = 0.86) {
    if (blob.type === 'image/gif' && blob.size < 4 * 1048576) return blob; // анимированные GIF сохраняем как есть
    if (blob.type === 'image/svg+xml') return blob;
    let src, w, hgt, tmpUrl = null;
    try {
      src = await createImageBitmap(blob);
      w = src.width; hgt = src.height;
    } catch (e) {
      tmpUrl = URL.createObjectURL(blob);
      src = await load(tmpUrl);
      w = src.naturalWidth; hgt = src.naturalHeight;
    }
    const scale = Math.min(1, maxSize / Math.max(w, hgt));
    const cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(hgt * scale));
    const c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, cw, ch);
    if (src.close) src.close();
    if (tmpUrl) URL.revokeObjectURL(tmpUrl);
    let out = await new Promise(r => c.toBlob(r, 'image/webp', quality));
    if (!out || out.type !== 'image/webp') out = await new Promise(r => c.toBlob(r, 'image/jpeg', quality));
    // если исходник уже меньше - оставляем его
    if (!out) return blob;
    return (out.size < blob.size || scale < 1) ? out : blob;
  }

  function register(id, blob) {
    if (urls.has(id)) URL.revokeObjectURL(urls.get(id));
    urls.set(id, URL.createObjectURL(blob));
    blobs.set(id, blob);
  }

  async function save(blob, { maxSize = 560, quality = 0.86 } = {}) {
    const out = await compress(blob, maxSize, quality);
    const id = U.uid('img_');
    await DB.put('images', id, out);
    register(id, out);
    return id;
  }

  async function putRaw(id, blob) {
    await DB.put('images', id, blob);
    register(id, blob);
  }

  async function preloadAll() {
    const entries = await DB.entries('images');
    for (const [id, blob] of entries) if (blob instanceof Blob) register(id, blob);
    return entries.length;
  }

  async function getBlob(id) {
    if (blobs.has(id)) return blobs.get(id);
    const b = await DB.get('images', id);
    if (b) register(id, b);
    return b || null;
  }

  async function url(id) {
    if (!id) return null;
    if (urls.has(id)) return urls.get(id);
    if (!pending.has(id)) pending.set(id, getBlob(id).then(() => { pending.delete(id); return urls.get(id) || null; }));
    return pending.get(id);
  }

  const urlSync = id => (id && urls.get(id)) || null;
  const has = id => urls.has(id);

  // Подставить картинку в <img>: локальная по id или удалённая по url
  function attach(imgEl, id, remoteUrl) {
    remoteUrl = U.safeUrl(remoteUrl); // чужая картинка - только по http(s)
    const u = urlSync(id);
    if (u) { imgEl.src = u; return; }
    if (id) {
      url(id).then(x => { if (x) imgEl.src = x; else if (remoteUrl) imgEl.src = remoteUrl; });
      return;
    }
    if (remoteUrl) {
      imgEl.referrerPolicy = 'no-referrer';
      imgEl.src = remoteUrl;
    }
  }

  // Адрес картинки карточки (своя - blob:, чужая - только http(s)) или '', если картинки нет
  async function srcFor(it) {
    return (it && ((it.image && await url(it.image)) || U.safeUrl(it.imageUrl))) || '';
  }

  // Нарисовать картинку в прямоугольник с обрезкой, как background-size: cover (posY - позиция по высоте, 0..1)
  function drawCover(g, im, x, y, w, hh, posY = 0.5) {
    const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height;
    const s = Math.max(w / iw, hh / ih);
    const sw = w / s, sh = hh / s;
    g.drawImage(im, (iw - sw) / 2, (ih - sh) * posY, sw, sh, x, y, w, hh);
  }

  // <img> для карточки (своя картинка или ссылка) или null, если картинки нет
  function forItem(it, props) {
    if (!it || !(it.image || it.imageUrl)) return null;
    const img = U.h('img', Object.assign({ alt: '', draggable: 'false' }, props));
    attach(img, it.image, it.imageUrl);
    return img;
  }

  // Попробовать скачать удалённую картинку локально (работает, если сайт разрешает CORS)
  async function tryLocalize(remoteUrl, opts) {
    const src = U.safeUrl(remoteUrl); // скачиваем только http(s)-адрес, который вставил сам пользователь
    if (!src) return null;
    try {
      const r = await fetch(src, { mode: 'cors', referrerPolicy: 'no-referrer' });
      if (!r.ok) return null;
      const b = await r.blob();
      if (!b.type.startsWith('image/')) return null;
      return await save(b, opts);
    } catch (e) { return null; }
  }

  async function remove(id) {
    if (urls.has(id)) URL.revokeObjectURL(urls.get(id));
    urls.delete(id); blobs.delete(id);
    await DB.del('images', id);
  }

  async function gc(referenced) {
    const keys = await DB.keys('images');
    let n = 0;
    for (const k of keys) if (!referenced.has(k)) { await remove(k); n++; }
    return n;
  }

  const extOf = blob => ({ 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/avif': 'avif' }[blob.type] || 'bin');
  const typeOfExt = ext => ({ webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', svg: 'image/svg+xml', avif: 'image/avif' }[ext] || 'application/octet-stream');

  return { compress, save, putRaw, preloadAll, getBlob, url, urlSync, has, attach, forItem, srcFor, drawCover, load, tryLocalize, remove, gc, extOf, typeOfExt };
})();
