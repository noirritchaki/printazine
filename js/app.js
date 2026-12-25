// Screens: library, editor shell, print page.
(function (PU) {
  const { html, render, useEffect, useLayoutEffect, useRef, useState } = htmPreact;
  const S = PU.S, Icon = PU.Icon;

  /* ---------- library ---------- */
  function CoverThumb({ z }) {
    const ref = useRef(), { w, h } = PU.pageSize(z);
    useEffect(() => {
      const c = ref.current, k = 400 / h; c.width = w * k; c.height = 400; const x = c.getContext('2d'); x.scale(k, k); PU.drawSpread(x, z, 0);
    }, [S.res, z]);
    return html`<canvas ref=${ref} style=${{ aspectRatio: `${w} / ${h}` }}></canvas>`;
  }
  const SheetIcon = ({ format }) => format === 'snake' ? html`<svg class="fmt" preserveAspectRatio="xMinYMin" viewBox="0 0 88 62" aria-hidden="true"><rect x="1" y="1" width="44" height="60" class="p" />
    <path class="f" d="M12 1v60M23 1v60M34 1v60M1 16h44M1 31h44M1 46h44" /><path class="c" d="M12 16h22M12 46h22M1 31h11M34 31h11M23 16v30M34 1v15" /></svg>` : html`<svg class="fmt" preserveAspectRatio="xMinYMin" viewBox="0 0 88 62" aria-hidden="true"><rect x="1" y="1" width="86" height="60" class="p" />
    ${format === 'mini' ? html`<path class="f" d="M22.5 1v60M44 1v60M65.5 1v60M1 31h86" /><path class="c" d="M22.5 31h43" />` : html`<path class="f" d="M44 1v60" /><path class="c" d="M44 13v8M44 41v8" />`}</svg>`;

  function NewZine({ close, first }) {
    const [name, setName] = useState(''), [format, setFormat] = useState('mini'), [paper, setPaper] = useState('a4'), [pages, setPages] = useState('8');
    const { w, h } = PU.pageSize({ format, paper }), cm = (v) => (v / 10).toFixed(1);
    return html`<form class=${first ? 'new first' : 'new'} onSubmit=${(e) => { e.preventDefault(); PU.createZine({ name: name.trim(), format, paper, pages: +pages }); }}>
      <h2>New zine</h2>
      <label class="field">Name<input type="text" value=${name} maxlength="80" placeholder="Untitled zine" onInput=${(e) => setName(e.target.value)} /></label>
      <fieldset><legend>Format</legend><div class="formats">
        ${[['mini', 'One-sheet mini', '8 small pages from one sheet. Fold it, make one cut, no staples.'], ['snake', 'One-sheet 16', '16 tiny pages from one sheet. A few more cuts, no staples. Best on A3.'], ['booklet', 'Stapled booklet', 'Bigger pages, and as many as you need. Print two-sided, fold and staple.']].map(([v, t, d]) => html`
          <label key=${v} class=${format === v ? 'on' : ''}><input type="radio" name="format" checked=${format === v} onChange=${() => { setFormat(v); setPaper(PU.paperFor(v, paper)); }} /><${SheetIcon} format=${v} /><b>${t}</b><span>${d}</span></label>`)}
      </div></fieldset>
      <div class="pair"><${PU.Pick} label="Paper" value=${paper} options=${PU.papersFor(format)} on=${setPaper} />
        ${format === 'booklet' && html`<${PU.Pick} label="Pages" value=${pages} options=${[8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48].map((n) => [n, n])} on=${setPages} />`}</div>
      <p class="hint">Each finished page will be ${cm(w)} × ${cm(h)} cm.</p>
      <div class="go"><button class="primary" type="submit">Create zine</button>${!first && html`<button type="button" class="plain" onClick=${close}>Cancel</button>`}</div>
    </form>`;
  }

  function Library() {
    const [making, setMaking] = useState(false), [ask, setAsk] = useState(null), file = useRef();
    useEffect(() => { PU.loadLibrary(); }, []);
    const list = S.library; if (!list) return null;
    const first = !list.length;
    return html`<main class="library"><header><h1>Print a Zine</h1><p>Make a zine, flip through it, then print and fold it.</p>
        <input ref=${file} type="file" accept=".zine,application/json" hidden onChange=${(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) PU.importZine(f); }} />
        <div class="go">${!first && !making && html`<button class="primary" onClick=${() => setMaking(true)}>New zine</button>`}<button class="plain" onClick=${() => file.current.click()}>Open a saved copy</button></div></header>
      ${(first || making) && html`<${NewZine} first=${first} close=${() => setMaking(false)} />`}
      ${!first && html`<ul class="shelf">${list.map((z) => html`<li key=${z.id}><button class="cover" onClick=${() => PU.openZine(z.id)} aria-label=${'Open ' + z.name}><${CoverThumb} z=${z} /></button>
        <b>${z.name}</b><small>${PU.pageCount(z)} pages, ${PU.PAPERS[z.paper].name}. Edited ${new Date(z.updated).toLocaleDateString()}</small>
        ${ask === z.id ? html`<div class="sure"><span>Delete for good?</span><button class="danger" onClick=${() => { setAsk(null); PU.deleteZine(z.id); }}>Delete</button><button onClick=${() => setAsk(null)}>Keep</button></div>`
          : html`<button class="link" onClick=${() => setAsk(z.id)} aria-label=${'Delete ' + z.name}>Delete</button>`}</li>`)}</ul>`}
    </main>`;
  }

  /* ---------- print ---------- */
  function SheetPreview({ sheet }) {
    const ref = useRef(), z = S.zine;
    useLayoutEffect(() => {
      const c = ref.current, k = 900 / sheet.w; c.width = 900; c.height = sheet.h * k; const x = c.getContext('2d'); x.scale(k, k); PU.drawSheet(x, z, sheet);
    }, [S.res, z.updated]);
    return html`<figure class=${sheet.h > sheet.w ? 'tall' : ''}><canvas ref=${ref} role="img" aria-label=${`${sheet.label}: pages ${sheet.cells.map((c) => c.page).join(', ')}`}></canvas><figcaption>${sheet.label}</figcaption></figure>`;
  }
  function PrintView() {
    const z = S.zine, one = z.format !== 'booklet', list = PU.sheets(z), set = (p) => PU.edit((q) => Object.assign(q.print, p)), [step, setStep] = useState(null);
    const make = async () => {
      setStep('Preparing…');
      try { PU.download(await PU.makePDF(z, (a, b) => setStep(`Making page ${a} of ${b}…`)), PU.fileName(z) + '.pdf'); PU.toast('PDF saved to your downloads. Open it and print at 100% scale.'); }
      catch (e) { console.error(e); PU.toast('Couldn’t make the PDF. Close other tabs to free memory, then try again.'); }
      setStep(null);
    };
    return html`<main class="print"><section class="setup"><div class="opts"><h1>Print</h1>
        <p>${one ? `One sheet of ${PU.PAPERS[z.paper].name}, printed on one side.` : `${list.length / 2} sheets of ${PU.PAPERS[z.paper].name}, printed on both sides.`} Pages are already in the right order for folding.</p>
        <${PU.Pick} label="Page edges" value=${z.print.edge} options=${[['bleed', 'Print to the edge'], ['white', 'Even white edge (5 mm)']]} on=${(v) => set({ edge: v })} />
        <p class="hint">${z.print.edge === 'bleed' ? 'Most home printers leave a thin unprinted strip around the sheet, so only the outer edges may turn out white. For matching edges on every page, choose the even white edge.' : 'Covers the outer 5 mm of every page, so nothing is lost to the printer’s margins.'}</p>
        ${z.format === 'booklet' && html`<${PU.Pick} label="Two-sided" value=${z.print.flip} options=${[['short', 'Flip on short edge'], ['long', 'Flip on long edge']]} on=${(v) => set({ flip: v })} /><p class="hint">Must match the setting in your print window.</p>`}
        <${PU.Check} label=${one ? (z.format === 'mini' ? 'Print a faint cut line' : 'Print faint cut lines') : 'Print small fold marks'} value=${z.print.marks} on=${(v) => set({ marks: v })} />
        <button class="primary big" disabled=${!!step} onClick=${make}>${step || 'Download print PDF'}</button></div>
      <div class="sheets">${list.map((s, i) => html`<${SheetPreview} key=${i} sheet=${s} />`)}</div></section>
      <section class="make"><h1>Fold and ${one ? 'cut' : 'staple'}</h1><p>${one ? `You need scissors or a craft knife, and a ruler.${z.format === 'snake' ? ' A glue stick is optional.' : ''}` : 'You need a stapler (long-arm is easiest) and a ruler.'} This is your own zine: drag it to look from any side.</p><${PU.FoldGuide} /></section></main>`;
  }

  /* ---------- shell ---------- */
  function Zine() {
    const z = S.zine, modes = [['edit', 'Edit'], ['3d', '3D view'], ['print', 'Print and fold']];
    return html`<div class="shell"><header class="top">
        <button class="plain" onClick=${PU.closeZine}><${Icon} n="left" />All zines</button>
        <input class="name" type="text" aria-label="Zine name" maxlength="80" value=${z.name} onInput=${(e) => PU.edit((q) => { q.name = e.target.value; }, 'name')} />
        <span class="saved" role="status">${S.busy || (S.saved ? 'Saved' : 'Saving…')}</span>
        <nav class="modes" aria-label="View">${modes.map(([k, t]) => html`<button key=${k} class=${S.mode === k ? 'on' : ''} aria-current=${S.mode === k ? 'page' : null} onClick=${() => PU.set({ mode: k, sel: null, editing: null, cropping: null })}>${t}</button>`)}</nav>
        <div class="right">${S.mode === 'edit' && html`<button class="icon" aria-label="Undo" title="Undo" disabled=${!PU.canUndo()} onClick=${PU.undo}><${Icon} n="undo" /></button><button class="icon" aria-label="Redo" title="Redo" disabled=${!PU.canRedo()} onClick=${PU.redo}><${Icon} n="redo" /></button>`}
          <button class="plain" onClick=${PU.exportZine} title="Download this zine and its images as one file">Save a copy</button></div></header>
      ${S.mode === 'edit' ? html`<div class="edit"><${PU.Tray} /><div class="desk"><${PU.Stage} /><${PU.Strip} /></div><${PU.Inspector} /></div>` : S.mode === '3d' ? html`<${PU.View3D} />` : html`<${PrintView} />`}</div>`;
  }
  function App() {
    const [, tick] = useState(0);
    useLayoutEffect(() => PU.subscribe(() => tick((n) => n + 1)), []);
    const t = S.toast;
    return html`${S.screen === 'library' ? html`<${Library} />` : html`<${Zine} key=${S.zine.id} />`}
      <div class="toasts" role="status">${t && html`<div class="toast">${t.text}${t.action && html`<button onClick=${() => { t.action[1](); PU.set({ toast: null }); }}>${t.action[0]}</button>`}</div>`}</div>`;
  }
  // A file dropped outside a drop area would otherwise replace the app
  for (const k of ['dragover', 'drop']) addEventListener(k, (e) => e.preventDefault());
  render(html`<${App} />`, document.getElementById('app'));
})(window.PU);
