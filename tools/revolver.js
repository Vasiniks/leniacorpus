/* Guns with one clock and many barrels. A flat ring-shaped kernel, much wider than R, feels the whole mass of the clock, so that every place on the ring sees the same beat
   and every barrel (a pair of stencils, turned any way) opens at the same moment.
   module: machine(stamp, {clock, beat, press, units: [{y, x, turn, flip}]}) gives an ordinary six-channel rule and pattern; y and x are the centre of a barrel from the centre of the clock.
   node tools/revolver.js single <how many stamps> work/gunclock-stamps-*.json   Writes one-barrel machines to work/gunrun-in.json for tools/gunrun.py. */
const fs = require('fs'), path = require('path'), core = require('../src/core.js'), W = (f) => path.join(__dirname, '../work', f), read = (f) => JSON.parse(fs.readFileSync(W(f)));
const P = read('gunclock-parts-still.json'), G = read('gunparts.json').gliders.filter((g) => g.mass < 260), SIZES = [0.4, 0.55, 0.7, 0.85, 1, 0.17, 0.27], TIE = 3 * Math.sqrt(1 - Math.pow(0.5, 0.25)), FEEL = 0.0005, REACH = 96, INNER = REACH / 4, OUTER = REACH * 3 / 4; // the ring is flat from INNER to OUTER cells
const own = (s, c) => s.k.map((x) => Object.assign({}, x, { c: [c, c] })), brake = (c, v) => ({ b: [1], m: 1e6 * TIE, s: 1e6, h: v, r: 1, kn: 1, gn: 1, c: [c, c] }), flat = (s) => ({ w: s.w, h: s.h, data: Float64Array.from(s.P.flat(2)) }), AREA = (() => { let n = 0; for (let y = -REACH; y <= REACH; y++) for (let x = -REACH; x <= REACH; x++) { const r = Math.hypot(x, y) / REACH; if (r >= 0.25 && r <= 0.75) n++; } return n; })();
const SHARED = fs.existsSync(W('sharedclocks.json')) ? read('sharedclocks.json') : [], CK = new Map(read('clocks-in.json').map((c) => [c.id, c])), CLOCKS = { d: ['chan:483', 10], o: ['find:1000284', 14] }, beats = {}; [2, 3, 4, 5, 6, 7, 8].forEach((n) => { CLOCKS['d' + n] = ['chan:483', n]; }); SHARED.forEach((c) => { CK.set('shared:' + c.key, c); CLOCKS[c.key] = ['shared:' + c.key, c.slow]; }); // shared: a clock that beats under the rule of a still creature (tools/sharedrule.py)
// Dilapillium inversus and Hedrotetrastrum obliquum, at the speeds where every shaken start settled into an even beat (tools/clocks.py)
/* The clock settled at the speed it will have, just after the gate has shut, and its mass at every step over the last beats. */
function clockAt(name) {
  if (beats[name]) return beats[name]; const [id, slow] = CLOCKS[name], s = CK.get(id), file = W('clock-' + name + '.json'); let r;
  if (fs.existsSync(file)) { r = JSON.parse(fs.readFileSync(file)); r.data.data = Float64Array.from(r.data.data); } else for (let seed = 1; seed < 9 && !r; seed++) { // some starts die or wander before they find the beat, so shake, wait 250 units and keep the first that has locked in
    const u0 = core.rng(seed), sim = new core.Sim(64, { R: 13, T: 5, C: 1, kernels: [...s.kernels.map((k) => Object.assign({}, k, { c: [0, 0] })), brake(0, (slow - 1) * s.kernels.reduce((a, k) => a + k.h, 0))] }), M = []; sim.place([{ w: s.w, h: s.h, data: Float64Array.from(s.P, (v) => (v > 0 ? Math.max(0, Math.min(1, v * (1 + 0.05 * u0.normal()))) : 0)) }]); const mass = () => sim.A[0].reduce((a, v) => a + v, 0);
    for (let i = 0; i < Math.max(250, 14 * (s.period || 0)) * 5 * slow; i++) { sim.step(); M.push(mass()); }
    const L = M.slice(-Math.max(60, 7 * (s.period || 0)) * 5 * slow | 0), mid = (Math.max(...L) + Math.min(...L)) / 2, u = []; for (let i = 1; i < L.length; i++) if (L[i] > mid && L[i - 1] <= mid) u.push(i - 1 + (mid - L[i - 1]) / (L[i] - L[i - 1])); const g = u.slice(1).map((v, i) => v - u[i]), beat = (u[u.length - 1] - u[0]) / g.length / 5; if (!(g.length > 4) || (Math.max(...g) - Math.min(...g)) / 5 / beat > (s.tol || 0.004)) continue;
    for (let i = 0; i < 3 * beat * 5; i++) { const a = mass(); sim.step(); const b = mass(); if (a >= mid && b < mid) break; } // stop as the mass falls through the middle: the longest wait before the next opening
    r = { id, name: s.name, slow, beat, wobble: (Math.max(...g) - Math.min(...g)) / 5 / beat, swing: Math.max(...L) / Math.min(...L) - 1, M: L.slice(-Math.round(beat * 5 * 5)), hsum: s.kernels.reduce((a, k) => a + k.h, 0), kernels: s.kernels, data: { w: 64, h: 64, data: Array.from(sim.A[0], (v) => +v.toFixed(9)) } }; fs.writeFileSync(file, JSON.stringify(r)); r.data.data = Float64Array.from(r.data.data); }
  if (!r) throw new Error(name + ' never settles'); return (beats[name] = r);
}
/* The level at which the gate stays open for `press` units a beat, whether it opens once a beat, and how much a 1% higher or lower beat of the mass changes that. */
function gate(k, press, beat) {
  const n = k.M.length, level = k.M.slice().sort((a, b) => a - b)[Math.round(n * (1 - press / beat))], opens = (L) => { let c = 0; for (let i = 1; i < n; i++) if (k.M[i] >= L && k.M[i - 1] < L) c++; return c; }, open = (L) => k.M.filter((v) => v >= L).length / n * beat, d = 0.002 * level; return { level, times: opens(level) / (n / 5 / beat), give: (open(level - d) - open(level + d)) / press };
}
const spin = (p, turn, flip) => { let { w, h, data } = p; if (flip) { const o = new Float64Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[(h - 1 - y) * w + x] = data[y * w + x]; data = o; } for (let t = 0; t < turn; t++) { const o = new Float64Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[(w - 1 - x) * h + y] = data[y * w + x]; data = o; [w, h] = [h, w]; } return { w, h, data }; }; // as numpy's rot90, after an up-down flip
/* One barrel: both stencils in one frame, before turning. */
function barrel(h) {
  const A = flat(P.stills[h.i]), B = flat(P.stills[h.j]), at = h.p.at, ay = Math.floor(-A.h / 2), ax = Math.floor(-A.w / 2), by = Math.floor(-B.h / 2) + Math.round(at[0]), bx = Math.floor(-B.w / 2) + Math.round(at[1]), y0 = Math.min(ay, by), x0 = Math.min(ax, bx), w = Math.max(ax + A.w, bx + B.w) - x0, ht = Math.max(ay + A.h, by + B.h) - y0;
  return [[A, ay, ax], [B, by, bx]].map(([s, y, x]) => { const data = new Float64Array(w * ht); for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) data[(j + y - y0) * w + i + x - x0] = s.data[j * s.w + i]; return { w, h: ht, data }; });
}
/* lean: no gate channel. The stamp feels the clock through the wide kernel itself. The gate channel took about one unit to empty, so the stamp now has to stay open that much longer (`linger`). A stencil the stamp never looks at is left out too, so a gun has four or five channels. */
const FAR = 144, area = (reach) => { let n = 0; for (let y = -reach; y <= reach; y++) for (let x = -reach; x <= reach; x++) { const r = Math.hypot(x, y) / reach; if (r >= 0.25 && r <= 0.75) n++; } return n; }, FARAREA = area(FAR);
const trough = (k, press) => { const S = k.M.slice().sort((a, b) => a - b), n = S.length, level = S[Math.round(n * press / k.beat)]; let c = 0; for (let i = 1; i < n; i++) if (k.M[i] < level && k.M[i - 1] >= level) c++; return { level, floor: S[0] * 0.9, times: c / (n / 5 / k.beat) }; };
const widen = (m) => { m.rule.kernels = m.rule.kernels.map((k) => (k.kn === 3 && k.gn === 3 ? Object.assign({}, k, { r: FAR / 13, m: (k.m - k.s) * AREA / FARAREA + k.s }) : k)); m.wide = true; return m; };
function machine(h, { clock = 'd', press = h.p.press, units, lean = false, linger = 1, wide = false }) {
  if (wide) return widen(machine(h, { clock, press, units, lean, linger })); // wide: a ring from 36 to 108 cells, for barrels 72 cells from the clock
  if (lean) { const m = trim(machine(h, { clock, press: press + linger, units })); return m.rule.C === 4 && P.stills[h.i].shared === clock ? merge(m, clockAt(clock), press + linger) : m; }
  const g = G[h.g], p = h.p, H = 1 + p.h[0] + p.h[1], k = clockAt(clock), beat = k.beat, q = gate(k, press, beat), A = P.stills[h.i], B = P.stills[h.j], ring = (n, more) => Object.assign({ b: p.b[n].filter((v) => v >= 0), r: SIZES[p.r[n]], kn: 1, gn: 1 }, more), level = q.level / AREA;
  const kernels = [...own(g, 0), ...[2, 3].map((n) => ring(n, { m: p.m[n], s: p.m[n] / TIE, h: p.h[n - 2], c: [1, 0] })), ...[0, 1].map((n) => ring(n, { m: p.m[n], s: p.s[n], h: 1.5 * (n ? 1 - p.mix : p.mix), c: [4 + n, 1] })).filter((x) => x.h > 1e-6), { b: [1], r: 1, m: FEEL + 0.6, s: 0.6, h: 1, kn: 1, gn: 3, c: [2, 1] }, { b: [1], r: 1, m: 1e3, s: 1, h: 0.75, kn: 1, gn: 1, c: [1, 1] },
    { b: [1], r: REACH / 13, m: level + 0.05, s: 0.05, h: 1, kn: 3, gn: 3, c: [3, 2] }, ...k.kernels.map((x) => Object.assign({}, x, { c: [3, 3] })), brake(3, (k.slow * H - 1) * k.hsum), ...own(A, 4), brake(4, H - 1), ...own(B, 5), brake(5, H - 1)];
  const put = [[3, k.data, -32, -32]]; units.forEach((u) => barrel(h).forEach((s, n) => { const r = spin(s, u.turn || 0, u.flip); put.push([4 + n, r, Math.round(u.y - r.h / 2), Math.round(u.x - r.w / 2)]); }));
  let y0 = 1e9, y1 = -1e9, x0 = 1e9, x1 = -1e9; put.forEach(([, s, y, x]) => s.data.forEach((v, i) => { if (v > 1e-3) { const a = y + ((i / s.w) | 0), b = x + (i % s.w); y0 = Math.min(y0, a); y1 = Math.max(y1, a); x0 = Math.min(x0, b); x1 = Math.max(x1, b); } })); const w = x1 - x0 + 1, ht = y1 - y0 + 1, cells = Array.from({ length: 6 }, () => ({ w, h: ht, data: new Float64Array(w * ht) }));
  put.forEach(([c, s, y, x]) => s.data.forEach((v, i) => { if (v > 1e-3) { const a = y + ((i / s.w) | 0) - y0, b = x + (i % s.w) - x0; cells[c].data[a * w + b] = Math.max(cells[c].data[a * w + b], v); } }));
  return { rule: { R: 13, T: 5 / H, C: 6, kernels }, cells, H, beat, slow: k.slow, wobble: k.wobble, gate: q, glider: g.name, gliderId: g.id, mass: g.mass, clock: k.name, clockId: k.id, stencils: [A.name, B.name], stencilIds: [A.id, B.id], hub: [-y0, -x0], size: [ht, w] };
}
/* The clock and the only stencil live under one rule, so they can share a channel: three channels in all.
   The wide kernel then feels the stencils too, so the stamp opens only between the level of the clock's beat and 8% above it: a stencil weighs more than that, and does not hold the stamp open near the clock.
   A clock that peaks higher than that opens the stamp at the bottom of its swing instead, from 10% below its lowest mass up to the level that gives the wanted time.
   A creature half inside the ring counts for half, which can fall in that window, so there the ring is half as wide again (36 to 108 cells) and the barrel 72 cells away: every spot within reach of a body then sees the other body whole. */
