const test = require('node:test');
const assert = require('node:assert');
const { Pool } = require('../tools/pool.js');
const M = require('../src/measure.js');
const { meta, creatures } = require('../data/catalogue.js');

// Thirty-two specimens spread over the list, run again from exactly what the catalogue stores.
test('listed specimens are still themselves when replayed from the catalogue', async () => {
  const fresh = creatures.filter((c) => c.source === 'corpus'), n = Math.min(32, fresh.length), pool = new Pool();
  const pick = Array.from({ length: n }, (_, i) => fresh[Math.floor((i * fresh.length) / n)]);
  try {
    const bad = (await Promise.all(pick.map(async (c) => {
      const r = await pool.run('rescaled', { rule: c.rule, cells: c.cells });
      if (!r.ok) return `${c.code}: ${r.reason}`;
      const d = M.distance(M.embed(r.traits, meta.spreads), M.embed(c.traits, meta.spreads));
      return d > meta.delta && `${c.code}: distance ${d.toFixed(3)}`;
    }))).filter(Boolean);
    assert.deepEqual(bad, []);
  } finally { pool.close(); }
});
