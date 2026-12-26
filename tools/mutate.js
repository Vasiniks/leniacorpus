/* Variation operators for the search. Each returns { op, rule, patterns }. */
const core = require('../src/core.js');

const lerpKernel = (k) => Object.assign({}, k, { b: k.b.slice(), c: k.c.slice() });
const copyRule = (r) => ({ R: r.R, T: r.T, C: r.C, kernels: r.kernels.map(lerpKernel) });
const clampB = (v) => Math.min(1, Math.max(0, Math.round(v * 12) / 12));
const round = (v, d = 5) => +v.toFixed(d);
function fixB(b) { while (b.length > 1 && b[b.length - 1] === 0) b.pop(); const m = Math.max(...b); return m > 0 ? b.map((v) => (m < 1 ? v / m : v)).map(clampB) : [1]; }

/* Mean potential of `patterns[c0]` under kernel k, weighted by the field in channel c1:
   centres a new growth function on what the body actually feels. */
function feltPotential(rule, patterns, k) {
  const N = core.gridFor(patterns, rule.R, 1), sim = new core.Sim(N, { R: rule.R, T: rule.T, C: rule.C, kernels: [k] });
  sim.place(patterns);
  const S = sim.re.length, re = new Float64Array(S), im = new Float64Array(S), U = new Float64Array(N * N);
  sim.fft.forward(sim.A[k.c[0]], re, im);
  for (let i = 0; i < S; i++) { re[i] *= sim.spectra[0][i]; im[i] *= sim.spectra[0][i]; }
  sim.fft.inverse(re, im, U);
  let a = 0, b = 0; const W = sim.A[k.c[1]]; for (let i = 0; i < U.length; i++) { a += W[i] * U[i]; b += W[i]; }
  return b ? a / b : 0;
}
/* Rules of several channels have many kernels. The same change to each would add up to a much larger one, so it is shared out. */
const jitter = (rule, u, a, b) => { const f = rule.C > 1 ? Math.min(1, 2 / Math.sqrt(rule.kernels.length)) : 1; rule.kernels.forEach((k) => { k.m = round(k.m * Math.exp(f * a * u.normal())); k.s = round(k.s * Math.exp(f * b * u.normal())); }); };

function merge(p, q, dx, dy) {
  const x0 = Math.min(-p.w / 2, dx - q.w / 2), y0 = Math.min(-p.h / 2, dy - q.h / 2), x1 = Math.max(p.w / 2, dx + q.w / 2), y1 = Math.max(p.h / 2, dy + q.h / 2);
  const w = Math.ceil(x1 - x0) + 1, h = Math.ceil(y1 - y0) + 1, data = new Float64Array(w * h);
  const put = (r, ox, oy) => { ox = Math.round(ox); oy = Math.round(oy); for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) { const X = x + ox, Y = y + oy; if (X >= 0 && Y >= 0 && X < w && Y < h) data[Y * w + X] = Math.min(1, data[Y * w + X] + r.data[y * r.w + x]); } };
  put(p, -p.w / 2 - x0, -p.h / 2 - y0); put(q, dx - q.w / 2 - x0, dy - q.h / 2 - y0);
  return { w, h, data };
}
const pad = (ps) => { const w = Math.max(...ps.map((p) => p.w)), h = Math.max(...ps.map((p) => p.h)); return ps.map((p) => { if (p.w === w && p.h === h) return p; const d = new Float64Array(w * h), ox = (w - p.w) >> 1, oy = (h - p.h) >> 1; for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) d[(y + oy) * w + x + ox] = p.data[y * p.w + x]; return { w, h, data: d }; }); };