function merge(m, k0, press) {
  const level0 = (k) => k.m - k.s, low = trough(k0, press), dip = (k) => Math.max(...k0.M) > 1.08 * level0(k) * AREA, mid = (low.level + low.floor) / 2 / FARAREA, half = (low.level - low.floor) / 2 / FARAREA;
  const [paper, stamp, clock, still] = m.cells, both = { w: clock.w, h: clock.h, data: clock.data.map((v, i) => Math.max(v, still.data[i])) };
  return Object.assign(m, { rule: Object.assign({}, m.rule, { C: 3, kernels: m.rule.kernels.filter((k) => k.c[1] !== 3).map((k) => (k.gn === 3 && k.c[0] === 2 && k.c[1] === 1 ? Object.assign({}, k, dip(k) ? { r: FAR / 13, m: mid, s: half } : { m: level0(k) * 1.04, s: level0(k) * 0.04 }) : k)).map((k) => Object.assign({}, k, { c: k.c.map((c) => Math.min(c, 2)) })) }), cells: [paper, stamp, both], shared: true });
}
function trim(m) {
  const wide = m.rule.kernels.find((k) => k.c[0] === 3 && k.c[1] === 2), keep = [0, 1, 3, 4, 5].filter((c) => c !== 5 || m.rule.kernels.some((k) => k.c[0] === 5 && k.c[1] === 1)), at = (c) => keep.indexOf(c);
  const kernels = m.rule.kernels.filter((k) => k !== wide).map((k) => (k.c[0] === 2 ? Object.assign({}, wide, { c: [3, 1] }) : k)).filter((k) => k.c.every((c) => keep.includes(c))).map((k) => Object.assign({}, k, { c: k.c.map(at) }));
  return Object.assign(m, { rule: Object.assign({}, m.rule, { C: keep.length, kernels }), cells: keep.map((c) => m.cells[c]), stencils: m.stencils.slice(0, keep.length - 3), stencilIds: m.stencilIds.slice(0, keep.length - 3), lean: true });
}
const plain = (c) => Object.assign({}, c, { cells: c.cells.map((p) => ({ w: p.w, h: p.h, data: Array.from(p.data, (v) => +v.toFixed(6)) })) });
module.exports = { machine, clockAt, gate, trough, plain, G, P, INNER, OUTER };
/* node tools/revolver.js many <results of gunrun.py on single machines> <how many>   The steadiest single barrels, set round the clock four at a time (each a quarter turn on) and, as pairs, aimed so that their streams meet. */
if (require.main === module && process.argv[2] === 'many') {
  const off = (a, b) => Math.abs(((a - b + 540) % 360) - 180), even = (r) => { const n = r.events.length, a = r.events.map((e) => e[2]), t = r.events.map((e) => e[0] % 1); return n === Math.floor(r.events[n - 1] ? r.events[n - 1][0] : 0) ? Math.max(...a.map((v) => off(v, a[0]))) + 100 * (Math.max(...t) - Math.min(...t)) * (Math.max(...t) - Math.min(...t) < 0.5) : 1e9; };
  const L = JSON.parse(fs.readFileSync(process.argv[3])).filter((r) => r.events.length >= 4 && r.left.length === 0).map((r) => Object.assign(r, { even: even(r) })).sort((a, b) => a.even - b.even), seen = new Set(), out = [], n = +process.argv[4]; let took = 0;
  for (const r of L) { const id = r.id.split(':')[0]; if (seen.has(id) || took >= n) continue; seen.add(id); took++; const clock = r.id.split(':')[1], h = r.stamp, a = r.events[r.events.length - 1][2] * Math.PI / 180, d = 48; console.log(r.id, r.glider, 'evenness', r.even.toFixed(1), 'heading', r.events.map((e) => e[2]).join(' '));
    // A quarter turn as rot90 does it takes (y, x) to (-x, y) and a heading a (y down) to a - 90 degrees. Put each barrel where its stream leads away from the clock.
    const U = [0, 1, 2, 3].map((k) => { const b = a - k * Math.PI / 2; return { y: Math.round(d * Math.sin(b)), x: Math.round(d * Math.cos(b)), turn: k }; }); out.push(Object.assign(plain(machine(h, { clock, units: U })), { id: `${r.id}:four`, stamp: h, units: U }));
    // Pairs that meet: the second barrel a quarter turn on, or mirrored; both start d from the clock and their streams cross on the far side of it or beyond.
    for (const turn of [1, 2, 3]) for (const spread of [28, 40, 52]) { const dir = a - (turn === 2 ? 0 : turn === 1 ? Math.PI / 4 : -Math.PI / 4), mid = turn === 2 ? a + Math.PI / 2 : dir; for (const s of [1, -1]) { const w = (spread * Math.PI) / 180, b1 = mid + Math.PI + s * w, b2 = mid + Math.PI - s * w, U2 = [{ y: Math.round(d * Math.sin(b1)), x: Math.round(d * Math.cos(b1)), turn: 0 }, { y: Math.round(d * Math.sin(b2)), x: Math.round(d * Math.cos(b2)), turn }]; if (Math.hypot(U2[0].y - U2[1].y, U2[0].x - U2[1].x) < 44) continue; out.push(Object.assign(plain(machine(h, { clock, units: U2 })), { id: `${r.id}:two:${turn}:${spread}:${s}`, stamp: h, units: U2 })); } } }
  fs.writeFileSync(W('gunrun-in.json'), JSON.stringify(out)); console.log(out.length, 'machines');
}
if (require.main === module && process.argv[2] === 'single') {
  const n = +process.argv[3], per = {}, L = process.argv.slice(4).flatMap((f) => JSON.parse(fs.readFileSync(f))).filter((h) => h.sure >= 0.9 && h.p.h[0] + h.p.h[1] <= 8).sort((a, b) => b.sure - a.sure || (b.score || 0) - (a.score || 0)).filter((h) => { const k = [h.g, h.i, h.j, h.gliders].join(); return (per[k] = (per[k] || 0) + 1) <= n; }), out = [];
  for (const c of Object.keys(CLOCKS)) { const k = clockAt(c), show = (q) => `level ${q.level.toFixed(2)} opens ${q.times.toFixed(2)} a beat, give ${q.give.toFixed(3)}`; console.log(k.name, 'slow', k.slow, 'beat', k.beat.toFixed(2), 'swing', k.swing.toFixed(3), 'wobble', k.wobble.toFixed(4), '| 12 units:', show(gate(k, 12, k.beat)), '| 4 units:', show(gate(k, 4, k.beat))); }
  L.forEach((h, i) => { for (const clock of Object.keys(CLOCKS)) out.push(Object.assign(plain(machine(h, { clock, units: [{ y: 0, x: 48 }] })), { id: `${i}:${clock}`, stamp: h })); }); fs.writeFileSync(W('gunrun-in.json'), JSON.stringify(out)); console.log(out.length, 'machines,', Math.max(...out.map((c) => c.rule.kernels.length)), 'kernels at most');
}
/* node tools/revolver.js meet <results of gunrun.py on single machines> <ids, comma separated> [step between misses] [ways round, such as 3,1,1m] [lowest,highest miss]   Two barrels of one clock whose streams meet: all seven ways round, and every sideways miss. */
if (require.main === module && process.argv[2] === 'meet') {
  const ids = process.argv[4].split(','), every = +process.argv[5] || 2, ways = process.argv[6] && process.argv[6].split(','), [low, high] = (process.argv[7] || '-18,18').split(',').map(Number), out = [], turnV = ([y, x], k, f) => { if (f) y = -y; for (let i = 0; i < k; i++) [y, x] = [-x, y]; return [y, x]; };
  for (const r of JSON.parse(fs.readFileSync(process.argv[3])).filter((q) => ids.includes(q.id))) {
    const e = r.events[r.events.length - 1], a = (e[2] * Math.PI) / 180, beat = r.beat * 5, E = r.events.slice(-3), at = E.map((q) => ({ t: q[5], y: q[3], x: q[4] })), v = [Math.sin(a) * 1.136, Math.cos(a) * 1.136], c = [Math.floor((r.dish - r.size[0]) / 2) + r.hub[0], Math.floor((r.dish - r.size[1]) / 2) + r.hub[1] + 48]; // the single barrel sat 48 to the right of the clock
    const from = [at[2].y - c[0], at[2].x - c[1]], o = (back) => [from[0] - v[0] * back, from[1] - v[1] * back], gone = Math.hypot(...from) / 1.136; let n = 0;
    for (const flip of [0, 1]) for (let turn = 0; turn < 4; turn++) { if ((!flip && !turn) || (ways && !ways.includes(turn + (flip ? 'm' : '')))) continue; const w = turnV(v, turn, flip), d = [w[0] - v[0], w[1] - v[1]], q = Math.hypot(...d); if (q < 0.2) continue; const side = [-d[1] / q, d[0] / q], dist = 1.136 * gone;
      for (let miss = low; miss <= high; miss += every) { let best = null; // travel until they meet, and where the first barrel stands, so that both stand on the flat of the ring and clear of each other
        for (let run = 40; run <= 90; run += 5) { const p = o((dist - run) / 1.136), z = turnV(p, turn, flip), D = [p[0] - z[0] + side[0] * miss, p[1] - z[1] + side[1] * miss], far = Math.hypot(...D); if (far < 46 || far > 110) continue; for (let k = 0; k < 72; k++) { const b = (k * Math.PI) / 36; for (const rad of [42, 48, 54]) { const c1 = [rad * Math.sin(b), rad * Math.cos(b)], c2 = [c1[0] + D[0], c1[1] + D[1]], r2 = Math.hypot(...c2); if (r2 < 40 || r2 > 56) continue; const m = [c1[0] + p[0], c1[1] + p[1]], cost = Math.abs(rad - 48) + Math.abs(r2 - 48) + 0.3 * Math.abs(run - 55) + 0.15 * Math.hypot(...m); if (!best || cost < best.cost) best = { cost, run, U: [{ y: Math.round(c1[0]), x: Math.round(c1[1]), turn: 0, flip: 0 }, { y: Math.round(c2[0]), x: Math.round(c2[1]), turn, flip }] }; } } }
        if (!best) continue; const clock = r.id.split(':')[1]; n++; out.push(Object.assign(plain(machine(r.stamp, { clock, units: best.U })), { id: `${r.id}:meet:${turn}${flip ? 'm' : ''}:${miss}`, stamp: r.stamp, units: best.U, heads: [e[2], (Math.atan2(w[0], w[1]) * 180) / Math.PI] })); } }
    console.log(r.id, r.glider, n, 'arrangements');
  }
  fs.writeFileSync(W('gunrun-in.json'), JSON.stringify(out));
}
/* node tools/revolver.js prove work/revolver-list.json   The bar for listing: judged a gun over 600 units of the glider's own time, again from 10% noise, and over 2,000 units, and in each of these every barrel (or every meeting) must have fired on every beat.
   Also tried on a grid 1.5 times as fine, which is not required. The list holds {id, kind, clock, stamp, units, per: bodies that should leave at each beat}. Keeps work/revolver-proof.json; tools/build-guns.js lists what passed. */
