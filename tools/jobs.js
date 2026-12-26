/* Work units run by the pool. Each takes and returns plain JSON. */
const core = require('../src/core.js');
const M = require('../src/measure.js');
const { mutate } = require('./mutate.js');

const enc = (ps) => ps.map(core.encodeRLE);
const strip = (r, cells) => (r.ok ? { ok: true, traits: r.traits, cells: cells ? enc(r.settled) : undefined } : { ok: false, reason: r.reason, at: r.at });

function observe({ rule, cells, opt }) { return strip(M.observe(rule, core.decodeCells(cells), opt), true); }

/* The same creature redrawn at resolution R2 (and optionally rotated, or with finer time steps). */
function rescaled({ rule, cells, R2, angle = 0, T2, noise = 0, seed = 1, window = 40, maxN = 512 }) {
  const r = core.normaliseRule(rule), f = (R2 || r.R) / r.R;
  let ps = core.decodeCells(cells).map((p) => core.resample(p, f));
  if (angle) ps = ps.map((p) => core.rotatePattern(p, angle));
  if (noise) { const u = core.rng(seed); ps.forEach((p) => { for (let i = 0; i < p.data.length; i++) if (p.data[i] > 0) p.data[i] = Math.min(1, Math.max(0, p.data[i] * (1 + noise * (2 * u() - 1)))); }); }
  const N = core.gridFor(ps, R2 || r.R, 1.5);
  if (N > maxN) return { ok: false, reason: 'too large' };
  return strip(M.observe(Object.assign({}, r, { R: R2 || r.R, T: T2 || r.T }), ps, { N, window }));
}

