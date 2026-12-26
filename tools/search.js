/* Novelty search. Breeds candidates from known creatures and from its own finds,
   keeps those that pass the creature test and are far from everything kept so far.
   Usage: node tools/search.js <seconds> <seed> [out.json] [big]   Resumes from out.json.
   big: large and intricate bodies only. Breeds in a dish of 256 from the largest and most intricate parents, and keeps what is among the top few per cent for size or detail. */
const fs = require('fs'), path = require('path');
const { Pool } = require('./pool.js'), core = require('../src/core.js'), M = require('../src/measure.js');
const root = path.join(__dirname, '..'), secs = +process.argv[2] || 60, seed0 = +process.argv[3] || 1, out = path.join(root, process.argv[4] || 'work/finds.json');
const big = process.argv[5] === 'big', RMAX = big ? 13 : 18, worth = (t) => Math.log(t.complexity) + Math.log(Math.max(0.3, t.gyradius)) + 0.15 * t.kernels, large = (t) => t.complexity >= 21 || (t.gyradius >= 2.6 && t.complexity >= 12);
(async () => {
  const cal = JSON.parse(fs.readFileSync(path.join(root, 'work/calibration.json'), 'utf8')), up = JSON.parse(fs.readFileSync(path.join(root, 'data/upstream/animals.json'), 'utf8')), meas = JSON.parse(fs.readFileSync(path.join(root, 'work/upstream.json'), 'utf8'));
  const chan = Object.entries(meas).filter(([i, r]) => r.ok && up[i].params.R > 2).map(([i, r]) => ({ id: 'chan:' + i, rule: core.normaliseRule(up[i].params), cells: r.cells, traits: r.traits, v: M.embed(r.traits, cal.spreads) }));
  // Work at R <= 18 on a 128 grid: larger drawings are the same creatures at finer resolution.
  const parents = [];
  for (const c of chan) { if (c.rule.R > RMAX) { const f = RMAX / c.rule.R; c.rule = Object.assign({}, c.rule, { R: RMAX }); c.cells = core.decodeCells(c.cells).map((p) => core.encodeRLE(core.resample(p, f))); } const p = core.decodeRLE(c.cells[0]); if (Math.max(p.w, p.h) < (big ? 200 : 92)) parents.push(c); }
  const state = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : { tried: 0, next: seed0 * 1e6, outcomes: {}, ops: {}, finds: [] };
  // Finds that a later scale test rejected are dropped, so they neither block nor breed.
  const ladder = path.join(root, 'work/ladder-finds.json'), L = fs.existsSync(ladder) ? JSON.parse(fs.readFileSync(ladder, 'utf8')) : {}, bad = state.finds.filter((f) => L[f.id] && !L[f.id].some((r) => r.label === 'dt/2'));
  if (bad.length) { // keep who their parents were, so descent can still be traced through them
    const lf = path.join(root, 'work/lineage.json'), line = fs.existsSync(lf) ? JSON.parse(fs.readFileSync(lf, 'utf8')) : {}; state.finds.forEach((f) => { line[f.id] = f.parent; }); fs.writeFileSync(lf, JSON.stringify(line));
    state.finds = state.finds.filter((f) => !bad.includes(f)); state.outcomes.new -= bad.length; state.outcomes['grid-bound'] = (state.outcomes['grid-bound'] || 0) + bad.length; }
  state.finds.forEach((f) => { f.v = M.embed(f.traits, cal.spreads); });
  const u = core.rng(state.next), pool = new Pool(), t0 = Date.now(), known = chan.map((c) => c.v).concat(state.finds.map((f) => f.v));
  const near = (v) => { let b = Infinity; for (const w of known) { const d = M.distance(v, w); if (d < b) b = d; } return b; };
  const choose = () => { // half known creatures, half finds; prefer the more complex of two draws
    const list = state.finds.length > 20 && u() < 0.55 ? state.finds : parents, a = u.pick(list), b = u.pick(list); if (big) { // the best of twelve lines of descent, each spoken for by one member, so that one large family does not parent everything
      const lines = new Map(); for (const q of list) { const k = line(q.id); if (!lines.has(k)) lines.set(k, []); lines.get(k).push(q); } const all = Array.from(lines.values()); let m = null; for (let i = 0; i < 12; i++) { const fam = u.pick(all), q = u.pick(fam); if (!m || worth(q.traits) > worth(m.traits)) m = q; } return m; } return a.traits.complexity * (1 + a.traits.kernels / 4) > b.traits.complexity * (1 + b.traits.kernels / 4) ? a : b;
  };
  const line = (id) => { const by = new Map(state.finds.map((f) => [f.id, f.parent])); let n = 0; while (by.has(id) && n++ < 200) id = by.get(id); return id; };
  const lane = async () => {
    while (Date.now() - t0 < secs * 1000) {
      const p = choose(), seed = state.next++, r = await pool.run('candidate', { parent: { rule: p.rule, cells: p.cells }, seed, big, N: big ? 256 : 128 }); state.tried++;
      const op = r.op || 'none'; state.ops[op] = state.ops[op] || { tried: 0, kept: 0 }; state.ops[op].tried++;
      let k = r.ok ? 'known' : r.reason;
      if (r.ok && big && !large(r.traits)) k = 'small'; else if (r.ok) { const v = M.embed(r.traits, cal.spreads), d = near(v); if (d > cal.newSpecies) {
        // It must be the same creature when redrawn 1.5 times finer; otherwise the grid is holding it up.
        const fine = await pool.run('rescaled', { rule: r.rule, cells: r.cells, R2: Math.round(r.rule.R * 1.5), maxN: big ? 512 : 256 }), same = fine.ok && M.distance(v, M.embed(fine.traits, cal.spreads)) <= cal.newSpecies;
        if (!same) k = 'grid-bound'; else if (near(v) > cal.newSpecies) { k = 'new'; known.push(v); state.ops[op].kept++; state.finds.push({ id: 'find:' + seed, seed, op, parent: p.id, novelty: +d.toFixed(4), rule: r.rule, cells: r.cells, traits: r.traits, v }); } } }
      state.outcomes[k] = (state.outcomes[k] || 0) + 1;
    }
  };
  await Promise.all(Array.from({ length: pool.size * 2 }, lane)); pool.close();
  fs.writeFileSync(out, JSON.stringify(state, (k, v) => (k === 'v' ? undefined : v))); console.log(out, 'tried', state.tried, state.outcomes, JSON.stringify(state.ops));
})();
