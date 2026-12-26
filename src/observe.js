/* Observe: the live simulator, the creature list and the specimen card. */
(function () {
  'use strict';
  const { core, measure, describe, data, ui } = LC, { $, $$, h, cat, byId, PALETTES, toast } = ui, f2 = describe.f2;
  const root = $('#view-observe'), DEFAULT = 'chan:' + data.creatures[0].id.split(':')[1];
  let engine, canvas, over, glass, S = null, ready = false, el = {};
const st = { edges: null, open: false, playing: true, rate: 1, debt: 0, follow: 'place', main: 'field', side: true, smooth: false, colours: 'blue', tool: 'pan', x: 0, y: 0, span: 0, angle: 0, ref: null, vel: [0, 0], live: null, track: [], hist: [], hover: null,
    marks: { centre: true, heading: true, path: true, growth: false, axis: false, edges: false, reach: false, grid: false } };
  const VIEWS = { field: ['Field', 'The value of every cell'], growth: ['Growth', 'What each cell is about to gain (colour) or lose (grey, from -0.8 to -1)'], sum: ['Neighbour sum', 'The kernel-weighted average around each cell'], kernel: ['Kernel', 'How much each neighbour counts'] };
  const MARKS = { centre: ['Centre of mass', 1, 'Mean position of the mass'], heading: ['Direction', 1, 'Points where it is going. Its length is the distance covered in two time units'], path: ['Path', 2, 'Where the centre of mass has been over the last 30 time units'], growth: ['Growth centre', 0, 'Mean position of everything that is growing. It leads the way in most gliders'], axis: ['Long axis', 2, 'The direction in which the body is longest. Hidden when it is round'], edges: ['Growth edges', 1, 'Cells whose growth is at its peak, near zero, or near its floor'], reach: ['Kernel reach', 2, 'Circles around the pointer at a quarter, half, three quarters and all of R'], grid: ['Cell grid', null, 'Lines between cells, once they are big enough to see'] };

  // ---------------------------------------------------------------- world
  const worldFor = (ext, R) => { let N = 128; const want = Math.max(ext + 5 * R, 13 * R); while (N < want && N < 1024) N *= 2; return N; };
  function toWorld(patterns, N, C) {
    const A = Array.from({ length: C }, () => new Float64Array(N * N));
    patterns.forEach((p, c) => { if (!A[c]) return; const ox = Math.round((N - p.w) / 2), oy = Math.round((N - p.h) / 2); for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const X = x + ox, Y = y + oy; if (X >= 0 && Y >= 0 && X < N && Y < N) A[c][Y * N + X] = p.data[y * p.w + x]; } });
    return A;
  }
  function start(patterns, rule, keepView) {
    const mech = S && S.c.mech, gun = S && S.c.roles, ext = Math.max(...patterns.map((p) => Math.max(p.w, p.h))), roomy = gun || (st.edges === 'open' && rule.kernels.length <= 6) ? 512 : 0, N = Math.max(roomy, mech ? Math.max(256, worldFor(ext + 14 * rule.R, rule.R)) : worldFor(ext, rule.R)), oldR = S && S.rule.R;
    engine.resize(N); engine.setRule(rule); engine.setField(toWorld(patterns, N, rule.C)); engine.gen = 0;
    S = Object.assign(S || {}, { rule, N }); st.x = st.y = N / 2; st.debt = 0; forget([N / 2, N / 2]); st.hist = [];
    st.span = Math.min(N, keepView && oldR ? (st.span / oldR) * rule.R : Math.max(5 * rule.R, ext * 1.9, mech ? Math.max(16 * rule.R, ext * 2.4) : 0, gun ? N * 0.9 : 0)); setWall(); hide(el.notice);
  }
  /* Borderless: whatever swims off the edge is absorbed instead of coming back on the other side. The absorbing strip is half a kernel radius wide on
     each side, so nothing can feel anything across the edge either. Mechanisms start this way; once you choose, your choice holds for every creature. */
  function setWall() { engine.wall = st.open ? Math.ceil(S.rule.R / 2) : 0; S.key = ''; st.drawn = ''; }
  function setEdges(v) {
    st.edges = v; st.open = v === 'open'; if (!st.open || S.N >= 512 || S.rule.kernels.length > 6) return setWall();
    const ps = current(), gen = engine.gen; if (!ps[0].w) return setWall(); start(ps, S.rule, true); engine.gen = gen; // more room before the edge
  }
  function load(c) {
    const rule = core.normaliseRule(c.rule); S = { c, base: rule, rule }; engine.sel = 0; st.angle = 0; engine.wall = 0; st.open = st.edges ? st.edges === 'open' : !!c.mech; el.edges.set(st.open ? 'open' : 'wrap'); start(core.decodeCells(c.cells), clone(rule)); setFollow(c.mech && !(c.mech.speed > 0.05) ? 'off' : st.follow === 'heading' ? 'heading' : 'place'); setPlaying(true); card(c); rail(c);
    document.title = c.name + ', Leniacorpus';
  }
  const clone = (r) => ({ R: r.R, T: r.T, C: r.C, kernels: r.kernels.map((k) => Object.assign({}, k, { b: k.b.slice(), c: k.c.slice() })) });
  /* The live field cut out of the torus. */
  function current() { const sim = { N: S.N, A: engine.getField(), rule: S.rule, total: core.Sim.prototype.total }; return core.Sim.prototype.extract.call(sim); }
  /* Redraw whatever is alive now at another resolution; in units of R nothing changes. */
  function redrawAt(R) { if (R === S.rule.R) return; const ps = current(), f = R / S.rule.R, r = clone(S.rule); if (!ps[0].w) return toast('The dish is empty. Restart the creature first.'); r.R = R; start(ps.map((p) => core.resample(p, f)), r, true); showScale(); }
  function restart() { const R = S.rule.R, f = R / S.base.R; S.rule = S.rule; start(core.decodeCells(S.c.cells).map((p) => core.resample(p, f)), S.rule, true); setPlaying(true); }
  const hide = (n) => { n.hidden = true; };
  /* Start measuring motion afresh, near the given point. */
  function forget(ref) { st.track = []; st.vel = [0, 0]; st.live = null; st.ref = ref; }
  function setPlaying(v) { st.playing = v; el.play.textContent = v ? 'Pause' : 'Play'; el.play.setAttribute('aria-pressed', String(v)); }

  // ---------------------------------------------------------------- loop
  const wrapped = (d) => (st.open ? d : d - S.N * Math.floor(d / S.N + 0.5));
  function onStats(f, gen) {
    if (!S) return; const R = S.rule.R, t = gen / S.rule.T;
    if (!(f.mass > 0.001)) { forget(st.ref); st.live = { empty: true }; const q = st.ref || [0, 0], out = st.open && Math.min(q[0], q[1], S.N - q[0], S.N - q[1]) < 4 * R; el.noticeText.textContent = out ? 'It swam out of the dish and was absorbed.' : 'Nothing is left alive.'; el.notice.hidden = false; return readout(true); }
    const last = st.track[st.track.length - 1], p = { wx: f.x, wy: f.y, x: last ? last.x + wrapped(f.x - last.wx) : f.x, y: last ? last.y + wrapped(f.y - last.wy) : f.y, t }; st.ref = [f.x, f.y];
    if (last && t <= last.t) st.track.pop(); st.track.push(p); while (st.track.length > 2 && t - st.track[0].t > 30) st.track.shift();
    const since = (w) => { let i = st.track.length - 1; while (i > 0 && t - st.track[i - 1].t <= w) i--; return st.track[i]; }, a = since(1), b = since(8);
    if (t - a.t >= 0.4) st.vel = [(p.x - a.x) / (t - a.t), (p.y - a.y) / (t - a.t)];
    const quick = Math.hypot(...st.vel) / R, moving = quick >= 0.01, v = (st.live = Object.assign(f, { t, speed: t - b.t > 1 ? Math.hypot(p.x - b.x, p.y - b.y) / (t - b.t) / R : null, moving, heading: moving ? Math.atan2(st.vel[1], st.vel[0]) : null, spread: f.gap < measure.K.GAP, lag: Math.hypot(f.gx, f.gy), long: f.major / Math.max(1e-6, f.minor) }));
    const h = st.hist; if (h.length && t < h[h.length - 1].t) h.length = 0; if (!h.length || t > h[h.length - 1].t) { h.push({ t, mass: v.mass, growth: v.growth, rg: v.rg, speed: v.speed, lag: v.lag, long: v.long }); if (h.length > 400) h.shift(); }
    readout();
  }
  /* Where the centre of mass is now: the last measurement carried forward, since results arrive a frame or two late. */
  function centreNow() { const p = st.track[st.track.length - 1]; if (!p) return null; const d = Math.max(0, engine.gen / S.rule.T - p.t); return [p.wx + st.vel[0] * d, p.wy + st.vel[1] * d]; }
  /* Rectangles of the views in CSS pixels. The main view comes first. */
  function layout() {
    const w = glass.clientWidth, H = glass.clientHeight, rest = Object.keys(VIEWS).filter((k) => k !== st.main), key = [w, H, st.main, st.side].join(); if (S.key === key) return S.rects; S.key = key; let rects;
    if (!st.side) rects = [{ what: st.main, x: 0, y: 0, w, h: H }];
    else if (w > H * 0.95) { const c = Math.round(Math.min(H / 3, w * 0.28)), q = Math.round(H / 3); rects = [{ what: st.main, x: 0, y: 0, w: w - c, h: H }].concat(rest.map((k, i) => ({ what: k, x: w - c, y: i * q, w: c, h: i === 2 ? H - 2 * q : q }))); } else { const c = Math.round(w / 3), q = Math.round(Math.min(c, H * 0.3)); rects = [{ what: st.main, x: 0, y: 0, w, h: H - q }].concat(rest.map((k, i) => ({ what: k, x: i * c, y: H - q, w: i === 2 ? w - 2 * c : c, h: q }))); }
    el.sides.forEach((b, i) => { const v = rects[i + 1]; b.hidden = !v; if (!v) return; Object.assign(b.style, { left: v.x + 'px', top: v.y + 'px', width: v.w + 'px', height: v.h + 'px' }); b.what = v.what; b.firstChild.textContent = VIEWS[v.what][0]; b.title = VIEWS[v.what][1] + '. Select to enlarge.'; });
    el.mainName.textContent = VIEWS[st.main][0]; el.mainName.title = VIEWS[st.main][1]; glass.style.setProperty('--right', w - rects[0].w + 'px'); glass.style.setProperty('--below', H - rects[0].h + 'px'); return (S.rects = rects);
  }
  const camera = (what) => (what === 'kernel' ? { cx: 0.5, cy: 0.5, span: 2.3 * S.rule.R, angle: 0 } : { cx: st.x, cy: st.y, span: st.span, angle: st.angle, open: st.open });
  function frame() {
    requestAnimationFrame(frame); if (root.hidden || !S || !glass.clientWidth || !glass.clientHeight) return;
    const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(glass.clientWidth * dpr), ht = Math.round(glass.clientHeight * dpr); if (canvas.width !== w || canvas.height !== ht) { canvas.width = over.width = w; canvas.height = over.height = ht; }
    let n = 0; if (st.playing) { st.debt += st.rate; n = Math.floor(st.debt); if (n) { engine.step(n); st.debt -= n; } }
    engine.poll(); if (st.asked !== engine.version && engine.requestStats(st.ref || [S.N / 2, S.N / 2], onStats)) st.asked = engine.version;
    const c = centreNow(), dt = n / S.rule.T;
    if (st.follow !== 'off' && c && st.tool === 'pan') {
      st.x += st.vel[0] * dt; st.y += st.vel[1] * dt; st.x += wrapped(c[0] - st.x) * 0.15; st.y += wrapped(c[1] - st.y) * 0.15; if (!st.open) { st.x = ((st.x % S.N) + S.N) % S.N; st.y = ((st.y % S.N) + S.N) % S.N; }
      if (st.follow === 'heading' && st.live && st.live.moving) { const d = st.live.heading + Math.PI / 2 - st.angle; st.angle += Math.atan2(Math.sin(d), Math.cos(d)) * 0.1; }
    }
    // Draw only when something on screen has changed, so a paused dish costs nothing.
    const rects = layout(), key = [engine.version, w, ht, S.key, st.x.toFixed(2), st.y.toFixed(2), st.angle.toFixed(3), st.span.toFixed(2), st.smooth, JSON.stringify(st.marks), st.hover, st.track.length && st.track[st.track.length - 1].t].join(); if (key === st.drawn) return; st.drawn = key;
    engine.render(rects.map((v) => Object.assign(camera(v.what), { what: v.what, x: Math.round(v.x * dpr), y: Math.round(v.y * dpr), w: Math.round((v.x + v.w) * dpr) - Math.round(v.x * dpr), h: Math.round((v.y + v.h) * dpr) - Math.round(v.y * dpr), smooth: st.smooth, edges: st.marks.edges && v.what === 'field', grid: st.marks.grid })));
    const g = over.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, ht); rects.forEach((v, i) => { if (v.what !== 'kernel') drawMarks(g, v, c, i === 0); }); rulers();
  }
  function drawMarks(g, v, c, big) {
    const m = st.marks, P = PALETTES[st.colours], col = P.marks.map((q) => `rgb(${q.map((x) => Math.round(x * 255))})`), dark = P.zero[0] < 0.5, halo = dark ? '#0c0a1e' : '#0d2240', k = Math.min(v.w, v.h) / st.span, R = S.rule.R, cos = Math.cos(st.angle), sin = Math.sin(st.angle), live = st.live;
    const off = (dx, dy) => [(cos * dx + sin * dy) * k, (cos * dy - sin * dx) * k], at = (x, y) => { const q = off(wrapped(x - st.x), wrapped(y - st.y)); return [v.x + v.w / 2 + q[0], v.y + v.h / 2 + q[1]]; };
    // Every mark gets a dark edge so it reads on any colour of cell.
    const line = (draw, colour, width) => { g.lineCap = g.lineJoin = 'round'; g.beginPath(); draw(); g.strokeStyle = halo; g.globalAlpha = 0.75; g.lineWidth = width + 2; g.stroke(); g.globalAlpha = 1; g.strokeStyle = colour; g.lineWidth = width; g.stroke(); };
    const dot = (p, r, colour) => { g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fillStyle = colour; g.fill(); g.lineWidth = 1.25; g.strokeStyle = halo; g.stroke(); };
    g.save(); g.beginPath(); g.rect(v.x, v.y, v.w, v.h); g.clip(); const size = big ? 1 : 0.6;
    if (c && live && !live.empty) {
      const o = at(c[0], c[1]);
      if (m.path && big && st.track.length > 2) { const e = st.track[st.track.length - 1]; line(() => { g.moveTo(o[0], o[1]); for (let i = st.track.length - 1; i >= 0; i--) { const q = st.track[i], f = off(q.x - e.x, q.y - e.y), z = at(e.wx, e.wy); g.lineTo(z[0] + f[0], z[1] + f[1]); } }, col[2], 1.5); }
      if (m.axis && (live.major - live.minor) / (live.major + live.minor) > 0.03) { const f = off(Math.cos(live.axis) * live.major * 2 * R, Math.sin(live.axis) * live.major * 2 * R); line(() => { g.moveTo(o[0] - f[0], o[1] - f[1]); g.lineTo(o[0] + f[0], o[1] + f[1]); }, col[2], 2 * size); }
      if (m.heading && live.moving) { const f = off(st.vel[0] * 2, st.vel[1] * 2), l = Math.hypot(f[0], f[1]), a = Math.atan2(f[1], f[0]), e = [o[0] + f[0], o[1] + f[1]], q = Math.min(11 * size, Math.max(5, l * 0.5)); line(() => { g.moveTo(o[0], o[1]); g.lineTo(e[0], e[1]); for (const z of [-0.5, 0.5]) { g.moveTo(e[0], e[1]); g.lineTo(e[0] - q * Math.cos(a + z), e[1] - q * Math.sin(a + z)); } }, col[1], 2.5 * size); }
      if (m.growth && live.growth > 0) dot(at(c[0] + live.gx * R, c[1] + live.gy * R), 5 * size, col[0]);
      if (m.centre) dot(o, 5 * size, col[1]);
    }
    if (m.reach && big && st.hover) { g.setLineDash([3, 3]); for (const f of [0.25, 0.5, 0.75, 1]) { g.beginPath(); g.arc(st.hover[0], st.hover[1], f * R * k, 0, 7); g.strokeStyle = dark ? '#fff' : f === 1 ? '#0d2240' : '#4a5c78'; g.lineWidth = f === 1 ? 1.75 : 1; g.stroke(); } g.setLineDash([]); }
    g.restore();
  }
  function rulers() { const v = S.rects[0], k = Math.min(v.w, v.h) / camera(st.main).span, R = Math.round(S.rule.R * k), c = Math.round(10 * k), key = [R, c, S.rule.R].join(); if (el.bar._key !== key) { el.bar._key = key; el.bar.style.width = R + 'px'; el.barText.textContent = `R, ${S.rule.R} cells`; el.ten.style.width = c + 'px'; } }
  let lastText = 0;
  function readout(now) {
    const clock = performance.now(); if (!now && clock - lastText < 120) return; lastText = clock; const v = st.live, t = S.c.traits; if (!v) return;
    const d = (n) => (v.empty ? '0' : n === null || n === undefined ? '…' : f2(n)), deg = v.moving ? `heading ${Math.round((-v.heading * 180) / Math.PI + 360) % 360}°` : 'not moving';
    el.state.textContent = v.empty ? '' : `${v.t.toFixed(0)} time units, ${deg}`; if (el.liveMass) { el.liveMass.textContent = d(v.mass); el.liveRg.textContent = d(v.rg); el.liveSpeed.textContent = d(v.speed); }
    (el.strips || []).forEach((q) => { q.out.textContent = d(v[q.key]); strip(q); });
    if (!v.empty) { if (v.spread && v.t > 5 && t && !S.c.mech) { el.noticeText.textContent = 'It has spread around the whole dish.'; el.notice.hidden = false; } else if (!v.spread) el.notice.hidden = true; }
  }
  /* A small chart of recent values, scaled to their own range but never magnifying a spread below 10% of the mean. */
  function strip(q) {
    const cv = q.canvas, g = cv.getContext('2d'), W = cv.width, H = cv.height, h = st.hist.filter((p) => p[q.key] !== null && isFinite(p[q.key])); g.clearRect(0, 0, W, H); if (h.length < 2) return;
    const ys = h.map((p) => p[q.key]), mean = ys.reduce((a, y) => a + y, 0) / ys.length, lo0 = Math.min(...ys), hi0 = Math.max(...ys), pad = Math.max(0, Math.abs(mean) * 0.1 - (hi0 - lo0)) / 2 + 1e-9, lo = lo0 - pad, hi = hi0 + pad, t0 = h[0].t, t1 = h[h.length - 1].t, X = (t) => 3 + ((t - t0) / (t1 - t0)) * (W - 12), Y = (y) => H - 5 - ((y - lo) / (hi - lo)) * (H - 10);
    g.strokeStyle = '#0077e6'; g.lineWidth = 3; g.lineJoin = 'round'; g.beginPath(); h.forEach((p, i) => (i ? g.lineTo(X(p.t), Y(p[q.key])) : g.moveTo(X(p.t), Y(p[q.key])))); g.stroke(); g.fillStyle = '#d6009e'; g.beginPath(); g.arc(X(t1), Y(ys[ys.length - 1]), 5, 0, 7); g.fill();
  }

  // ---------------------------------------------------------------- pointer
  const perPx = () => { const v = S.rects[0]; return st.span / Math.min(v.w, v.h); }, turned = (x, y) => { const c = Math.cos(st.angle), q = Math.sin(st.angle); return [c * x - q * y, q * x + c * y]; };
  const cell = (e) => { const r = canvas.getBoundingClientRect(), v = S.rects[0], k = perPx(), d = turned((e.clientX - r.left - v.w / 2) * k, (e.clientY - r.top - v.h / 2) * k); return [st.x + d[0], st.y + d[1]]; };
  function edit(fn) { const A = engine.getField(); fn(A); engine.setField(A); }
  function addAt(x, y, who) {
    const c = who || byId(el.adder.value) || S.c, r = core.normaliseRule(c.rule), f = S.rule.R / r.R, N = S.N, ps = core.decodeCells(c.cells).map((p) => core.rotatePattern(core.resample(p, f), Math.random() * 2 * Math.PI));
    edit((A) => ps.forEach((p, i) => { if (!A[i]) return; const ox = Math.round(x - p.w / 2), oy = Math.round(y - p.h / 2); for (let j = 0; j < p.h; j++) for (let k = 0; k < p.w; k++) { const v = p.data[j * p.w + k]; if (v > 0) { const q = (((j + oy) % N + N) % N) * N + (((k + ox) % N + N) % N); A[i][q] = Math.min(1, A[i][q] + v); } } }));
  }
  function eraseAt(x, y) { const N = S.N, r = 0.35 * S.rule.R; edit((A) => { for (let j = -Math.ceil(r); j <= r; j++) for (let i = -Math.ceil(r); i <= r; i++) if (i * i + j * j <= r * r) { const q = (((Math.floor(y) + j) % N + N) % N) * N + (((Math.floor(x) + i) % N + N) % N); A.forEach((a) => { a[q] = 0; }); } }); }
  /* Whole-dish edits. */
  const arrange = {
    scatter() { for (let i = 0; i < 5; i++) addAt(Math.random() * S.N, Math.random() * S.N, S.c); },
    random() { const N = S.N, R = S.rule.R, b = Math.max(1, Math.round(R / (3 + Math.random() * 4))), top = 0.3 + 0.7 * Math.random(), n = Math.ceil((4 * R) / b) + 1; edit((A) => A.forEach((a) => { const v = Array.from({ length: n * n }, () => Math.random() * top); for (let j = -2 * R; j <= 2 * R; j++) for (let i = -2 * R; i <= 2 * R; i++) if (i * i + j * j <= 4 * R * R) a[(((Math.floor(st.y) + j) % N + N) % N) * N + (((Math.floor(st.x) + i) % N + N) % N)] = v[Math.floor((j + 2 * R) / b) * n + Math.floor((i + 2 * R) / b)]; })); forget([st.x, st.y]); },
    mirror() { move((x, y, N) => [N - 1 - x, y]); }, turn() { move((x, y, N) => [N - 1 - y, x]); },
    clear() { edit((A) => A.forEach((a) => a.fill(0))); },
  };
  function move(to) { const N = S.N, go = ([x, y]) => { const q = to(x - 0.5, y - 0.5, N); return [q[0] + 0.5, q[1] + 0.5]; }, ref = go(st.ref || [N / 2, N / 2]); edit((A) => A.forEach((a) => { const o = a.slice(); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const q = to(x, y, N); a[q[1] * N + q[0]] = o[y * N + x]; } })); [st.x, st.y] = go([st.x, st.y]); forget(ref); }
  function zoom(k) { st.span = Math.max(1.5 * S.rule.R, Math.min(S.N, st.span * k)); }
  function pointer() {
    const pts = new Map(); let pinch = 0;
    canvas.addEventListener('pointerdown', (e) => { if (st.main === 'kernel') return; canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, e); if (st.tool === 'add') addAt(...cell(e)); else if (st.tool === 'erase') eraseAt(...cell(e)); else canvas.classList.add('dragging'); });
    canvas.addEventListener('pointermove', (e) => {
      const box = canvas.getBoundingClientRect(), p = pts.get(e.pointerId), k = perPx(); st.hover = [e.clientX - box.left, e.clientY - box.top]; if (!p) return;
      if (pts.size === 2) { pts.set(e.pointerId, e); const [a, b] = [...pts.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (pinch) zoom(pinch / d); pinch = d; return; }
      if (st.tool === 'erase') eraseAt(...cell(e)); else if (st.tool === 'pan') { if (Math.hypot(e.clientX - p.clientX, e.clientY - p.clientY) > 2 && st.follow !== 'off') setFollow('off'); const d = turned((e.clientX - p.clientX) * k, (e.clientY - p.clientY) * k); st.x -= d[0]; st.y -= d[1]; } pts.set(e.pointerId, e);
    });
    const up = (e) => { pts.delete(e.pointerId); pinch = 0; canvas.classList.remove('dragging'); }; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('pointerleave', () => { st.hover = null; });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0014)); }, { passive: false });
  }
  function setFollow(v) { st.follow = v; el.follow.value = v; if (v !== 'heading') st.angle = 0; }
  function setMain(k) { st.main = k; layout(); }
  function setTool(v) { st.tool = v; el.tool.set(v); canvas.classList.toggle('adding', v === 'add'); canvas.classList.toggle('erasing', v === 'erase'); el.adderWrap.hidden = v !== 'add'; }

  // ---------------------------------------------------------------- list
  let railState = { q: '', src: 'all' };
  const row = (c) => h('a.row', { href: ui.href(c), 'data-id': c.id }, ui.plate(c, { box: 34 }), h('span.binomial', c.name), c.source === 'corpus' && railState.src !== 'corpus' && h('span.isnew', 'new'));
  function rail(sel) {
    const list = el.list; if (list._key !== railState.q + railState.src + cat.mine.length) {
      list._key = railState.q + railState.src + cat.mine.length; const q = railState.q.toLowerCase(), hit = cat.all.filter((c) => (c.traits || c.mech) && (railState.src === 'all' || (railState.src === 'mech' ? c.mech : c.source === railState.src)) && (!q || (c.name + ' ' + c.code + ' ' + (c.path || []).join(' ') + ' ' + (c.cname || '')).toLowerCase().includes(q)));
      if (q) list.replaceChildren(...(hit.length ? hit.slice(0, 80).map(row) : [h('p.quiet', { style: 'padding:8px 12px' }, 'No creature matches. Try part of a name, a family or a code such as O2u.')]));
      else { const g = new Map(); hit.forEach((c) => { const k = c.source === 'mine' ? 'Your specimens' : c.mech ? ui.KINDS[c.mech.kind].many : ui.family(c); if (!g.has(k)) g.set(k, []); g.get(k).push(c); }); list.replaceChildren(...[...g].map(([k, cs]) => { const d = h('details', h('summary', k, h('span', String(cs.length)))); d._cs = cs; d.addEventListener('toggle', () => { if (d.open && !d._full) { d._full = true; d.append(...cs.map(row)); mark(); } }); return d; })); }
    }
    if (sel && !railState.q) { const d = $$('details', list).find((x) => x._cs.some((c) => c.id === sel.id)); if (d && !d.open) d.open = true; } setTimeout(() => mark(true), 30);
  }
  function mark(scroll) { $$('.row', el.list).forEach((r) => { if (S && r.dataset.id === S.c.id) { r.setAttribute('aria-current', 'true'); if (scroll) { const a = r.offsetTop - el.list.offsetTop; if (a < el.list.scrollTop || a > el.list.scrollTop + el.list.clientHeight - 40) el.list.scrollTop = a - 90; } } else r.removeAttribute('aria-current'); }); }
  function neighbour(d) { const l = cat.all.filter((c) => (c.traits || c.mech) && (railState.src === 'all' || (railState.src === 'mech' ? c.mech : c.source === railState.src))), i = l.findIndex((c) => c.id === S.c.id); location.hash = ui.href(l[(i + d + l.length) % l.length]); }

  // ---------------------------------------------------------------- card
  const LIVE = [['mass', 'Mass', 'Sum of all cells, in R²'], ['growth', 'Growth', 'Sum of all positive growth, in R² per time unit, before values are capped at 1'], ['rg', 'Gyradius', 'Root mean square distance of mass from its centre, in R'], ['speed', 'Speed', 'Net speed over the last 8 time units, in R per time unit'], ['lag', 'Growth offset', 'Distance from the centre of mass to the centre of growth, in R'], ['long', 'Elongation', 'Longest spread divided by shortest. A round body scores 1']];
  function card(c) {
    const t = c.traits, kin = c.kin && byId(c.kin.id), parent = c.parent && byId(c.parent), kids = cat.base.filter((x) => x.parent === c.id);
    const fact = (name, v, live) => [h('span', name), h('span.v', v), live || h('span')];
    el.liveMass = h('span.v'); el.liveRg = h('span.v'); el.liveSpeed = h('span.v');
    const why = { extinct: 'It dies out', unbounded: 'It keeps growing until it fills the dish', divided: 'It is several bodies that no longer touch', unsettled: 'It keeps changing size and never settles' }[c.status];
    el.card.replaceChildren(...[
      h('header', h('div.turn', h('button.btn', { type: 'button', title: 'Key: [', onclick: () => neighbour(-1) }, 'Previous'), h('button.btn', { type: 'button', title: 'Key: ]', onclick: () => neighbour(1) }, 'Next')), h('h1', c.name), h('p.quiet', c.code, c.cname && /[^\x00-\x7f]/.test(c.cname) ? ', ' + c.cname : '', '. ', c.id === 'opened' ? '' : ui.SOURCES[c.source] + '.'), c.mech && h('p', h('b', ui.KINDS[c.mech.kind].one[0].toUpperCase() + ui.KINDS[c.mech.kind].one.slice(1) + '. '), ui.mechSentence(c)), c.note && h('p', c.note), c.fades && h('p.fades', ui.fadeSentence(c)), h('p', t ? describe.sentence(t) + ' ' + describe.channelSentence(t) : c.mech ? h('a', { href: '#mechanisms' }, 'All mechanisms') : why ? why + ", so it does not meet the definition of a creature used here." : "Not measured yet. Save it as a specimen to test it."), c.tags && h('div.chips', c.tags.map((k) => ui.tagChip(k)))),
      c.partners && h('details', { open: true }, h('summary', 'Channels'), h('div', channels(c))),
      c.roles && h('details', { open: true }, h('summary', 'Channels'), h('div', h('ol.roles', c.roles.map(([name, text], i) => h('li', h('i', { style: `background:rgb(${PALETTES.blue.chan[i].map((v) => Math.round(v * 255))})` }), h('div', h('b', name), h('p', text))))))),
      h('details', { open: true }, h('summary', 'Live'), h('div', h('div.strips', (el.strips = LIVE.map(([key, name, title]) => ({ key, name, title, canvas: h('canvas', { width: 280, height: 52, role: 'img', 'aria-label': name + ' over time' }), out: h('output') }))).map((q) => [h('span', { title: q.title }, q.name), q.canvas, q.out])), h('p.quiet', 'Each line is scaled to its own recent range. Hover over a name for its definition.'))),
      h('details', { open: true }, h('summary', 'Scale'), h('div', h('p.quiet', 'Redraw the living creature with more or fewer cells per kernel radius. Measured in R, it should stay the same.'), h('label.param', h('span', 'R'), (el.R = h('input', { type: 'range', min: 6, max: 60, step: 1, oninput: () => { el.Rout.textContent = el.R.value + ' cells'; }, onchange: () => redrawAt(+el.R.value) })), (el.Rout = h('output'))), c.scale && ladder(c))),
      h('details', { open: true }, h('summary', 'Dish'), h('div', h('div.chips', [['scatter', 'Scatter five'], ['random', 'Random patch'], ['mirror', 'Mirror'], ['turn', 'Quarter turn'], ['clear', 'Clear']].map(([k, name]) => h('button.btn', { type: 'button', onclick: arrange[k] }, name))), h('p.quiet', 'With Edges set to Wrap, a creature that leaves on one side comes back on the other. Set to Borderless, it is absorbed.'))),
      t && h('details', { open: true }, h('summary', 'Measurements'), h('div', h('div.facts', h('span.hd', 'In units of R and time units'), h('span.hd.v', 'Recorded'), h('span.hd.v', 'Now'), fact('Mass (R²)', f2(t.mass), el.liveMass), fact('Gyradius (R)', f2(t.gyradius), el.liveRg), fact('Speed (R per unit)', f2(t.drift), el.liveSpeed), fact('Turnover (per unit)', f2(t.turnover)), fact('Structural complexity', f2(t.complexity)), fact('Mirror correlation', f2(Math.max(0, t.mirror))), fact('Rotational symmetry', t.symmetry === 0 ? 'any angle' : t.symmetry === 1 ? 'none' : t.symmetry + '-fold'), fact('Holes', String(t.vacuoles)), fact('Nuclei', String(t.nuclei))), h('p', h('a', { href: '#methods' }, 'How these are defined')))),
      h('details', { open: !t }, h('summary', 'Rule'), h('div', (el.rule = h('div')))),
      t && h('details', { open: true }, h('summary', 'Clade'), h('ol.way', ui.clade.way(c).slice(1).map((i) => h('li', h('a', { href: '#trees-' + ui.clade.nodes[i].name }, ui.clade.nodes[i].name), h('span.quiet', ui.clade.says(i)))))),
      h('details', { open: c.source !== 'chan' }, h('summary', 'Relations'), h('div', c.path && h('p', c.source === 'corpus' && !c.partners ? `Among Chan's families, nearest to ${ui.family(c)}.` : c.path.filter(Boolean).join(', ')), c.etymology && h('p', c.etymology), c.label && h('p', `Chan's working note for it was "${c.label}".`), kin && [h('p', `Closest known creature, at distance ${c.kin.d} (anything beyond ${data.meta.delta} counts as different):`), h('div.kin', ui.plate(kin, { box: 46 }), h('a.binomial', { href: ui.href(kin) }, kin.name))], parent && [h('p', c.generations > 1 ? `Bred from this ancestor over ${c.generations} generations, the last by ${opName(c.op)}:` : `Bred from this parent by ${opName(c.op)}:`), h('div.kin', ui.plate(parent, { box: 46 }), h('a.binomial', { href: ui.href(parent) }, parent.name))], kids.length > 0 && h('p', 'Offspring in the corpus: ', kids.slice(0, 12).map((k, i) => [i ? ', ' : '', h('a.binomial', { href: ui.href(k) }, k.name)]), kids.length > 12 ? ` and ${kids.length - 12} more.` : '.'), c.source === 'mine' && c.id !== 'opened' && h('button.btn', { type: 'button', onclick: () => { cat.mine = cat.mine.filter((x) => x.id !== c.id); ui.store.set(cat.mine); toast('Specimen removed.'); location.hash = ui.href(kin || byId(DEFAULT)); } }, 'Remove from your specimens'))),
      h('details', h('summary', 'Save and share'), h('div', h('p.quiet', 'Changed the rule or built something new? Measure it, and if it passes the creature test it gets a name and joins your directory.'), (el.save = h('button.btn.primary', { type: 'button', onclick: save }, 'Save as specimen')), h('button.btn', { type: 'button', onclick: () => { const text = JSON.stringify({ name: c.name, code: c.code, params: S.rule, cells: current().map(core.encodeRLE) }); navigator.clipboard.writeText(text).then(() => toast('Pattern and rule copied as text.'), () => { el.paste.value = text; el.paste.select(); toast('Copying was refused, so the text is in the box below, selected.'); }); } }, 'Copy pattern and rule'), h('label', 'Open a pattern', (el.paste = h('textarea.field', { id: 'paste', rows: 3, placeholder: 'Paste copied text, or an entry from Chan\'s animals.json' }))), h('button.btn', { type: 'button', onclick: openPasted }, 'Open')))].filter(Boolean));
    el.card.scrollTop = 0; showScale(); ruleEditor();
    if (st.tool === 'add') el.adder.value = c.id;
  }
  /* Each channel by itself, what became of it alone, and a switch to try it. */
  const ALONE = { dies: 'Alone, it dies.', spreads: 'Alone, it spreads without limit.', altered: 'Alone, it lives but changes.', same: 'Alone, it lives unchanged.' }, WITHOUT = { dies: 'Without it, the others die.', spreads: 'Without it, the others spread without limit.', altered: 'Without it, the others live but change.', same: 'Without it, the others are unchanged.' };
  function channels(c) {
    const p = c.partners, buttons = [], show = () => buttons.forEach(([b, i]) => { const off = S.held && S.held.has(i); b.textContent = off ? 'Put back' : 'Remove'; b.setAttribute('aria-label', `${off ? 'Put back' : 'Remove'} channel ${i + 1}`); });
    const toggle = (i) => { const back = S.held && S.held.has(i); if (back) { S.held = new Set(); const R = S.rule.R; S.rule = clone(S.base); S.rule.R = R; restart(); ruleEditor(); return show(); } S.held = (S.held || new Set()).add(i); S.rule = clone(S.rule); S.rule.kernels.forEach((k) => { if (k.c[1] === i) k.h = 0; }); const A = engine.getField(); A[i].fill(0); engine.setRule(S.rule); engine.setField(A); ruleEditor(); setPlaying(true); show(); };
    const out = [h('div.channels', p.used.map((i, n) => { const b = h('button.btn', { type: 'button', onclick: () => toggle(i) }); buttons.push([b, i]); return h('div', ui.plate(c, { box: 84, only: i }), h('p', h('b', `Channel ${i + 1}`), `, ${ui.pct(p.share[i])} of the mass. ${ALONE[p.alone[n]]} ${p.without ? WITHOUT[p.without[n]] : ''}`), b); })), h('p.quiet', `Each channel is a separate field with its own colour, and they affect each other only through the kernels. ${ui.pct(p.apart)} of the mass lies where one channel dominates${p.apart >= 0.5 ? ', which is why the colours look kept apart' : ''}. Putting one back restarts the creature.`)]; show(); return out;
  }
  function openPasted() {
    try { // plain JSON only; nothing in it is run or shown as markup
      const a = JSON.parse(el.paste.value.trim().replace(/,$/, '')), rule = core.normaliseRule(a.params), cells = [].concat(a.cells), ks = rule.kernels;
      if (!(rule.R >= 2 && rule.R <= 100 && rule.T >= 0.5) || rule.C > 6 || !ks.length || ks.length > 16 || !cells.every((s) => typeof s === 'string') || ks.some((k) => ![k.m, k.s, k.h, k.r].concat(k.b).every(Number.isFinite) || !core.kernelCore[k.kn] || !core.growthFn[k.gn])) throw new Error('range');
      load({ id: 'opened', code: 'Opened from text', name: String(a.name || 'Unnamed pattern').slice(0, 80), source: 'mine', rule, cells, status: '' });
    } catch (e) { toast('That text is not a Lenia pattern. It needs "params" and "cells", with at most 6 channels and 16 kernels.'); }
  }
  const opName = (o) => ({ drift: 'a small change of growth parameters', leap: 'a large change of growth parameters', shell: 'a changed kernel', colony: 'joining two bodies', cut: 'cutting and regrowth', swell: 'resizing the body under the same rule', layer: 'an added kernel', partner: 'giving it another channel' }[o] || o);
  function ladder(c) {
    const rows = c.scale.filter((r) => /^x|dt/.test(r.label)).sort((a, b) => a.T - b.T || a.R - b.R), d = data.meta.delta;
    return [h('table.ladder', h('thead', h('tr', h('th', 'Tested at'), h('th', 'Result'))), h('tbody', rows.map((r) => { const same = r.ok && r.d <= d; return h('tr', h('td', r.label === 'dt/2' ? 'Half the time step' : `R = ${r.R}`), h('td', h('span.dot' + (same ? '.same' : r.ok ? '' : '.dead')), r.ok ? (same ? 'Same creature' : 'Lives, but behaves differently') : r.why === 'too large' ? 'Not tested, too large' : 'Does not hold together')); }))), h('p.quiet', { 'scale-free': 'The same creature at every size tested.', 'needs resolution': 'Holds at finer drawings but not at every coarser one.', 'scale-bound': 'Depends on the size of its cells, so it is partly a product of the grid.' }[c.scaleClass] || '')];
  }
  function showScale() { el.R.value = S.rule.R; el.Rout.textContent = S.rule.R + ' cells'; }
  function ruleEditor() {
    const box = el.rule, r = S.rule; let t = 0; const push = () => { clearTimeout(t); t = setTimeout(() => { engine.setRule(S.rule); draw(); }, 30); }, plot = h('canvas', { width: 620, height: 190, style: 'width:100%;height:95px', role: 'img', 'aria-label': 'Kernel profile on the left, growth curve on the right' });
    const slider = (label, k, key, lo, hi) => { const out = h('output', f2(k[key])), i = h('input', { type: 'range', min: lo, max: hi, step: (hi - lo) / 400, oninput: () => { k[key] = +i.value; out.textContent = (+i.value).toPrecision(3); push(); } }); i.value = k[key]; return h('label.param', h('span', label), i, out); };
    let sel = 0; const body = h('div', { style: 'display:grid;gap:6px' });
    const show = () => { const k = r.kernels[sel], b = S.base.kernels[sel]; body.replaceChildren(slider('Centre μ', k, 'm', b.m * 0.6, b.m * 1.4), slider('Width σ', k, 's', b.s * 0.5, b.s * 1.6), ...(r.kernels.length > 1 ? [slider('Weight', k, 'h', 0, 1)] : []), ...k.b.map((_, i) => slider(k.b.length > 1 ? `Ring ${i + 1}` : 'Ring', k.b, i, 0, 1))); draw(); };
    function draw() {
      const k = r.kernels[sel], g = plot.getContext('2d'), W = 290, H = 160; g.clearRect(0, 0, 620, 190); g.lineWidth = 3; g.font = '24px "Alegreya Sans"';
      const line = (x0, fn, col) => { g.strokeStyle = col; g.beginPath(); for (let i = 0; i <= W; i++) { const y = 8 + (1 - fn(i / W)) * (H - 16); i ? g.lineTo(x0 + i, y) : g.moveTo(x0, y); } g.stroke(); };
      g.fillStyle = '#eaf1f9'; g.fillRect(0, H, W, 2); g.fillRect(330, H / 2, W, 2); line(0, (x) => core.kernelShell(k, x), '#0077e6'); const span = Math.max(k.m * 2, k.m + 4 * k.s); line(330, (x) => (core.growthFn[k.gn](x * span, k.m, k.s) + 1) / 2, '#d6009e'); g.fillStyle = '#4a5c78'; g.fillText('Kernel, 0 to 1 R', 0, 186); g.fillText('Growth, by neighbour sum', 330, 186);
    }
    box.style.cssText = 'display:grid;gap:10px'; box.replaceChildren(...[r.kernels.length > 1 && h('label', 'Kernel ', h('select', { onchange: (e) => { sel = +e.target.value; engine.select(sel); show(); } }, r.kernels.map((k, i) => h('option', { value: String(i) }, `${i + 1} of ${r.kernels.length}` + (r.C > 1 ? `, channel ${k.c[0] + 1} to ${k.c[1] + 1}` : ''))))), plot, body, h('div', h('button.btn', { type: 'button', onclick: () => { const R = S.rule.R; S.rule = clone(S.base); S.rule.R = R; engine.setRule(S.rule); ruleEditor(); restart(); } }, 'Restore the original rule'))].filter(Boolean)); show(); if (document.fonts) document.fonts.ready.then(draw);
  }
  /* Run the full creature test on what is in the dish. */
  function save() {
    const ps = current(), rule = clone(S.rule); if (!ps[0].w) return toast('The dish is empty, so there is nothing to save.');
    el.save.disabled = true; el.save.textContent = 'Measuring…';
    setTimeout(() => {
      let r; try { r = measure.observe(rule, ps, { N: Math.min(512, core.gridFor(ps, rule.R, 1.5)) }); } catch (e) { r = { ok: false, reason: 'error' }; }
      el.save.disabled = false; el.save.textContent = 'Save as specimen';
      if (!r.ok) return toast({ extinct: 'Not saved: it dies out.', unbounded: 'Not saved: it keeps spreading, or fills the dish.', divided: 'Not saved: it is several separate bodies. Erase all but one and try again.', unsettled: 'Not saved: its size is still changing. Let it run longer, then try again.' }[r.reason] || 'Not saved: it could not be measured.');
      const partners = rule.C > 1 ? LC.partners.study(rule, r.settled) : null; if (partners && partners.partnership === 'none') return toast('Not saved: its channels ignore each other, so it is two creatures.'); r.traits = describe.withChannels(r.traits, partners);
      const sp = data.meta.spreads, v = measure.embed(r.traits, sp); let near = null, d = Infinity; cat.all.forEach((c) => { if (!c.traits || c.rule.R <= 2) return; const q = measure.distance(v, measure.embed(c.traits, sp)); if (q < d) { d = q; near = c; } });
      const cohort = cat.all.filter((c) => c.source !== 'chan').map((c) => ({ traits: c.traits })), me = { traits: r.traits }; describe.nameAll(cohort.concat(me), new Set(cat.all.map((c) => c.name)), me);
      const isNew = d > data.meta.delta, id = 'mine:' + Date.now().toString(36), c = { id, code: 'Yours', name: isNew ? me.name : near.name + ' (variant)', source: 'mine', path: near.path, rule, cells: r.settled.map(core.encodeRLE), status: 'creature', traits: r.traits, tags: describe.tagsOf(r.traits), etymology: isNew ? me.etymology : undefined, partners: partners && partners.layout ? { share: partners.share, used: partners.used, alone: partners.alone, without: partners.without, apart: partners.layout.apart } : undefined, kin: { id: near.id, d: +d.toFixed(3) } };
      cat.mine = [c].concat(cat.mine); if (!ui.store.set(cat.mine)) toast('Saved for this visit only: the browser refused storage.'); else toast(isNew ? `New to the corpus. Saved as ${c.name}.` : `Saved as a variant of ${near.name}: it is within the same-creature distance.`); location.hash = ui.href(c);
    }, 40);
  }

  // ---------------------------------------------------------------- set-up
  function init() {
    ready = true; canvas = h('canvas', { role: 'img', 'aria-label': 'Live view of the creature' }); over = h('canvas.over', { 'aria-hidden': 'true' });
    el.mainName = h('div.viewname'); el.sides = [0, 1, 2].map(() => { const b = h('button.side', { type: 'button', onclick: () => setMain(b.what) }, h('span')); return b; });
    el.play = h('button.btn.primary.play', { type: 'button', title: 'Space', onclick: () => setPlaying(!st.playing) }, 'Pause');
    el.noticeText = h('span'); el.notice = h('div.notice', { hidden: true }, el.noticeText, h('button.btn', { type: 'button', onclick: () => load(S.c) }, 'Start again')); el.bar = h('i.r', h('b'), h('b'), h('b')); el.barText = h('span'); el.ten = h('i.ten'); el.state = h('div.state');
    glass = h('div.glass', canvas, over, el.mainName, el.sides, h('div.scalebar', h('div', el.ten, h('span', '10 cells')), h('div', el.bar, el.barText)), el.state, el.notice);
    const rates = [0.25, 0.5, 1, 2, 4, 8, 16, 32], rate = h('input', { type: 'range', min: 0, max: 7, step: 1, 'aria-label': 'Speed', oninput: () => { st.rate = rates[+rate.value]; } }); rate.value = 2;
    el.tool = ui.segmented('Pointer', [['pan', 'Move'], ['add', 'Add'], ['erase', 'Erase']], 'pan', setTool);
    el.adder = h('select', { 'aria-label': 'Creature to add' }, cat.all.filter((c) => c.traits).map((c) => h('option', { value: c.id }, c.name))); el.adderWrap = h('label', { hidden: true }, 'Click the dish to add ', el.adder);
    el.follow = h('select', { onchange: () => setFollow(el.follow.value) }, h('option', { value: 'place' }, 'Position'), h('option', { value: 'heading' }, 'Heading'), h('option', { value: 'off' }, 'Off'));
    const toggle = (name, title, on, flip, swatch) => { const b = h('button.chip.mark-chip', { type: 'button', title, 'aria-pressed': String(on), onclick: () => b.setAttribute('aria-pressed', String(flip())) }, swatch !== null && swatch !== undefined && h('i.sw' + swatch), name); return b; };
    const colours = (k) => { st.colours = k; engine.setColours(PALETTES[k]); glass.classList.toggle('dark', k === 'dark'); PALETTES[k].marks.forEach((c, i) => root.style.setProperty('--mark' + i, `rgb(${c.map((v) => Math.round(v * 255))})`)); };
    const tools = h('div.tools', el.play, h('button.btn', { type: 'button', title: 'Period key', onclick: stepOnce }, 'Step'), h('button.btn', { type: 'button', title: 'R', onclick: restart }, 'Restart'), h('label', 'Speed', rate), h('span.seg', h('button', { type: 'button', 'aria-label': 'Zoom out', onclick: () => zoom(1.25) }, '−'), h('button', { type: 'button', 'aria-label': 'Zoom in', onclick: () => zoom(0.8) }, '+')), h('label', 'Follow', el.follow), h('span.labelled', 'Edges', (el.edges = ui.segmented('Edges', [['wrap', 'Wrap'], ['open', 'Borderless']], 'wrap', setEdges))), el.tool, el.adderWrap,
      h('div.marks', h('label', 'Colours', h('select', { onchange: (e) => colours(e.target.value) }, Object.entries(PALETTES).map(([k, p]) => h('option', { value: k }, p.label)))),
        toggle('Side views', 'Show growth, neighbour sum and kernel beside the main view', st.side, () => (st.side = !st.side)), Object.entries(MARKS).map(([k, [name, sw, title]]) => toggle(name, title, st.marks[k], () => (st.marks[k] = !st.marks[k]), sw)), toggle('Smooth', 'Blend between cells instead of showing them as squares', st.smooth, () => (st.smooth = !st.smooth))));
    el.search = h('input.field', { type: 'search', placeholder: 'Find by name, family or code', 'aria-label': 'Find a creature', oninput: () => { railState.q = el.search.value.trim(); rail(S && S.c); } }); el.list = h('div.rail-list'); el.card = h('aside.card', { 'aria-label': 'Specimen' });
    root.append(h('aside.rail', { 'aria-label': 'Creatures' }, h('div.rail-head', el.search, h('select', { 'aria-label': 'Which creatures to list', onchange: (e) => { railState.src = e.target.value; rail(S && S.c); } }, [['all', 'All creatures'], ['chan', 'Named by Chan'], ['found', 'Found by Chan, named here'], ['corpus', 'New in Leniacorpus'], ['mech', 'Mechanisms']].map(([v, t]) => h('option', { value: v }, t)))), el.list), h('div.stage', glass, tools), el.card);
    engine = LC.createEngine(canvas); if (engine.kind === 'CPU') toast('This browser has no float graphics support, so the simulation runs on the processor and will be slower.'); colours(st.colours); pointer();
    addEventListener('keydown', (e) => {
      if (root.hidden || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.key !== 'Escape') return; const onBtn = /^(BUTTON|SUMMARY|A)$/.test(e.target.tagName);
      const k = { ' ': !onBtn && (() => setPlaying(!st.playing)), '.': stepOnce, r: restart, b: () => { const v = st.open ? 'wrap' : 'open'; el.edges.set(v); setEdges(v); }, f: () => setFollow(st.follow === 'off' ? 'place' : 'off'), v: () => { const k = Object.keys(VIEWS); setMain(k[(k.indexOf(st.main) + 1) % 4]); }, '+': () => zoom(0.8), '=': () => zoom(0.8), '-': () => zoom(1.25), '[': () => neighbour(-1), ']': () => neighbour(1), '/': () => el.search.focus() }[e.key]; if (k) { e.preventDefault(); k(); }
    });
    requestAnimationFrame(frame); LC.live = { get engine() { return engine; }, get S() { return S; }, st, redrawAt, restart };
  }
  function stepOnce() { setPlaying(false); engine.step(1); }
  LC.views.observe = { show(arg) { root.hidden = false; if (!ready) init(); const c = (arg && byId(arg)) || (S && S.c) || byId(DEFAULT); if (!S || S.c !== c) load(c); else document.title = c.name + ', Leniacorpus'; }, hide() { root.hidden = true; } };
})();
