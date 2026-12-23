/* Scale test. Redraws each creature at other resolutions and time steps and asks
   whether it lives and is still the same creature.
   Usage: node tools/ladder.js upstream|finds [seconds]   Resumable. */
const fs = require('fs'), path = require('path');
const { Pool } = require('./pool.js'), M = require('../src/measure.js');
const root = path.join(__dirname, '..'), which = process.argv[2], secs = +process.argv[3] || 1e9, out = path.join(root, `work/ladder-${which}.json`), read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
(async () => {
  const cal = read('work/calibration.json'), done = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {};
  let items;
  if (which === 'upstream') { const up = read('data/upstream/animals.json'), m = read('work/upstream.json'); items = Object.keys(m).filter((i) => m[i].ok && up[i].params.R > 2).map((i) => ({ id: 'chan:' + i, rule: up[i].params, cells: m[i].cells, traits: m[i].traits })); }
  else items = read('work/finds.json').finds;
  const pool = new Pool(), t0 = Date.now(), save = () => fs.writeFileSync(out, JSON.stringify(done)), todo = items.filter((c) => !done[c.id]);
  let n = 0;
  const lane = async () => {
    while (todo.length && Date.now() - t0 < secs * 1000) {
      const c = todo.shift(), v = M.embed(c.traits, cal.spreads), R = (c.rule.R || (c.rule[0] && c.rule[0].R)), T = c.rule.T, runs = [];
      const test = async (label, o) => { const r = await pool.run('rescaled', Object.assign({ rule: c.rule, cells: c.cells, window: 30 }, o)); runs.push(r.ok ? { label, R: o.R2 || R, T: o.T2 || T, ok: 1, d: +M.distance(v, M.embed(r.traits, cal.spreads)).toFixed(4), speed: r.traits.speed, mass: r.traits.mass, gyradius: r.traits.gyradius } : { label, R: o.R2 || R, T: o.T2 || T, ok: 0, why: r.reason }); return r.ok; };
      if (which !== 'upstream') { // a find must first survive replay from its stored pattern, and a 10% shake
        // and be the same creature when redrawn finer. Cheapest test first; stop at the first failure.
        const same = () => runs[runs.length - 1].d <= cal.newSpecies;
        if (!(await test('replay', {})) || !same() || !(await test('shaken', { noise: 0.1 })) || !(await test('x1.5', { R2: Math.round(R * 1.5) })) || !same()) { done[c.id] = runs; continue; }
      }
      const up = Math.round(R * 1.5); if (which === 'upstream' && up <= 54) await test('x1.5', { R2: up });
      await Promise.all([[0.5, 'x0.5'], [0.75, 'x0.75'], [2, 'x2']].filter(([f]) => Math.round(R * f) >= 6 && Math.round(R * f) <= 40).map(([f, l]) => test(l, { R2: Math.round(R * f) })).concat(test('dt/2', { T2: T * 2 })));
      done[c.id] = runs; if (++n % 25 === 0) save();
    }
  };
  await Promise.all(Array.from({ length: pool.size }, lane)); pool.close(); save();
  const s = {}; Object.values(done).flat().forEach((r) => { const k = s[r.label] = s[r.label] || { lives: 0, same: 0, n: 0 }; k.n++; if (r.ok) { k.lives++; if (r.d <= cal.newSpecies) k.same++; } }); console.log(which, 'left', todo.length, JSON.stringify(s), ((Date.now() - t0) / 1000 | 0) + 's');
})();
