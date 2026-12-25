// The booklet you edit on: drawing, selecting, dragging, resizing, typing.
(function (PU) {
  const { html, useEffect, useLayoutEffect, useRef, useState } = htmPreact;
  const S = PU.S, rad = Math.PI / 180;
  const spin = (x, y, deg) => { const c = Math.cos(deg * rad), s = Math.sin(deg * rad); return [x * c - y * s, x * s + y * c]; };

  PU.Paint = function Paint({ i, scale, skip, img, tag }) {
    const ref = useRef(), z = S.zine, { w, h } = PU.pageSize(z), n = z.spreads[i].pages.length;
    const key = JSON.stringify(z.spreads[i]);
    useLayoutEffect(() => {
      const c = ref.current, k = scale * Math.min(3, devicePixelRatio || 1);
      const W = Math.round(w * n * k), H = Math.round(h * k);
      if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
      const x = c.getContext('2d'); x.setTransform(W / (w * n), 0, 0, H / h, 0, 0);
      PU.drawSpread(x, z, i, img, skip);
    }, [key, scale, skip, S.res, w, h]);
    return html`<canvas ref=${ref} aria-hidden="true" style=${{ width: w * n * scale + 'px', height: h * scale + 'px' }} />`;
  };

  function hit(p) {
    const els = PU.curSpread().elements;
    for (let i = els.length - 1; i >= 0; i--) {
      const e = els[i], eh = PU.heightOf(e);
      const [x, y] = spin(p.x - e.x - e.w / 2, p.y - e.y - eh / 2, -e.rot);
      if (Math.abs(x) <= e.w / 2 && Math.abs(y) <= eh / 2) return e;
    }
    return null;
  }

  function snapLines() {
    const { w, h } = PU.pageSize(S.zine), n = PU.curSpread().pages.length, xs = [], ys = [0, h / 2, h, PU.SAFE, h - PU.SAFE];
    for (let k = 0; k < n; k++) xs.push(k * w, k * w + w / 2, k * w + PU.SAFE, k * w + w - PU.SAFE);
    xs.push(n * w);
    return { xs, ys };
  }
  // Smallest nudge that lines one of `vals` up with one of `lines`
  function snap(vals, lines, tol) {
    let best = null;
    for (const v of vals) for (const l of lines) if (Math.abs(l - v) < tol && (!best || Math.abs(l - v) < Math.abs(best.d))) best = { d: l - v, l };
    return best;
  }

  // Put images on the current spread. at = {x,y} in mm, or null for the centre of the active page
  PU.placeImages = (assets, at) => {
    if (!assets.length) return;
    const { w, h } = PU.pageSize(S.zine), two = PU.curSpread().pages.length === 2;
    let last;
    PU.edit(() => assets.forEach((a, i) => {
      const k = Math.min((w * 0.8) / a.w, (h * 0.7) / a.h), W = a.w * k, H = a.h * k;
      const cx = (at ? at.x : (two && S.side ? 1.5 : 0.5) * w) + i * 5, cy = (at ? at.y : h / 2) + i * 5;
      last = PU.newImage({ asset: a.id, x: cx - W / 2, y: cy - H / 2, w: W, h: H });
      PU.curSpread().elements.push(last);
    }));
    PU.set({ sel: last.id, cropping: null, editing: null });
  };
  // where: 0 left page, 1 right page, 'both'
  PU.fill = (where) => {
    const { w, h } = PU.pageSize(S.zine);
    PU.edit(() => {
      const e = PU.selected(), els = PU.curSpread().elements;
      Object.assign(e, { x: where === 1 ? w : 0, y: 0, w: where === 'both' ? 2 * w : w, h, rot: 0, fit: 'cover', radius: 0, zoom: 1, ox: 0, oy: 0 });
      els.splice(els.indexOf(e), 1); els.unshift(e); // behind any text
    });
  };
  // Is this picture spread across both facing pages?
  PU.isWide = (e) => {
    const { w, h } = PU.pageSize(S.zine), near = (a, b) => Math.abs(a - b) < 0.5;
    return e.type === 'image' && PU.curSpread().pages.length === 2 && !e.rot && near(e.x, 0) && near(e.y, 0) && near(e.w, 2 * w) && near(e.h, h);
  };
  // Turning it on remembers where the picture was, so turning it off puts it back
  PU.setWide = (on) => {
    const e = PU.selected(), els = PU.curSpread().elements;
    if (on) {
      const { x, y, w, h, rot, fit, zoom, ox, oy, radius } = e, back = { x, y, w, h, rot, fit, zoom, ox, oy, radius, at: els.indexOf(e) };
      PU.fill('both'); PU.selected().back = back; PU.touched(); return;
    }
    PU.edit(() => {
      const { w, h } = PU.pageSize(S.zine), a = S.zine.assets.find((q) => q.id === e.asset) || e, k = Math.min((w * 0.8) / a.w, (h * 0.7) / a.h);
      const { at, ...was } = e.back || { at: els.length, w: a.w * k, h: a.h * k, x: (S.side ? 1.5 : 0.5) * w - (a.w * k) / 2, y: (h - a.h * k) / 2, zoom: 1, ox: 0, oy: 0 };
      Object.assign(e, was); delete e.back;
      els.splice(els.indexOf(e), 1); els.splice(at, 0, e);
    });
  };
  PU.addText = () => {
    const { w, h } = PU.pageSize(S.zine), two = PU.curSpread().pages.length === 2;
    const e = PU.newText({ x: (two && S.side ? w : 0) + w * 0.1, y: h * 0.4, w: w * 0.8, size: Math.max(10, Math.round(w * 0.14)), text: 'Your text' });
    PU.edit(() => PU.curSpread().elements.push(e));
    PU.set({ sel: e.id, editing: e.id, cropping: null });
  };

  function TextEditor({ e, scale }) {
    const ref = useRef(), start = useRef(e.text);
    useEffect(() => { const t = ref.current; t.focus(); t.select(); }, []);
    const px = e.size * PU.PT * scale;
    const done = () => {
      if (S.editing !== e.id) return;
      if (!e.text.trim()) PU.edit(() => { const l = PU.curSpread().elements, i = l.findIndex((q) => q.id === e.id); if (i >= 0) l.splice(i, 1); }, 'type' + e.id);
      PU.set({ editing: null });
    };
    return html`<textarea ref=${ref} class="type" aria-label="Text" spellcheck="false" value=${e.text}
      onInput=${(ev) => PU.edit(() => { PU.selected().text = ev.target.value; }, 'type' + e.id)}
      onBlur=${done} onPointerDown=${(ev) => ev.stopPropagation()} onDblClick=${(ev) => ev.stopPropagation()}
      onKeyDown=${(ev) => { ev.stopPropagation(); if (ev.key === 'Escape') ev.target.blur(); }}
      style=${{
        font: `${e.italic ? 'italic' : 'normal'} ${e.weight} ${px}px/${e.lh} "${e.font}", sans-serif`, letterSpacing: e.ls + 'em',
        color: e.color, textAlign: e.align, padding: e.pad * scale + 'px', background: e.bg || 'transparent', opacity: e.opacity,
      }}></textarea>`;
  }

  function Selection({ e, scale }) {
    const h = PU.heightOf(e), text = e.type === 'text', editing = S.editing === e.id, crop = S.cropping === e.id;
    const hs = editing || crop ? [] : text ? ['nw', 'ne', 'se', 'sw', 'e', 'w'] : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
    return html`<div class=${'sel' + (crop ? ' crop' : '')} style=${{
      left: e.x * scale + 'px', top: e.y * scale + 'px', width: e.w * scale + 'px', height: h * scale + 'px', transform: `rotate(${e.rot}deg)`,
    }}>
      ${editing && html`<${TextEditor} key=${e.id} e=${e} scale=${scale} />`}
      ${hs.map((k) => html`<i key=${k} class=${'hd ' + k} data-h=${k}></i>`)}
      ${hs.length > 0 && html`<i class="hd rot" data-h="rot" title="Rotate"></i>`}
    </div>`;
  }

  PU.Stage = function Stage() {
    const box = useRef(), page = useRef(), drag = useRef(null);
    const [size, setSize] = useState(null), [lines, setLines] = useState(null), [over, setOver] = useState(false);
    const z = S.zine, { w, h } = PU.pageSize(z), sp = PU.curSpread(), n = sp.pages.length;
    useLayoutEffect(() => {
      const m = () => setSize([box.current.clientWidth, box.current.clientHeight]);
      m(); const o = new ResizeObserver(m); o.observe(box.current); return () => o.disconnect();
    }, []);
    // Same scale for single pages and spreads, so the booklet never jumps in size
    const scale = size ? Math.max(0.5, Math.min((size[0] - 150) / (2 * w), (size[1] - 84) / h)) : 1;
    const mm = (ev) => { const r = page.current.getBoundingClientRect(); return { x: (ev.clientX - r.left) / scale, y: (ev.clientY - r.top) / scale }; };

    const down = (ev) => {
      if (ev.button !== 0) return;
      const p = mm(ev), handle = ev.target.dataset && ev.target.dataset.h, cur = PU.selected();
      box.current.focus({ preventScroll: true });
      let mode, e;
      if (handle && cur) { e = cur; mode = handle === 'rot' ? 'rotate' : 'resize'; } else {
        e = hit(p);
        if (S.cropping && e && e.id === S.cropping) mode = 'crop';
        else {
          const onPage = p.x >= 0 && p.x <= w * n && p.y >= 0 && p.y <= h;
          PU.set({ sel: e ? e.id : null, cropping: null, editing: null, side: n === 2 && onPage ? +(p.x > w) : S.side });
          if (!e) return;
          // Page-filling pictures only move once selected, so they stay put while you work on top of them
          if (e.type === 'image' && e.h >= h - 0.5 && e.w >= w - 0.5 && !(cur && cur.id === e.id)) return;
          mode = PU.isWide(e) ? 'crop' : 'move'; // across both pages, dragging slides the picture inside its frame
        }
      }
      ev.preventDefault(); box.current.setPointerCapture(ev.pointerId);
      drag.current = { mode, handle, p, sx: ev.clientX, sy: ev.clientY, s: { ...e }, h: PU.heightOf(e), live: false };
    };

    const move = (ev) => {
      const d = drag.current; if (!d) return;
      if (!d.live) {
        if (Math.hypot(ev.clientX - d.sx, ev.clientY - d.sy) < 3) return;
        d.live = true; PU.checkpoint();
      }
      const e = PU.selected(); if (!e) { drag.current = null; return; }
      const p = mm(ev), s = d.s, tol = ev.altKey ? 0 : 6 / scale, L = snapLines(); let dx = p.x - d.p.x, dy = p.y - d.p.y, show = {};
      if (d.mode === 'move') {
        if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        const straight = s.rot % 180 === 0, x = s.x + dx, y = s.y + dy;
        const a = snap(straight ? [x, x + s.w / 2, x + s.w] : [x + s.w / 2], L.xs, tol);
        const b = snap(straight ? [y, y + d.h / 2, y + d.h] : [y + d.h / 2], L.ys, tol);
        e.x = x + (a ? a.d : 0); e.y = y + (b ? b.d : 0); show = { x: a && a.l, y: b && b.l };
      } else if (d.mode === 'rotate') {
        let r = Math.atan2(p.y - s.y - d.h / 2, p.x - s.x - s.w / 2) / rad + 90; r = ((r + 540) % 360) - 180;
        const near = Math.round(r / 15) * 15; if (tol && Math.abs(near - r) < 3) r = near;
        e.rot = Math.round(r * 10) / 10;
      } else if (d.mode === 'crop') {
        const a = PU.preview(e.asset); if (!a) return;
        const b = PU.imageBox(s, a.width, a.height), [lx, ly] = spin(dx, dy, -s.rot), lim = (v) => Math.max(-1, Math.min(1, v));
        const fx = Math.abs(b.w - s.w) / 2, fy = Math.abs(b.h - s.h) / 2;
        if (fx > 0.01) e.ox = lim(s.ox + lx / fx); if (fy > 0.01) e.oy = lim(s.oy + ly / fy);
      } else {
        const k = d.handle, hx = k.includes('e') ? 1 : k.includes('w') ? -1 : 0, hy = k.includes('s') ? 1 : k.includes('n') ? -1 : 0;
        if (s.rot === 0) {
          const a = hx && snap([hx > 0 ? s.x + s.w + dx : s.x + dx], L.xs, tol), b = hy && snap([hy > 0 ? s.y + d.h + dy : s.y + dy], L.ys, tol);
          if (a) { dx += a.d; show.x = a.l; } if (b && !(hx && hy && a)) { dy += b.d; show.y = b.l; }
          // With a corner, follow whichever edge has snapped
          if (hx && hy && a) dy = -1e9 * hy; else if (hx && hy && b) dx = -1e9 * hx;
        }
        const [lx, ly] = spin(dx, dy, -s.rot); let W = s.w + hx * lx, H = d.h + hy * ly;
        if (hx && hy) { const f = Math.max(W / s.w, H / d.h, 4 / Math.min(s.w, d.h)); W = s.w * f; H = d.h * f; if (e.type === 'text') { e.size = Math.max(3, +(s.size * f).toFixed(1)); e.pad = s.pad * f; } }
        W = Math.max(4, W); H = Math.max(4, H); e.w = W;
        if (e.type === 'text') { H = PU.heightOf(e); if (!hy) d.top = 1; } else e.h = H;
        const [cx, cy] = spin((hx * (W - s.w)) / 2, (hy ? hy : e.type === 'text' ? 1 : 0) * (H - d.h) / 2, s.rot);
        e.x = s.x + s.w / 2 + cx - W / 2; e.y = s.y + d.h / 2 + cy - H / 2;
      }
      setLines(show); PU.touched();
    };
    const up = () => { drag.current = null; setLines(null); };
    const dbl = (ev) => {
      const e = hit(mm(ev)); if (!e) return;
      PU.set(e.type === 'text' ? { sel: e.id, editing: e.id } : { sel: e.id, cropping: e.id });
    };
    const drop = async (ev) => {
      ev.preventDefault(); setOver(false);
      const at = mm(ev), id = ev.dataTransfer.getData('text/pasteup');
      if (id) PU.placeImages(z.assets.filter((a) => a.id === id), at);
      else if (ev.dataTransfer.files.length) PU.placeImages(await PU.addFiles(ev.dataTransfer.files), at);
    };

    const e = PU.selected(), last = z.spreads.length - 1, i = S.spread;
    // Sheets peeking out at the edges show how far through the booklet you are
    const under = (count, dir) => Array.from({ length: Math.min(count, 5) }, (_, k) => html`<b key=${dir + k} class="leaf" style=${{ [dir]: -(k + 1) * 2.5 + 'px', zIndex: -k - 1, width: w * scale + 'px' }}></b>`);
    const nm = PU.spreadName(z, i);
    return html`<div class=${'stage' + (over ? ' over' : '')} ref=${box} tabindex="0" aria-label=${nm + ', editing area'}
        onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${up} onDblClick=${dbl}
        onDragOver=${(ev) => { ev.preventDefault(); setOver(true); }} onDragLeave=${() => setOver(false)} onDrop=${drop}>
      <button class="turn prev" disabled=${i === 0} aria-label="Previous pages" onPointerDown=${(v) => v.stopPropagation()} onClick=${() => PU.goSpread(i - 1)}><${PU.Icon} n="left" /></button>
      <div class=${'book ' + (n === 2 ? 'open' : i === 0 ? 'front' : 'back')} style=${{ width: w * n * scale + 'px', height: h * scale + 'px' }}>
        ${under(i === last ? last - 1 : n === 2 ? i - 1 : 0, 'left')}${under(i === 0 ? last - 1 : n === 2 ? last - i - 1 : 0, 'right')}
        <div class="sheet" ref=${page}>${size && html`<${PU.Paint} i=${i} scale=${scale} skip=${S.editing} />`}</div>
        <div class="spine"></div>
        ${S.guides && html`<div class="guides">${sp.pages.map((_, k) => html`<i key=${k} style=${{
          left: (k * w + PU.SAFE) * scale + 'px', top: PU.SAFE * scale + 'px', width: (w - 2 * PU.SAFE) * scale + 'px', height: (h - 2 * PU.SAFE) * scale + 'px' }}></i>`)}</div>`}
        ${lines && lines.x != null && lines.x !== false && html`<u class="snapx" style=${{ left: lines.x * scale + 'px' }}></u>`}
        ${lines && lines.y != null && lines.y !== false && html`<u class="snapy" style=${{ top: lines.y * scale + 'px' }}></u>`}
        ${e && html`<${Selection} e=${e} scale=${scale} />`}
      </div>
      <button class="turn next" disabled=${i === last} aria-label="Next pages" onPointerDown=${(v) => v.stopPropagation()} onClick=${() => PU.goSpread(i + 1)}><${PU.Icon} n="right" /></button>
      <div class="where">${nm}${S.cropping ? html`<span>Drag to move the picture in its frame. Press Esc when done.</span>` : null}</div>
    </div>`;
  };

  /* ---------- keyboard + paste ---------- */
  let clip = null;
  const typing = (t) => t && (t.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t.tagName) || (t.tagName === 'INPUT' && !/^(range|checkbox|radio|color)$/.test(t.type)));
  const remove = PU.removeSelected = () => {
    const id = S.sel; if (!id) return;
    PU.edit(() => { const l = PU.curSpread().elements; l.splice(l.findIndex((e) => e.id === id), 1); });
    PU.set({ sel: null, cropping: null, editing: null });
  };
  const add = (src, off) => {
    const e = JSON.parse(JSON.stringify(src)); e.id = PU.uid();
    const { w } = PU.pageSize(S.zine), W = w * PU.curSpread().pages.length;
    e.x += off; e.y += off; if (e.x > W - 4) e.x %= w;
    PU.edit(() => PU.curSpread().elements.push(e)); PU.set({ sel: e.id, cropping: null });
  };
  PU.duplicate = () => add(PU.selected(), 4);
  PU.order = (dir) => PU.edit(() => {
    const l = PU.curSpread().elements, i = l.findIndex((e) => e.id === S.sel), j = i + dir;
    if (j >= 0 && j < l.length) [l[i], l[j]] = [l[j], l[i]];
  });
  addEventListener('keydown', (ev) => {
    if (S.screen !== 'zine' || document.querySelector('dialog[open]')) return;
    const cmd = ev.metaKey || ev.ctrlKey, k = ev.key.toLowerCase();
    if (cmd && k === 's') { ev.preventDefault(); PU.save(); return; }
    if (S.mode !== 'edit' || typing(ev.target)) return;
    if (cmd && (k === 'z' || k === 'y')) { ev.preventDefault(); (k === 'y' || ev.shiftKey ? PU.redo : PU.undo)(); return; }
    const e = PU.selected(), range = ev.target.type === 'range';
    if (k === 'escape') { PU.set(S.cropping ? { cropping: null } : { sel: null }); return; }
    if (e) {
      if (k === 'delete' || k === 'backspace') { ev.preventDefault(); remove(); return; }
      if (cmd && k === 'd') { ev.preventDefault(); PU.duplicate(); return; }
      if (k === '[' || k === ']') { PU.order(k === ']' ? 1 : -1); return; }
      if (k === 'enter' && e.type === 'text' && ev.target.classList.contains('stage')) { ev.preventDefault(); PU.set({ editing: e.id }); return; }
    }
    const a = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
    if (a && !range && !cmd) {
      ev.preventDefault();
      if (e) PU.edit(() => { const q = PU.selected(), s = ev.shiftKey ? 5 : 0.5; q.x += a[0] * s; q.y += a[1] * s; }, 'nudge' + e.id);
      else PU.goSpread(S.spread + (a[0] || a[1]));
    }
  });
  const active = (ev) => S.screen === 'zine' && S.mode === 'edit' && !typing(ev.target);
  for (const t of ['copy', 'cut']) addEventListener(t, (ev) => {
    if (!active(ev) || !PU.selected()) return;
    clip = JSON.stringify(PU.selected()); ev.preventDefault(); ev.clipboardData.setData('text/plain', PU.selected().text || 'Zine image');
    if (t === 'cut') remove();
  });
  addEventListener('paste', async (ev) => {
    if (!active(ev)) return;
    const files = [...ev.clipboardData.files].filter((f) => f.type.startsWith('image/') || /\.hei[cf]$/i.test(f.name));
    if (files.length) { ev.preventDefault(); PU.placeImages(await PU.addFiles(files)); } else if (clip) {
      const e = JSON.parse(clip); if (e.asset && !S.zine.assets.some((a) => a.id === e.asset)) return;
      ev.preventDefault(); add(e, 3);
    }
  });
})(window.PU);
