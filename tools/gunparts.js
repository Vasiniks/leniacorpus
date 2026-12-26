/* Parts for tools/gunpair.py: creatures that hold their place and keep a beat (sources), creatures that swim in small circles (also sources, marked round), and creatures that travel straight (gliders).
   node tools/gunparts.js   Writes work/gunparts.json, everything redrawn at R = 13, T = 10. */
// With the word clock it writes work/gunclock-parts.json for tools/gunclock.py. With the word anvils it only adds creatures that sit still and keep one form, for tools/gunstamp.py.
const fs = require('fs'), path = require('path'), core = require('../src/core.js'), { creatures } = require('../data/multichannel.js'), R0 = 13;
const one = creatures.filter((c) => c.traits && c.rule.R > 4 && c.rule.T >= 5 && c.rule.T <= 20 && c.rule.kernels.length <= 3 && c.rule.kernels.every((k) => !k.c[0] && !k.c[1] && k.gn < 3 && k.kn < 3));
const part = (c, f) => { const p = core.resample(core.decodeCells(c.cells)[0], (f * R0) / c.rule.R), h = c.rule.kernels.reduce((a, k) => a + k.h, 0); return { id: c.id, name: c.name, f, period: c.traits.period, spin: c.traits.spin, movement: c.traits.movement, w: p.w, h: p.h, P: Array.from(p.data, (v) => +v.toFixed(3)), k: c.rule.kernels.map((k) => ({ b: k.b, m: k.m, s: k.s, h: k.h / h, r: k.r * f, kn: k.kn, gn: k.gn })) }; };
/* It must still be itself at this size and time step: same place or same heading, one body, mass steady. */
function lives(p, moves, round) {
  const N = 128, rule = { R: R0, T: 10, C: 1, kernels: p.k.map((k) => Object.assign({ c: [0, 0] }, k)) }, sim = new core.Sim(N, rule); if (Math.max(p.w, p.h) > 58) return null; sim.place([{ w: p.w, h: p.h, data: p.P }]);
  const mass = () => sim.A[0].reduce((a, v) => a + v, 0), at = () => { let cx = 0, sx = 0, cy = 0, sy = 0; sim.A[0].forEach((v, i) => { if (v) { const x = ((i % N) * 2 * Math.PI) / N, y = (Math.floor(i / N) * 2 * Math.PI) / N; cx += v * Math.cos(x); sx += v * Math.sin(x); cy += v * Math.cos(y); sy += v * Math.sin(y); } }); return [(Math.atan2(sx, cx) * N) / 2 / Math.PI, (Math.atan2(sy, cy) * N) / 2 / Math.PI]; };
  const L = [], X = []; for (let t = 0; t < 120; t++) { for (let i = 0; i < 10; i++) sim.step(); L.push(mass()); X.push(at()); if (L[t] < 5) return null; }
  const late = L.slice(60), mu = late.reduce((a, b) => a + b, 0) / 60; if (Math.max(...late) > 1.6 * mu || Math.min(...late) < 0.5 * mu) return null; let path = [0, 0]; for (let t = 61; t < 120; t++) for (const i of [0, 1]) { let d = X[t][i] - X[t - 1][i]; d -= N * Math.round(d / N); path[i] += d; }
  const v = Math.hypot(...path) / 59 / R0; if (round) { const xs = [0, 1].map((i) => { let q = 0, lo = 0, hi = 0; for (let t = 21; t < 120; t++) { let d = X[t][i] - X[t - 1][i]; q += d - N * Math.round(d / N); lo = Math.min(lo, q); hi = Math.max(hi, q); } return (hi - lo) / R0; }); if (Math.max(...xs) > 3.2 || Math.max(...xs) < 0.15) return null; return { mass: mu, v, beat: 0.1, round: Math.max(...xs) }; } return (moves ? v > 0.12 : v < 0.01) ? { mass: mu, v, beat: Math.sqrt(late.reduce((a, b) => a + (b - mu) ** 2, 0) / 60) / mu } : null;
}
if (process.argv[2] === 'anvils') {
  const f = path.join(__dirname, '../work/gunparts.json'), all = JSON.parse(fs.readFileSync(f)), seen = {}; all.anvils = [];
  for (const c of one.filter((c) => c.traits.movement === 'stationary' && c.traits.massCV < 0.004 && c.traits.mass < 4)) { const k = c.name.split(' ')[0]; if ((seen[k] = (seen[k] || 0) + 1) > 2) continue; const p = part(c, 1), l = lives(p, false); if (l && l.beat < 0.004) all.anvils.push(Object.assign(p, l)); if (all.anvils.length >= 30) break; }
  fs.writeFileSync(f, JSON.stringify(all)); all.anvils.forEach((s) => console.log('A', s.id, s.name, s.mass.toFixed(0), s.beat.toFixed(4))); process.exit();
}
if (process.argv[2] === 'still') { // every still creature small enough to be a stencil, for `python3 tools/gunclock.py hold`, which keeps those that never drift
  const L = one.filter((c) => c.traits.movement === 'stationary' && c.traits.massCV < 0.01 && c.traits.gyradius < 1.3).map((c) => part(c, 1)).filter((p) => Math.max(p.w, p.h) <= 58); fs.writeFileSync(path.join(__dirname, '../work/gunclock-still.json'), JSON.stringify(L)); console.log(L.length, 'to test'); process.exit();
}
if (process.argv[2] === 'clock') { // for tools/gunclock.py: still creatures as stencils, and creatures that beat in place as clocks
  const seen = {}, out = { stills: [], clocks: [] }, f = path.join(__dirname, '../work/gunclock-parts.json');
  for (const c of one.filter((c) => c.traits.movement === 'stationary' && c.traits.massCV < 0.01 && c.traits.gyradius < 1.1)) { const k = c.name.split(' ')[0]; if ((seen[k] = (seen[k] || 0) + 1) > 3) continue; const p = part(c, 1), l = lives(p, false); if (l && l.beat < 0.01) out.stills.push(Object.assign(p, l)); }
  for (const c of one.filter((c) => c.traits.movement === 'stationary' && c.traits.period && c.traits.massCV > 0.01)) for (const g of [0.7, 1]) { const p = part(c, g), l = lives(p, false); if (l && l.beat > 0.01) out.clocks.push(Object.assign(p, l)); }
  fs.writeFileSync(f, JSON.stringify(out)); console.log(out.stills.length, 'stencils', out.clocks.length, 'clocks'); out.clocks.forEach((s) => console.log('C', s.id, s.f, s.name, 'beat', s.beat.toFixed(3), 'every', s.period)); process.exit();
}
const take = (list, n) => { const seen = {}; return list.filter((c) => { const k = c.name.split(' ')[0]; return (seen[k] = (seen[k] || 0) + 1) <= 2; }).slice(0, n); }, out = { sources: [], gliders: [] };
for (const c of take(one.filter((c) => /spinning|stationary/.test(c.traits.movement) && (c.traits.period || c.traits.movement === 'spinning' || c.traits.massCV > 0.01)), 150)) { const p = part(c, 1), l = lives(p, false); if (l) out.sources.push(Object.assign(p, l)); }
for (const c of one.filter((c) => c.traits.movement === 'circling')) for (const f of [0.7, 1]) { const p = part(c, f), l = lives(p, false, true); if (l) out.sources.push(Object.assign(p, l)); }
for (const c of take(one.filter((c) => c.traits.movement === 'straight' && c.traits.mass < 1.6), 60)) for (const f of [0.7, 1]) { const p = part(c, f), l = lives(p, true); if (l) out.gliders.push(Object.assign(p, l)); }
fs.writeFileSync(path.join(__dirname, '../work/gunparts.json'), JSON.stringify(out)); console.log(out.sources.length, 'sources', out.gliders.length, 'gliders'); out.sources.filter((s) => s.round).forEach((s) => console.log('S', s.id, s.f, s.name, 'circle', s.round.toFixed(2), 'R across, mass', s.mass.toFixed(0))); out.gliders.forEach((s) => console.log('G', s.id, s.f, s.name, 'mass', s.mass.toFixed(0), 'v', s.v.toFixed(2)));