// Wide guns need the larger dish: in one of 256 cells their gliders reach the edge before they have let go of the stencils, and are wiped away together with them.
if (require.main === module && process.argv[2] === 'prove') (async () => {
  const { Pool } = require('./pool.js'), F = W('revolver-proof.json'), done = fs.existsSync(F) ? JSON.parse(fs.readFileSync(F)) : {}, pool = new Pool(), t0 = Date.now(), save = () => fs.writeFileSync(F, JSON.stringify(done));
  const run = (c, o, q) => pool.run('study', { rule: c.rule, cells: c.cells, f: o.f || 1, noise: o.noise, opt: { barrels: q.per, N: o.f > 1 || q.wide ? 512 : 256, time: Math.round(o.time * c.H), quick: Math.round(200 * c.H), span: Math.round(80 * c.H) } }).catch((e) => ({ kind: 'error', why: String(e) }));
  const full = (v, per) => v.kind === 'gun' && (per === 1 || (v.streams.length === per && Math.max(...v.streams.map((s) => s.shots)) - Math.min(...v.streams.map((s) => s.shots)) <= 1)), say = (l, v) => `${l} ${v.kind}${v.shots ? ` ${v.streams ? v.streams.map((s) => s.shots).join('+') : v.shots}` : ''}${v.jitter !== undefined ? ' j' + v.jitter.toFixed(3) : ''}${v.kind === 'none' ? ` (${v.why})` : ''}`;
  await Promise.all(JSON.parse(fs.readFileSync(process.argv[3])).filter((q) => !done[q.id]).map(async (q) => {
    const m = machine(q.stamp, q), c = Object.assign({}, m, { cells: m.cells.map(core.encodeRLE) }), r = { q, c, tests: {} }; r.tests.plain = await run(c, { time: 600 }, q);
    if (full(r.tests.plain, q.per)) { r.tests.noise = await run(c, { time: 600, noise: 0.1 }, q); if (full(r.tests.noise, q.per)) { [r.long, r.tests.finer] = await Promise.all([run(c, { time: 2000 }, q), run(c, { time: 420, f: 1.5, noise: 0.02 }, q)]); r.ok = full(r.long, q.per); } }
    done[q.id] = r; save(); console.log(r.ok ? 'GUN ' : '    ', q.id, c.glider, '|', Object.entries(r.tests).map(([l, v]) => say(l, v)).join(', '), r.long ? '| ' + say('long', r.long) : '', `${(Date.now() - t0) / 1e3 | 0} s`);
  })); pool.close(); console.log(Object.values(done).filter((r) => r.ok).length, 'of', Object.keys(done).length, 'proved');
})();
/* node tools/revolver.js more work/gunrun-pos.json <results of meet, comma separated> <ids>   Builds on meetings that already work, and writes work/gunrun-in.json for gunrun.py:
   wheel: the same pair of barrels again, half a turn round the clock, so that two merged streams leave.  third: one more barrel, aimed at the merged glider. */
