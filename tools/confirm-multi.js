/* Last check before listing: replay each accepted creature of several channels for the full watch, from exactly what will be written.
   node tools/confirm-multi.js   Marks failures in work/vet-multi.json as "replay" and judges again whatever was turned down for being like them. Resumable. */
const fs = require('fs'), path = require('path'), { Pool } = require('./pool.js'), M = require('../src/measure.js'), { candidates, round } = require('./vet-multi.js'), file = path.join(__dirname, '../work/vet-multi.json');
(async () => {
  const { cal, list } = candidates(), d = JSON.parse(fs.readFileSync(file, 'utf8')), pool = new Pool(), t0 = Date.now(), save = () => fs.writeFileSync(file, JSON.stringify(d)), todo = list.filter((c) => d[c.id] && d[c.id].ok && !d[c.id].confirmed && !c.named), all = todo.length; let lost = 0, n = 0;
  await Promise.all(Array.from({ length: pool.size }, async () => { while (todo.length) { const c = todo.shift(), r = await pool.run('rescaled', { rule: round(c.rule), cells: c.cells }), dist = r.ok ? M.distance(c.v, M.embed(r.traits, cal.spreads)) : Infinity; if (dist <= cal.newSpecies) d[c.id].confirmed = +dist.toFixed(4); else { d[c.id] = { ok: false, why: 'replay', full: r.ok ? +dist.toFixed(4) : r.reason }; lost++; } if (++n % 50 === 0) save(); } }));
  pool.close(); let again = 0; for (const [k, v] of Object.entries(d)) if (v.twin && !(d[v.twin] && d[v.twin].ok)) { delete d[k]; again++; } save(); console.log('checked', all, 'lost', lost, 'to judge again', again, (Date.now() - t0) / 1e3 | 0, 's');
})();
