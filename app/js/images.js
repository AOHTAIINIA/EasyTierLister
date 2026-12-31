'use strict';

const Img = (() => {
  const urls = new Map();
  const blobs = new Map();
  const pending = new Map();

  function load(src, { cors = false, timeout = 0 } = {}) {
    return new Promise((res, rej) => {
      const im = new Image();
      if (cors && !src.startsWith('blob:')) { im.crossOrigin = 'anonymous'; im.referrerPolicy = 'no-referrer'; }
      const timer = timeout ? setTimeout(() => rej(new Error('timeout')), timeout) : null;
      im.onload = () => { clearTimeout(timer); res(im); };
      im.onerror = () => { clearTimeout(timer); rej(new Error('Could not read the image')); };
      im.src = src;
    });
  }

  async function compress(blob, maxSize = 560, quality = 0.86, gifMax = 4) {
    if (blob.type === 'image/gif' && blob.size < gifMax * 1048576) return blob;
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
    let out = await U.canvasBlob(c, 'image/webp', quality);
    if (!out || out.type !== 'image/webp') out = await U.canvasBlob(c, 'image/jpeg', quality);

    if (!out) return blob;
    return (out.size < blob.size || scale < 1) ? out : blob;
  }

  function register(id, blob) {
    if (urls.has(id)) URL.revokeObjectURL(urls.get(id));
    urls.set(id, URL.createObjectURL(blob));
    blobs.set(id, blob);
  }

  async function save(blob, { maxSize = 560, quality = 0.86, gifMax = 4 } = {}) {
    const out = await compress(blob, maxSize, quality, gifMax);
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
    if (!pending.has(id)) pending.set(id, getBlob(id).then(() => urls.get(id) || null, e => { console.warn('image', id, e); return null; }).finally(() => pending.delete(id)));
    return pending.get(id);
  }

  const urlSync = id => (id && urls.get(id)) || null;
  const has = id => urls.has(id);

  function attach(imgEl, id, remoteUrl) {
    remoteUrl = U.safeUrl(remoteUrl);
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

  async function srcFor(it) {
    return (it && ((it.image && await url(it.image)) || U.safeUrl(it.imageUrl))) || '';
  }

  function drawCover(g, im, x, y, w, hh, posY = 0.5, posX = 0.5) {
    const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height;
    const s = Math.max(w / iw, hh / ih);
    const sw = w / s, sh = hh / s;
    g.drawImage(im, (iw - sw) * posX, (ih - sh) * posY, sw, sh, x, y, w, hh);
  }

  function forItem(it, props) {
    if (!it || !(it.image || it.imageUrl)) return null;
    const img = U.h('img', Object.assign({ alt: '', draggable: 'false' }, props));
    attach(img, it.image, it.imageUrl);
    return img;
  }

  const thumb = it => forItem(it) || U.h('span', { class: 'th-empty', style: { '--hue': U.hashHue(it.title || it.id) } });

  async function tryLocalize(remoteUrl, opts) {
    const src = U.safeUrl(remoteUrl);
    if (!src) return null;
    try {

      const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined;
      const r = await fetch(src, { mode: 'cors', referrerPolicy: 'no-referrer', signal });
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

  const idOfName = n => n.replace(/\.[^.]+$/, '');
  const typeOfName = n => typeOfExt(n.split('.').pop().toLowerCase());

  return { compress, save, putRaw, preloadAll, getBlob, url, urlSync, has, attach, forItem, thumb, srcFor, drawCover, load, tryLocalize, remove, gc, extOf, typeOfExt, idOfName, typeOfName };
})();

