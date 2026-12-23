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
function candidate({ parent, mate, seed, N = 128 }) {
  const u = core.rng(seed), child = mutate(parent, mate, u);
  if (!child) return { ok: false, reason: 'no child' };
  const ext = Math.max(...child.patterns.map((p) => Math.max(p.w, p.h)));
  if (ext + 2 * child.rule.R > N) return { ok: false, reason: 'too large', op: child.op };
  const r = M.observe(child.rule, child.patterns, { N, settle: 60, window: 60 });
  return Object.assign(strip(r, true), { op: child.op, rule: child.rule });
}
module.exports = { observe, rescaled, candidate };
