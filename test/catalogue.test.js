const test = require('node:test');
const assert = require('node:assert');
const D = require('../src/describe.js');
const { meta, creatures, tree } = require('../data/catalogue.js');
const fresh = creatures.filter((c) => c.source === 'corpus');

test('codes, ids and new names are unique, and no new name reuses one of Chan\'s', () => {
  assert.equal(new Set(creatures.map((c) => c.id)).size, creatures.length);
  assert.equal(new Set(fresh.map((c) => c.code)).size, fresh.length);
  const old = new Set(creatures.filter((c) => c.source === 'chan').map((c) => c.name));
  assert.equal(new Set(fresh.map((c) => c.name)).size, fresh.length);
  assert.deepEqual(fresh.filter((c) => old.has(c.name)), []);
});
test('every new creature passed the replay, disturbance and finer-drawing tests', () => {
  for (const c of fresh) for (const l of ['replay', 'shaken', 'x1.5']) {
    const r = c.scale.find((q) => q.label === l); assert.ok(r && r.ok, `${c.code} ${l}`); assert.ok(r.d <= meta.delta, `${c.code} ${l} ${r.d}`);
  }
});
test('every new creature is further than the threshold from its nearest known one', () => { for (const c of fresh) assert.ok(c.kin.d > meta.delta, c.code); });
test('the likeness tree holds every measured creature once and heights never fall', () => {
  const live = creatures.filter((c) => c.traits && c.rule.R > 2), seen = []; tree.forEach(([a, b, d]) => { for (const n of [a, b]) { if (n >= 0) seen.push(n); else assert.ok(tree[-n - 1][2] <= d + 1e-9); } });
  assert.equal(tree.length, live.length - 1); assert.equal(new Set(seen).size, seen.length); assert.equal(seen.length, live.length); seen.forEach((i) => assert.ok(creatures[i].traits));
});
test('parents exist and tags agree with the recorded traits', () => {
  const ids = new Set(creatures.map((c) => c.id)); for (const c of fresh) assert.ok(!c.parent || ids.has(c.parent), c.code);
  for (const c of creatures) if (c.tags) assert.deepEqual(c.tags.filter((t) => t !== 'scalefree'), D.tagsOf(c.traits), c.name);
});
