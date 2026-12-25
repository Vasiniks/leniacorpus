/* The mechanism test on Chan's multichannel finds that are not creatures, and on the named patterns of Chan's demo page.
   node tools/found-mech.js [seconds]   Redrawn at R 10. Resumable: work/found-mech.json */
const fs = require('fs'), path = require('path'), { Pool } = require('./pool.js'), core = require('../src/core.js'), W = (f) => path.join(__dirname, '../work', f);
(async () => {
  const secs = +process.argv[2] || 1e9, out = W('found-mech.json'), done = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {}, F = JSON.parse(fs.readFileSync(W('found.json'), 'utf8')), t0 = Date.now(), pool = new Pool(), save = () => fs.writeFileSync(out, JSON.stringify(done));
  const demo = fs.existsSync(W('demo.json')) ? JSON.parse(fs.readFileSync(W('demo.json'), 'utf8')) : [];
  const todo = demo.concat(Object.entries(F).filter(([, r]) => !r.ok && /unbounded|divided|unsettled/.test(r.reason)).map(([id, r]) => ({ id, rule: r.rule, cells: r.start }))).filter((a) => !done[a.id]); const rank = (a) => (/^demo/.test(a.id) ? 0 : { divided: 1, unbounded: 2 }[F[a.id].reason] || 3); todo.sort((a, b) => rank(a) - rank(b)); let n = 0;
  await Promise.all(Array.from({ length: pool.size }, async () => { while (todo.length && Date.now() - t0 < secs * 1000) {
    const a = todo.shift(), t = Date.now(), f = 10 / a.rule.R; done[a.id] = await pool.run('study', { rule: a.rule, cells: a.cells, f, opt: { N: 256, time: a.time || 150, quick: a.time || 50, probe: false } }).catch((e) => ({ kind: 'error', why: String(e).slice(0, 200) })); done[a.id].ms = Date.now() - t; if (++n % 5 === 0) save();
  } })); pool.close(); save(); const c = {}; Object.values(done).forEach((r) => { const k = r.kind + (r.kind === 'none' ? ' ' + r.why : ''); c[k] = (c[k] || 0) + 1; }); console.log('left', todo.length, c, (Date.now() - t0) / 1e3 | 0, 's');
  Object.entries(done).filter(([id, r]) => /gun|emitter|puffer|expander|error/.test(r.kind) || /^demo/.test(id)).slice(0, 60).forEach(([id, r]) => console.log(id, r.kind, r.why, 'shots', r.shots, 'every', r.interval && r.interval.toFixed(1), 'jit', r.jitter && r.jitter.toFixed(2), 'hold', r.hold && r.hold.toFixed(2), 'v', r.speed && r.speed.toFixed(3), (r.fates || []).join(), r.shotChannels));
})();