if (require.main === module && process.argv[2] === 'more') {
  const J = (f) => JSON.parse(fs.readFileSync(f)), all = process.argv[4].split(',').flatMap(J), ids = process.argv[5].split(','), one = new Map(J(process.argv[3]).map((r) => [r.id, r])), out = [], turnV = ([y, x], k, f) => { if (f) y = -y; for (let i = 0; i < k; i++) [y, x] = [-x, y]; return [y, x]; }, SP = 1.136;
  const apart = (U) => Math.min(...U.flatMap((a, i) => U.slice(i + 1).map((b) => Math.hypot(a.y - b.y, a.x - b.x)))), hub = (r) => [0, 1].map((i) => Math.floor((r.dish - r.size[i]) / 2) + r.hub[i]), add = (r, id, kind, per, U) => { const clock = r.id.split(':')[1]; out.push(Object.assign(plain(machine(r.stamp, { clock, units: U })), { id, kind, per, clock, stamp: r.stamp, units: U })); };
  for (const id of ids) {
    const r = all.find((q) => q.id === id), s = one.get(id.split(':').slice(0, 2).join(':')); if (!r || !s) { console.log('missing', id); continue; }
    const wheel = r.units.concat(r.units.map((u) => { const [y, x] = turnV([u.y, u.x], 2, 0); return { y, x, turn: (u.turn + 2) % 4, flip: u.flip }; })); if (apart(wheel) >= 28) add(r, id + ':wheel', 'wheel', 2, wheel); else console.log(id, 'wheel too tight', apart(wheel).toFixed(0));
    // Where the merged glider and a lone one are, by the time since the start of the beat, both seen from the clock (the lone barrel stood 48 to the right).
    const last = (q) => q.events[q.events.length - 1], track = (q, off) => { const e = last(q), h = hub(q), a = (e[2] * Math.PI) / 180; return { t: (e[0] % 1) * q.beat, p: [e[3] - h[0], e[4] - h[1] - off], v: [Math.sin(a) * SP, Math.cos(a) * SP] }; }, F = track(r, 0), S = track(s, 48), at = (T, t) => [T.p[0] + T.v[0] * (t - T.t), T.p[1] + T.v[1] * (t - T.t)], of = (u, t) => { const o = turnV(at(S, t), u.turn, u.flip); return [u.y + o[0], u.x + o[1]]; }; let n = 0, merge = 0, close = 1e9;
    for (let t = S.t - 130; t < S.t + 20; t++) { const [a, b] = r.units.map((u) => of(u, t)), d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d < close) { close = d; merge = t; } } // the first two meet here; the third must come after it
    for (const flip of [0, 1]) for (let turn = 0; turn < 4; turn++) { const w = turnV(S.v, turn, flip), d = [w[0] - F.v[0], w[1] - F.v[1]], q = Math.hypot(...d); if (q < 0.5) continue; const side = [-d[1] / q, d[0] / q];
      for (const miss of [-14, -12, -10, -8, -6, 6, 8, 10, 12, 14]) { let best = null; for (let t = merge + 12; t <= F.t; t += 2) { const m = at(F, t), o = turnV(at(S, t), turn, flip), U = { y: Math.round(m[0] - o[0] + side[0] * miss), x: Math.round(m[1] - o[1] + side[1] * miss), turn, flip }, rad = Math.hypot(U.y, U.x); if (rad < 41 || rad > 55 || Math.hypot(...m) > 92 || apart(r.units.concat(U)) < 28) continue; if (r.units.some((u) => { for (let q = t - 70; q < Math.min(t, merge); q += 3) { const a = of(u, q), b = of(U, q); if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 26) return true; } return false; })) continue; const cost = Math.abs(rad - 48) + 0.1 * Math.hypot(...m); if (!best || cost < best.cost) best = { cost, U }; }
        if (best) { n++; add(r, `${id}:third:${turn}${flip ? 'm' : ''}:${miss}`, 'third', 1, r.units.concat(best.U)); } } }
    console.log(id, n, 'ways to add a third; the first two pass within', close.toFixed(1), 'cells,', (F.t - merge).toFixed(0), 'units before the merged glider was seen');
  }
  fs.writeFileSync(W('gunrun-in.json'), JSON.stringify(out)); console.log(out.length, 'machines');
}
/* node tools/revolver.js fine <n of each family> <stamps...>   Single barrels redrawn on a grid 1.5 times as fine, for gunrun.py on a dish of 336: a quick look at which stamps could work at other resolutions. */
if (require.main === module && process.argv[2] === 'fine') {
  const n = +process.argv[3], per = {}, L = process.argv.slice(4).flatMap((f) => JSON.parse(fs.readFileSync(f))).filter((h) => { const k = [h.g, h.i, h.j, h.gliders].join(); return (per[k] = (per[k] || 0) + 1) <= n; });
  const out = L.map((h, i) => { const m = machine(h, { clock: 'd', units: [{ y: 0, x: 48, turn: 0 }] }), R = Math.round(m.rule.R * 1.5), c = Object.assign({}, m, { rule: Object.assign({}, m.rule, { R }), cells: m.cells.map((p) => core.resample(p, R / m.rule.R)), mass: m.mass * (R / m.rule.R) ** 2 }); return Object.assign(plain(c), { id: `${i}:d`, stamp: h }); });
  fs.writeFileSync(W('gunrun-in.json'), JSON.stringify(out)); console.log(out.length, 'machines on a finer grid');
}
/* node tools/revolver.js near <n> <size of change> <seed> <file with stamps in it> <ids or numbers>   Close variations of a stamp, each as a single barrel on the usual grid (work/gunrun-in.json) and on one 1.5 times as fine (work/gunrun-in-fine.json). tools/bothgrids.py runs both and ranks them. */
if (require.main === module && process.argv[2] === 'near') {
  const [n, size, seed] = process.argv.slice(3, 6).map(Number), J = JSON.parse(fs.readFileSync(process.argv[6])), pick = process.argv[7].split(',').map((k) => { const q = J.find((r) => r.id === k) || J[+k]; return q.stamp || q; }), u = core.rng(seed), out = [], finer = [];
  for (let i = 0; i < n; i++) {
    const h = JSON.parse(JSON.stringify(pick[i % pick.length])), p = h.p, z = () => Math.exp(size * u.normal()); if (i >= pick.length) { for (const k of ['m', 's', 'h']) p[k] = p[k].map((v) => v * z()); p.press *= z(); p.at = p.at.map((v) => v + 13 * size * u.normal()); p.b = p.b.map((row) => row.map((v) => (v < 0 ? v : Math.min(1, Math.max(0, v + size * u.normal()))))); }
    const m = machine(h, { clock: 'd', units: [{ y: 0, x: 48, turn: 0 }] }), R = Math.round(m.rule.R * 1.5), f = R / m.rule.R, x = { id: `${i}:d`, stamp: h };
    out.push(Object.assign(plain(m), x)); finer.push(Object.assign(plain(Object.assign({}, m, { rule: Object.assign({}, m.rule, { R }), cells: m.cells.map((q) => core.resample(q, f)), mass: m.mass * f * f })), x));
  }
  fs.writeFileSync(W('gunrun-in.json'), JSON.stringify(out)); fs.writeFileSync(W('gunrun-in-fine.json'), JSON.stringify(finer)); console.log(out.length, 'variations');
}
/* node tools/revolver.js lean <ids in work/revolver-proof.json, or stamp files> [lingers]   The same guns without a gate channel, with several times for the stamp to stay open. A stencil that counts for less than 1% is dropped. */
if (require.main === module && process.argv[2] === 'lean') {
  const D = read('revolver-proof.json'), L = process.argv[3].split(',').flatMap((k) => (D[k] ? [{ id: k, clock: process.argv[5] || D[k].q.clock, stamp: D[k].q.stamp, units: D[k].q.units }] : JSON.parse(fs.readFileSync(k)).filter((h, i, all) => all.slice(0, i).filter((v) => v.i === h.i && v.g === h.g && v.gliders === h.gliders).length < 4).map((h, i) => ({ id: `${k.match(/\d+/)}-${i}`, clock: process.argv[5] || P.stills[h.i].shared || 'd', stamp: h, units: [{ y: 0, x: 48, turn: 0 }] })).filter((q) => q.stamp.p.mix > 0.99))), out = [];
  for (const q of L) for (const linger of (process.argv[4] || '0.4,0.8,1.2,1.6').split(',').map(Number)) { const stamp = JSON.parse(JSON.stringify(q.stamp)); if (stamp.p.mix > 0.99) stamp.p.mix = 1; out.push(Object.assign(plain(machine(stamp, { clock: q.clock, units: q.units, lean: true, linger })), { id: `${q.id}|${linger}`, stamp, units: q.units, clockKey: q.clock, linger })); }
  fs.writeFileSync(W('gunrun-in.json'), JSON.stringify(out)); console.log(out.length, 'machines,', out.map((c) => c.rule.C + ' channels').filter((v, i, a) => a.indexOf(v) === i).join(', '));
}
/* node tools/revolver.js three <stamp file> <numbers as in `lean`> [linger]   Guns of three channels with one barrel, and with two on opposite sides of the clock: 96 cells apart, so that neither barrel feels the other. */
if (require.main === module && process.argv[2] === 'three') {
  const D = +(process.argv[6] || 48), all = JSON.parse(fs.readFileSync(process.argv[3])).filter((h, i, a) => a.slice(0, i).filter((v) => v.i === h.i && v.g === h.g && v.gliders === h.gliders).length < 4), out = [];
  for (const n of process.argv[4].split(",").map(Number)) for (const linger of (process.argv[5] || "1.2").split(",").map(Number)) for (const [tag, units] of [['one', [{ y: 0, x: D, turn: 0, flip: 0 }]], ['two', [{ y: 0, x: D, turn: 0, flip: 0 }, { y: 0, x: -D, turn: 2, flip: 0 }]], ['twoB', [{ y: 0, x: -D, turn: 0, flip: 0 }, { y: 0, x: D, turn: 2, flip: 0 }]]]) out.push(Object.assign(plain(machine(all[n], { clock: P.stills[all[n].i].shared, units, lean: true, linger })), { id: `${n}:${tag}|${linger}`, stamp: all[n], units, linger, clockKey: P.stills[all[n].i].shared }));
  fs.writeFileSync(W('gunrun-in.json'), JSON.stringify(out)); console.log(out.length, 'machines of', out[0].rule.C, 'channels');
}
/* node tools/revolver.js fast <ids in work/revolver-proof.json> <clocks, such as d3,d4,d5>   Proved guns with a faster clock: how soon can the next glider follow? */
if (require.main === module && process.argv[2] === 'fast') {
  const D = read('revolver-proof.json'), out = [];
  for (const id of process.argv[3].split(',')) for (const clock of process.argv[4].split(',')) { const q = D[id].q; try { out.push(Object.assign(plain(machine(q.stamp, Object.assign({}, q, { clock }))), { id: `${id}|${clock}`, stamp: q.stamp, units: q.units, clockKey: clock, linger: q.linger, lean: q.lean, kind: q.kind, per: q.per, fires: q.fires })); } catch (e) { console.log(id, clock, String(e.message)); } }
  fs.writeFileSync(W('gunrun-in.json'), JSON.stringify(out)); console.log(out.length, 'machines;', out.map((c) => c.id.split('|')[1] + ' beat ' + c.beat.toFixed(1)).filter((v, i, a) => a.indexOf(v) === i).join(', '));
}
/* node tools/revolver.js climb <results of gunrun.py or a file of stamps> <n> <seed>   Variations of three-channel guns with one barrel, bred on what the whole gun fires: a glider must get away before the next beat.
   Score: the share of beats on which one glider left on the main heading, less whatever else left or stayed. Keeps the best 12 in work/three-best.json. */
