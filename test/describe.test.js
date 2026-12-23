const test = require('node:test');
const assert = require('node:assert');
const core = require('../src/core.js');
const M = require('../src/measure.js');
const D = require('../src/describe.js');

// Synthetic bodies with known answers, so each trait is checked against geometry, not against itself.
const N = 128, R = 13;
const still = (f) => { const s = new core.Sim(N, core.normaliseRule({ R, T: 10, b: '1', m: 0.15, s: 0.015 })); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) s.A[0][y * N + x] = Math.max(0, Math.min(1, f((x - 64) / R, (y - 64) / R))); return s; };
const blob = (x, y, cx, cy, w) => Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * w * w));

test('a Gaussian blob has structural complexity 1, at any width', () => {
  for (const w of [0.4, 0.7, 1]) { const c = M.shape(still((x, y) => blob(x, y, 0, 0, w))).complexity; assert.ok(Math.abs(c - 1) < 0.02, `width ${w}: ${c}`); }
});
test('structural complexity grows with independent detail', () => {
  const c = [1, 2, 4].map((n) => M.shape(still((x, y) => { let v = 0; for (let i = 0; i < n; i++) v += blob(x, y, 1.6 * Math.cos((2 * Math.PI * i) / n), 1.6 * Math.sin((2 * Math.PI * i) / n), 0.3); return v; })).complexity);
  assert.ok(c[0] < c[1] && c[1] < c[2], c.join());
});
test('gyradius and mass match the analytic values of a blob', () => {
  const w = 0.6, f = M.frame(still((x, y) => blob(x, y, 0.4, -0.2, w)));
  assert.ok(Math.abs(f.rg - w * Math.SQRT2) < 0.01, String(f.rg)); assert.ok(Math.abs(f.mass - 2 * Math.PI * w * w) < 0.02, String(f.mass));
});
test('holes and mirror symmetry are read correctly', () => {
  const ring = M.shape(still((x, y) => (Math.abs(Math.hypot(x, y) - 1) < 0.3 ? 1 : 0))), two = M.shape(still((x, y) => blob(x, y, -1, 0, 0.4) + 0.5 * blob(x, y, 1, 0, 0.3)));
  assert.equal(ring.vacuoles, 1); assert.ok(ring.anis < 0.02); assert.ok(two.mirror > 0.95, String(two.mirror)); assert.equal(two.vacuoles, 0);
});
test('parts within one kernel radius count as one body, further apart as two', () => {
  const pair = (gap) => M.separateParts(still((x, y) => (Math.min(Math.hypot(x + 0.5 + gap / 2, y), Math.hypot(x - 0.5 - gap / 2, y)) < 0.5 ? 1 : 0)).extract()[0], R);
  assert.equal(pair(0.6), 1); assert.equal(pair(1.5), 2);
});
test('periods are recovered from a known signal and noise has none', () => {
  const p = M.periodOf(Array.from({ length: 300 }, (_, i) => 1 + 0.2 * Math.sin((2 * Math.PI * i * 0.2) / 7)), 0.2); assert.equal(p.kind, 'periodic'); assert.ok(Math.abs(p.period - 7) < 0.21, String(p.period));
  const u = core.rng(3); assert.equal(M.periodOf(Array.from({ length: 300 }, () => 1 + 0.2 * u()), 0.2).kind, 'irregular');
});
test('Orbium is a straight, mirror-symmetric glider and stays itself at twice the resolution', () => {
  const a = require('../data/upstream/animals.json').find((x) => x.code === 'O2u'), run = (f) => M.observe(Object.assign({}, a.params, { R: a.params.R * f }), core.decodeCells(a.cells).map((p) => core.resample(p, f)), { window: 30 });
  const one = run(1), two = run(2); assert.ok(one.ok && two.ok); assert.equal(one.traits.movement, 'straight'); assert.ok(one.traits.bilateral);
  for (const k of ['mass', 'gyradius', 'speed']) assert.ok(Math.abs(two.traits[k] / one.traits[k] - 1) < 0.02, `${k}: ${one.traits[k]} vs ${two.traits[k]}`);
});
test('names are unique and never reuse one already taken', () => {
  const base = { mass: 1, gyradius: 0.6, volume: 2, density: 0.4, turnover: 1, speed: 0.1, drift: 0.1, spin: 0, turn: 0, movement: 'straight', anisotropy: 0.2, symmetry: 1, mirror: 0.5, complexity: 5, vacuoles: 1, nuclei: 1, massCV: 0, sizeCV: 0, kernels: 1, channels: 1 }, u = core.rng(1);
  const list = Array.from({ length: 90 }, () => ({ traits: Object.assign({}, base, { mass: 1 + u(), speed: u(), complexity: 3 + 9 * u(), density: u() }) })), taken = new Set(['Dromosoma velox']);
  D.nameAll(list, taken); const names = list.map((c) => c.name); assert.ok(names.every(Boolean)); assert.equal(new Set(names).size, 90); assert.ok(!names.includes('Dromosoma velox'));
});
