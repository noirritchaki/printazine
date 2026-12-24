// 3D: flipping through the finished zine, and folding the printed sheet step by step.
(function (PU) {
  const { html, useEffect, useRef, useState } = htmPreact;
  const S = PU.S, PI = Math.PI, lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const ease = (t) => t * t * (3 - 2 * t), still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- scene with simple orbit controls ---------- */
  function makeScene(canvas, { dist, az = 0, el = 1, target = [0, 0, 0], ground, tick, tap, upright }) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, dist / 50, dist * 12), T = new THREE.Vector3(...target);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xdfe5e6, 2.1));
    const sun = new THREE.DirectionalLight(0xffffff, 1.35), d = dist * 0.45;
    upright ? sun.position.set(-dist * 0.3, dist * 0.5, dist) : sun.position.set(-dist * 0.35, dist, dist * 0.35); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5;
    Object.assign(sun.shadow.camera, { left: -d, right: d, top: d, bottom: -d, near: dist * 0.1, far: dist * 3 }); sun.shadow.normalBias = dist * 0.0006; sun.shadow.bias = -0.0004;
    scene.add(sun);
    if (ground != null) {
      const g = new THREE.Mesh(new THREE.PlaneGeometry(dist * 8, dist * 8), new THREE.ShadowMaterial({ opacity: 0.5 }));
      g.rotation.x = -PI / 2; g.position.y = ground; g.receiveShadow = true; scene.add(g);
    }
    const v = { az, el, z: 1 }, goal = { az, el, z: 1 }, pts = new Map(); let moved = 0, pinch = 0, raf, dirty = true, prev = 0, fit = 1;
    const size = () => {
      const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
      r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); r.setSize(w, h, false); cam.aspect = w / h; fit = Math.max(1, 1.35 / cam.aspect); cam.updateProjectionMatrix(); dirty = true;
    };
    const ro = new ResizeObserver(size); ro.observe(canvas); size();
    const zoom = (k) => { goal.z = clamp(goal.z * k, 0.35, 2); };
    const on = {
      pointerdown: (e) => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 1) moved = 0; pinch = 0; },
      pointermove: (e) => {
        const p = pts.get(e.pointerId); if (!p) return;
        const dx = e.clientX - p[0], dy = e.clientY - p[1]; pts.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
        if (pts.size === 2) { const [a, b] = [...pts.values()], q = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(pinch / q); pinch = q; } else if (moved > 5) { goal.az -= dx * 0.007; goal.el = clamp(goal.el + dy * 0.007, ground != null ? 0.06 : -1.45, 1.5); }
      },
      pointerup: (e) => { if (pts.size === 1 && moved <= 5 && tap) { const b = canvas.getBoundingClientRect(); tap((e.clientX - b.left) / b.width); } pts.delete(e.pointerId); },
      pointercancel: (e) => pts.delete(e.pointerId),
      wheel: (e) => { e.preventDefault(); zoom(Math.exp(clamp(e.deltaY, -60, 60) * 0.004)); },
    };
    for (const k in on) canvas.addEventListener(k, on[k], { passive: false });
    const loop = (now) => {
      raf = requestAnimationFrame(loop); const dt = Math.min(0.1, (now - prev) / 1000 || 0); prev = now;
      const k = still() ? 1 : 1 - Math.exp(-dt * 12); let m = false;
      for (const q in v) { const g = goal[q] - v[q]; if (Math.abs(g) > 1e-4) { v[q] += g * k; m = true; } }
      if (tick(dt) || m || dirty) {
        const D = dist * v.z * fit; cam.position.set(T.x + D * Math.cos(v.el) * Math.sin(v.az), T.y + D * Math.sin(v.el), T.z + D * Math.cos(v.el) * Math.cos(v.az)); cam.lookAt(T);
        r.render(scene, cam); dirty = false;
      }
    };
    raf = requestAnimationFrame(loop);
    return {
      scene, aniso: r.capabilities.getMaxAnisotropy(), redraw: () => { dirty = true; },
      reset: () => Object.assign(goal, { az, el, z: 1 }), view: (a, e) => Object.assign(goal, { az: a, el: e }),
      dispose: () => {
        cancelAnimationFrame(raf); ro.disconnect(); for (const k in on) canvas.removeEventListener(k, on[k]);
        scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); r.dispose(); r.forceContextLoss();
      },
    };
  }
  const texture = (z, n, px, aniso) => { const t = new THREE.CanvasTexture(PU.pageCanvas(z, n, px)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t; };
  const paper = (map, side) => new THREE.MeshStandardMaterial({ map: map || null, color: 0xffffff, roughness: 0.92, side, shadowSide: THREE.DoubleSide });
  const ready = async (z) => { await Promise.all([PU.fontsReady(z), PU.previewsReady([...new Set(z.spreads.flatMap((s) => s.elements.filter((e) => e.asset).map((e) => e.asset)))])]); };

  // Mounts a scene once images and fonts are in; tears it down on unmount
  function useScene(build, deps) {
    const canvas = useRef(), api = useRef(null), [state, setState] = useState('loading');
    useEffect(() => {
      let dead = false; setState('loading');
      ready(S.zine).then(() => { if (dead) return; api.current = build(canvas.current); setState('ok'); })
        .catch((e) => { console.error(e); if (!dead) setState('failed'); });
      return () => { dead = true; if (api.current) api.current.dispose(); api.current = null; };
    }, deps);
    return [canvas, api, state];
  }
  const Cover = ({ state }) => state === 'ok' ? null : html`<p class="veil">${state === 'loading' ? 'Making your zine…' : 'This browser can’t show 3D. Turn on hardware acceleration, or try another browser.'}</p>`;

  /* ---------- flip through ---------- */
  function buildBook(canvas, z, onTap) {
    const { w, h } = PU.pageSize(z), n = PU.pageCount(z), L = n / 2, SEG = 28, th = z.format !== 'booklet' ? w * 0.007 : w * 0.0035;
    const px = n <= 16 ? 1300 : 800, book = new THREE.Group(), leaves = []; let target = 0, first = true;
    const sc = makeScene(canvas, { dist: Math.max(h, w * 1.3) * 2.4, el: 0.98, az: 0, target: [0, 0, h * 0.02], ground: -0.4, tap: onTap, tick });
    book.rotation.x = -PI / 2; sc.scene.add(book);
    for (let k = 0; k < L; k++) {
      const g = new THREE.PlaneGeometry(w, h, SEG, 1), front = texture(z, 2 * k + 1, px, sc.aniso), back = texture(z, 2 * k + 2, px, sc.aniso);
      back.repeat.set(-1, 1); back.offset.set(1, 0);
      const a = new THREE.Mesh(g, paper(front, THREE.FrontSide)), b = new THREE.Mesh(g, paper(back, THREE.BackSide));
      a.frustumCulled = b.frustumCulled = false; a.castShadow = true; a.receiveShadow = b.receiveShadow = true; book.add(a, b); leaves.push({ g, p: 0 });
    }
    function shape() {
      const pos = leaves.reduce((s, l) => s + ease(l.p), 0), open = clamp(Math.min(pos, L - pos));
      book.position.x = -w / 2 * (1 - clamp(pos)) + (w / 2) * clamp(pos - (L - 1));
      leaves.forEach((l, k) => {
        const e = ease(l.p), a = l.g.attributes.position, z0 = lerp((L - 1 - k) * th, k * th, e), lift = Math.sin(PI * e); let x = 0, y = 0;
        for (let i = 0; i <= SEG; i++) {
          if (i) { const m = (i - 0.5) / SEG, bow = open * 0.42 * Math.pow(1 - m, 5), an = lerp(bow, PI - bow, e) - lift * 0.95 * (m - 0.3) * (l.dir || 1); x += (Math.cos(an) * w) / SEG; y += (Math.sin(an) * w) / SEG; }
          for (const j of [i, i + SEG + 1]) { a.setX(j, x); a.setZ(j, z0 + y); }
        }
        a.needsUpdate = true; l.g.computeVertexNormals();
      });
    }
    function tick(dt) {
      let m = first; first = false; const step = still() ? 1 : dt / 0.95;
      leaves.forEach((l, k) => {
        const want = k < target ? 1 : 0; if (l.p === want) return;
        // Pages wait for the one before them, so they never pass through each other
        const ahead = want ? leaves[k - 1] : leaves[k + 1]; if (ahead && (want ? ahead.p < 0.16 : ahead.p > 0.84) && !still()) return;
        l.dir = want ? 1 : -1; l.p = want ? Math.min(1, l.p + step) : Math.max(0, l.p - step); m = true;
      });
      if (m) shape(); return m;
    }
    return { ...sc, go: (t) => { target = t; }, L };
  }

  PU.View3D = () => {
    const z = S.zine, L = PU.pageCount(z) / 2, [at, setAt] = useState(0), pos = useRef(0);
    const go = (v) => { v = clamp(v, 0, L); pos.current = v; setAt(v); if (api.current) api.current.go(v); };
    const [canvas, api, state] = useScene((c) => { const b = buildBook(c, z, (x) => go(pos.current + (x > 0.5 ? 1 : -1))); b.go(pos.current); return b; }, [z]);
    useEffect(() => {
      const k = (e) => { if (/^(INPUT|SELECT)$/.test(e.target.tagName)) return; const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); go(pos.current + d); } };
      addEventListener('keydown', k); return () => removeEventListener('keydown', k);
    }, []);
    const name = PU.spreadName(z, at);
    return html`<main class="view3d"><canvas ref=${canvas} aria-label=${'3D view of your zine: ' + name}></canvas><${Cover} state=${state} />
      <div class="flipbar"><button class="icon" aria-label="Turn back a page" disabled=${at === 0} onClick=${() => go(at - 1)}><${PU.Icon} n="left" /></button>
        <input type="range" min="0" max=${L} value=${at} aria-label="Page" aria-valuetext=${name} onInput=${(e) => go(+e.target.value)} />
        <button class="icon" aria-label="Turn to the next page" disabled=${at === L} onClick=${() => go(at + 1)}><${PU.Icon} n="right" /></button><b>${name}</b>
        <button class="plain" onClick=${() => api.current && api.current.reset()}>Reset view</button></div>
      <p class="tip">Click a side to turn the page. Drag to look around, scroll to zoom.</p></main>`;
  };

  /* ---------- fold guide ---------- */
  // A flat rigid panel printed on its front, optionally on its back
  function panel(parent, front, back, flip) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
    const uv = [0, 0, 1, 0, 1, 1, 0, 1]; g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(flip ? uv.map((v) => 1 - v) : uv), 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
    if (back) { back.repeat.set(-1, 1); back.offset.set(1, 0); }
    const a = new THREE.Mesh(g, paper(front, THREE.FrontSide)), b = new THREE.Mesh(g, paper(back, THREE.BackSide));
    a.castShadow = true; a.receiveShadow = b.receiveShadow = true; a.frustumCulled = b.frustumCulled = false; parent.add(a, b);
    return (pts) => { g.attributes.position.array.set(pts.flat()); g.attributes.position.needsUpdate = true; g.computeVertexNormals(); };
  }
  const bar = (parent, color, op = 1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color, transparent: op < 1, opacity: op })); parent.add(m); return m; };

  // Mini zine: 4 x 2 panels. `half` folds the left side behind, `long` folds the top row behind,
  // `push` opens the slit into a plus, `wrap` gathers the four arms into a booklet.
  function buildMini(root, z, sc) {
    const { w, h } = PU.pageSize(z), nums = [[8, 1, 2, 3], [7, 6, 5, 4]], cells = [], eps = w * 0.004;
    nums.forEach((row, r) => row.forEach((n, c) => cells.push({ r, c, set: panel(root, texture(z, n, 700, sc.aniso), null, r === 1) })));
    const creases = [[-w, -h, -w, h], [0, -h, 0, h], [w, -h, w, h], [-2 * w, 0, 2 * w, 0]].map((l) => { const m = bar(root, 0x0f7fa8, 0.7), v = l[0] === l[2]; m.scale.set(v ? w * 0.012 : 4 * w, v ? 2 * h : w * 0.012, 0.1); m.position.set((l[0] + l[2]) / 2, (l[1] + l[3]) / 2, eps); return m; });
    const cut = bar(root, 0xe8452c);
    const corner = (s, i, j, r) => { // i: column edge 0..4, j: 0 bottom .. 2 top; r: which row's panel is asking
      const x = (i - 2) * w, y = (j - 1) * h, sgn = r ? -1 : 1;
      if (s.half > 0) { const a = s.half * PI * 0.985; return x < 0 ? [x * Math.cos(a), y, x * Math.sin(a) - eps * s.half] : [x, y, 0]; }
      if (s.long < 1) { const a = s.long * PI; return j === 2 ? [x, y * Math.cos(a), -y * Math.sin(a) - eps * s.long] : [x, y, r ? -eps * s.long : 0]; }
      const yy = j === 1 ? 0 : -h;
      if (s.wrap === 0) {
        const f = (s.push * PI) / 2, C = w * Math.cos(f), D = w * Math.sin(f), X = [-C - w, -C, 0, C, C + w][i];
        return [X, yy, i === 2 ? sgn * D - (r ? eps : 0) : r ? -eps : 0];
      }
      return null;
    };
    const arm = (s, r, c, inner, y) => { // panel as part of one of the four arms
      const t = ease(s.wrap), name = c === 0 ? 'W' : c === 3 ? 'E' : r ? 'N' : 'S';
      const from = { S: 270, E: 360, N: 450, W: 540 }[name], to = { S: 353, E: 358, N: 362, W: 367 }[name];
      const outer = { S: c === 1 ? -1 : 1, E: r ? 1 : -1, N: c === 2 ? -1 : 1, W: r ? -1 : 1 }[name];
      const a = ((lerp(from, to, t) + outer * 0.25) * PI) / 180, R = inner ? 0 : w; return [R * Math.cos(a), y, -R * Math.sin(a)];
    };
    return (s) => {
      for (const q of cells) {
        const { r, c } = q;
        if (s.wrap > 0) {
          // Panels 0,2 have their spine on the right edge; 1,3 on the left
          const innerOf = (e) => (c === 0 || c === 2 ? e === 1 : e === 0);
          const yb = r ? 0 : -h, yt = r ? -h : 0;
          q.set([arm(s, r, c, innerOf(0), yb), arm(s, r, c, innerOf(1), yb), arm(s, r, c, innerOf(1), yt), arm(s, r, c, innerOf(0), yt)]);
        } else {
          const A = r, B = r + 1;
          if (s.long === 1 && r) { const top = (i) => { const p = corner(s, i, 2, 1); return p; }, mid = (i) => { const p = corner(s, i, 1, 1); p[1] = 0; return p; }; q.set([mid(c), mid(c + 1), top(c + 1), top(c)]); }
          else q.set([corner(s, c, A, r), corner(s, c + 1, A, r), corner(s, c + 1, B, r), corner(s, c, B, r)]);
        }
      }
      const flat = s.half === 0 && s.long === 0;
      creases.forEach((m) => { m.visible = flat && s.lines > 0; m.material.opacity = 0.7 * s.lines; });
      cut.visible = s.cut > 0 && s.long === 0;
      const folded = s.half > 0.5, len = w * s.cut * (folded ? 1 : 2); cut.scale.set(Math.max(0.01, len), w * 0.02, eps * 3); cut.position.set(folded ? len / 2 : 0, 0, eps);
      root.position.set(folded || s.half ? -w * s.half : s.wrap ? (-w / 2) * ease(s.wrap) : 0, s.long * h * 0.5, 0);
    };
  }
  const MINI = [
    { t: 'Print one side', s: {}, d: (z) => html`Print the PDF on one sheet of ${PU.PAPERS[z.paper].name}, <b>landscape</b>, one side only. Set the scale to <b>100%</b> or “Actual size”, not “Fit to page”, or the folds won’t line up.` },
    { t: 'Crease it into eight', s: { lines: 1 }, d: () => html`Keep the printed side facing out. Fold the sheet in half the long way, press the fold, and open it. Fold it in half the short way, then fold both short ends in to that middle fold. Open it flat: you should see eight panels.` },
    { t: 'Fold in half and cut', s: { half: 1, lines: 1, cut: 1 }, d: () => html`Fold it in half the short way, printed side out. Starting <b>at the folded edge</b>, cut along the middle crease and stop at the next crease, which is halfway across. The red line shows the cut.` },
    { t: 'Open it out', s: { lines: 1, cut: 1 }, d: () => html`Unfold the sheet. There should be one slit in the centre, two panels long. The outer panels stay joined.` },
    { t: 'Fold the long way', s: { long: 1 }, d: () => html`Fold it in half the long way, printed side out. The slit now runs along the top fold.` },
    { t: 'Push the ends together', s: { long: 1, push: 1 }, d: () => html`Hold both ends and push them towards each other. The slit opens, and the middle pages pop out until you have a plus shape.` },
    { t: 'Wrap it into a booklet', s: { long: 1, push: 1, wrap: 1 }, d: () => html`Gather the pages round so the front page is on top and the back page is behind. Press every edge firmly with a ruler or your nail.` },
  ];

  // 16-page zine: a 4 x 4 sheet cut into one winding strip. `half` folds the left side behind for cutting,
  // `zig` counts folds made (the folded stack always swings onto the next panel), `turn` shows the front.
  function buildSnake(root, z, sc) {
    const { w, h } = PU.pageSize(z), eps = w * 0.006, at = {}, sets = {};
    PU.SNAKE.forEach((row, r) => row.forEach((n, c) => { at[n] = { x: (c - 2) * w, y: (1 - r) * h }; sets[n] = panel(root, texture(z, n, 700, sc.aniso), null, r % 2 === 0); }));
    // Joint n connects pages n and n+1. Facing pages fold together, the two sides of a leaf fold back to back.
    const joints = []; for (let n = 1; n < 16; n++) {
      const a = at[n], b = at[n + 1], side = a.y === b.y;
      joints[n] = { side, line: side ? Math.max(a.x, b.x) : Math.max(a.y, b.y), dir: (n % 2 ? -1 : 1) * ((side ? b.x > a.x : b.y > a.y) ? 1 : -1), z: ((n % 2 ? -1 : 1) * eps) / 2 };
    }
    const swing = (p, j, t) => { // turn a point about a crease; positive `dir` lifts the lower side towards the viewer
      const a = -t * PI * j.dir, i = j.side ? 0 : 1, u = p[i] - j.line, v = p[2] - j.z * t, q = p.slice();
      q[i] = j.line + u * Math.cos(a) - v * Math.sin(a); q[2] = j.z * t + u * Math.sin(a) + v * Math.cos(a); return q;
    };
    const rod = (color, l, wide) => { const m = bar(root, color, color === 0x0f7fa8 ? 0.7 : 1), len = Math.hypot(l[2] - l[0], l[3] - l[1]), up = l[0] === l[2]; m.userData = { l, len, up, wide }; return m; };
    const creases = [-1, 0, 1].flatMap((k) => [[k * w, -2 * h, k * w, 2 * h], [-2 * w, k * h, 2 * w, k * h]]).map((l) => rod(0x0f7fa8, l, w * 0.012));
    const cuts = PU.SNAKE_CUTS.map(([a, b, c, d], i) => { const m = rod(0xe8452c, [(a - 2) * w, (2 - b) * h, (c - 2) * w, (2 - d) * h], w * 0.03); m.userData.last = i === PU.SNAKE_CUTS.length - 1; return m; });
    const lay = (m, k, right) => { // draw the first `k` of a line, or only its right half while the sheet is folded
      let [x0, y0, x1, y1] = m.userData.l; const { up, wide } = m.userData; if (right && x1 < 0) { m.visible = false; return; } if (right) x0 = Math.max(0, x0);
      x1 = lerp(x0, x1, k); y1 = lerp(y0, y1, k); m.scale.set(up ? wide : Math.max(0.01, x1 - x0), up ? Math.max(0.01, y0 - y1) : wide, eps); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, eps);
    };
    return (s) => {
      const a = s.half * PI * 0.985;
      for (let n = 1; n <= 16; n++) {
        const { x, y } = at[n];
        sets[n]([[x, y, 0], [x + w, y, 0], [x + w, y + h, 0], [x, y + h, 0]].map((p) => {
          if (s.half > 0) return p[0] < 0 ? [p[0] * Math.cos(a), p[1], p[0] * Math.sin(a) - eps * s.half] : p;
          for (let j = n; j < 16; j++) { const t = clamp(s.zig - j + 1); if (!t) break; p = swing(p, joints[j], ease(t)); } return p;
        }));
      }
      creases.forEach((m) => { m.visible = s.half === 0 && s.zig === 0 && s.lines > 0; m.material.opacity = 0.7 * s.lines; lay(m, 1); });
      cuts.forEach((m) => { const k = m.userData.last ? s.snip : s.cut; m.visible = k > 0 && s.zig === 0; if (m.visible) lay(m, k, s.half > 0.01); });
      // Page 16 stays put while the rest folds onto it, so finish by turning it over and moving in
      const T = s.turn, big = lerp(1, 2.2, T), r = PI * T, cx = 1.5 * w, cy = 1.5 * h; root.scale.setScalar(big); root.rotation.x = r;
      root.position.set(-w * s.half - cx * big * T, -cy * big * Math.cos(r) * T, -cy * big * Math.sin(r) * T);
    };
  }
  const SNAKE = [
    { t: 'Print one side', s: {}, d: (z) => html`Print the PDF on one sheet of ${PU.PAPERS[z.paper].name}, <b>portrait</b>, one side only. Set the scale to <b>100%</b> or “Actual size”, not “Fit to page”, or the folds won’t line up. Thin paper folds best.` },
    { t: 'Crease it into sixteen', s: { lines: 1 }, d: () => html`Fold the sheet in half, then in half again the same way, and open it. Do the same in the other direction. Open it flat: you should see sixteen panels, four across and four down.` },
    { t: 'Fold in half and cut', s: { half: 1, lines: 1, cut: 1 }, dur: 3, d: () => html`Fold it in half the long way, so it is tall and narrow, printed side out. Cut through both layers, each cut <b>one panel long</b>: from the <b>folded edge</b>, along the top and bottom creases; from the <b>open edge</b>, along the middle crease. Then slit the folded edge itself between the first two cuts.` },
    { t: 'Open it and make one last cut', s: { lines: 1, cut: 1, snip: 1 }, dur: 2.5, d: () => html`Unfold the sheet, printed side up. In the top row, cut down from the edge <b>between the front page and the back page</b>. Check against the red lines: the sheet is now one long winding strip.` },
    { t: 'Start folding at the front page', s: { snip: 1, cut: 1, zig: 2 }, dur: 3, d: () => html`Fold the front page <b>behind</b> page 2, so they are back to back. Then fold page 2 onto page 3, so they are <b>face to face</b>. The front page is now on top.` },
    { t: 'Keep going to the back page', s: { snip: 1, cut: 1, zig: 15 }, dur: 13, d: () => html`Follow the strip and keep swapping: fold the stack <b>behind</b> the next page, then <b>face to face</b> with the one after. Some folds go sideways and some go over the top or bottom. That is right. Stop when only the back page is left showing.` },
    { t: 'Turn it over and press', s: { snip: 1, cut: 1, zig: 15, turn: 1 }, d: () => html`Turn it over so the front page is on top. Press every edge firmly with a ruler or your nail. It will want to spring open, so leave it under a heavy book for a while. For a firmer spine, run a little glue down the spine edge.` },
  ];

  // Booklet: sheets nest, get stapled on the fold, then close
  function buildSheets(root, z, sc) {
    const { w, h } = PU.pageSize(z), n = PU.pageCount(z), N = n / 4, px = n <= 16 ? 700 : 420, sheets = [], g0 = (w * 0.014) / N;
    for (let i = 0; i < N; i++) {
      const T = (p) => texture(z, p, px, sc.aniso);
      sheets.push({ left: panel(root, T(n - 2 * i), T(n - 1 - 2 * i)), right: panel(root, T(1 + 2 * i), T(2 + 2 * i)) });
    }
    const st = [-0.25, 0.25].map((y) => { const m = bar(root, 0xe8452c); m.scale.set(w * 0.018, w * 0.13, w * 0.018); m.position.y = y * h; return m; });
    return (s) => {
      const gap = lerp(w * 0.3, g0, s.stack), deep = (N - 1) * gap + g0, a = s.fold * PI * 0.99, y = h / 2;
      sheets.forEach((q, i) => {
        const zi = -i * gap, r = deep + zi, ex = -w * Math.cos(a) - r * Math.sin(a), ez = -deep + r * Math.cos(a) - w * Math.sin(a), ix = -r * Math.sin(a), iz = -deep + r * Math.cos(a);
        // The fold itself is a short curve around the inner sheets
        q.left([[ex, -y, ez], [ix * s.fold, -y, lerp(zi, iz, s.fold)], [ix * s.fold, y, lerp(zi, iz, s.fold)], [ex, y, ez]]);
        q.right([[0, -y, zi], [w, -y, zi], [w, y, zi], [0, y, zi]]);
      });
      st.forEach((m) => { m.visible = s.staple > 0; m.position.z = lerp(w * 0.3, 0.2, s.staple); m.position.x = -deep * 0.5 * s.fold; m.position.z -= deep * s.fold; });
      root.position.set((-w / 2) * s.fold, 0, ((N - 1) * gap) / 2);
    };
  }
  const BOOK = [
    { t: 'Print on both sides', s: {}, d: (z) => html`Print the PDF on ${PU.PAPERS[z.paper].name}, <b>landscape</b>, two-sided, scale <b>100%</b> or “Actual size”. In the print window choose “<b>Flip on ${z.print.flip} edge</b>”. No two-sided printing? Print the odd pages, put the stack back in, then print the even pages. Try one sheet first to see which way up it goes.` },
    { t: 'Stack the sheets', s: { stack: 1 }, d: (z) => html`Put sheet 1 (front and back page) face down, then add each next sheet on top in the order they printed. You should have ${PU.pageCount(z) / 4} sheets, with the middle pages facing you. Tap the edges to line them up.` },
    { t: 'Staple along the middle', s: { stack: 1, staple: 1 }, d: () => html`Turn the stack over so the front page faces you. Staple twice on the centre line, about a quarter from the top and the bottom. A long-arm stapler reaches easily. With a normal one, open it over some cardboard, press the staples through, and bend the legs flat by hand. The red bars show where they go.` },
    { t: 'Fold in half', s: { stack: 1, staple: 1, fold: 1 }, d: () => html`Fold along the staples with the front page outside. Press the spine flat with a ruler or the back of a spoon.` },
    { t: 'Trim the open edge', s: { stack: 1, staple: 1, fold: 1 }, d: () => html`Inner pages stick out a little once folded. If you want a clean edge, cut a thin strip off the open side with a craft knife and a metal ruler. Skip this if text or borders sit close to that edge.` },
  ];

  PU.FoldGuide = () => {
    const z = S.zine, booklet = z.format === 'booklet', mini = z.format === 'mini', snake = z.format === 'snake', steps = mini ? MINI : snake ? SNAKE : BOOK, zero = { snip: 0, zig: 0, turn: 0, half: 0, long: 0, push: 0, wrap: 0, lines: 0, cut: 0, stack: 0, staple: 0, fold: 0 };
    const [i, setI] = useState(0), goal = useRef(0);
    const [canvas, api, state] = useScene((c) => {
      const { w, h } = PU.pageSize(z), root = new THREE.Group(); let at = goal.current, first = true, pose;
      const sc = makeScene(c, { dist: snake ? 4 * h * 2 : Math.max(2 * h, mini ? 4 * w : 2 * w) * (mini ? 1.55 : 1.65), upright: true, el: 0.3, az: mini || snake ? 0.18 : 0.42, tick: (dt) => {
        const d = goal.current - at; if (!d && !first) return false; first = false;
        // One step at a time; long jumps go faster
        const v = dt / ((steps[Math.floor(at) + 1] || {}).dur || 1.5) * Math.max(1, Math.abs(d)); at = still() ? goal.current : at + Math.sign(d) * Math.min(Math.abs(d), v);
        const k = Math.min(Math.floor(at), steps.length - 1), t = at - k, A = { ...zero, ...steps[k].s }, B = { ...zero, ...(steps[k + 1] || steps[k]).s }, s = {};
        if (!booklet && k === 0 && t > 0) { s.half = Math.sin(PI * ease(t)) * 0.8; } // creasing: fold and unfold
        for (const q in zero) if (!(q in s)) s[q] = lerp(A[q], B[q], q === 'zig' ? t : ease(t));
        if (snake && k === 2 && t > 0) { s.half = 1 - ease(clamp(t / 0.6)); s.snip = clamp((t - 0.65) / 0.35); } // open first, then the last cut
        if (!booklet && k === 1 && t > 0) { s.half = ease(clamp(t / 0.6)); s.cut = clamp((t - 0.65) / 0.35); } // fold first, then cut
        pose(s); return true;
      } });
      sc.scene.add(root); pose = (mini ? buildMini : snake ? buildSnake : buildSheets)(root, z, sc); return sc;
    }, [z, z.print.edge]);
    const go = (k) => { goal.current = k; setI(k); };
    return html`<div class="fold"><div class="foldview"><canvas ref=${canvas} aria-label=${'3D guide, step ' + (i + 1) + ': ' + steps[i].t}></canvas><${Cover} state=${state} /></div>
      <div class="foldnav"><button class="plain" disabled=${i === 0} onClick=${() => go(i - 1)}>Back</button><b>Step ${i + 1} of ${steps.length}</b><button class="primary" disabled=${i === steps.length - 1} onClick=${() => go(i + 1)}>Next step</button></div>
      <ol class="steps">${steps.map((s, k) => html`<li key=${k} class=${k === i ? 'on' : ''}><button onClick=${() => go(k)} aria-current=${k === i ? 'step' : null}>${s.t}</button><p>${s.d(z)}</p></li>`)}</ol></div>`;
  };
})(window.PU);