const OPS = {
  drift(rule, ps, u) { jitter(rule, u, 0.06, 0.08); return ps; },
  leap(rule, ps, u) { jitter(rule, u, 0.18, 0.2); return ps; },
  shell(rule, ps, u) {
    const k = u.pick(rule.kernels), i = Math.floor(u() * k.b.length), t = u();
    if (t < 0.6) k.b[i] = clampB(k.b[i] + (u() < 0.5 ? -1 : 1) * (1 + Math.floor(u() * 3)) / 12);
    else if (t < 0.85 && k.b.length < 4) k.b.splice(Math.floor(u() * (k.b.length + 1)), 0, clampB(u()));
    else if (k.b.length > 1) k.b.splice(i, 1);
    k.b = fixB(k.b); jitter(rule, u, 0.05, 0.05); return ps;
  },
  colony(rule, ps, u) { // two bodies placed close enough to interact
    const ext = Math.max(ps[0].w, ps[0].h), a = u() * 2 * Math.PI, d = ext * (0.35 + 0.6 * u()), turn = u() < 0.4 ? 0 : u() * 2 * Math.PI;
    if (u() < 0.5) jitter(rule, u, 0.03, 0.03);
    return ps.map((p) => merge(p, turn ? core.rotatePattern(p, turn) : p, d * Math.cos(a), d * Math.sin(a)));
  },
  cut(rule, ps, u) { // remove one side and let the rest regrow
    const a = u() * 2 * Math.PI, o = (u() - 0.35) * 0.6; jitter(rule, u, 0.04, 0.05);
    return ps.map((p) => ({ w: p.w, h: p.h, data: p.data.map((v, i) => (((i % p.w) / p.w - 0.5) * Math.cos(a) + (Math.floor(i / p.w) / p.h - 0.5) * Math.sin(a) > o ? 0 : v)) }));
  },
  swell(rule, ps, u) { jitter(rule, u, 0.04, 0.04); const f = 0.75 + 0.9 * u(); return ps.map((p) => core.resample(p, f)); }, // same rule, body of a different size
  layer(rule, ps, u) { // one more kernel acting on the same field
    if (rule.kernels.length >= (rule.C > 1 ? 16 : 6)) return null;
    const c = [Math.floor(u() * rule.C), Math.floor(u() * rule.C)], b = Array.from({ length: 1 + Math.floor(u() * 3) }, () => clampB(u()));
    const k = { b: fixB(b), m: 0.1, s: 0.02, h: round(0.1 + 0.6 * u(), 2), r: round(0.4 + 0.6 * u(), 2), kn: 1, gn: 1, c };
    const felt = feltPotential(rule, ps, k); if (!(felt > 0.01)) return null;
    k.m = round(felt * Math.exp(0.2 * u.normal())); k.s = round(k.m * (0.1 + 0.2 * u())); rule.kernels.push(k); return ps;
  },
};
/* A second channel for a creature that has one: a copy of the body to start from, one kernel each way and one of its own. */
OPS.partner = (rule, ps, u, most = 3) => {
  if (rule.C >= most || rule.kernels.length > (most > 3 ? 13 : 12)) return null;
  const from = Math.floor(u() * rule.C), to = rule.C; rule.C++;
  const p = ps[from], f = 0.5 + 0.4 * u(), q = core.resample(p, f), data = new Float64Array(p.w * p.h), ox = Math.round((p.w - q.w) / 2 + (u() < 0.4 ? (u() - 0.5) * p.w * 0.5 : 0)), oy = Math.round((p.h - q.h) / 2);
  for (let y = 0; y < q.h; y++) for (let x = 0; x < q.w; x++) { const X = x + ox, Y = y + oy; if (X >= 0 && Y >= 0 && X < p.w && Y < p.h) data[Y * p.w + X] = q.data[y * q.w + x]; }
  ps = ps.concat({ w: p.w, h: p.h, data });
  for (const c of [[from, to], [to, from], [to, to]]) {
    const k = { b: fixB(Array.from({ length: 1 + Math.floor(u() * 3) }, () => clampB(u()))), m: 0.1, s: 0.02, h: c[1] === from ? round(0.1 + 0.4 * u(), 2) : round(0.5 + 0.5 * u(), 2), r: round(0.5 + 0.5 * u(), 2), kn: 1, gn: 1, c };
    const felt = feltPotential(rule, ps, k); if (!(felt > 0.01)) return null; k.m = round(felt * Math.exp(0.2 * u.normal())); k.s = round(k.m * (0.12 + 0.2 * u())); rule.kernels.push(k);
  }
  return ps;
};
const WEIGHTS = [['drift', 3], ['leap', 2], ['shell', 3], ['colony', 3], ['cut', 1], ['swell', 1.5], ['layer', 3]];

/* For large bodies only: several copies set round a circle, evenly turned, or in a loose heap. */
OPS.ring = (rule, ps, u) => {
  const n = 3 + Math.floor(u() * 5), ext = Math.max(ps[0].w, ps[0].h), d = ext * (0.4 + 0.45 * u()) / (2 * Math.sin(Math.PI / n)), a0 = u() * 2 * Math.PI, face = u() * 2 * Math.PI, loose = u() < 0.4 ? 0.25 * ext : 0; jitter(rule, u, 0.02, 0.03);
  const side = Math.ceil(2 * d + 1.6 * ext + 2 * loose); if (side > 230) return null;
  return ps.map((p) => { let out = { w: side, h: side, data: new Float64Array(side * side) }; for (let i = 0; i < n; i++) { const a = a0 + (2 * Math.PI * i) / n, q = core.rotatePattern(p, a + face); out = merge(out, q, d * Math.cos(a) + loose * (u() - 0.5), d * Math.sin(a) + loose * (u() - 0.5)); } return out; });
};
const BIG = [['drift', 1.5], ['leap', 1], ['shell', 2.5], ['colony', 3], ['cut', 0.7], ['swell', 1.5], ['layer', 4], ['ring', 4]];

function mutate(parent, _mate, u, multi, big) {
  const rule = copyRule(core.normaliseRule(parent.rule)); let patterns = core.decodeCells(parent.cells);
  const W = big ? BIG : WEIGHTS; let t = u() * W.reduce((a, w) => a + w[1], 0), op = 'drift';
  for (const [name, w] of W) { if ((t -= w) < 0) { op = name; break; } }
  if (multi && u() < (rule.C === 1 ? 1 : multi === 2 ? 0 : multi === 6 ? (rule.C < 4 ? 1 : 0.2) : 0.08)) op = 'partner'; // multi 2: stay at two channels. multi 6: four channels at least, and up to six
  patterns = OPS[op](rule, patterns, u, multi === 6 ? 6 : 3);
  return patterns && { op, rule, patterns };
}
module.exports = { mutate, OPS };
