/* Last check on data/multichannel-mechanisms.js: run every entry at its own size for up to 500 time units and drop any whose verdict changes. node tools/confirm-mech-multi.js */
const fs = require('fs'), path = require('path'), { Pool } = require('./pool.js'), f = path.join(__dirname, '../data/multichannel-mechanisms.js');
(async () => {
  const all = require(f).items.filter((c) => c.rule.C > 1 && /^LX/.test(c.code)), pool = new Pool(+process.env.WORKERS || 8), t0 = Date.now(), bad = [];
  await Promise.all(all.map(async (c) => { const v = await pool.run('study', { rule: c.rule, cells: c.cells, opt: { N: 256, time: 500, quick: 60 } }); if (v.kind !== c.mech.kind) bad.push(c.code); console.log(c.code, c.mech.kind, c.mech.dimension, '->', v.kind, v.dimension && v.dimension.toFixed(2), v.why, 'x' + (v.growth || 0).toFixed(1)); })); pool.close();
  const src = fs.readFileSync(f, 'utf8'), at = src.indexOf('{"meta"'), end = src.lastIndexOf('}') + 1, d = JSON.parse(src.slice(at, end)); d.items = d.items.filter((c) => !bad.includes(c.code)); d.meta.kept = d.items.length; d.meta.unsteady = (d.meta.unsteady || 0) + bad.length;
  fs.writeFileSync(f, src.slice(0, at) + JSON.stringify(d) + src.slice(end)); console.log('dropped', bad.join(' ') || 'none', 'kept', d.items.length, (Date.now() - t0) / 1e3 | 0, 's');
})();
