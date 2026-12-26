/* List creatures that beat in place, redrawn at R = 13, for tools/clocks.py: node tools/clocks.js   Writes work/clocks-in.json */
const fs = require('fs'), path = require('path'), core = require('../src/core.js'), L = require('../data/multichannel.js').creatures.filter((c) => c.traits && core.normaliseRule(c.rule).C === 1), out = [];
for (const c of L) {
  const t = c.traits, r = core.normaliseRule(c.rule); if (c.fades || !(t.massCV > 0.012) || t.speed > 0.02 || r.R < 6 || r.kernels.some((k) => k.kn > 3 || k.r > 1)) continue;
  const p = core.resample(core.decodeCells(c.cells)[0], 13 / r.R); if (Math.max(p.w, p.h) > 58) continue;
  out.push({ id: c.id, name: c.name, R: 13, kernels: r.kernels, w: p.w, h: p.h, P: Array.from(p.data, (v) => +v.toFixed(5)), massCV: t.massCV, period: t.period });
}
fs.writeFileSync(path.join(__dirname, '../work/clocks-in.json'), JSON.stringify(out)); console.log(out.length, 'beat in place');
