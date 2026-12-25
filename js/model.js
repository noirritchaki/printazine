// The zine document: sizes, pages, spreads. All lengths are in millimetres.
window.PU = window.PU || {};
(function (PU) {
  const PAPERS = {
    a4: { name: 'A4', w: 210, h: 297, half: 'A5' },
    a3: { name: 'A3', w: 297, h: 420, half: 'A4' },
    a5: { name: 'A5', w: 148, h: 210, half: 'A6', booklet: true }, // too small to fold into 8 or 16 pages
    a6: { name: 'A6', w: 105, h: 148, half: 'A7', booklet: true },
    letter: { name: 'US Letter', w: 215.9, h: 279.4, half: 'half Letter' },
  };
  // Paper choices for a format. A booklet sheet folds in half, so its choices name the finished page too
  const papersFor = (format) => Object.entries(PAPERS).filter(([, p]) => format === 'booklet' || !p.booklet)
    .map(([k, p]) => [k, format === 'booklet' ? `${p.name} (${p.half} pages)` : p.name]);
  const paperFor = (format, paper) => (format !== 'booklet' && PAPERS[paper].booklet ? 'a4' : paper);
  // One-sheet formats have a fixed number of pages
  const FORMATS = {
    mini: { name: 'One-sheet mini', pages: 8 },
    snake: { name: 'One-sheet 16', pages: 16 },
    booklet: { name: 'Stapled booklet' },
  };
  // The 16-page sheet, top row first. Rows 1 and 3 are printed upside down. Pages 1 to 16 run
  // through neighbouring panels, and facing pages always share the edge that becomes the spine.
  const SNAKE = [[3, 2, 1, 16], [4, 5, 14, 15], [7, 6, 13, 12], [8, 9, 10, 11]];
  // Cuts in panel units from the top left. The last one separates the front page from the back page.
  const SNAKE_CUTS = [[1, 1, 3, 1], [1, 3, 3, 3], [0, 2, 1, 2], [3, 2, 4, 2], [2, 1, 2, 3], [3, 0, 3, 1]];
  const SAFE = 5; // home printers usually can't reach the outer few mm

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  // One page of the finished zine
  function pageSize(z) {
    const p = PAPERS[z.paper];
    if (z.format === 'snake') return { w: p.w / 4, h: p.h / 4 };
    return z.format === 'mini' ? { w: p.h / 4, h: p.w / 2 } : { w: p.h / 2, h: p.w };
  }

  // Elements live on a spread, so a picture can cross the fold.
  // Spread 0 is the front page, the last spread is the back page.
  const newSpread = (n) => ({
    id: uid(), join: false, elements: [],
    pages: Array.from({ length: n }, () => ({ bg: '#ffffff', border: null })),
  });

  const pageCount = (z) => z.spreads.length * 2 - 2;
  const isCover = (z, i) => i === 0 || i === z.spreads.length - 1;

  function pagesOfSpread(z, i) {
    if (i === 0) return [1];
    if (i === z.spreads.length - 1) return [pageCount(z)];
    return [i * 2, i * 2 + 1];
  }
  function locatePage(z, n) {
    if (n === 1) return { spread: 0, side: 0 };
    if (n === pageCount(z)) return { spread: z.spreads.length - 1, side: 0 };
    return { spread: n >> 1, side: n % 2 };
  }
  function spreadName(z, i) {
    if (i === 0) return 'Front page';
    if (i === z.spreads.length - 1) return 'Back page';
    const [a, b] = pagesOfSpread(z, i);
    return `Pages ${a}–${b}`;
  }

  function newText(props) {
    return Object.assign({
      id: uid(), type: 'text', x: 10, y: 10, w: 50, rot: 0, opacity: 1,
      text: '', font: 'Archivo', weight: 400, italic: false, size: 12, align: 'left',
      color: '#1b1f20', lh: 1.25, ls: 0, bg: null, pad: 0, border: null,
    }, props);
  }
  function newImage(props) {
    return Object.assign({
      id: uid(), type: 'image', x: 0, y: 0, w: 50, h: 50, rot: 0, opacity: 1,
      asset: null, fit: 'cover', zoom: 1, ox: 0, oy: 0, filter: 'none', radius: 0, border: null,
    }, props);
  }

  function newZine({ name, format, paper, pages }) {
    const z = {
      id: uid(), v: 1, name: name || 'Untitled zine', format, paper,
      created: Date.now(), updated: Date.now(), assets: [], spreads: [],
      print: { edge: 'bleed', marks: true, flip: 'short' },
    };
    const n = FORMATS[format].pages || pages;
    for (let i = 0; i <= n / 2; i++) z.spreads.push(newSpread(i === 0 || i === n / 2 ? 1 : 2));
    const { w, h } = pageSize(z);
    z.spreads[0].elements.push(newText({
      text: z.name, x: w * 0.09, y: h * 0.09, w: w * 0.82,
      weight: 800, size: Math.round(w * 0.24), lh: 1.02,
    }));
    return z;
  }

  // Refit everything when the paper or format changes the page shape
  function resize(z, patch) {
    const a = pageSize(z);
    Object.assign(z, patch);
    const b = pageSize(z), sx = b.w / a.w, sy = b.h / a.h, s = Math.min(sx, sy);
    for (const sp of z.spreads) {
      for (const e of sp.elements) {
        e.x *= sx; e.y *= sy; e.w *= sx;
        if (e.type === 'text') { e.size = +(e.size * s).toFixed(1); e.pad *= s; } else { e.h *= sy; e.radius *= s; }
        if (e.border) e.border.width *= s;
        if (e.back) { e.back.x *= sx; e.back.y *= sy; e.back.w *= sx; e.back.h *= sy; e.back.radius *= s; }
      }
      for (const p of sp.pages) if (p.border) { p.border.width *= s; p.border.inset *= s; }
    }
  }

  function setPageCount(z, n) {
    const want = n / 2 + 1;
    while (z.spreads.length < want) z.spreads.splice(z.spreads.length - 1, 0, newSpread(2));
    if (z.spreads.length > want) z.spreads.splice(want - 1, z.spreads.length - want);
  }

  // How pages land on printed sheets. x/y are the top-left of the cell.
  function sheets(z) {
    const p = PAPERS[z.paper], W = p.h, H = p.w, s = pageSize(z), n = pageCount(z);
    if (z.format === 'mini') {
      const top = [7, 6, 5, 4], bottom = [8, 1, 2, 3];
      return [{
        w: W, h: H, side: 'front', label: 'Print side',
        cuts: [[s.w, s.h, s.w * 3, s.h]],
        cells: [
          ...top.map((page, i) => ({ page, x: i * s.w, y: 0, rot: true })),
          ...bottom.map((page, i) => ({ page, x: i * s.w, y: s.h, rot: false })),
        ],
      }];
    }
    if (z.format === 'snake') {
      return [{
        w: p.w, h: p.h, side: 'front', label: 'Print side',
        cuts: SNAKE_CUTS.map(([a, b, c, d]) => [a * s.w, b * s.h, c * s.w, d * s.h]),
        cells: SNAKE.flatMap((row, r) => row.map((page, c) => ({ page, x: c * s.w, y: r * s.h, rot: r % 2 === 0 }))),
      }];
    }
    const out = [];
    for (let i = 0; i < n / 4; i++) {
      out.push({
        w: W, h: H, side: 'front', label: `Sheet ${i + 1}, front`,
        cells: [{ page: n - 2 * i, x: 0, y: 0 }, { page: 1 + 2 * i, x: s.w, y: 0 }],
      });
      const l = 2 + 2 * i, r = n - 1 - 2 * i;
      out.push({
        w: W, h: H, side: 'back', label: `Sheet ${i + 1}, back`,
        cells: z.print.flip === 'long'
          ? [{ page: r, x: 0, y: 0, rot: true }, { page: l, x: s.w, y: 0, rot: true }]
          : [{ page: l, x: 0, y: 0 }, { page: r, x: s.w, y: 0 }],
      });
    }
    return out;
  }

  Object.assign(PU, {
    PAPERS, papersFor, paperFor, FORMATS, SNAKE, SNAKE_CUTS, SAFE, PT: 25.4 / 72, uid, pageSize, pageCount, isCover, pagesOfSpread, locatePage,
    spreadName, newText, newImage, newZine, resize, setPageCount, sheets,
  });
})(window.PU);
