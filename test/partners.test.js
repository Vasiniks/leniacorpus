const test = require('node:test'), assert = require('node:assert'), core = require('../src/core.js'), P = require('../src/partners.js');
const { creatures } = require('../data/catalogue.js'), orb = creatures.find((c) => c.name === 'Orbium unicaudatus'), k = orb.rule.kernels[0], p = core.decodeCells(orb.cells)[0], blank = { w: p.w, h: p.h, data: new Float64Array(p.data.length) };
const rule = (...ks) => ({ R: orb.rule.R, T: orb.rule.T, kernels: ks.map(([a, b, more]) => Object.assign({}, k, { c: [a, b] }, more)) });
const pad = (n) => { const w = p.w + n, at = (x0) => { const data = new Float64Array(w * p.h); for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) data[y * w + x + x0] = p.data[y * p.w + x]; return { w, h: p.h, data }; }; return [at(0), at(n)]; };

test('two creatures in channels that never touch are not one creature', () => { const r = P.study(rule([0, 0], [1, 1]), [p, p]); assert.deepEqual(r.alone, ['same', 'same']); assert.equal(r.partnership, 'none'); });
test('a channel fed only by another is carried by it', () => { const r = P.study(rule([0, 0], [0, 1]), [p, p]); assert.deepEqual(r.alone, ['same', 'dies']); assert.equal(r.partnership, 'carried'); });
test('two channels that feed only each other are mutual', () => { const r = P.study(rule([0, 1], [1, 0]), [p, p]); assert.deepEqual(r.alone, ['dies', 'dies']); assert.equal(r.partnership, 'mutual'); });
test('an empty second channel does not count', () => { assert.equal(P.study(rule([0, 0], [1, 1]), [p, blank]).partnership, 'single'); });
test('layout tells level from beside, and mixed from kept apart', () => {
  const a = P.study(rule([0, 0], [1, 1]), [p, p]).layout, b = P.study(rule([0, 0], [1, 1]), pad(p.w)).layout;
  assert.deepEqual([a.kind, a.apart, b.kind, b.apart], ['level', 0, 'beside', 1]);
});
