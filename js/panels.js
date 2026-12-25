// Controls: icons, image tray, inspector, font picker, page strip.
(function (PU) {
  const { html, useEffect, useRef, useState } = htmPreact;
  const S = PU.S;

  const I = {
    left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 010 10h-3', redo: 'M16 5l4 4-4 4M20 9H10a5 5 0 000 10h3',
    text: 'M5 6V4h14v2M12 4v16M9 20h6', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', close: 'M6 6l12 12M18 6L6 18', down: 'M6 9l6 6 6-6',
    al: 'M4 6h16M4 12h10M4 18h13', ac: 'M4 6h16M7 12h10M5 18h14', ar: 'M4 6h16M10 12h10M7 18h13',
    pl: 'M4 5h16v14H4zM12 5v14M6 7h4v10H6z', pr: 'M4 5h16v14H4zM12 5v14M14 7h4v10h-4z', pb: 'M4 5h16v14H4zM6 7h12v10H6z',
  };
  PU.Icon = ({ n }) => html`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d=${I[n]} /></svg>`;
  const Icon = PU.Icon;

  /* ---------- small controls ---------- */
  const Slider = ({ label, value, min, max, step = 1, unit = '', on }) => html`<label class="row slide"><span>${label}</span>
    <input type="range" min=${min} max=${max} step=${step} value=${value} onInput=${(e) => on(+e.target.value)} />
    <output>${+(+value).toFixed(2)}${unit}</output></label>`;
  const Num = ({ label, value, min, max, step = 1, unit, on }) => {
    const [t, setT] = useState(null);
    const send = (v) => { if (v !== '' && !isNaN(v)) on(Math.max(min, Math.min(max, +v))); };
    return html`<label class="row"><span>${label}</span><span class="num"><input type="number" min=${min} max=${max} step=${step} value=${t ?? +(+value).toFixed(1)}
      onInput=${(e) => { setT(e.target.value); if (+e.target.value >= min) send(e.target.value); }} onBlur=${() => setT(null)} />${unit}</span></label>`;
  };
  PU.Seg = ({ label, value, options, on, hide }) => html`<div class="row"><span class=${hide ? 'vh' : ''}>${label}</span><div class="seg" role="group" aria-label=${label}>
    ${options.map(([v, t, tip]) => html`<button key=${v} class=${v === value ? 'on' : ''} aria-pressed=${v === value} title=${tip} aria-label=${tip} onClick=${() => on(v)}>${t}</button>`)}</div></div>`;
  const Seg = PU.Seg;
  const Pick = PU.Pick = ({ label, value, options, on }) => html`<label class="row"><span>${label}</span><select value=${value} onChange=${(e) => on(e.target.value)}>
    ${options.map(([v, t]) => html`<option key=${v} value=${v} selected=${String(v) === String(value)}>${t}</option>`)}</select></label>`;
  const Check = PU.Check = ({ label, value, on }) => html`<label class="check"><input type="checkbox" checked=${value} onChange=${(e) => on(e.target.checked)} />${label}</label>`;

  const BASE = ['#ffffff', '#1b1f20', '#f4e9d2', '#e8452c', '#ffc845', '#1f6f54', '#2a4fd0', '#f49ac1'];
  const Color = ({ label, value, on, none }) => {
    // Offer the colours already used in this zine first
    const used = [...new Set((JSON.stringify(S.zine.spreads).match(/"#[0-9a-f]{6}"/g) || []).map((c) => c.slice(1, -1)))];
    const list = [...new Set([...used, ...BASE])].slice(0, 9);
    return html`<div class="color"><span>${label}</span><div class="sw">
      ${none && html`<button class=${'none' + (value ? '' : ' on')} title="None" aria-label=${label + ': none'} aria-pressed=${!value} onClick=${() => on(null)}></button>`}
      ${list.map((c) => html`<button key=${c} class=${c === value ? 'on' : ''} style=${{ background: c }} title=${c} aria-label=${label + ' ' + c} aria-pressed=${c === value} onClick=${() => on(c)}></button>`)}
      <label class="any" title="Choose any colour"><input type="color" aria-label=${label + ': choose any colour'} value=${value || '#ffffff'} onInput=${(e) => on(e.target.value)} /></label>
    </div></div>`;
  };

  const STYLES = [['none', 'None'], ['solid', 'Solid line'], ['dashed', 'Dashed'], ['dotted', 'Dotted'], ['double', 'Double line'], ['sketch', 'Hand-drawn']];
  const Border = ({ value: b, on, inset }) => {
    const set = (p) => on({ ...(b || { style: 'solid', width: 1, color: '#1b1f20', inset: inset ? 4 : 0 }), ...p });
    return html`<${Pick} label="Border" value=${b ? b.style : 'none'} options=${STYLES} on=${(v) => (v === 'none' ? on(null) : set({ style: v }))} />
      ${b && html`<${Slider} label="Thickness" value=${b.width} min=${0.2} max=${8} step=${0.1} unit=" mm" on=${(v) => set({ width: v })} />
        ${inset && html`<${Slider} label="From edge" value=${b.inset} min=${0} max=${20} step=${0.5} unit=" mm" on=${(v) => set({ inset: v })} />`}
        <${Color} label="Border colour" value=${b.color} on=${(v) => set({ color: v })} />`}`;
  };

  /* ---------- fonts ---------- */
  const CATS = ['Sans serif', 'Serif', 'Display', 'Handwriting', 'Monospace'];
  function FontRow({ f, on, picked }) {
    const ref = useRef(), [ready, setReady] = useState(false);
    useEffect(() => { // fetch only the letters in the name, and only once the row is visible
      const o = new IntersectionObserver(([x]) => {
        if (!x.isIntersecting) return; o.disconnect();
        const wt = f[2].split(',').includes('400') ? '' : ':wght@' + parseInt(f[2], 10);
        const id = 'pv-' + f[0].replace(/ /g, '-');
        const show = () => document.fonts.load(`20px "${f[0]}"`, f[0]).then(() => setReady(true), () => {});
        if (document.getElementById(id)) return show();
        const l = document.createElement('link'); l.id = id; l.rel = 'stylesheet';
        l.href = `https://fonts.googleapis.com/css2?family=${f[0].replace(/ /g, '+')}${wt}&text=${encodeURIComponent([...new Set(f[0])].join(''))}&display=swap`;
        l.onload = show; document.head.append(l);
      }, { rootMargin: '120px' });
      o.observe(ref.current); return () => o.disconnect();
    }, []);
    return html`<button ref=${ref} class=${'font' + (picked ? ' on' : '')} aria-pressed=${picked} onClick=${() => on(f[0])}>
      <span style=${{ fontFamily: `"${f[0]}", sans-serif`, opacity: ready ? 1 : 0.35 }}>${f[0]}</span><small>${CATS[f[1]]}</small></button>`;
  }
  function FontPicker({ value, on, close }) {
    const [q, setQ] = useState(''), [cat, setCat] = useState(-1), [n, setN] = useState(40), ref = useRef();
    useEffect(() => { ref.current.showModal(); }, []);
    const list = window.GOOGLE_FONTS.filter((f) => (cat < 0 || f[1] === cat) && f[0].toLowerCase().includes(q.trim().toLowerCase()));
    return html`<dialog ref=${ref} class="fonts" aria-label="Choose a font" onClose=${close} onClick=${(e) => e.target === ref.current && ref.current.close()}>
      <div class="fonts-in"><header><input type="search" autofocus placeholder=${`Search ${window.GOOGLE_FONTS.length} Google Fonts`} aria-label="Search fonts" value=${q} onInput=${(e) => { setQ(e.target.value); setN(40); }} />
        <button class="icon" aria-label="Close" onClick=${() => ref.current.close()}><${Icon} n="close" /></button></header>
      <div class="cats">${['All', ...CATS].map((c, i) => html`<button key=${c} class=${cat === i - 1 ? 'on' : ''} aria-pressed=${cat === i - 1} onClick=${() => { setCat(i - 1); setN(40); }}>${c}</button>`)}</div>
      <div class="list" onScroll=${(e) => { const t = e.target; if (t.scrollTop + t.clientHeight > t.scrollHeight - 400 && n < list.length) setN(n + 40); }}>
        ${list.slice(0, n).map((f) => html`<${FontRow} key=${f[0]} f=${f} picked=${f[0] === value} on=${(v) => { on(v); ref.current.close(); }} />`)}
        ${!list.length && html`<p class="hint">No font matches “${q}”.</p>`}</div></div></dialog>`;
  }

  /* ---------- inspector ---------- */
  const WNAMES = { 100: 'Thin', 200: 'Extra light', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' };
  const Actions = () => html`<div class="acts">
    <button onClick=${() => PU.order(1)}>Bring forward</button><button onClick=${() => PU.order(-1)}>Send back</button>
    <button onClick=${PU.duplicate}>Duplicate</button><button class="danger" onClick=${PU.removeSelected}>Delete</button></div>`;

  function TextPanel({ e }) {
    const [open, setOpen] = useState(false);
    const set = (p) => PU.edit(() => Object.assign(PU.selected(), p), Object.keys(p)[0] + e.id), info = PU.fontInfo(e.font);
    const pick = (font) => {
      const f = PU.fontInfo(font), weight = f.weights.reduce((a, b) => (Math.abs(b - e.weight) < Math.abs(a - e.weight) ? b : a));
      PU.edit(() => Object.assign(PU.selected(), { font, weight, italic: e.italic && f.italic }));
    };
    return html`<section><h2>Text</h2>
      <button class="fontbtn" onClick=${() => setOpen(true)} aria-label=${'Font: ' + e.font}><span style=${{ fontFamily: `"${e.font}"` }}>${e.font}</span><${Icon} n="down" /></button>
      ${open && html`<${FontPicker} value=${e.font} on=${pick} close=${() => setOpen(false)} />`}
      <${Pick} label="Weight" value=${e.weight} options=${info.weights.map((w) => [w, WNAMES[w] || w])} on=${(v) => set({ weight: +v })} />
      ${info.italic && html`<${Check} label="Italic" value=${e.italic} on=${(v) => set({ italic: v })} />`}
      <${Num} label="Size" value=${e.size} min=${3} max=${400} unit="pt" on=${(v) => set({ size: v })} />
      <${Seg} label="Align" value=${e.align} on=${(v) => set({ align: v })} options=${[['left', html`<${Icon} n="al" />`, 'Left'], ['center', html`<${Icon} n="ac" />`, 'Centre'], ['right', html`<${Icon} n="ar" />`, 'Right']]} />
      <${Slider} label="Line height" value=${e.lh} min=${0.7} max=${2.5} step=${0.05} on=${(v) => set({ lh: v })} />
      <${Slider} label="Spacing" value=${Math.round(e.ls * 100)} min=${-10} max=${60} unit="%" on=${(v) => set({ ls: v / 100 })} />
      <${Color} label="Text colour" value=${e.color} on=${(v) => set({ color: v })} />
      <${Color} label="Background" none value=${e.bg} on=${(v) => set({ bg: v, pad: v && !e.pad ? 2 : e.pad })} />
      ${(e.bg || e.border) && html`<${Slider} label="Padding" value=${e.pad} min=${0} max=${15} step=${0.5} unit=" mm" on=${(v) => set({ pad: v })} />`}
    </section><section><${Border} value=${e.border} on=${(v) => set({ border: v, pad: v && !e.pad ? 2 : e.pad })} />
      <${Num} label="Rotate" value=${e.rot} min=${-180} max=${180} unit="°" on=${(v) => set({ rot: v })} />
      <${Slider} label="Opacity" value=${Math.round(e.opacity * 100)} min=${5} max=${100} unit="%" on=${(v) => set({ opacity: v / 100 })} />
    </section><section><${Actions} /></section>`;
  }

  function ImagePanel({ e }) {
    const set = (p) => PU.edit(() => Object.assign(PU.selected(), p), Object.keys(p)[0] + e.id);
    const a = S.zine.assets.find((q) => q.id === e.asset), two = PU.curSpread().pages.length === 2, wide = PU.isWide(e);
    const dpi = a ? (a.w / PU.imageBox(e, a.w, a.h).w) * 25.4 : 999;
    return html`<section><h2>Image</h2>
      ${two && html`<label class="switch"><${Icon} n="pb" /><span><b>Fill both pages</b><small>${wide ? 'Drag the picture to choose what shows.' : 'One big image across the left and right page.'}</small></span>
        <input type="checkbox" role="switch" checked=${wide} onChange=${(v) => PU.setWide(v.target.checked)} /></label>`}
      <div class="fills">${two
        ? html`<button onClick=${() => PU.fill(0)}><${Icon} n="pl" />Left page</button><button onClick=${() => PU.fill(1)}><${Icon} n="pr" />Right page</button>`
        : html`<button class="wide" onClick=${() => PU.fill(0)}><${Icon} n="pb" />Fill the page</button>`}</div>
      ${dpi < 130 && html`<p class="note">This will print at about ${Math.round(dpi)} dpi and may look soft. Use a larger image or make it smaller.</p>`}
      <${Seg} label="Frame" value=${e.fit} on=${(v) => PU.edit(() => Object.assign(PU.selected(), { fit: v, zoom: 1, ox: 0, oy: 0 }))} options=${[['cover', 'Crop to fill'], ['contain', 'Show all']]} />
      <${Slider} label="Zoom" value=${Math.round(e.zoom * 100)} min=${100} max=${500} unit="%" on=${(v) => set({ zoom: v / 100 })} />
      <button class=${'plain' + (S.cropping ? ' on' : '')} aria-pressed=${!!S.cropping} onClick=${() => PU.set({ cropping: S.cropping ? null : e.id })}>${S.cropping ? 'Done moving' : 'Move picture in frame'}</button>
      <${Pick} label="Effect" value=${e.filter} options=${[['none', 'None'], ['mono', 'Black & white'], ['photocopy', 'Photocopy']]} on=${(v) => set({ filter: v })} />
    </section><section><${Border} value=${e.border} on=${(v) => set({ border: v })} />
      <${Slider} label="Round corners" value=${e.radius} min=${0} max=${40} step=${0.5} unit=" mm" on=${(v) => set({ radius: v })} />
      <${Num} label="Rotate" value=${e.rot} min=${-180} max=${180} unit="°" on=${(v) => set({ rot: v })} />
      <${Slider} label="Opacity" value=${Math.round(e.opacity * 100)} min=${5} max=${100} unit="%" on=${(v) => set({ opacity: v / 100 })} />
    </section><section><${Actions} /></section>`;
  }

  function PagePanel() {
    const z = S.zine, sp = PU.curSpread(), two = sp.pages.length === 2, [both, setBoth] = useState(false);
    const target = two && (both || sp.join) ? [0, 1] : [two ? S.side : 0], p = sp.pages[target[0]];
    const set = (patch, key) => PU.edit(() => target.forEach((k) => Object.assign(PU.curSpread().pages[k], JSON.parse(JSON.stringify(patch)))), key + S.spread);
    const all = () => { PU.edit((q) => q.spreads.forEach((s) => { s.join = s.pages.length === 2 && sp.join; s.pages.forEach((g) => Object.assign(g, JSON.parse(JSON.stringify(p)))); })); PU.toast('Background and border applied to every page.', ['Undo', PU.undo]); };
    const swap = (d) => { PU.edit((q) => { const i = S.spread; [q.spreads[i], q.spreads[i + d]] = [q.spreads[i + d], q.spreads[i]]; }); PU.goSpread(S.spread + d); };
    const n = PU.pageCount(z), i = S.spread;
    const pages = (k) => {
      const lost = k < n && z.spreads.slice(k / 2, -1).some((s) => s.elements.length), old = i;
      PU.edit((q) => PU.setPageCount(q, k));
      PU.goSpread(Math.min(old, S.zine.spreads.length - 1));
      if (lost) PU.toast('Removed the last inside pages and what was on them.', ['Undo', PU.undo]);
    };
    return html`<section><h2>${PU.spreadName(z, i)}</h2>
      ${two && html`<${Seg} label="Apply to" value=${target.length === 2 ? 'b' : S.side} on=${(v) => { setBoth(v === 'b'); if (v !== 'b') { if (sp.join) PU.edit(() => { PU.curSpread().join = false; }); PU.set({ side: v }); } }}
        options=${[[0, 'Left'], [1, 'Right'], ['b', 'Both']]} />`}
      <${Color} label="Page colour" value=${p.bg} on=${(v) => set({ bg: v }, 'bg')} />
      <${Border} inset value=${p.border} on=${(v) => set({ border: v }, 'bd')} />
      ${two && target.length === 2 && p.border && html`<${Check} label="One border around both pages" value=${sp.join} on=${(v) => PU.edit(() => { const s = PU.curSpread(); s.join = v; s.pages[1].border = JSON.parse(JSON.stringify(s.pages[0].border)); })} />`}
      <button class="plain" onClick=${all}>Apply to every page</button>
    </section>
    ${!PU.isCover(z, i) && html`<section><h2>Order</h2><div class="acts"><button disabled=${i < 2} onClick=${() => swap(-1)}>Move earlier</button><button disabled=${i > z.spreads.length - 3} onClick=${() => swap(1)}>Move later</button></div></section>`}
    <section><h2>Zine</h2>
      <${Pick} label="Format" value=${z.format} options=${Object.entries(PU.FORMATS).map(([k, f]) => [k, f.name])} on=${(v) => {
        const { name, pages: max } = PU.FORMATS[v], old = z.paper;
        if (max && n > max) { PU.toast(`${name} has exactly ${max} pages, and this zine has ${n}. ${z.format === 'booklet' ? '' : 'Switch to Stapled booklet, then '}${z.format === 'booklet' ? 'Remove' : 'remove'} pages until there are ${max}.`); PU.emit(); return; }
        PU.edit((q) => { PU.resize(q, { format: v, paper: PU.paperFor(v, q.paper) }); if (max && n < max) PU.setPageCount(q, max); });
        const notes = [PU.paperFor(v, old) !== old && `Paper changed to A4, because ${PU.PAPERS[old].name} is only for stapled booklets.`, max && n < max && `Added ${max - n} blank pages before the back page.`].filter(Boolean);
        if (notes.length) PU.toast(notes.join(' ')); }} />
      <${Pick} label="Paper" value=${z.paper} options=${PU.papersFor(z.format)} on=${(v) => PU.edit((q) => PU.resize(q, { paper: v }))} />
      ${z.format === 'booklet' ? html`<div class="row"><span>Pages</span><div class="step"><button aria-label="Remove 4 pages" disabled=${n <= 8} onClick=${() => pages(n - 4)}><${Icon} n="minus" /></button><b>${n}</b><button aria-label="Add 4 pages" disabled=${n >= 48} onClick=${() => pages(n + 4)}><${Icon} n="plus" /></button></div></div>
        <p class="hint">Pages come in fours, because each folded sheet makes four.</p>` : html`<p class="hint">${n} pages from one sheet: front, ${n - 2} inside, back.</p>`}
      <${Check} label="Show printer-safe guides" value=${S.guides} on=${(v) => PU.set({ guides: v })} />
    </section>`;
  }

  PU.Inspector = () => {
    const e = PU.selected();
    return html`<aside class="inspect" aria-label="Settings">${e ? (e.type === 'text' ? html`<${TextPanel} key=${e.id} e=${e} />` : html`<${ImagePanel} key=${e.id} e=${e} />`) : html`<${PagePanel} key="p" />`}</aside>`;
  };

  /* ---------- image tray ---------- */
  function Pic({ a }) {
    const ref = useRef(), src = PU.preview(a.id);
    useEffect(() => { if (!src) return; const c = ref.current, k = 260 / Math.max(src.width, src.height); c.width = src.width * k; c.height = src.height * k; c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); }, [src]);
    const used = S.zine.spreads.reduce((n, s) => n + s.elements.filter((e) => e.asset === a.id).length, 0);
    const drop = () => {
      PU.edit((z) => { z.assets = z.assets.filter((q) => q.id !== a.id); z.spreads.forEach((s) => { s.elements = s.elements.filter((e) => e.asset !== a.id); }); });
      PU.set({ sel: null }); PU.toast(used ? 'Image removed, including from its pages.' : 'Image removed.', ['Undo', PU.undo]);
    };
    return html`<li><button class="pic" draggable="true" title=${a.name} aria-label=${'Add ' + a.name + ' to the page'} onDragStart=${(e) => { e.dataTransfer.setData('text/pasteup', a.id); e.dataTransfer.effectAllowed = 'copy'; }}
      onClick=${() => PU.placeImages([a])}><canvas ref=${ref}></canvas></button>${used > 0 && html`<span class="used" title=${`Used ${used} time${used > 1 ? 's' : ''}`}>${used}</span>`}
      <button class="rm" aria-label=${'Remove ' + a.name} onClick=${drop}><${Icon} n="close" /></button></li>`;
  }
  PU.Tray = () => {
    const file = useRef(), z = S.zine;
    return html`<aside class="tray" aria-label="Add to page"
        onDragOver=${(e) => e.preventDefault()} onDrop=${(e) => { e.preventDefault(); if (e.dataTransfer.files.length) PU.addFiles(e.dataTransfer.files); }}>
      <button class="primary" onClick=${() => file.current.click()}>Upload images</button>
      <button class="plain" onClick=${PU.addText}><${Icon} n="text" />Add text</button>
      <input ref=${file} type="file" accept="image/*,.heic,.heif" multiple hidden onChange=${async (e) => { const f = [...e.target.files]; e.target.value = ''; await PU.addFiles(f); }} />
      ${z.assets.length ? html`<p class="hint">Click an image to place it, or drag it onto a page.</p><ul class="pics">${z.assets.map((a) => html`<${Pic} key=${a.id} a=${a} />`)}</ul>`
        : html`<p class="hint">Your images will appear here. You can also drag files straight onto a page, or paste them.</p>`}
    </aside>`;
  };

  /* ---------- page strip ---------- */
  PU.Strip = () => {
    const z = S.zine, { h } = PU.pageSize(z), ref = useRef();
    useEffect(() => { const o = ref.current.querySelector('.on'); if (o) o.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [S.spread]);
    return html`<nav class="strip" ref=${ref} aria-label="Pages">${z.spreads.map((s, i) => html`<button key=${s.id} class=${i === S.spread ? 'on' : ''} aria-current=${i === S.spread ? 'page' : null} onClick=${() => PU.goSpread(i)}>
      <span class="mini"><${PU.Paint} i=${i} scale=${64 / h} />${s.pages.length === 2 && html`<i></i>`}</span><small>${i === 0 ? 'Front' : i === z.spreads.length - 1 ? 'Back' : PU.pagesOfSpread(z, i).join('–')}</small></button>`)}</nav>`;
  };
})(window.PU);
