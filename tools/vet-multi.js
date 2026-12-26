/* Which multichannel candidates earn a place? Reads Chan's finds (work/found.json, work/demo.json), our set-aside two-channel finds and work/finds-multi.json.
   A candidate must be unlike everything already listed, survive replay from its rounded rule, a 10% shake and a 1.5 times finer drawing,
   and be one creature of several channels by the experiment in src/partners.js. Cheapest test first.
   node tools/vet-multi.js [seconds]   Resumable: work/vet-multi.json {id: {ok, why, scale, partners}} */
const fs = require('fs'), path = require('path'), { Pool } = require('./pool.js'), core = require('../src/core.js'), M = require('../src/measure.js');
const W = (f) => path.join(__dirname, '../work', f), read = (f) => JSON.parse(fs.readFileSync(W(f), 'utf8')), has = (f) => fs.existsSync(W(f));
const round = (r) => { const n = core.normaliseRule(r); return { R: n.R, T: n.T, kernels: n.kernels.map((k) => ({ b: k.b.map((v) => +v.toFixed(4)), m: k.m, s: k.s, h: k.h, r: k.r, kn: k.kn, gn: k.gn, c: k.c })) }; };
function candidates() {
  const cal = read('calibration.json'), v = (c) => Object.assign(c, { v: M.embed(c.traits, cal.spreads) }), found = Object.entries(read('found.json')).filter(([, r]) => r.ok).map(([id, r]) => ({ id, from: 'found', named: r.name, code: r.code, rule: r.rule, cells: r.cells, traits: r.traits }));
  const bred = (has('finds-two-channel-backup.json') ? read('finds-two-channel-backup.json').finds.filter((f) => core.normaliseRule(f.rule).C > 1).map((f) => Object.assign({}, f, { id: f.id.replace('find:', 'two:') })) : []).concat(['finds-multi.json', 'finds-pairs.json', 'finds-many.json'].filter(has).flatMap((f) => read(f).finds)).map((f) => ({ id: f.id, from: 'bred', rule: f.rule, cells: f.cells, traits: f.traits, parent: f.parent, op: f.op, seed: f.seed, novelty: f.novelty }));
  return { cal, list: found.concat(bred).map(v) };
}
module.exports = { candidates, round };
if (require.main === module) (async () => {
  const secs = +process.argv[2] || 1e9, { cal, list } = candidates(), delta = cal.newSpecies, done = has('vet-multi.json') ? read('vet-multi.json') : {}, t0 = Date.now(), pool = new Pool(), save = () => fs.writeFileSync(W('vet-multi.json'), JSON.stringify(Object.fromEntries(Object.entries(done).filter(([, r]) => r.ok || r.why))));
  // Chan's finds come first, the most intricate of each lot leading, so a duplicate is credited to Chan and represented by its richest form.
  const order = list.sort((a, b) => (a.named ? 0 : 1) - (b.named ? 0 : 1) || (a.from === 'found' ? 0 : 1) - (b.from === 'found' ? 0 : 1) || b.traits.complexity - a.traits.complexity), kept = order.filter((c) => done[c.id] && done[c.id].ok), like = (c) => kept.find((k) => k !== c && M.distance(k.v, c.v) <= delta), todo = order.filter((c) => !done[c.id]); let n = 0;
  await Promise.all(Array.from({ length: pool.size }, async () => { while (todo.length && Date.now() - t0 < secs * 1000) {
    if (++n % 20 === 0) save(); const c = todo.shift(), rule = round(c.rule), scale = [], out = done[c.id] = { ok: false }; let twin = like(c); if (twin) { out.why = 'same as'; out.twin = twin.id; continue; }
    const test = async (label, o) => { const r = await pool.run('rescaled', Object.assign({ rule, cells: c.cells, window: 30, maxN: 512 }, o)).catch(() => ({ ok: false, reason: 'error' })), d = r.ok ? +M.distance(c.v, M.embed(r.traits, cal.spreads)).toFixed(4) : undefined; scale.push(r.ok ? { label, R: o.R2 || rule.R, T: rule.T, ok: 1, d, speed: r.traits.speed, mass: r.traits.mass, gyradius: r.traits.gyradius } : { label, R: o.R2 || rule.R, T: rule.T, ok: 0, why: r.reason }); return r.ok && d <= delta; };
    if (!(await test('replay', {}))) { out.why = 'replay'; continue; }
    if (!(await test('shaken', { noise: 0.1 }))) { out.why = 'shaken'; continue; }
    const p = await pool.run('partners', { rule, cells: c.cells }).catch((e) => ({ partnership: 'error' })); out.partners = p; if (/single|none|error/.test(p.partnership)) { out.why = p.partnership; continue; }
    if (!(await test('x1.5', { R2: Math.round(rule.R * 1.5) }))) { out.why = 'x1.5'; continue; }
    if ((twin = like(c))) { out.why = 'same as'; out.twin = twin.id; continue; }
    out.ok = true; out.scale = scale; kept.push(c); 
  } })); pool.close(); save(); const s = {}; order.forEach((c) => { const q = done[c.id]; if (q) { const k = c.from + ' ' + (q.ok ? 'kept' : q.why); s[k] = (s[k] || 0) + 1; } }); console.log('left', todo.length, s, (Date.now() - t0) / 1e3 | 0, 's');
})();
