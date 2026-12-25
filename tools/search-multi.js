/* Novelty search among creatures of two and three channels. Parents: Chan's unnamed finds that pass the creature test, one per code, and
   single-channel creatures given a partner. A find must be one creature by the experiment in src/partners.js.
   node tools/search-multi.js <seconds> <seed> [two]   Resumes from work/finds-multi.json. With `two`, only two-channel creatures are bred. */
const fs = require('fs'), path = require('path'), { Pool } = require('./pool.js'), core = require('../src/core.js'), M = require('../src/measure.js');
const W = (f) => path.join(__dirname, '../work', f), read = (f) => JSON.parse(fs.readFileSync(W(f), 'utf8')), secs = +process.argv[2] || 60, seed0 = +process.argv[3] || 1, two = process.argv[4] === 'two', C = (r) => core.normaliseRule(r).C, out = W(two ? 'finds-pairs.json' : 'finds-multi.json');
(async () => {
  const cal = read('calibration.json'), F = read('found.json'), one = read('finds.json').finds, u = core.rng(seed0 * 7919), bases = new Set(), embed = (t) => M.embed(t, cal.spreads);
  const good = Object.entries(F).filter(([, r]) => r.ok).map(([id, r]) => ({ id, rule: r.rule, cells: r.cells, traits: r.traits, base: (r.code || id).replace(/[<>].*/, ''), v: embed(r.traits) }));
  const older = fs.existsSync(W('finds-two-channel-backup.json')) ? read('finds-two-channel-backup.json').finds.filter((f) => C(f.rule) === 2).map((f) => ({ ...f, id: f.id.replace('find:', 'two:'), v: embed(f.traits) })) : [], sibling = W(two ? 'finds-multi.json' : 'finds-pairs.json'), others = fs.existsSync(sibling) ? JSON.parse(fs.readFileSync(sibling, 'utf8')).finds : [];
  const parents = (two ? older.concat(others.filter((f) => C(f.rule) === 2)) : []).concat(good.filter((g) => { if (two && C(g.rule) !== 2) return false; const p = core.decodeCells(g.cells)[0]; if (bases.has(g.base) || Math.max(p.w, p.h) + 2 * g.rule.R > 124) return false; bases.add(g.base); return true; })), solo = one.filter((f) => f.rule.kernels.length <= 3);
  const state = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : { tried: 0, next: seed0 * 1e6 + (two ? 7e8 : 5e8), outcomes: {}, ops: {}, finds: [] }; state.finds.forEach((f) => { f.v = embed(f.traits); });
  const known = good.map((g) => g.v).concat(older.map((f) => f.v), others.map((f) => embed(f.traits)), one.map((f) => embed(f.traits)), state.finds.map((f) => f.v)), near = (v) => known.reduce((b, w) => Math.min(b, M.distance(v, w)), Infinity), pool = new Pool(), t0 = Date.now(); console.log('parents', parents.length, 'single-channel', solo.length);
  await Promise.all(Array.from({ length: pool.size * 2 }, async () => { while (Date.now() - t0 < secs * 1000) {
    const q = u(), p = q < (two ? 0.4 : 0.25) ? u.pick(solo) : state.finds.length > 15 && q < (two ? 0.75 : 0.55) ? u.pick(state.finds) : u.pick(parents), seed = state.next++, r = await pool.run('candidate', { parent: { rule: p.rule, cells: p.cells }, seed, multi: two ? 2 : true }).catch((e) => ({ ok: false, reason: 'error' })); state.tried++;
    const op = r.op || 'none'; state.ops[op] = state.ops[op] || { tried: 0, kept: 0 }; state.ops[op].tried++; let k = r.ok ? 'known' : r.reason;
    if (r.ok) { const v = embed(r.traits), d = near(v); if (d > cal.newSpecies) {
      const fine = await pool.run('rescaled', { rule: r.rule, cells: r.cells, R2: Math.round(r.rule.R * 1.5), maxN: 256 });
      if (!fine.ok || M.distance(v, embed(fine.traits)) > cal.newSpecies) k = 'grid-bound'; else if (near(v) > cal.newSpecies) { k = 'new'; known.push(v); state.ops[op].kept++; state.finds.push({ id: 'find:' + seed, seed, op, parent: p.id, novelty: +d.toFixed(4), rule: r.rule, cells: r.cells, traits: r.traits, partners: r.partners, v }); } } }
    state.outcomes[k] = (state.outcomes[k] || 0) + 1;
  } })); pool.close(); fs.writeFileSync(out, JSON.stringify(state, (k, v) => (k === 'v' ? undefined : v))); console.log('tried', state.tried, state.outcomes, JSON.stringify(state.ops));
})();