/* Breed one candidate from a parent and observe it. */
function candidate({ parent, mate, seed, multi, big, N = 128 }) {
  const u = core.rng(seed), child = mutate(parent, mate, u, multi, big);
  if (!child) return { ok: false, reason: 'no child' };
  const ext = Math.max(...child.patterns.map((p) => Math.max(p.w, p.h)));
  if (ext + 2 * child.rule.R > N) return { ok: false, reason: 'too large', op: child.op };
  const r = M.observe(child.rule, child.patterns, { N, settle: big ? 200 : 60, window: 60 });
  const out = Object.assign(strip(r, true), { op: child.op, rule: child.rule });
  if (multi && out.ok) { out.partners = require('../src/partners.js').study(core.normaliseRule(child.rule), core.decodeCells(out.cells)); if (out.partners.partnership === 'single' || out.partners.partnership === 'none') return { ok: false, reason: out.partners.partnership === 'single' ? 'one channel in use' : 'two creatures', op: child.op }; if (multi === 6 && out.partners.used.length < 4) return { ok: false, reason: 'under four channels', op: child.op }; }
  return out;
}
module.exports = { observe, rescaled, candidate };
const Mech = require('../src/mechanism.js');
module.exports.study = ({ rule, cells, f = 1, noise, seed = 7, opt }) => {
  const r = core.normaliseRule(rule), u = core.rng(seed), R = Math.round(r.R * f), ps = core.decodeCells(cells).map((p) => (f === 1 ? p : core.resample(p, R / r.R)));
  if (noise) ps.forEach((p) => { p.data = Float64Array.from(p.data, (v) => (v > 0 ? Math.max(0, Math.min(1, v * (1 + noise * u.normal()))) : 0)); });
  return Mech.study(Object.assign({}, r, { R }), ps, opt);
};
/* One child: a quick look in a small dish, then a long run in a large one for anything that sheds or grows. */
module.exports.breed = ({ parent, seed, tweak, soup }) => {
  const u = core.rng(seed); let c;
  if (soup) { // a random patch under a known creature's rule, smooth on the scale of a body
    const rule = core.normaliseRule(parent.rule), R = rule.R, w = Math.round(R * (2.5 + 2.5 * u())), b = Math.max(2, Math.round(R * (0.3 + 0.5 * u()))), n = Math.ceil(w / b) + 2, top = 0.5 + 0.5 * u(), v = Array.from({ length: n * n }, () => (u() < 0.6 ? u() * top : 0)), data = new Float64Array(w * w);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const X = x / b, Y = y / b, i = Math.floor(X), j = Math.floor(Y), f = X - i, g = Y - j, z = j * n + i; data[y * w + x] = Math.min(1, (v[z] * (1 - f) + v[z + 1] * f) * (1 - g) + (v[z + n] * (1 - f) + v[z + n + 1] * f) * g); }
    c = { op: 'soup', rule, patterns: [{ w, h: w, data }] };
  } else if (tweak) { const rule = JSON.parse(JSON.stringify(core.normaliseRule(parent.rule))); rule.kernels.forEach((k) => { k.m = +(k.m * Math.exp(tweak * u.normal())).toFixed(5); k.s = +(k.s * Math.exp(tweak * 1.5 * u.normal())).toFixed(5); }); c = { op: 'tune', rule, patterns: core.decodeCells(parent.cells) }; } else c = mutate(parent, null, u);
  if (!c || core.normaliseRule(c.rule).C > 1 || core.normaliseRule(c.rule).R > 20) return { kind: 'none', why: 'no child', score: 0 };
  const N0 = Math.max(c.patterns[0].w, c.patterns[0].h) + 5 * c.rule.R > 128 ? 256 : 128, a = Mech.study(c.rule, c.patterns, { N: N0, time: 120, quick: 30, probe: true }), pack = () => ({ op: c.op, rule: c.rule, cells: enc(c.patterns) });
  if (a.kind === 'none' && !(a.shots >= 1) && !a.filled) return { kind: 'none', why: a.why, score: 0 };
  const P = a.probe || [], lives = P.filter((x) => x === 'lives').length, budding = P.includes('multiplies'); // a gun's shots live, but do not multiply
  const score = a.filled ? 0.5 : (Math.min(6, a.shots || 0) + (a.why === 'extinct' ? -1 : 0)) * (budding ? 0.15 : lives ? 2 : 0.6); if (budding && u() > 0.1) return { kind: 'none', why: 'colony', score: 0 }; if (!a.filled && a.shots < 3 && a.kind === 'none') return Object.assign({ kind: 'none', why: 'sheds', score }, score > 0 ? pack() : {});
  if (a.filled && u() > 0.12) return { kind: 'none', why: 'fills', score: 0 }; // plain expansion is common, so only a sample gets the long run
  const b = Mech.study(c.rule, c.patterns, { N: 256, time: 300, quick: 40 }); return Object.assign(b, { score: b.kind === 'none' ? score : b.kind === 'gun' ? 20 : /emitter|puffer/.test(b.kind) ? 12 - 5 * Math.min(1, b.jitter) : b.kind === 'replicator' ? 3 : 1 }, pack());
};
/* Pictures of a mechanism at later times, redrawn at about six cells per R to stay small. */
// open: whatever goes 11 R from the middle is removed, so shots do not come round and hit the pattern.
module.exports.stages = ({ rule, cells, times, open }) => { const r = core.normaliseRule(rule), N = open ? 512 : 256, sim = new core.Sim(N, r), out = []; sim.place(core.decodeCells(cells)); let g = 0; const f = Math.min(1, 6 / r.R); for (const t of times) { while (g < (open ? Math.round(t * r.T) : t * r.T)) { sim.step(); g++; if (open) { const e = N / 2 - 11 * r.R + (g % 32 && g < Math.round(t * r.T) ? 0 : 2.5 * r.R); for (let i = 0; i < N * N; i++) { const x = i % N, y = (i / N) | 0; if (x < e || y < e || x >= N - e || y >= N - e) sim.A.forEach((A) => { A[i] = 0; }); } } } const p = sim.extract(); if (!p[0].w) break; out.push({ t, R: +(r.R * f).toFixed(3), cells: enc(p.map((q) => (f < 1 ? core.resample(q, f) : q))) }); } return out; };
module.exports.partners = ({ rule, cells }) => require('../src/partners.js').study(core.normaliseRule(rule), core.decodeCells(cells));
