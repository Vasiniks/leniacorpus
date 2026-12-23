/* Measure every creature in Chan's directory from its stored pattern. Resumable. */
const fs = require('fs'), path = require('path');
const { Pool } = require('./pool.js');
const root = path.join(__dirname, '..'), out = path.join(root, 'work/upstream.json');
(async () => {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const all = JSON.parse(fs.readFileSync(path.join(root, 'data/upstream/animals.json'), 'utf8')), done = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {};
  const pool = new Pool(), t0 = Date.now(); let n = 0; const save = () => fs.writeFileSync(out, JSON.stringify(done));
  await Promise.all(all.map(async (a, i) => {
    if (!a.params || done[i]) return;
    done[i] = await pool.run('observe', { rule: a.params, cells: a.cells }); if (++n % 50 === 0) { save(); console.log(n, ((Date.now() - t0) / 1000).toFixed(0) + 's'); }
  }));
  save(); pool.close(); const v = Object.values(done), c = {}; v.forEach((r) => { const k = r.ok ? 'ok' : r.reason; c[k] = (c[k] || 0) + 1; });
  console.log('measured', v.length, c, ((Date.now() - t0) / 1000).toFixed(0) + 's');
})();
