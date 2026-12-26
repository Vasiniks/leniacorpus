/* Which creatures last? Each is shaken by 1% and watched for 1,000 time units by tools/longevity.py; this prepares the list and judges the result.
   node tools/longevity.js list [file of candidates]   Writes work/long-in.json: every listed creature, or those in the file, that has no verdict yet.
   python3 tools/longevity.py [seconds]                 Watches them. Resumable. Writes work/long-out.jsonl.
   node tools/longevity.js judge                        Checks that the survivors are still in one piece and writes work/longevity.json {id: {ok, why, at, mark}}. */
const fs = require('fs'), path = require('path'), crypto = require('crypto'), core = require('../src/core.js'), M = require('../src/measure.js'), W = (f) => path.join(__dirname, '../work', f), file = W('longevity.json');
const mark = (c) => crypto.createHash('md5').update(JSON.stringify([core.normaliseRule(c.rule), [].concat(c.cells)])).digest('hex').slice(0, 10), read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : {});
module.exports = { mark, file, read: () => read(file) };
if (require.main === module) {
  const done = read(file);
  if (process.argv[2] === 'list') {
    const L = process.argv[3] ? JSON.parse(fs.readFileSync(process.argv[3])) : require('../data/multichannel.js').creatures.filter((c) => c.traits), out = [];
    for (const c of L) { const k = mark(c); if (done[c.id] && done[c.id].mark === k) continue; const r = core.normaliseRule(c.rule), ps = core.decodeCells([].concat(c.cells)); out.push({ id: c.id, mark: k, N: Math.max(128, core.gridFor(ps, r.R, 2)), R: r.R, T: r.T, C: r.C, kernels: r.kernels, cells: ps.map((p) => ({ w: p.w, h: p.h, P: Array.from(p.data, (v) => +v.toFixed(5)) })) }); }
    fs.writeFileSync(W('long-in.json'), JSON.stringify(out)); if (fs.existsSync(W('long-out.jsonl'))) fs.unlinkSync(W('long-out.jsonl')); console.log(out.length, 'to watch');
  } else {
    fs.readFileSync(W('long-out.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).forEach((r) => {
      if (r.ok && r.end) { const patterns = r.end.map((p) => ({ w: p.w, h: p.h, data: Float64Array.from(p.P) })), sim = new core.Sim(r.N, { R: r.R, T: 1, C: patterns.length, kernels: patterns.map((_, i) => ({ b: [1], m: 0.5, s: 0.1, h: 1, r: 1, kn: 1, gn: 1, c: [i, i] })) }); sim.place(patterns); if (M.shape(sim).parts > 1) { r.ok = false; r.why = 'divides'; r.at = 1000; } }
      if (r.why === 'changes' && r.ends && r.ends.every((v) => Math.abs(v - 1) <= 0.15)) { r.ok = true; r.why = r.at = undefined; } // it swung and came back
      done[r.id] = { ok: r.ok, why: r.why, at: r.at, ends: r.ends, mark: r.mark };
    }); fs.writeFileSync(file, JSON.stringify(done)); const s = {}; Object.values(done).forEach((r) => { const k = r.ok ? 'lasts' : r.why; s[k] = (s[k] || 0) + 1; }); console.log(Object.keys(done).length, 'judged', s);
  }
}