if (require.main === module && process.argv[2] === 'climb') {
  const n = +process.argv[4], u = core.rng(+process.argv[5]), F = W('three-best.json'), src = JSON.parse(fs.readFileSync(process.argv[3])), copy = (v) => JSON.parse(JSON.stringify(v)), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let pool = src[0].stamp ? src.map((r) => { const E = r.events, by = E.map((e) => E.filter((q) => Math.abs(((q[2] - e[2] + 540) % 360) - 180) < 25 && Math.abs(q[1] - 1) < 0.2)), S = by.sort((a, b) => b.length - a.length)[0] || [], beats = new Set(S.map((e) => Math.round(e[0]))).size; return { stamp: r.stamp, linger: r.linger, score: beats - 0.5 * (E.length - S.length) - (r.left.reduce((a, v) => a + v, 0) > 5 ? 2 : 0) }; }) : src.map((h) => ({ stamp: h, linger: -0.6, score: -9 }));
  if (src[0].stamp && fs.existsSync(F)) pool = pool.concat(read('three-best.json')); pool.sort((a, b) => b.score - a.score); const best = pool.slice(0, 12); if (src[0].stamp) { fs.writeFileSync(F, JSON.stringify(best)); console.log('best', best.map((b) => b.score).join(' ')); }
  const D = 72, out = []; for (let i = 0; out.length < n && i < 4 * n; i++) {
    const b = best[Math.floor(best.length * u() * u())], h = copy(b.stamp), p = h.p, g = [0.01, 0.03, 0.08, 0.2][Math.floor(u() * 4)]; for (const k of ['m', 's', 'h']) p[k] = p[k].map((v) => v * Math.exp(g * u.normal())); p.b = p.b.map((r) => r.map((v) => (v >= 0 && u() < 0.4 ? clamp(v + 2 * g * u.normal(), 0, 1) : v))); if (u() < 0.1) { const j = Math.floor(u() * p.r.length); p.r[j] = clamp(p.r[j] + (u() < 0.5 ? -1 : 1), 0, 6); }
    const linger = clamp(b.linger + 0.5 * u.normal(), 0.8 - p.press, 5 - p.press); try { out.push(Object.assign(plain(machine(h, { clock: P.stills[h.i].shared, units: [{ y: 0, x: D, turn: 0, flip: 0 }], lean: true, linger })), { id: 'c' + i, stamp: h, linger, clockKey: P.stills[h.i].shared })); } catch (e) { /* no such opening time */ }
  }
  fs.writeFileSync(W('climb-in.json'), JSON.stringify(out));
}
/* node tools/revolver.js eight <id of a proved gun with four barrels> [clock] [distances] [angles]   Distances of 60 or more use the wide ring. Adds the mirror images of its four barrels, at several distances from the clock and angles round it (run with gunrun.py on a dish of 320). */
if (require.main === module && process.argv[2] === 'eight') {
  const q = read('revolver-proof.json')[process.argv[3]].q, clock = process.argv[4] || q.clock, out = [], turn = (u, a) => [u.y * Math.cos(a) + u.x * Math.sin(a), -u.y * Math.sin(a) + u.x * Math.cos(a)], u0 = q.units[0], far0 = Math.hypot(u0.y, u0.x), at0 = Math.atan2(u0.y, u0.x);
  for (const far of (process.argv[5] || '48,58').split(',').map(Number)) for (const deg of (process.argv[6] || '0,45,90,135,180,225,270,315').split(',').map(Number)) {
    const wide = far >= 60, four = q.units.map((u) => Object.assign({ flip: 0 }, u, wide ? { y: Math.round(u.y * 1.5), x: Math.round(u.x * 1.5) } : {})), more = [0, 1, 2, 3].map((t) => { const a = at0 + (deg * Math.PI) / 180, p = { y: far * Math.sin(a), x: far * Math.cos(a) }; let y = p.y, x = p.x; for (let i = 0; i < t; i++) { const d = q.units[1].y * u0.x - q.units[1].x * u0.y > 0 ? 1 : -1; [y, x] = d > 0 ? [x, -y] : [-x, y]; } return { y: Math.round(y), x: Math.round(x), turn: t, flip: 1 }; });
    out.push(Object.assign(plain(machine(q.stamp, { clock, press: q.press, units: four.concat(more), lean: q.lean, linger: q.linger, wide })), { id: `${far}/${deg}`, stamp: q.stamp, units: four.concat(more), wide, press: q.press, clockKey: clock, linger: q.linger, lean: q.lean }));
  }
  fs.writeFileSync(W('gunrun-in.json'), JSON.stringify(out)); console.log(out.length, 'machines with', out[0].units.length, 'barrels');
}
/* node tools/revolver.js pairs <id of a proved gun whose two gliders merge> [how many] [seed]   Two or four copies of that pair round one clock, on the wide ring. The pair keeps its shape, and all barrels open together, so its gliders meet wherever it stands (run with gunrun.py on a dish of 400). */
if (require.main === module && process.argv[2] === 'pairs') {
  const q = read('revolver-proof.json')[process.argv[3]].q, u = core.rng(+process.argv[5] || 1), [a, b] = q.units, D = { y: b.y - a.y, x: b.x - a.x }, out = [], rot = (p, k) => { let { y, x } = p; for (let i = 0; i < k; i++) [y, x] = [-x, y]; return { y, x, turn: ((p.turn || 0) + k) % 4, flip: p.flip || 0 }; }, want = +process.argv[4] || 24;
  for (const [n, turns] of [[2, [0, 2]], [4, [0, 1, 2, 3]]]) for (let i = 0, k = 0; i < 40000 && k < want / 2; i++) {
    const at = (process.argv[6] || '').split(';').filter(Boolean).map((v) => v.split(',').map(Number)), r = 59 + 27 * u(), t = 2 * Math.PI * u(), p = at.length ? { y: at[k % at.length][0], x: at[k % at.length][1], turn: a.turn, flip: a.flip } : { y: Math.round(r * Math.sin(t)), x: Math.round(r * Math.cos(t)), turn: a.turn, flip: a.flip }, p2 = { y: p.y + D.y, x: p.x + D.x, turn: b.turn, flip: b.flip }, r2 = Math.hypot(p2.y, p2.x); if (r2 < 59 || r2 > 86) continue; // so that every stamp, and the whole clock seen from it, lies within the flat part of the ring
    const nudge = (v) => Object.assign({}, v, { y: v.y + 1e-6, x: v.x + 1e-6 }), U = turns.flatMap((w) => [rot(nudge(p), w), rot(nudge(p2), w)]) /* the nudge makes halves of a cell round the same way in every copy, so that the copies are exact turns: a pair one cell out of place no longer merges */, apart = Math.min(...U.flatMap((c, m) => U.slice(m + 1).map((d) => Math.hypot(c.y - d.y, c.x - d.x)))); if (apart < 46) continue;
    out.push(Object.assign(plain(machine(q.stamp, { clock: q.clock, press: q.press, units: U, lean: true, linger: q.linger || 0.8, wide: true })), { id: `${n}/${p.y},${p.x}`, per: n, stamp: q.stamp, units: U, clockKey: q.clock, linger: q.linger || 0.8, lean: true, wide: true, press: q.press })); k++;
  }
  fs.writeFileSync(W('gunrun-in.json'), JSON.stringify(out)); console.log(out.length, 'machines;', [2, 4].map((n) => out.filter((c) => c.per === n).length + ' with ' + n + ' pairs').join(', '));
}

