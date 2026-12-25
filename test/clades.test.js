const test = require('node:test');
const assert = require('node:assert');
const D = require('../data/multichannel.js'), { meta, nodes } = require('../data/clades.js'), { CH, place } = require('../src/clades.js');
const live = D.creatures.filter((c) => c.traits);

test('every creature lands in exactly one group, and satisfies every line of its definition', () => {
  for (const c of live) {
    const way = place(nodes, c.traits); assert.ok(!nodes[way[way.length - 1]].ch, c.name);
    way.slice(1).forEach((i) => assert.strictEqual(CH[nodes[nodes[i].up].ch].test(c.traits), nodes[i].is === 'yes', c.name));
  }
});
test('the key is a well-formed tree with one name for each group', () => {
  nodes.forEach((q, i) => { if (q.ch) { assert.strictEqual(nodes[q.yes].up, i); assert.strictEqual(nodes[q.no].up, i); assert.strictEqual(nodes[q.yes].n + nodes[q.no].n, q.n); } });
  assert.strictEqual(new Set(nodes.map((q) => q.name.toLowerCase())).size, nodes.length); assert.strictEqual(nodes.filter((q) => !q.ch).length, meta.tips);
});
test('no group is kept whose support is below the stated limit, and the pictures belong to their group', () => {
  const by = new Map(D.creatures.map((c) => [c.id, c]));
  nodes.forEach((q, i) => { if (i) assert.ok(q.support >= meta.keep, `${q.name} ${q.support}`); q.faces.forEach((id) => assert.ok(place(nodes, by.get(id).traits).includes(i), q.name)); });
});
test('offspring share a group with their parent more often than chance, counted afresh', () => {
  const by = new Map(live.map((c) => [c.id, c])), tip = (c) => place(nodes, c.traits).pop(), P = live.filter((c) => by.has(c.parent)), same = P.filter((c) => tip(c) === tip(by.get(c.parent))).length / P.length;
  assert.ok(Math.abs(same - meta.descent.same) < 0.02, `${same}`); assert.ok(same > 2 * meta.descent.chance);
});
