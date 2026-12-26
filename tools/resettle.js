/* A large body can still be changing when the breeder stops watching it, and then its replay does not match. Let such finds run on for 600 time units and enter the form they settle into as a new candidate.
   It gets no other favour: it still has to pass tools/ladder.js, and it must differ from everything already known.   node tools/resettle.js [least complexity] [units] */
const fs = require('fs'), path = require('path'), { Pool } = require('./pool.js'), M = require('../src/measure.js'), W = (f) => path.join(__dirname, '../work', f), read = (f) => JSON.parse(fs.readFileSync(W(f), 'utf8'));
(async () => {
  const least = +process.argv[2] || 20, units = +process.argv[3] || 600, cal = read('calibration.json'), S = read('finds.json'), L = read('ladder-finds.json'), ids = new Set(S.finds.map((f) => f.id)), pool = new Pool(), V = S.finds.map((f) => [f.id, M.embed(f.traits, cal.spreads)]);
  const todo = S.finds.filter((f) => f.traits.complexity >= least && L[f.id] && !L[f.id].some((r) => r.label === 'dt/2') && !String(f.id).includes('settled'));
  await Promise.all(todo.map(async (f) => {
    const r = await pool.run('observe', { rule: f.rule, cells: f.cells, opt: { N: 256, settle: units, window: 60 } }); if (!r.ok) return console.log(f.id, 'does not last:', r.reason, 'at', r.at);
    const v = M.embed(r.traits, cal.spreads), [near, d] = V.filter(([id]) => id !== f.id).map(([id, w]) => [id, M.distance(v, w)]).sort((a, b) => a[1] - b[1])[0]; console.log(f.id, 'complexity', f.traits.complexity.toFixed(0), 'to', r.traits.complexity.toFixed(0), 'nearest', near, d.toFixed(2));
    if (d > cal.newSpecies) { const id = f.id + ':settled'; if (!ids.has(id)) S.finds.push({ id, seed: f.seed, op: f.op, parent: f.id, novelty: +d.toFixed(4), rule: f.rule, cells: r.cells, traits: r.traits }); }
  })); pool.close(); fs.writeFileSync(W('finds.json'), JSON.stringify(S)); console.log('newSpecies', cal.newSpecies);
})();
