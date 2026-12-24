// One renderer draws pages everywhere: editor, thumbnails, 3D view and print. What you see is what prints.
(function (PU) {
  /* ---------- Google Fonts ---------- */
  const FONTS = window.GOOGLE_FONTS;
  const byName = new Map(FONTS.map((f) => [f[0], f]));
  const css = new Map(), faces = new Map();

  PU.fontInfo = (name) => {
    const f = byName.get(name), v = f ? f[2].split(',') : ['400', '700', '400i', '700i'];
    return {
      weights: [...new Set(v.map((x) => parseInt(x, 10)))].sort((a, b) => a - b),
      italic: v.some((x) => x.endsWith('i')), variants: v,
    };
  };
  function loadCss(name) {
    if (!byName.has(name)) return Promise.resolve();
    if (!css.has(name)) {
      const v = PU.fontInfo(name).variants.map((x) => [x.endsWith('i') ? 1 : 0, parseInt(x, 10)]);
      v.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const spec = v.some((x) => x[0]) ? 'ital,wght@' + v.map((x) => x.join(',')).join(';') : 'wght@' + v.map((x) => x[1]).join(';');
      css.set(name, new Promise((ok) => {
        const l = document.createElement('link'); l.rel = 'stylesheet';
        l.href = `https://fonts.googleapis.com/css2?family=${name.replace(/ /g, '+')}:${spec}&display=swap`;
        l.onload = ok;
        l.onerror = () => { css.delete(name); l.remove(); PU.toast(`Couldn’t load ${name}. Check your internet connection.`); ok(); };
        document.head.append(l);
      }));
    }
    return css.get(name);
  }
  const fontSpec = (e, px) => `${e.italic ? 'italic ' : ''}${e.weight} ${px}px "${e.font}", sans-serif`;
  // Fonts arrive in language chunks, so ask again when unusual characters appear
  PU.ensureFont = (e) => {
    const odd = [...new Set(e.text)].filter((c) => c > '\xff').sort().join('');
    const key = [e.font, e.weight, e.italic, odd].join('|');
    if (!faces.has(key)) {
      faces.set(key, loadCss(e.font)
        .then(() => document.fonts.load(fontSpec(e, 40), 'Aa' + odd))
        .catch(() => {}).then(() => { layouts.clear(); PU.bump(); }));
    }
    return faces.get(key);
  };
  PU.fontsReady = (z) => Promise.all(z.spreads.flatMap((s) => s.elements.filter((e) => e.type === 'text').map(PU.ensureFont)));

  /* ---------- text layout ---------- */
  const K = 10; // text is measured at 10px per mm so line breaks never depend on zoom
  const mctx = document.createElement('canvas').getContext('2d');
  const hasLS = 'letterSpacing' in mctx;
  const layouts = new Map();
  const widthOf = (ctx, s, ls) => ctx.measureText(s).width + (hasLS ? 0 : ls * s.length);

  function layout(e) {
    const key = [e.text, e.font, e.weight, e.italic, e.size, e.w, e.lh, e.ls, e.pad].join('\u0001');
    let L = layouts.get(key);
    if (L) return L;
    const px = e.size * PU.PT * K, ls = e.ls * px, max = Math.max(1, (e.w - 2 * e.pad) * K);
    mctx.font = fontSpec(e, px);
    if (hasLS) mctx.letterSpacing = ls + 'px';
    const lines = [];
    for (const para of e.text.split('\n')) {
      let line = '';
      for (const word of para.match(/\s*\S+|\s+$/g) || ['']) {
        if (widthOf(mctx, line + word, ls) <= max + 0.5) { line += word; continue; }
        if (line) { lines.push(line); line = ''; }
        let w = word.replace(/^\s+/, '');
        while (w.length > 1 && widthOf(mctx, w, ls) > max + 0.5) { // break words wider than the box
          let n = w.length - 1;
          while (n > 1 && widthOf(mctx, w.slice(0, n), ls) > max + 0.5) n--;
          lines.push(w.slice(0, n)); w = w.slice(n);
        }
        line = w;
      }
      lines.push(line);
    }
    const m = mctx.measureText('Hg');
    const A = m.fontBoundingBoxAscent ?? px * 0.93, D = m.fontBoundingBoxDescent ?? px * 0.24;
    L = { lines, px, ls, step: px * e.lh, base: (px * e.lh - A - D) / 2 + A };
    L.h = (lines.length * L.step) / K + 2 * e.pad;
    if (layouts.size > 600) layouts.clear();
    layouts.set(key, L);
    return L;
  }
  PU.heightOf = (e) => (e.type === 'text' ? layout(e).h : e.h);

  /* ---------- borders ---------- */
  function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }
  function roundRect(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    if (!r) { ctx.rect(x, y, w, h); return; }
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function sketchRect(ctx, x, y, w, h, bw, seed) {
    const r = rng(seed), j = Math.min(0.9, 0.25 + bw * 0.3), pts = [];
    const side = (x0, y0, x1, y1) => {
      const n = Math.max(3, Math.round(Math.hypot(x1 - x0, y1 - y0) / 9));
      for (let i = 0; i < n; i++) pts.push([x0 + ((x1 - x0) * i) / n + (r() - 0.5) * j, y0 + ((y1 - y0) * i) / n + (r() - 0.5) * j]);
    };
    side(x, y, x + w, y); side(x + w, y, x + w, y + h); side(x + w, y + h, x, y + h); side(x, y + h, x, y);
    ctx.beginPath();
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    ctx.moveTo(...mid(pts[pts.length - 1], pts[0]));
    pts.forEach((p, i) => ctx.quadraticCurveTo(p[0], p[1], ...mid(p, pts[(i + 1) % pts.length])));
    ctx.closePath(); ctx.stroke();
  }
  function drawBorder(ctx, b, x, y, w, h, radius = 0) {
    if (!b || !b.width) return;
    const bw = b.width;
    ctx.save();
    ctx.strokeStyle = b.color; ctx.lineWidth = bw; ctx.lineJoin = radius ? 'round' : 'miter';
    const rect = (d) => { if (w > 2 * d && h > 2 * d) { roundRect(ctx, x + d, y + d, w - 2 * d, h - 2 * d, radius - d); ctx.stroke(); } };
    if (b.style === 'double') { ctx.lineWidth = bw / 3; rect(bw / 6); rect((bw * 5) / 6); }
    else if (b.style === 'sketch') {
      ctx.lineJoin = 'round'; ctx.lineWidth = bw * 0.62; const d = bw / 2 + 0.3;
      sketchRect(ctx, x + d, y + d, w - 2 * d, h - 2 * d, bw, 41);
      sketchRect(ctx, x + d, y + d, w - 2 * d, h - 2 * d, bw, 977);
    } else {
      if (b.style === 'dashed') ctx.setLineDash([bw * 3, bw * 2]);
      if (b.style === 'dotted') { ctx.lineCap = 'round'; ctx.setLineDash([0.001, bw * 2]); }
      rect(bw / 2);
    }
    ctx.restore();
  }

  /* ---------- elements ---------- */
  // Where the picture sits relative to its frame
  PU.imageBox = (e, iw, ih) => {
    const k = (e.fit === 'cover' ? Math.max(e.w / iw, e.h / ih) : Math.min(e.w / iw, e.h / ih)) * e.zoom;
    const w = iw * k, h = ih * k;
    return { w, h, x: (e.w - w) / 2 + (e.ox * Math.abs(w - e.w)) / 2, y: (e.h - h) / 2 + (e.oy * Math.abs(h - e.h)) / 2 };
  };

  function drawElement(ctx, e, img) {
    const h = PU.heightOf(e);
    ctx.save();
    ctx.translate(e.x + e.w / 2, e.y + h / 2); ctx.rotate((e.rot * Math.PI) / 180); ctx.translate(-e.w / 2, -h / 2);
    ctx.globalAlpha = e.opacity;
    if (e.type === 'image') {
      const im = img(e.asset, e.filter);
      ctx.save(); roundRect(ctx, 0, 0, e.w, h, e.radius); ctx.clip();
      if (im) {
        const b = PU.imageBox(e, im.width, im.height);
        ctx.imageSmoothingQuality = 'high'; ctx.drawImage(im, b.x, b.y, b.w, b.h);
      } else { ctx.fillStyle = '#d5dada'; ctx.fillRect(0, 0, e.w, h); }
      ctx.restore();
      drawBorder(ctx, e.border, 0, 0, e.w, h, e.radius);
    } else {
      PU.ensureFont(e);
      const L = layout(e);
      if (e.bg) { ctx.fillStyle = e.bg; ctx.fillRect(0, 0, e.w, h); }
      drawBorder(ctx, e.border, 0, 0, e.w, h);
      ctx.translate(e.pad, e.pad); ctx.scale(1 / K, 1 / K);
      ctx.font = fontSpec(e, L.px); ctx.fillStyle = e.color; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      if (hasLS) ctx.letterSpacing = L.ls + 'px';
      const W = (e.w - 2 * e.pad) * K;
      L.lines.forEach((line, i) => {
        line = line.replace(/\s+$/, '');
        const free = W - (widthOf(ctx, line, L.ls) - (line ? L.ls : 0));
        let x = e.align === 'center' ? free / 2 : e.align === 'right' ? free : 0;
        const y = i * L.step + L.base;
        if (hasLS || !L.ls) ctx.fillText(line, x, y);
        else for (const c of line) { ctx.fillText(c, x, y); x += ctx.measureText(c).width + L.ls; }
      });
    }
    ctx.restore();
  }

  /* ---------- pages ---------- */
  // ctx must already be scaled so that 1 unit = 1 mm
  PU.drawSpread = (ctx, z, i, img = PU.preview, skip) => {
    const s = z.spreads[i], { w, h } = PU.pageSize(z);
    s.pages.forEach((p, k) => { ctx.fillStyle = p.bg; ctx.fillRect(k * w - (k ? 0.05 : 0), 0, w + 0.05, h); });
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w * s.pages.length, h); ctx.clip();
    for (const e of s.elements) if (e.id !== skip) drawElement(ctx, e, img);
    const frame = (b, x, W) => b && drawBorder(ctx, b, x + b.inset, b.inset, W - 2 * b.inset, h - 2 * b.inset);
    if (s.join && s.pages.length === 2) frame(s.pages[0].border, 0, 2 * w);
    else s.pages.forEach((p, k) => frame(p.border, k * w, w));
    ctx.restore();
  };

  // A single finished page, as printed
  PU.drawPage = (ctx, z, n, img) => {
    const { spread, side } = PU.locatePage(z, n), { w, h } = PU.pageSize(z);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
    ctx.save(); ctx.translate(-side * w, 0); PU.drawSpread(ctx, z, spread, img); ctx.restore();
    if (z.print.edge === 'white') {
      const m = PU.SAFE, single = PU.isCover(z, spread);
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, m); ctx.fillRect(0, h - m, w, m);
      if (single || side === 0) ctx.fillRect(0, 0, m, h);
      if (single || side === 1) ctx.fillRect(w - m, 0, m, h);
    }
    ctx.restore();
  };

  PU.pageCanvas = (z, n, height) => {
    const { w, h } = PU.pageSize(z), k = height / h, c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(height);
    const x = c.getContext('2d'); x.scale(c.width / w, c.height / h);
    PU.drawPage(x, z, n); return c;
  };

  PU.drawSheet = (ctx, z, sheet, img) => {
    const { w, h } = PU.pageSize(z);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, sheet.w, sheet.h);
    for (const c of sheet.cells) {
      ctx.save(); ctx.translate(c.x, c.y);
      if (c.rot) { ctx.translate(w, h); ctx.rotate(Math.PI); }
      PU.drawPage(ctx, z, c.page, img); ctx.restore();
    }
    if (!z.print.marks) return;
    // White under grey keeps the marks visible on any artwork
    const line = (a, dash) => {
      for (const [col, lw] of [['#fff', 0.32], ['#777', 0.18]]) {
        ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = lw; if (dash && lw < 0.4) ctx.setLineDash([2, 1.5]);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(a[2], a[3]); ctx.stroke(); ctx.restore();
      }
    };
    if (sheet.cuts) sheet.cuts.forEach((c) => line(c, true));
    else if (sheet.side === 'front') { line([w, 0, w, 7]); line([w, sheet.h - 7, w, sheet.h]); }
  };

  /* ---------- PDF ---------- */
  // Each sheet becomes one PDF page holding one JPEG, at the exact paper size
  PU.makePDF = async (z, onProgress) => {
    await PU.fontsReady(z);
    const list = PU.sheets(z), enc = new TextEncoder(), chunks = [], offs = []; let pos = 0;
    const put = (d) => { const b = typeof d === 'string' ? enc.encode(d) : d; chunks.push(b); pos += b.length; };
    const obj = (n, body) => { offs[n] = pos; put(`${n} 0 obj\n`); body(); put('\nendobj\n'); };
    put('%PDF-1.4\n');
    obj(1, () => put('<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</PrintScaling/None>>>>'));
    obj(2, () => put(`<</Type/Pages/Count ${list.length}/Kids[${list.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`));
    for (let i = 0; i < list.length; i++) {
      onProgress && onProgress(i + 1, list.length);
      await new Promise((r) => setTimeout(r, 20));
      const s = list[i], k = Math.min(300 / 25.4, Math.sqrt(16e6 / (s.w * s.h))); // 300 dpi, within browser canvas limits
      const c = document.createElement('canvas'); c.width = Math.round(s.w * k); c.height = Math.round(s.h * k);
      const x = c.getContext('2d', { alpha: false }); x.scale(c.width / s.w, c.height / s.h);
      const els = s.cells.flatMap((q) => z.spreads[PU.locatePage(z, q.page).spread].elements);
      PU.drawSheet(x, z, s, await PU.fullImages(els));
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.93));
      if (!blob) throw new Error('The browser ran out of memory');
      const jpg = new Uint8Array(await blob.arrayBuffer());
      const W = (s.w / PU.PT).toFixed(3), H = (s.h / PU.PT).toFixed(3), n = 3 + i * 3, draw = `q ${W} 0 0 ${H} 0 0 cm /I Do Q`;
      obj(n, () => put(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</XObject<</I ${n + 1} 0 R>>>>/Contents ${n + 2} 0 R>>`));
      obj(n + 1, () => { put(`<</Type/XObject/Subtype/Image/Width ${c.width}/Height ${c.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>stream\n`); put(jpg); put('\nendstream'); });
      obj(n + 2, () => put(`<</Length ${draw.length}>>stream\n${draw}\nendstream`));
      c.width = c.height = 0;
    }
    const start = pos, total = offs.length;
    put(`xref\n0 ${total}\n0000000000 65535 f \n`);
    for (let i = 1; i < total; i++) put(String(offs[i]).padStart(10, '0') + ' 00000 n \n');
    put(`trailer<</Size ${total}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`);
    return new Blob(chunks, { type: 'application/pdf' });
  };
})(window.PU);
