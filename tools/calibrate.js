/* How far apart are two measurements of the SAME creature, and of different ones?
   The threshold for calling something new comes from this, not from taste. */
const fs = require('fs'), path = require('path');
const { Pool } = require('./pool.js'), core = require('../src/core.js'), M = require('../src/measure.js');
const root = path.join(__dirname, '..');
(async () => {
  const up = JSON.parse(fs.readFileSync(path.join(root, 'data/upstream/animals.json'), 'utf8')), meas = JSON.parse(fs.readFileSync(path.join(root, 'work/upstream.json'), 'utf8'));
  const ids = Object.keys(meas).filter((i) => meas[i].ok && up[i].params.R > 2), spreads = M.spreads(ids.map((i) => meas[i].traits)), V = {}; ids.forEach((i) => { V[i] = M.embed(meas[i].traits, spreads); });
  const pool = new Pool(), pick = ids.filter((i) => up[i].params.R <= 20).filter((_, k) => k % 3 === 0), within = []; let lost = 0;
  await Promise.all(pick.flatMap((i) => [{ angle: 0.7 }, { R2: Math.round(up[i].params.R * 1.5) }].map(async (o) => { const r = await pool.run('rescaled', Object.assign({ rule: up[i].params, cells: meas[i].cells, maxN: 256 }, o)); if (r.ok) within.push(M.distance(V[i], M.embed(r.traits, spreads))); else lost++; })));
  pool.close(); within.sort((a, b) => a - b); const q = (a, p) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
  const between = ids.map((i) => Math.min(...ids.filter((j) => up[j].name !== up[i].name).map((j) => M.distance(V[i], V[j])))).sort((a, b) => a - b);
  const all = []; for (let a = 0; a < ids.length; a += 3) for (let b = a + 1; b < ids.length; b += 7) all.push(M.distance(V[ids[a]], V[ids[b]])); all.sort((a, b) => a - b);
  const sum = { replicates: within.length, lost, within: { p50: q(within, 0.5), p75: q(within, 0.75), p90: q(within, 0.9), p95: q(within, 0.95) }, nearestOtherName: { p10: q(between, 0.1), p50: q(between, 0.5), p90: q(between, 0.9) }, randomPair: { p5: q(all, 0.05), p50: q(all, 0.5) } };
  const newSpecies = +q(within, 0.95).toFixed(4); fs.writeFileSync(path.join(root, 'work/calibration.json'), JSON.stringify({ spreads, newSpecies, summary: sum })); console.log(JSON.stringify(sum, null, 1), 'newSpecies', newSpecies);
})();
