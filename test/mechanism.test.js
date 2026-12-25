const test = require('node:test');
const assert = require('node:assert');
const { Pool } = require('../tools/pool.js');
const up = require('../data/upstream/animals.json');
const { creatures } = require('../data/catalogue.js');
const { items, known } = require('../data/multichannel-mechanisms.js');
const family = (k) => (/gun|emitter|puffer/.test(k) ? 'fires' : k === 'replicator' ? k : k === 'none' ? k : 'grows');

test('known patterns get the right verdict, and a sample of the new ones repeats its own', async () => {
  const pool = new Pool(), life = { N: 256, time: 900, quick: 900 }, find = (re) => up.find((a) => re.test(a.name)), run = (a, opt) => pool.run('study', { rule: a.params || a.rule, cells: [].concat(a.cells), opt });
  try {
    const step = Math.max(1, Math.floor(items.length / 8)), some = items.filter((c, i) => i % step === 0 && !c.opt), stable = creatures.filter((c) => c.source === 'corpus').slice(0, 6);
    const [gosper, sidecar, rpent, filler, ...rest] = await Promise.all([run(find(/^Glider gun/), life), run(find(/^Sidecar/), life), run(find(/^R-pentomino/), { N: 256, time: 1500, quick: 1500 }), run(find(/^Max \(space/), life), ...some.map((c) => run(c, { N: 256, time: 500, quick: 60 })), ...stable.map((c) => run(c, { N: 256, time: 80 }))]);
    assert.equal(gosper.kind, 'gun'); assert.equal(gosper.interval, 30); assert.equal(sidecar.kind, 'gun'); assert.equal(sidecar.interval, 60);
    assert.equal(rpent.kind, 'none'); assert.equal(filler.kind, 'spreader');
    some.forEach((c, i) => assert.equal(rest[i].kind, c.mech.kind, c.code));
    stable.forEach((c, i) => assert.equal(family(rest[some.length + i].kind), 'none', c.code));
  } finally { pool.close(); }
});
test('a glider that flies round a dish which wraps is one body, not two', () => {
  const core = require('../src/core.js'), { fate } = require(process.env.MECH || '../src/mechanism.js'), a = up.find((x) => /^Orbium unicaudatus$/.test(x.name) && x.params);
  assert.equal(fate(core.normaliseRule(a.params), core.decodeCells([].concat(a.cells))[0], 150), 'lives');
});
test('single-channel lists hold single-channel rules, and every mechanism has a kind, a name of its own and pictures', () => {
  for (const c of creatures.concat(items)) if (!c.share) assert.ok(c.rule.kernels.every((k) => !k.c[0] && !k.c[1]), c.name); else assert.ok(c.share.filter((v) => v >= 0.03).length > 1, c.code);
  assert.equal(new Set(items.map((c) => c.name)).size, items.length);
  for (const c of items) assert.ok(c.mech.kind && c.mech.stages.length, c.code);
  for (const id of Object.keys(known)) assert.ok(creatures.some((c) => c.id === id), id);
});