/* node tools/revolver.js designs   Plain arrangements of the proved stamps, none of them with a gate: one barrel, a fan of three, and batteries whose barrels all face one way, so that a formation leaves at each beat. */
if (require.main === module && process.argv[2] === 'designs') {
  const D = read('revolver-proof.json'), out = [], set = [['orb', 'lean:o17:d:four|0.8'], ['scu', 'lean:s24:d:four|0.8'], ['twin', 'lean:o18:d:pair|1.6']], at = (r, deg, turn = 0, flip = 0) => ({ y: Math.round(r * Math.sin(deg * Math.PI / 180)) + 1e-6, x: Math.round(r * Math.cos(deg * Math.PI / 180)) + 1e-6, turn, flip });
  const put = (id, kind, per, q, units, more = {}) => out.push(Object.assign(plain(machine(q.stamp, Object.assign({ clock: q.clock, units, lean: true, linger: q.linger }, more))), { id, kind, stamp: q.stamp, units, clockKey: q.clock, linger: q.linger, per, wide: !!more.wide }));
  for (const [n, id] of set) {
    const q = D[id].q, u = q.units; if (n !== 'twin') { put(n + ':one', 'one', 1, q, [u[0]]); put(n + ':fan', 'fan', 3, q, u.slice(0, 3)); }
    for (const [r, wide] of [[48, false], [72, true]]) for (const [tag, degs] of [['pairA', [0, 180]], ['pairB', [90, 270]], ['pairC', [45, 225]], ['pairD', [135, 315]], ['row3', [0, 120, 240]], ['row3b', [60, 180, 300]], ['row4', [45, 135, 225, 315]], ['row4b', [0, 90, 180, 270]]]) put(`${n}:${tag}:${r}`, 'battery', degs.length, q, degs.map((d) => at(r, d)), { wide });
  }
  fs.writeFileSync(W('gunrun-in.json'), JSON.stringify(out)); console.log(out.length, 'machines');
}
