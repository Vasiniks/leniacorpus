/* How sturdy is each listed gun? One noisy start can be lucky, so each is started from eight, with every cell 10% off (standard deviation), and watched for eight beats.
   node tools/noisy.js list && python3 tools/gunrun.py work/noisy-in.json work/noisy-out.json 8.3 256 0.1 16 && python3 tools/gunrun.py work/noisy-in-wide.json work/noisy-out-wide.json 8.3 400 0.1 8 && node tools/noisy.js judge
   node tools/noisy.js exact LG07,LG08 4   # the same question on the processor, in double precision, from so many starts
   A start counts if every stream fires on every beat after its first shot, with no gap over 1.2 beats, at most one shot between the streams, and nothing else leaves. Writes work/noisy.json {code: [even, starts]}. */
const fs = require('fs'), path = require('path'), core = require('../src/core.js'), W = (f) => path.join(__dirname, '../work', f), G = require('../data/guns.js').items.filter((c) => c.roles), P = JSON.parse(fs.readFileSync(W('gunparts.json'))).gliders, STARTS = 8;
const wide = (c) => c.rule.kernels.some((k) => k.r > 10);
if (process.argv[2] === 'list') {
  const row = (c, i) => { const rule = core.normaliseRule(c.rule), H = 5 / rule.T, g = P.find((q) => q.id === c.fires) || P.find((q) => q.id === 'chan:4'); // its mass only sets the unit in which shots are weighed
    return { id: c.code + '#' + i, rule, cells: core.decodeCells(c.cells).map((p) => ({ w: p.w, h: p.h, data: Array.from(p.data) })), beat: c.mech.interval / H, H, mass: g.mass, glider: g.name }; };
  for (const [f, L] of [['noisy-in.json', G.filter((c) => !wide(c))], ['noisy-in-wide.json', G.filter(wide)]]) { const out = L.flatMap((c) => Array.from({ length: STARTS }, (_, i) => row(c, i))); fs.writeFileSync(W(f), JSON.stringify(out)); console.log(f, out.length); }
} else if (process.argv[2] === 'exact') { // the graphics card rounds to seven figures, the processor to sixteen: tells a gun that noise upsets from one that rounding upsets
  const { Pool } = require('./pool.js'), pool = new Pool(), want = process.argv[3].split(','), n = +process.argv[4] || 4;
  Promise.all(G.filter((c) => want.includes(c.code)).flatMap((c) => Array.from({ length: n }, async (_, i) => { const T = core.normaliseRule(c.rule).T, H = 5 / T, r = await pool.run('study', { rule: c.rule, cells: c.cells, noise: i ? 0.1 : 0, seed: 100 + i, opt: { barrels: (c.mech.streams || [1]).length, N: wide(c) ? 512 : 256, time: Math.round(9.3 * c.mech.interval), quick: Math.round(200 * H), span: Math.round(80 * H) } }); console.log(c.code, i ? 'noisy start ' + i : 'plain', r.kind, r.reason || '', 'jitter', r.jitter === undefined ? '' : r.jitter.toFixed(3), (r.streams || []).map((s) => s.shots).join('+')); }))).then(() => pool.close());
} else {
  const R = ['noisy-out.json', 'noisy-out-wide.json'].flatMap((f) => JSON.parse(fs.readFileSync(W(f)))), out = {}, turn = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  for (const c of G) {
    const want = c.mech.streams ? c.mech.streams.length : 1, rows = R.filter((r) => r.id.split('#')[0] === c.code), bad = []; let even = 0;
    for (const r of rows) {
      const S = []; const N = r.dish, where = (e) => (Math.atan2(e[3] - N / 2, e[4] - N / 2) * 180) / Math.PI; // sorted by the place where they leave, as in the full test: gliders side by side share a heading
      r.events.slice().sort((a, b) => a[0] - b[0]).forEach((e) => { const a = where(e), s = S.map((q) => [turn(q.a, a), q]).filter((q) => q[0] < 15).sort((p, q) => p[0] - q[0])[0]; if (s) s[1].t.push(e[0]); else S.push({ a, t: [e[0]] }); });
      const n = S.map((s) => s.t.length), gap = Math.max(...S.map((s) => (s.t.length > 1 ? Math.max(...s.t.slice(1).map((v, i) => v - s.t[i])) : 9)), 0), ok = S.length === want && gap < 1.2 && Math.max(...n) - Math.min(...n) <= 1 && Math.max(...n) >= 5; if (ok) even++; else bad.push(n.join('+') + ' gap ' + gap.toFixed(1));
    }
    out[c.code] = [even, rows.length]; console.log(c.code, c.name, `${even} of ${rows.length}`, bad.join(' | '));
  }
  fs.writeFileSync(W('noisy.json'), JSON.stringify(out));
}
