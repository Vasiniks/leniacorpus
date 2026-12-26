/* Write the proven guns out plainly for tools/guncross.py: node tools/guncross.js   Reads data/guns.js, writes work/guncross-units.json */
const fs = require('fs'), path = require('path'), core = require('../src/core.js'), D = require('../data/guns.js').items.filter((c) => /^gun:/.test(c.id) && !c.units);
fs.writeFileSync(path.join(__dirname, '../work/guncross-units.json'), JSON.stringify(D.map((c) => ({ code: c.code, name: c.name, rule: core.normaliseRule(c.rule), interval: c.mech.interval, cells: core.decodeCells(c.cells).map((p) => ({ w: p.w, h: p.h, data: Array.from(p.data, (v) => +v.toFixed(6)) })) }))));
console.log(D.map((c) => c.code).join(' '));
