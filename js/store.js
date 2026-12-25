// App state, undo, saving, image storage.
(function (PU) {
  /* ---------- tiny store ---------- */
  const S = PU.S = {
    screen: 'library', library: null, zine: null, mode: 'edit',
    spread: 0, side: 0, sel: null, editing: null, cropping: null,
    guides: true, toast: null, saved: true, res: 0, busy: null,
  };
  const subs = new Set();
  const emit = PU.emit = () => subs.forEach((f) => f());
  PU.subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
  PU.set = (patch) => { Object.assign(S, patch); emit(); };
  PU.bump = () => { S.res++; emit(); }; // an image or font finished loading

  let toastTimer;
  PU.toast = (text, action) => {
    clearTimeout(toastTimer);
    PU.set({ toast: { text, action } });
    toastTimer = setTimeout(() => PU.set({ toast: null }), action ? 7000 : 4500);
  };

  /* ---------- undo + edits ---------- */
  let past = [], future = [], lastKey = null, lastTime = 0;
  const snap = () => JSON.stringify(S.zine);
  PU.canUndo = () => past.length > 0;
  PU.canRedo = () => future.length > 0;

  // Call before changing S.zine. Repeated calls with the same key merge into one undo step.
  PU.checkpoint = (key) => {
    const now = Date.now();
    if (key && key === lastKey && now - lastTime < 900) { lastTime = now; return; }
    past.push(snap()); if (past.length > 120) past.shift();
    future = []; lastKey = key || null; lastTime = now;
  };
  PU.touched = () => { S.zine.updated = Date.now(); S.saved = false; scheduleSave(); emit(); };
  PU.edit = (fn, key) => { PU.checkpoint(key); fn(S.zine); PU.touched(); };

  function travel(from, to) {
    if (!from.length) return;
    to.push(snap());
    S.zine = JSON.parse(from.pop());
    lastKey = null;
    S.spread = Math.min(S.spread, S.zine.spreads.length - 1);
    if (!PU.selected()) S.sel = null;
    S.editing = S.cropping = null;
    PU.touched();
  }
  PU.undo = () => travel(past, future);
  PU.redo = () => travel(future, past);

  PU.curSpread = () => S.zine.spreads[S.spread];
  PU.selected = () => (S.zine && S.sel && PU.curSpread().elements.find((e) => e.id === S.sel)) || null;
  PU.goSpread = (i, extra) => {
    if (i < 0 || i >= S.zine.spreads.length) return;
    PU.set(Object.assign({ spread: i, sel: null, editing: null, cropping: null, side: 0 }, extra));
  };

  /* ---------- IndexedDB ---------- */
  let dbp;
  const db = () => dbp || (dbp = new Promise((ok, no) => {
    const r = indexedDB.open('pasteup', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('zines', { keyPath: 'id' });
      r.result.createObjectStore('assets', { keyPath: 'id' }).createIndex('zine', 'zine');
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  }));
  const tx = async (store, mode, fn) => {
    const d = await db();
    return new Promise((ok, no) => {
      const t = d.transaction(store, mode), req = fn(t.objectStore(store));
      t.oncomplete = () => ok(req && req.result);
      t.onerror = t.onabort = () => no(t.error || new Error('Storage failed'));
    });
  };

  let saveTimer;
  function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(save, 400); }
  const save = PU.save = async () => {
    clearTimeout(saveTimer);
    if (!S.zine || S.saved) return;
    const stamp = S.zine.updated;
    try {
      await tx('zines', 'readwrite', (s) => s.put(JSON.parse(snap())));
      if (S.zine && S.zine.updated === stamp) PU.set({ saved: true });
    } catch (e) {
      PU.toast('Couldn’t save in this browser. Use “Save a copy” to keep your work.');
    }
  };
  addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  addEventListener('pagehide', save);

  /* ---------- images ---------- */
  // Stored as raw bytes: Safari can refuse to store Blob objects
  const putImage = async (id, zine, blob) => {
    const row = { id, zine, type: blob.type, data: await blob.arrayBuffer() };
    return tx('assets', 'readwrite', (s) => s.put(row));
  };
  const getImage = async (id) => {
    const row = await tx('assets', 'readonly', (s) => s.get(id));
    return row ? new Blob([row.data], { type: row.type }) : null;
  };
  // A small version stays in memory for editing. The original is only read for printing.
  const PREVIEW = 1600, MAX = 5000;
  const previews = new Map(); // id -> canvas | 'loading' | 'missing'
  const filtered = new Map();

  function scaled(src, max) {
    const k = Math.min(1, max / Math.max(src.width, src.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(src.width * k)); c.height = Math.max(1, Math.round(src.height * k));
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
    x.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  async function decode(blob) {
    try { return await createImageBitmap(blob); } catch (e) { /* some browsers can't do SVG this way */ }
    const url = URL.createObjectURL(blob);
    try {
      const im = new Image(); im.src = url; await im.decode();
      const c = document.createElement('canvas');
      c.width = im.naturalWidth || 1600; c.height = im.naturalHeight || 1600;
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      return c;
    } finally { URL.revokeObjectURL(url); }
  }
  function applyFilter(src, kind) {
    if (kind === 'none') return src;
    const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) {
      let g = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
      if (kind === 'photocopy') g = 255 / (1 + Math.exp(-(g - 122) / 17));
      p[i] = p[i + 1] = p[i + 2] = g;
    }
    x.putImageData(d, 0, 0);
    return c;
  }

  PU.preview = (id, filter = 'none') => {
    const have = previews.get(id);
    if (!have) {
      previews.set(id, 'loading');
      getImage(id)
        .then(async (blob) => { previews.set(id, blob ? scaled(await decode(blob), PREVIEW) : 'missing'); })
        .catch(() => previews.set(id, 'missing'))
        .then(PU.bump);
      return null;
    }
    if (typeof have === 'string') return null;
    if (filter === 'none') return have;
    const k = id + filter;
    if (!filtered.has(k)) filtered.set(k, applyFilter(have, filter));
    return filtered.get(k);
  };
  PU.previewsReady = async (ids) => {
    ids.forEach((id) => PU.preview(id));
    while (ids.some((id) => previews.get(id) === 'loading')) await new Promise((r) => setTimeout(r, 40));
  };
  // Full-size versions of the images on these spreads, for printing
  PU.fullImages = async (elements) => {
    const map = new Map();
    for (const e of elements) {
      if (e.type !== 'image' || map.has(e.asset + e.filter)) continue;
      const blob = await getImage(e.asset);
      if (blob) map.set(e.asset + e.filter, applyFilter(await decode(blob), e.filter));
    }
    return (id, f = 'none') => map.get(id + f) || null;
  };

  // Store image files; returns their records
  /* HEIC (iPhone photos): only Safari reads these itself, so other browsers load a decoder the first time one is added */
  const HEIC = /^hei[cfmsx]$|^hev[cmsx]$|^mif1$|^msf1$/;
  const isHeic = async (f) => {
    const t = String.fromCharCode(...new Uint8Array(await f.slice(0, 12).arrayBuffer()));
    return t.slice(4, 8) === 'ftyp' && HEIC.test(t.slice(8, 12));
  };
  let heif;
  const loadHeif = () => heif || (heif = new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = 'vendor/libheif.js';
    s.onload = () => ok(libheif()); s.onerror = () => { heif = null; s.remove(); no(new Error('Decoder didn’t load')); };
    document.head.append(s);
  }));
  async function decodeHeic(f) {
    try { return await createImageBitmap(f); } catch (e) { /* not Safari */ }
    const lib = await loadHeif(), bytes = new Uint8Array(await f.arrayBuffer());
    const list = new lib.HeifDecoder().decode(bytes);
    if (!list.length) throw new Error('No picture in this file');
    const im = list.find((q) => q.is_primary && q.is_primary()) || list[0], c = document.createElement('canvas');
    c.width = im.get_width(); c.height = im.get_height();
    // iPhones save in the wider P3 colours. Without saying so, photos would come out a little dull
    const p3 = new TextDecoder('utf-16be'), head = bytes.subarray(0, 65536);
    const wide = p3.decode(head).includes('Display P3') || p3.decode(head.subarray(1)).includes('Display P3');
    const x = c.getContext('2d'); let d;
    try { d = new ImageData(c.width, c.height, { colorSpace: wide ? 'display-p3' : 'srgb' }); } catch (e) { d = x.createImageData(c.width, c.height); }
    await new Promise((ok, no) => im.display(d, (r) => (r ? ok() : no(new Error('Couldn’t decode')))));
    x.putImageData(d, 0, 0); list.forEach((q) => q.free && q.free());
    return c;
  }

  PU.addFiles = async (files) => {
    const zineId = S.zine.id, added = []; let bad = 0;
    files = [...files];
    PU.set({ busy: files.length > 1 ? `Adding ${files.length} images…` : 'Adding image…' });
    for (const f of files) {
      try {
        const heic = await isHeic(f);
        if (heic) { PU.set({ busy: 'Converting HEIC…' }); await new Promise((r) => setTimeout(r, 30)); } // let the message show first
        const bmp = heic ? await decodeHeic(f) : await decode(f);
        let blob = f, w = bmp.width, h = bmp.height;
        const big = Math.max(w, h) > MAX;
        if (big || heic || /svg/.test(f.type)) { // HEIC is kept as JPEG, so the zine opens in any browser
          const c = scaled(bmp, MAX); w = c.width; h = c.height;
          blob = await new Promise((r) => c.toBlob(r, heic || /jpe?g/.test(f.type) ? 'image/jpeg' : 'image/png', 0.93));
        }
        const id = PU.uid();
        await putImage(id, zineId, blob);
        previews.set(id, scaled(bmp, PREVIEW));
        if (bmp.close) bmp.close();
        added.push({ id, name: f.name || 'Pasted image', w, h });
      } catch (e) { bad++; }
    }
    S.busy = null;
    if (added.length && S.zine && S.zine.id === zineId) PU.edit((z) => z.assets.push(...added)); else emit();
    if (bad) PU.toast(`${bad === 1 ? 'One file' : bad + ' files'} couldn’t be read. Try JPG, PNG, HEIC, WebP or GIF.`);
    return added;
  };

  /* ---------- library ---------- */
  PU.loadLibrary = async () => {
    try {
      const list = await tx('zines', 'readonly', (s) => s.getAll());
      PU.set({ library: list.sort((a, b) => b.updated - a.updated) });
    } catch (e) {
      PU.set({ library: [] });
      PU.toast('This browser is blocking storage, so zines won’t be kept after you close the tab.');
    }
  };
  function open(z) {
    past = []; future = []; lastKey = null;
    PU.set({ zine: z, screen: 'zine', mode: 'edit', spread: 0, side: 0, sel: null, editing: null, cropping: null, saved: true });
  }
  PU.createZine = (opts) => { open(PU.newZine(opts)); PU.touched(); };
  PU.openZine = async (id) => {
    const z = await tx('zines', 'readonly', (s) => s.get(id));
    if (!z) return PU.loadLibrary();
    open(z);
    // Drop stored images that were removed from this zine in an earlier session
    const keys = await tx('assets', 'readonly', (s) => s.index('zine').getAllKeys(id));
    const keep = new Set(z.assets.map((a) => a.id));
    const gone = keys.filter((k) => !keep.has(k) && !(S.zine && S.zine.assets.some((a) => a.id === k)));
    if (gone.length) await tx('assets', 'readwrite', (s) => { gone.forEach((k) => s.delete(k)); });
  };
  PU.closeZine = async () => {
    await save();
    previews.clear(); filtered.clear();
    PU.set({ zine: null, screen: 'library', sel: null, editing: null, cropping: null });
    PU.loadLibrary();
  };
  PU.deleteZine = async (id) => {
    const keys = await tx('assets', 'readonly', (s) => s.index('zine').getAllKeys(id));
    await tx('assets', 'readwrite', (s) => { keys.forEach((k) => s.delete(k)); });
    await tx('zines', 'readwrite', (s) => s.delete(id));
    PU.loadLibrary();
  };

  /* ---------- project files ---------- */
  PU.download = (blob, name) => {
    const a = document.createElement('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  PU.fileName = (z) => z.name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'zine';
  const toDataURL = (b) => new Promise((ok, no) => {
    const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b);
  });
  function fromDataURL(u) {
    const m = /^data:(image\/[\w.+-]+);base64,/.exec(u);
    if (!m) throw new Error('bad image');
    const bin = atob(u.slice(m[0].length)), a = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return new Blob([a], { type: m[1] });
  }
  PU.exportZine = async () => {
    PU.set({ busy: 'Saving a copy…' });
    try {
      const parts = ['{"pasteup":1,"zine":', snap(), ',"images":{'];
      let first = true;
      for (const a of S.zine.assets) {
        const blob = await getImage(a.id);
        if (!blob) continue;
        parts.push((first ? '' : ',') + JSON.stringify(a.id) + ':' + JSON.stringify(await toDataURL(blob)));
        first = false;
      }
      parts.push('}}');
      PU.download(new Blob(parts, { type: 'application/json' }), PU.fileName(S.zine) + '.zine');
    } finally { PU.set({ busy: null }); }
  };
  PU.importZine = async (file) => {
    PU.set({ busy: 'Opening file…' });
    try {
      const data = JSON.parse(await file.text());
      const z = data.zine;
      if (!data.pasteup || !z || !Array.isArray(z.spreads) || !PU.PAPERS[z.paper]) throw new Error('not a zine');
      z.id = PU.uid(); // always opens as a new copy
      const ids = {};
      for (const a of z.assets) {
        const old = a.id; a.id = ids[old] = PU.uid();
        if (data.images[old]) {
          await putImage(a.id, z.id, fromDataURL(data.images[old]));
        }
      }
      z.spreads.forEach((s) => s.elements.forEach((e) => { if (e.asset) e.asset = ids[e.asset]; }));
      open(z); PU.touched();
    } catch (e) { PU.toast('That file isn’t a zine saved from this app.'); } finally { PU.set({ busy: null }); }
  };
})(window.PU);
