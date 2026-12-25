/* Chan's unnamed multichannel finds (MIT, github.com/Chakazul/Lenia, Python/found/22*.json and 23*.json), read from work/found/.
   node tools/found.js [seconds]   Applies the creature test to each. Drawings finer than R 15 are redrawn at R 15. Resumable: work/found.json */
const fs = require('fs'), path = require('path'), { Pool } = require('./pool.js'), core = require('../src/core.js'), dir = path.join(__dirname, '../work/found'), out = path.join(__dirname, '../work/found.json');
function load() {
  const all = [];
  for (const f of fs.readdirSync(dir).filter((f) => /^2[23]\d?\w*\.json$/.test(f)).sort()) {
    const set = f.replace('.json', ''), text = fs.readFileSync(path.join(dir, f), 'utf8'), add = (x) => { if (x && x.params && x.cells && x.params[0] && x.params[0].R > 0 && x.params[0].T > 0) all.push({ id: `found:${set}-${all.filter((a) => a.set === set).length + 1}`, set, code: x.code, note: x.name, params: x.params, cells: [].concat(x.cells) }); };
    let whole; try { whole = JSON.parse(text); } catch (e) { /* one entry, or one list, per line */ }
    if (whole) [].concat(whole).forEach(add);
    else { let buf = ''; for (const line of text.split('\n')) { const t = line.trim(); if (!t) continue; buf += t; try { const v = JSON.parse(buf.replace(/,$/, '')); buf = ''; [].concat(v).forEach(add); } catch (e) { if (t.startsWith('{"code"') && buf !== t) buf = t; if (/^"[^"]*",?$/.test(t)) buf = ''; } } }
  }
  return all;
}
module.exports = { load };
if (require.main === module) (async () => {
  const secs = +process.argv[2] || 1e9, limit = +process.argv[3] || 1e9, all = load(), done = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {}, t0 = Date.now(), pool = new Pool(), sets = {}; all.forEach((a) => { sets[a.set] = (sets[a.set] || 0) + 1; }); console.log('patterns', all.length, sets);
  const seen = new Set(), todo = all.filter((a) => { const k = JSON.stringify([a.params, a.cells]); if (seen.has(k) || done[a.id]) return false; seen.add(k); return true; }).slice(0, limit), save = () => fs.writeFileSync(out, JSON.stringify(done)); let n = 0;
  await Promise.all(Array.from({ length: pool.size }, async () => { while (todo.length && Date.now() - t0 < secs * 1000) {
    const a = todo.shift(), rule = core.normaliseRule(a.params), t = Date.now(), f = Math.min(1, 15 / rule.R); let ps = core.decodeCells(a.cells); if (f < 1) ps = ps.map((p) => core.resample(p, f)); rule.R = Math.round(rule.R * f);
    const { w, h } = ps[0];
    const r = Math.max(w, h) > 330 ? { ok: false, reason: 'too large' } : await pool.run('observe', { rule, cells: ps.map(core.encodeRLE), opt: { settle: 20, window: 40 } }).catch((e) => ({ ok: false, reason: 'error ' + String(e).slice(0, 80) }));
    done[a.id] = Object.assign({ set: a.set, code: a.code, rule, start: r.ok ? undefined : ps.map(core.encodeRLE), ms: Date.now() - t }, r); if (++n % 40 === 0) save();
  } })); pool.close(); save();
  const c = {}; Object.values(done).forEach((r) => { const k = r.ok ? 'creature' : r.reason; c[k] = (c[k] || 0) + 1; }); console.log('measured', Object.keys(done).length, 'left', todo.length, c, 'mean', Math.round(Object.values(done).reduce((a, r) => a + r.ms, 0) / Object.keys(done).length), 'ms', (Date.now() - t0) / 1000 | 0, 's');
})();
