/* Scale test for the vetted creatures of several channels: coarser drawings, half the time step and, for rules of up to nine kernels, twice the cells.
   node tools/ladder-multi.js [seconds]   Resumable: work/ladder-multi.json, which starts from the runs that vet-multi.js already made. */
const fs = require('fs'), path = require('path'), { Pool } = require('./pool.js'), M = require('../src/measure.js'), { candidates, round } = require('./vet-multi.js'), W = (f) => path.join(__dirname, '../work', f);
(async () => {
  const secs = +process.argv[2] || 1e9, vet = JSON.parse(fs.readFileSync(W('vet-multi.json'), 'utf8')), done = fs.existsSync(W('ladder-multi.json')) ? JSON.parse(fs.readFileSync(W('ladder-multi.json'), 'utf8')) : {}, { cal, list } = candidates(), t0 = Date.now(), pool = new Pool(), save = () => fs.writeFileSync(W('ladder-multi.json'), JSON.stringify(done)), todo = list.filter((c) => vet[c.id] && vet[c.id].ok && !done[c.id]); let n = 0;
  await Promise.all(Array.from({ length: pool.size }, async () => { while (todo.length && Date.now() - t0 < secs * 1000) {
    const c = todo.shift(), rule = round(c.rule), R = rule.R, runs = vet[c.id].scale.slice();
    for (const [label, o] of [['x0.5', { R2: Math.round(R / 2) }], ['x0.75', { R2: Math.round(R * 0.75) }], ['dt/2', { T2: rule.T * 2 }]].concat(rule.kernels.length <= 9 ? [['x2', { R2: R * 2 }]] : [])) {
      if (o.R2 && o.R2 < 6) continue; const r = await pool.run('rescaled', Object.assign({ rule, cells: c.cells, window: 30, maxN: 512 }, o)).catch(() => ({ ok: false, reason: 'error' }));
      runs.push(r.ok ? { label, R: o.R2 || R, T: o.T2 || rule.T, ok: 1, d: +M.distance(c.v, M.embed(r.traits, cal.spreads)).toFixed(4), speed: r.traits.speed, mass: r.traits.mass, gyradius: r.traits.gyradius } : { label, R: o.R2 || R, T: o.T2 || rule.T, ok: 0, why: r.reason });
    }
    done[c.id] = runs; if (++n % 20 === 0) save();
  } })); pool.close(); save(); const s = {}; Object.values(done).flat().forEach((r) => { const k = (s[r.label] = s[r.label] || { n: 0, lives: 0, same: 0 }); k.n++; if (r.ok) { k.lives++; if (r.d <= cal.newSpecies) k.same++; } }); console.log('left', todo.length, JSON.stringify(s), (Date.now() - t0) / 1e3 | 0, 's');
})();
