const test = require('node:test');
const assert = require('node:assert');
const D = require('../src/describe.js');
const { meta, creatures, tree } = require('../data/multichannel.js');
const fresh = creatures.filter((c) => c.source !== 'chan'), several = creatures.filter((c) => c.partners);

test('codes, ids and new names are unique, and no new name reuses one of Chan\'s', () => {
  assert.equal(new Set(creatures.map((c) => c.id)).size, creatures.length);
  const ours = creatures.filter((c) => c.source === 'corpus'); assert.equal(new Set(ours.map((c) => c.code)).size, ours.length); // links use these; Chan gave some codes to several different finds
  const old = new Set(creatures.filter((c) => c.source === 'chan').map((c) => c.name));
  assert.equal(new Set(fresh.map((c) => c.name)).size, fresh.length);
  assert.deepEqual(fresh.filter((c) => old.has(c.name)), []);
});
test('every new creature passed the replay, disturbance and finer-drawing tests', () => {
  for (const c of fresh) for (const l of ['replay', 'shaken', 'x1.5']) {
    const r = c.scale.find((q) => q.label === l); assert.ok(r && r.ok, `${c.code} ${l}`); assert.ok(r.d <= meta.delta, `${c.code} ${l} ${r.d}`);
  }
});
test('every new creature lasted the long watch, and Chan\'s that did not are marked', () => {
  assert.ok(meta.long.watched >= creatures.filter((c) => c.traits).length); for (const c of creatures) { if (c.source !== 'chan') assert.ok(!c.fades, c.code); assert.equal(!!c.fades, (c.tags || []).includes('fleeting'), c.name); }
});
test('every new creature is further than the threshold from its nearest known one', () => { for (const c of fresh) if (!c.partners) assert.ok(c.kin.d > meta.delta, c.code); });
test('the likeness tree holds every measured creature once and heights never fall', () => {
  const live = creatures.filter((c) => c.traits && c.rule.R > 2), seen = []; tree.forEach(([a, b, d]) => { for (const n of [a, b]) { if (n >= 0) seen.push(n); else assert.ok(tree[-n - 1][2] <= d + 1e-9); } });
  assert.equal(tree.length, live.length - 1); assert.equal(new Set(seen).size, seen.length); assert.equal(seen.length, live.length); seen.forEach((i) => assert.ok(creatures[i].traits));
});
test('parents exist and tags agree with the recorded traits', () => {
  const ids = new Set(creatures.map((c) => c.id)); for (const c of fresh) assert.ok(!c.parent || ids.has(c.parent), c.code);
  for (const c of creatures) if (c.tags) assert.deepEqual(c.tags.filter((t) => t !== 'scalefree' && t !== 'fleeting'), D.tagsOf(c.traits), c.name);
});
test('creatures of several channels are what they are listed as', () => {
  assert.ok(several.length); const M = require('../src/measure.js'), v = several.map((c) => M.embed(c.traits, meta.spreads));
  for (const c of several) { const t = c.traits; assert.equal(t.inUse, c.partners.used.length); assert.ok(t.inUse > 1, c.id); assert.ok(['mutual', 'carried', 'loose'].includes(t.partnership), c.id); if (c.source !== 'chan') assert.match(c.name, { level: /^Syn/, nested: /^Endo/, beside: /^Para/ }[t.layout]); assert.ok(c.rule.kernels.length <= 16 && c.rule.kernels.every((k) => k.c[0] < 6 && k.c[1] < 6) && c.partners.used.every((q) => c.rule.kernels.some((k) => k.c.includes(q)))); }
  for (let i = 0; i < v.length; i++) for (let j = 0; j < i; j++) assert.ok(M.distance(v[i], v[j]) > meta.delta, several[i].id + ' ' + several[j].id);
  for (const c of creatures) if (!c.partners) assert.ok(!c.tags || !c.tags.includes('mutual'));
});
