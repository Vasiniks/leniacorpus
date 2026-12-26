/* Assemble data/catalogue.js: known creatures, new species, trees and trait statistics. */
const fs = require('fs'), path = require('path');
const { Pool } = require('./pool.js'), core = require('../src/core.js'), M = require('../src/measure.js'), D = require('../src/describe.js');
(async () => {
const root = path.join(__dirname, '..'), read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')), TARGET = +process.argv[2] || 300;
const up = read('data/upstream/animals.json'), meas = read('work/upstream.json'), cal = read('work/calibration.json'), fin = read('work/finds.json'), draft = process.argv.includes('--draft'), LU = draft ? {} : read('work/ladder-upstream.json'), LF = draft ? {} : read('work/ladder-finds.json');
const delta = cal.newSpecies, rk = (r) => { const n = core.normaliseRule(r); return { R: n.R, T: n.T, kernels: n.kernels.map((k) => ({ b: k.b.map((v) => +v.toFixed(4)), m: k.m, s: k.s, h: k.h, r: k.r, kn: k.kn, gn: k.gn, c: k.c })) }; };
const MULTI = ['work/finds-multi.json', 'work/finds-pairs.json'].filter((f) => fs.existsSync(path.join(root, f))).map(read), meta0 = {}, LM = fs.existsSync(path.join(root, 'work/ladder-multi.json')) ? read('work/ladder-multi.json') : {};
// Verdicts of the long watch (tools/longevity.js). A new creature that does not last is left out; Chan's named ones stay, marked. Names and codes given in an earlier build are kept.
const LONG = fs.existsSync(path.join(root, 'work/longevity.json')) ? read('work/longevity.json') : {}, lasts = (id) => !LONG[id] || LONG[id].ok, OLD = new Map(fs.existsSync(path.join(root, 'data/multichannel.js')) ? require('../data/multichannel.js').creatures.filter((c) => c.source !== 'chan' && c.name).map((c) => [c.id, { name: c.name, code: c.code, etymology: c.etymology }]) : []), OLDNAMES = [...OLD.values()].map((o) => o.name), dropped = { new: 0, found: 0 };
const nextCode = (pre) => { let n = Math.max(0, ...[...OLD.values()].filter((o) => o.code && o.code.startsWith(pre)).map((o) => +o.code.slice(pre.length)).filter(Number.isFinite)); return () => pre + String(++n).padStart(3, '0'); };
const cleanName = (s) => s.replace(/\s+/g, ' ').trim();

// ---- known creatures with Chan's classification
const chan = [], where = [];
up.forEach((a, i) => {
  if (a.code && a.code[0] === '>' && !a.params) { const lv = +a.code[1]; where.length = lv; where[lv] = cleanName(a.name.replace(/^(class|order|family|subfamily):\s*/, '')); return; }
  if (!a.params) return; const r = meas[i];
  chan.push({ id: 'chan:' + i, code: a.code, name: cleanName(a.name), cname: a.cname, source: 'chan', path: [1, 2, 3, 4].map((l) => where[l] || ''), rule: rk(a.params), cells: r.ok ? r.cells : [].concat(a.cells), raw: !r.ok, status: r.ok ? 'creature' : r.reason, traits: r.ok ? r.traits : null, scale: LU['chan:' + i] });
});
const lenia = chan.filter((c) => c.traits && c.rule.R > 2); lenia.forEach((c) => { c.v = M.embed(c.traits, cal.spreads); });

// ---- new species: survive every test, then keep the most interesting, well spread
const scaleOK = (runs) => ['replay', 'shaken', 'x1.5'].every((l) => { const r = (runs || []).find((q) => q.label === l); return r && r.ok && r.d <= delta; });
let pool = fin.finds.filter((f) => draft || scaleOK(LF[f.id])); const n0 = pool.length; pool = pool.filter((f) => lasts(f.id)); dropped.new += n0 - pool.length;
// Rounding a rule for storage can change a sensitive creature, so replay each from exactly what will be written.
if (!draft) {
  const workers = new Pool(), again = await Promise.all(pool.map((f) => workers.run('rescaled', { rule: rk(f.rule), cells: f.cells }))); workers.close();
  pool = pool.filter((f, i) => again[i].ok && M.distance(M.embed(again[i].traits, cal.spreads), M.embed(f.traits, cal.spreads)) <= delta);
}
const passed = pool.length;
pool.forEach((f) => { f.v = M.embed(f.traits, cal.spreads); });
const rank = (key) => { const s = pool.slice().sort((a, b) => key(a) - key(b)); s.forEach((f, i) => { f.interest = (f.interest || 0) + i / s.length; }); };
rank((f) => f.traits.complexity); rank((f) => f.novelty); rank((f) => f.traits.kernels + (f.traits.movement === 'stationary' ? 0 : 2) + (f.traits.symmetry >= 3 ? 2 : 0) + (f.traits.rhythm === 'periodic' ? 1 : 0));
const kept = [], seen = lenia.map((c) => c.v);
pool.sort((a, b) => b.interest - a.interest || a.seed - b.seed);
for (const f of pool) { if (kept.length >= TARGET) break; if (seen.every((w) => M.distance(w, f.v) > delta)) { kept.push(f); seen.push(f.v); } }
kept.forEach((f) => { const o = OLD.get(f.id); if (o) { f.name = o.name; f.etymology = o.etymology; } }); D.nameAll(kept, new Set(chan.map((c) => c.name).concat(OLDNAMES))); const codeLC = nextCode('LC');
kept.forEach((f) => { f.code = OLD.has(f.id) ? OLD.get(f.id).code : codeLC(); f.source = 'corpus'; f.status = 'creature'; f.scale = LF[f.id]; f.rule = rk(f.rule); });

// ---- creatures of several channels, vetted by tools/vet-multi.js. Classed by their channels, because Chan's families describe single-channel life.
const multi = [], two = {};
if (!draft && fs.existsSync(path.join(root, 'work/vet-multi.json'))) {
  const VM = require('./vet-multi.js'), ok = read('work/vet-multi.json'), labels = new Map(require('./found.js').load().map((f) => [f.id, f.note])), CAPS = { found: +process.argv[3] || 400, bred: +process.argv[4] || 200 }, order = { rhythm: { steady: 0, periodic: 1, irregular: 0.5 } };
  read('work/finds-two-channel-backup.json').finds.forEach((f) => { two[f.id] = f.parent; });
  const passedAll = VM.candidates().list.filter((c) => ok[c.id] && ok[c.id].ok), list = passedAll.filter((c) => c.named || lasts(c.id)), codeLP = nextCode('LP'); passedAll.forEach((c) => { if (!c.named && !lasts(c.id)) dropped[c.from === 'found' ? 'found' : 'new']++; }); const F0 = Object.entries(read('work/found.json')).filter(([id]) => /^found/.test(id)).map(([, r]) => r), why = (from) => { const o = {}; VM.candidates().list.filter((c) => c.from === from && ok[c.id]).forEach((c) => { const k = ok[c.id].ok ? 'ok' : ok[c.id].why; o[k] = (o[k] || 0) + 1; }); return o; }, B0 = MULTI.reduce((n, f) => n + f.tried, 0); meta0.multi = { read: F0.length, creatures: F0.filter((r) => r.ok).length, bred: B0, verdicts: { found: why('found'), bred: why('bred') }, passed: { found: list.filter((c) => c.from === 'found').length, bred: list.filter((c) => c.from === 'bred').length } };
  for (const from of ['found', 'bred']) { // each kind of partnership and layout gets its fair share: take the most interesting of each in turn
    const L = list.filter((c) => c.from === from), by = {}; L.forEach((c) => { c.partners = ok[c.id].partners; c.traits = D.withChannels(c.traits, c.partners); c.scale = LM[c.id] || ok[c.id].scale; c.score = Math.log(c.traits.complexity) + (c.traits.movement === 'stationary' ? 0 : 1) + (c.traits.symmetry >= 3 ? 1 : 0) + order.rhythm[c.traits.rhythm] + (/^\*\*/.test(labels.get(c.id) || '') ? 1 : 0) + (c.named ? 99 : 0); const k = [c.traits.inUse, c.traits.partnership, c.traits.layout, c.traits.apart >= 0.5, c.traits.movement].join(); (by[k] = by[k] || []).push(c); });
    Object.values(by).forEach((a) => a.sort((x, y) => y.score - x.score || (x.id < y.id ? -1 : 1))); const take = []; for (let i = 0; take.length < Math.min(L.length, CAPS[from]); i++) for (const a of Object.values(by)) if (a[i] && take.length < CAPS[from]) take.push(a[i]);
    take.sort((x, y) => x.traits.inUse - y.traits.inUse || y.score - x.score);
    take.forEach((c) => { const t = c.traits, N = ['Two', 'Three', 'Four', 'Five', 'Six'][t.inUse - 2] + ' channels', note = (labels.get(c.id) || '').replace(/^\*+/, '').trim(); multi.push(Object.assign(c, { source: c.named ? 'chan' : from === 'found' ? 'found' : 'corpus', name: c.named || (OLD.get(c.id) || {}).name, etymology: (OLD.get(c.id) || {}).etymology, code: from === 'found' ? c.code || c.id.slice(6) : (OLD.get(c.id) || {}).code || codeLP(), label: /[a-z]{4}/.test(note) && !/avg/.test(note) ? note : undefined, status: 'creature', rule: rk(c.rule), path: ['Several channels', N, `${N}, ${{ level: 'level', nested: 'one inside another', beside: 'side by side' }[t.layout]}`, { mutual: 'Channels need each other', carried: 'One channel carries another', loose: 'Channels can part' }[t.partnership]] })); });
  }
  D.nameAll(multi, new Set(chan.concat(kept).map((c) => c.name).concat(OLDNAMES)));
  const known = lenia.concat(multi.filter((c) => c.source !== 'corpus')); multi.forEach((c) => { let b = null, bd = Infinity; for (const k of known) if (k !== c) { const q = M.distance(k.v, c.v); if (q < bd) { bd = q; b = k; } } c.kin = { id: b.id, d: +bd.toFixed(3) }; });
}

// ---- placement: nearest known creature, and a family vote whose accuracy is measured
const isFam = (c) => c.path[2] && !/compilation|step function|\(/.test(c.path[2]), voters = lenia.filter(isFam);
const vote = (v, skip) => { const n = voters.filter((c) => c !== skip && !(skip && c.name === skip.name)).map((c) => [M.distance(v, c.v), c]).sort((a, b) => a[0] - b[0]).slice(0, 5), t = {}; n.forEach(([d, c]) => { t[c.path[2]] = (t[c.path[2]] || 0) + 1 / (d + 0.05); }); const w = Object.entries(t).sort((a, b) => b[1] - a[1])[0]; return { family: w[0], share: w[1] / Object.values(t).reduce((a, b) => a + b, 0), near: n[0] }; };
const loo = voters.map((c) => vote(c.v, c).family === c.path[2]), famN = {}; voters.forEach((c) => { famN[c.path[2]] = (famN[c.path[2]] || 0) + 1; });
kept.forEach((f) => { const p = vote(f.v); const c = p.near[1]; f.kin = { id: c.id, d: +p.near[0].toFixed(3) }; f.path = [c.path[0], c.path[1], p.family, 'near ' + p.family.replace(/^\S+ /, '')]; const h = voters.find((q) => q.path[2] === p.family); f.path[0] = h.path[0]; f.path[1] = h.path[1]; f.placement = +p.share.toFixed(2); });

// ---- everything together
const all = chan.concat(kept, multi), live = lenia.concat(kept, multi), idx = new Map(all.map((c, i) => [c.id, i]));
live.forEach((c) => { c.tags = D.tagsOf(c.traits); const l = LONG[c.id]; if (l && !l.ok) { c.fades = { why: l.why, at: l.at }; c.tags.push('fleeting'); } });
all.forEach((c) => {
  if (!c.scale || !c.scale.length) return; const same = c.scale.filter((r) => /^x/.test(r.label)), dt = c.scale.find((r) => r.label === 'dt/2');
  c.scaleClass = same.length > 1 && same.every((r) => r.ok && r.d <= delta) ? 'scale-free' : same.filter((r) => r.label !== 'x0.5' && r.label !== 'x0.75').every((r) => r.ok) ? 'needs resolution' : 'scale-bound';
  if (c.tags && c.scaleClass === 'scale-free') c.tags.push('scalefree'); if (dt) c.dtOK = dt.ok && dt.d <= delta;
});

// ---- UPGMA tree on phenotype distance
const n = live.length, d = live.map((a) => Float64Array.from(live, (b) => M.distance(a.v, b.v))), orig = d.map((r) => r.slice()), size = new Array(n).fill(1), ref = live.map((c) => idx.get(c.id)), alive = new Set(live.keys()), nodes = [], mem = live.map((_, i) => [i]), nn = [];
const findNN = (i) => { let b = -1, bd = Infinity; for (const j of alive) if (j !== i && d[i][j] < bd) { bd = d[i][j]; b = j; } nn[i] = [b, bd]; };
for (const i of alive) findNN(i);
let cxy = 0, cx = 0, cy = 0, cxx = 0, cyy = 0, cn = 0;
while (alive.size > 1) {
  let a = -1, bd = Infinity; for (const i of alive) if (nn[i][1] < bd) { bd = nn[i][1]; a = i; } const b = nn[a][0];
  for (const i of mem[a]) for (const j of mem[b]) { const o = orig[i][j]; cxy += o * bd; cx += o; cy += bd; cxx += o * o; cyy += bd * bd; cn++; }
  nodes.push([ref[a], ref[b], +bd.toFixed(3)]); ref[a] = -nodes.length; alive.delete(b);
  for (const j of alive) if (j !== a) { const v = (d[a][j] * size[a] + d[b][j] * size[b]) / (size[a] + size[b]); d[a][j] = d[j][a] = v; }
  size[a] += size[b]; mem[a] = mem[a].concat(mem[b]); findNN(a); for (const j of alive) if (j !== a) { if (nn[j][0] === a || nn[j][0] === b) findNN(j); else if (d[j][a] < nn[j][1]) nn[j] = [a, d[j][a]]; }
}
const cophenetic = (cn * cxy - cx * cy) / Math.sqrt((cn * cxx - cx * cx) * (cn * cyy - cy * cy));

// ---- write
const ser = (c) => ({ id: c.id, code: c.code, name: c.name, cname: c.cname || undefined, source: c.source, path: c.path, rule: c.rule, cells: c.cells, status: c.status, traits: c.traits || undefined, tags: c.tags, scale: c.scale && c.scale.map(({ label, R, T, ok, d: q, speed, mass, gyradius, why }) => ({ label, R, T, ok, d: q, speed, mass, gyradius, why })), scaleClass: c.scaleClass, fades: c.fades, dtOK: c.dtOK, etymology: c.etymology, kin: c.kin, placement: c.placement, parent: c.parent, op: c.op, seed: c.seed, novelty: c.novelty, label: c.label, partners: c.partners && { share: c.partners.share, used: c.partners.used, alone: c.partners.alone, without: c.partners.without, apart: c.partners.layout.apart, offset: c.partners.layout.offset, ratio: c.partners.layout.ratio } });
// Ancestors that were not kept are skipped, so descent links always point at a listed creature.
const up1 = Object.assign({}, fs.existsSync(path.join(root, 'work/lineage.json')) ? read('work/lineage.json') : {}, Object.fromEntries(fin.finds.map((f) => [f.id, f.parent]))); const bank = Object.fromEntries(MULTI.flatMap((f) => f.finds).map((f) => [f.id, f.parent])); Object.assign(up1, two, bank); const listed = (id) => { let steps = 1; while (id && !idx.has(id)) { const alias = id.replace('find:', 'two:'); if (idx.has(alias)) return { id: alias, steps }; if (!up1[id]) return null; id = up1[id]; steps++; } return id && { id, steps }; };
const ladderSum = {}; all.forEach((c) => (c.scale || []).forEach((r) => { const k = (c.partners ? 'several' : c.source) + ' ' + r.label, s = ladderSum[k] = ladderSum[k] || { n: 0, lives: 0, same: 0 }; if (r.why === 'too large') return; s.n++; if (r.ok) { s.lives++; if (r.d <= delta) s.same++; } }));
const meta = { built: new Date().toISOString().slice(0, 10), delta, spreads: cal.spreads, calibration: cal.summary, search: { tried: fin.tried, outcomes: fin.outcomes, found: fin.finds.length, passed, kept: kept.length, ops: fin.ops }, familyVote: { accuracy: +(loo.filter(Boolean).length / loo.length).toFixed(3), n: loo.length, chance: +Object.values(famN).reduce((a, b) => a + (b / loo.length) ** 2, 0).toFixed(3), largest: +(Math.max(...Object.values(famN)) / loo.length).toFixed(3) }, cophenetic: +cophenetic.toFixed(3), ladder: ladderSum, counts: { chan: chan.length, chanCreatures: lenia.length, corpus: kept.length, found: multi.filter((c) => c.source === 'found').length, bredMulti: multi.filter((c) => c.source === 'corpus').length }, multi: meta0.multi, long: { units: 1000, watched: Object.keys(LONG).length, dropped, chanFades: live.filter((c) => c.source === 'chan' && c.fades).length } };
const rows = all.map((c) => { const s = ser(c); if (c.source === 'corpus') { const p = listed(c.parent); s.parent = p ? p.id : undefined; s.generations = p ? p.steps : undefined; } return s; }); const data = { meta, creatures: rows.slice(0, all.length - multi.length), tree: nodes };
fs.writeFileSync(path.join(root, 'data/catalogue.js'), '/* Generated by tools/build-catalogue.js. Creatures with source "chan" are from Bert Chan\'s Lenia (MIT, see data/upstream). */\n(function(r,d){if(typeof module==="object"&&module.exports)module.exports=d;else (r.LC=r.LC||{}).data=d;})(typeof self!=="undefined"?self:this,' + JSON.stringify(data) + ');\n');
// Creatures of several channels are bulky, so they have a file of their own, which appends them to the list the tree refers to.
fs.writeFileSync(path.join(root, 'data/multichannel.js'), '/* Generated by tools/build-catalogue.js. Creatures with source "found" were found by Bert Chan (MIT, github.com/Chakazul/Lenia, Python/found) and named here. */\n(function(d,m){d.creatures.push(...m);if(typeof module==="object"&&module.exports)module.exports=d;})(typeof require==="function"?require("./catalogue.js"):self.LC.data,' + JSON.stringify(rows.slice(all.length - multi.length)) + ');\n');
console.log('multichannel', multi.length, (fs.statSync(path.join(root, 'data/multichannel.js')).size / 1e6).toFixed(1) + ' MB'); console.log(JSON.stringify(Object.assign({}, meta, { spreads: undefined }), null, 1)); console.log(kept.slice(0, 40).map((c) => c.code + ' ' + c.name + ' | ' + c.path[3]).join('\n'));
})();
