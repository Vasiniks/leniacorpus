/* Look for single-channel guns, puffers, replicators and expanding patterns.
   node tools/mechsearch.js [minutes] [seed]   Results: work/mech-<seed>.json */
const fs = require('fs'), path = require('path'), { Pool } = require('./pool.js'), core = require('../src/core.js');
const minutes = +process.argv[2] || 8, seed = +process.argv[3] || 1, out = path.join(__dirname, '../work/mech-' + seed + '.json'), up = require('../data/upstream/animals.json'), { creatures } = require('../data/catalogue.js');
const mover = (c) => (c.traits && /straight|circling/.test(c.traits.movement) ? 3 : 1); let seeds = creatures.filter((c) => !c.rule.kernels.some((k) => k.c[0] || k.c[1]) && c.rule.R > 4 && c.rule.R <= 20).map((c) => ({ id: c.id, name: c.name, rule: c.rule, cells: c.cells, n: mover(c) })).flatMap((s) => Array(s.n).fill(s));
up.forEach((a, i) => { if (a.params && !Array.isArray(a.params) && a.params.R > 4 && a.params.R <= 20 && !creatures.some((c) => c.id === 'chan-' + i)) try { seeds.push({ id: 'chan-' + i, name: a.name, rule: core.normaliseRule(a.params), cells: [].concat(a.cells) }); } catch (e) {} });
for (const f of process.argv.slice(4)) for (const m of JSON.parse(fs.readFileSync(f))) if (process.env.FOCUS || /gun|emitter|puffer|replicator/.test(m.kind)) seeds.push(Object.assign({ boost: 6 }, m, { root: m.root, w: undefined }));
(async () => {
  const pool = new Pool(), u = core.rng(seed * 7919), end = Date.now() + minutes * 60e3, hits = [], warm = [], tally = {}, uses = {}; let tried = 0, id = 0, last = Date.now();
  const save = () => { fs.writeFileSync(out, JSON.stringify(hits)); }, pick = () => { if (warm.length && u() < 0.6) { let t = u() * warm.reduce((a, w) => a + w.w, 0); for (const w of warm) if ((t -= w.w) < 0) return w; } const b = seeds.filter((s) => s.boost); return b.length && u() < (process.env.FOCUS ? 0.95 : 0.5) ? b[Math.floor(u() * b.length)] : seeds[Math.floor(u() * seeds.length)]; };
  const lane = async () => { while (Date.now() < end) {
    const p = pick(), root = p.root || p.id, r = await pool.run('breed', { parent: { rule: p.rule, cells: p.cells }, seed: (seed * 1e6 + tried++) >>> 0, soup: !p.root && u() < 0.4, tweak: u() < (process.env.FOCUS ? 0.7 : 0.45) ? 0.01 + 0.06 * u() : 0 }).catch((e) => ({ kind: 'none', why: 'error ' + String(e).slice(0, 40), score: 0 }));
    const key = r.kind === 'none' ? r.why : r.kind; tally[key] = (tally[key] || 0) + 1; p.w = (p.w || 1) * 0.97;
    if (r.score > 0 && r.cells) { const e = Object.assign({ id: 's' + seed + '-' + ++id, root, from: p.id, w: r.score * r.score / (1 + 0.5 * (uses[root] = (uses[root] || 0) + 1)) }, r); warm.push(e); if (warm.length > 250) { warm.sort((a, b) => b.w - a.w); warm.length = 200; } if (r.kind !== 'none') hits.push(e); }
    if (Date.now() - last > 60e3) { last = Date.now(); save(); console.log(tried, JSON.stringify(tally)); }
  } };
  await Promise.all(Array.from({ length: pool.size || require('os').cpus().length - 1 }, lane)); pool.close(); save(); console.log('done', tried, JSON.stringify(tally));
  for (const h of hits.filter((h) => /gun|emitter|puffer|replic/.test(h.kind)).slice(0, 40)) console.log(h.id, h.kind, h.root, h.op, 'k' + h.rule.kernels.length, 'shots', h.shots, h.speed !== undefined ? 'every ' + h.interval.toFixed(1) + ' jit ' + h.jitter.toFixed(2) + ' speed ' + h.speed.toFixed(2) + ' size ' + h.shot.toFixed(2) : 'bodies ' + h.bodies);
})();
