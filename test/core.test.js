const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const core = require('../src/core.js');
const animals = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/upstream/animals.json'), 'utf8')).filter((a) => a.params);

test('simulator matches an independent numpy port of Chan\'s Python code', () => {
  // test/reference.js holds numpy (double precision) results for each kernel / growth type.
  for (const ref of require('./reference.js')) {
    const sim = new core.Sim(ref.N, core.normaliseRule(ref.params));
    sim.place(core.decodeCells(ref.cells));
    for (let i = 0; i < ref.steps; i++) sim.step();
    let j = 0, worst = 0;
    for (const A of sim.A) for (let y = 0; y < ref.N; y += 7) for (let x = 0; x < ref.N; x += 7) worst = Math.max(worst, Math.abs(A[y * ref.N + x] - ref.probe[j++]));
    assert.equal(j, ref.probe.length);
    assert.ok(worst < 1e-6, `${ref.code} ${ref.name}: worst cell error ${worst}`);
  }
});

test('pattern codec round-trips every upstream creature', () => {
  for (const a of animals) {
    const p = core.decodeRLE(a.cells), q = core.decodeRLE(core.encodeRLE(p));
    const v = (r, x, y) => (x < r.w && y < r.h ? Math.round(r.data[y * r.w + x] * 255) : 0);
    let bad = 0;
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (v(q, x, y) !== v(p, x, y)) bad++;
    assert.equal(bad, 0, a.name);
  }
});

test('resampling preserves mass per R squared', () => {
  const p = core.decodeRLE(animals[0].cells), m = p.data.reduce((a, b) => a + b, 0);
  for (const f of [0.5, 0.75, 1.5, 2, 3]) {
    const q = core.resample(p, f), n = q.data.reduce((a, b) => a + b, 0) / (f * f);
    assert.ok(Math.abs(n / m - 1) < 0.02, `factor ${f}: ${n / m}`);
  }
});

test('kernels are normalised and random numbers replay', () => {
  const K = core.kernelGrid({ b: [0.5, 1], m: 0, s: 0, h: 1, r: 1, kn: 1, gn: 1, c: [0, 0] }, 13, 64);
  assert.ok(Math.abs(K.reduce((a, b) => a + b, 0) - 1) < 1e-12);
  assert.deepEqual([1, 2, 3].map(core.rng(7)), [1, 2, 3].map(core.rng(7)));
});
