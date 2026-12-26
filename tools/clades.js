/* Classify every creature. node tools/clades.js [tips]   Writes data/clades.js.
   Grows a key from the top: at each step it makes the one fork, of all tips and all characters, that most reduces the squared phenotype distance within groups.
   Then asks whether the result is more than a drawing: held-out creatures, resampled catalogues, Chan's families, and parents with their offspring. */
const fs = require('fs'), path = require('path'), M = require('../src/measure.js'), { CH, place } = require('../src/clades.js'), core = require('../src/core.js'), D = require('../data/multichannel.js');
// PLAIN: a character you can see (how it moves, its symmetry, holes, nuclei, size) is preferred over a statistic unless the statistic separates this many times better.
const TIPS = +process.argv[2] || 24, MIN = 12, PLAIN = +process.env.PLAIN || 2.5, SEEN = /^(travels|straight|circling|turning|spinning|steady|radial|rayed|star|twofold|bilateral|vacuoles|nuclei|gyradius)/, L = D.creatures.filter((c) => c.traits && c.rule.R > 2 && !/Conway|Smooth/.test(c.path[0])), keys = Object.keys(CH), X = L.map((c) => Float64Array.from(M.embed(c.traits, D.meta.spreads))), F = X[0].length, bits = keys.map((k) => Uint8Array.from(L, (c) => (CH[k].test(c.traits) ? 1 : 0)));
const sums = (I) => { const s = new Float64Array(F); let q = 0; for (const i of I) for (let f = 0; f < F; f++) { s[f] += X[i][f]; q += X[i][f] * X[i][f]; } return { s, q, n: I.length }; }, sse = (o) => { let v = o.q; for (let f = 0; f < F; f++) v -= (o.s[f] * o.s[f]) / o.n; return v; };
function best(I) {
  const all = sums(I), base = sse(all); let top = null; if (I.length < 2 * MIN) return null;
  for (let k = 0; k < keys.length; k++) { const s = new Float64Array(F); let q = 0, n = 0; const b = bits[k]; for (const i of I) if (b[i]) { n++; const x = X[i]; for (let f = 0; f < F; f++) { s[f] += x[f]; q += x[f] * x[f]; } } if (n < MIN || I.length - n < MIN) continue; const r = new Float64Array(F); for (let f = 0; f < F; f++) r[f] = all.s[f] - s[f]; const gain = base - sse({ s, q, n }) - sse({ s: r, q: all.q - q, n: I.length - n }); const worth = gain * (SEEN.test(keys[k]) ? PLAIN : 1); if (!top || worth > top.worth) top = { k, gain, worth }; }
  return top;
}
function grow(I, tips) {
  const nodes = [{ I }], open = [[0, best(I)]]; let t = 1;
  while (t < tips) { open.sort((a, b) => (b[1] ? b[1].gain : 0) - (a[1] ? a[1].gain : 0)); const [at, b] = open.shift(); if (!b) break; const N = nodes[at], side = [1, 0].map((v) => N.I.filter((i) => bits[b.k][i] === v)); N.ch = keys[b.k]; N.gain = b.gain; N.order = t; for (const [j, w] of [[0, 'yes'], [1, 'no']]) { N[w] = nodes.length; nodes.push({ I: side[j], up: at, is: w }); open.push([nodes.length - 1, best(side[j])]); } t++; }
  return nodes;
}
module.exports = { L, X, grow, best, sums, sse, place, keys, bits };
if (require.main === module) {
  const all = [...L.keys()], total = sse(sums(all)), u = core.rng(5), shuffle = (a) => { const o = a.slice(); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(u() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };
  // How many tips are worth having? Error on creatures left out of the making, five folds.
  const mixed = shuffle(all), err = {}; for (const T of [2, 4, 8, 12, 16, 20, 24, 28, 32, 40, 50, 64]) { let e = 0; for (let f = 0; f < 5; f++) { const out = mixed.filter((_, i) => i % 5 === f), nd = grow(mixed.filter((_, i) => i % 5 !== f), T), mu = nd.map((q) => { const o = sums(q.I); return o.s.map((v) => v / o.n); }); for (const i of out) { const w = place(nd, L[i].traits), m = mu[w[w.length - 1]]; for (let g = 0; g < F; g++) e += (X[i][g] - m[g]) ** 2; } } err[T] = +(1 - e / total).toFixed(3); }
  console.log(L.length, 'creatures; share of variation explained in creatures left out, by number of tips', err);
  let nodes = grow(all, TIPS); const tip = (nd, c) => { const w = place(nd, c.traits); return w[w.length - 1]; };
  // Support: rebuild the key 100 times from catalogues drawn at random with repeats. How well does each group come back (best overlap, shared over joint)?
  let sup = nodes.map(() => 0), again = nodes.map(() => 0); const RUNS = +process.env.RUNS || 100;
  for (let r = 0; r < RUNS; r++) {
    const draw = all.map(() => Math.floor(u() * all.length)), uniq = new Set(draw), nd = grow(draw, TIPS), sets = nd.map((q) => new Set(q.I));
    nodes.forEach((q, i) => { const own = q.I.filter((j) => uniq.has(j)); let top = 0; for (const S of sets) { if (S.size < 0.5 * own.length || own.length < 0.5 * S.size) continue; let n = 0; for (const j of own) if (S.has(j)) n++; top = Math.max(top, n / (own.length + S.size - n)); } sup[i] += top / RUNS; again[i] += (top >= 0.75) / RUNS; });
  }
  // A fork is only worth a name if both of its sides come back. Merge the ones that do not, with whatever lies below them.
  const KEEP = 0.5, weak = []; const under = (q) => (q.ch ? 1 + under(nodes[q.yes]) + under(nodes[q.no]) : 0); nodes.forEach((q) => { if (q.ch && Math.min(sup[q.yes], sup[q.no]) < KEEP) { const n = under(q); for (let i = 0; i < n; i++) weak.push(q.ch); delete q.ch; } });
  { const keep = [], walk = (i) => { keep.push(i); if (nodes[i].ch) { walk(nodes[i].yes); walk(nodes[i].no); } }; walk(0); const to = new Map(keep.map((i, j) => [i, j])); sup = keep.map((i) => sup[i]); again = keep.map((i) => again[i]); nodes = keep.map((i) => { const q = nodes[i]; return Object.assign({ I: q.I }, i ? { up: to.get(q.up), is: q.is } : {}, q.ch ? { ch: q.ch, yes: to.get(q.yes), no: to.get(q.no) } : {}); }); }
  const tips = L.map((c) => tip(nodes, c)), nTips = nodes.filter((q) => !q.ch).length;
  // Breeding records were not used to build the key. Do offspring fall with their parent more often than chance?
  const at = new Map(L.map((c, i) => [c.id, i])), pairs = L.map((c, i) => [i, c.parent !== undefined && at.has(c.parent) ? at.get(c.parent) : -1]).filter((q) => q[1] >= 0);
  const agree = (P, f) => P.filter(([a, b]) => f(a) === f(b)).length / P.length, luck = (P, f) => { let s = 0; for (let r = 0; r < 200; r++) { const b = shuffle(P.map((q) => q[1])); s += P.filter(([x], i) => f(x) === f(b[i])).length / P.length; } return s / 200; };
  // Nor were Chan's families. Two creatures of one family: how often in one group, against two creatures of any family?
  const fam = L.map((c) => (c.source === 'chan' && !c.partners && c.path[2] ? c.path[2].replace(/^\S+ /, '') : null)), K = all.filter((i) => fam[i]); let sf = 0, sfn = 0, an = 0, ann = 0; for (let x = 0; x < K.length; x++) for (let y = 0; y < x; y++) { const g = tips[K[x]] === tips[K[y]]; ann++; an += g; if (fam[K[x]] === fam[K[y]]) { sfn++; sf += g; } }
  // Names: the stem of a group's own character. When that is taken, the stem of the group above goes in front.
  const used = new Set(), depth = (i) => (nodes[i].up === undefined ? 0 : 1 + depth(nodes[i].up)), own = (i) => CH[nodes[nodes[i].up].ch], NOUN = { nuclei: ['caryo', 'nuclei'], vacuoles: ['tremato', 'holes'], gyradius: ['megetho', 'size'], mass: ['baro', 'weight'], density: ['pycno', 'density'], complexity: ['daedalo', 'intricacy'], turnover: ['thermo', 'turnover'], speed: ['tacho', 'speed'], anisotropy: ['gonio', 'angles'], mirror: ['homo', 'mirror likeness'], massCV: ['palmo', 'beat'], sizeCV: ['physo', 'breathing'] };
  // A character asked a second time on the way down: above the first answer, below it, or in between.
  const second = (i) => { for (let a = nodes[i].up; a && nodes[a].up !== undefined; a = nodes[a].up) if (own(a).base === own(i).base && NOUN[own(i).base]) return nodes[a].is === nodes[i].is ? (nodes[i].is === 'yes' ? ['Hyper', 'very much'] : ['Hypo', 'very little']) : ['Meso', 'middling']; return null; };
  const stem = (i) => { const s2 = second(i); return s2 ? s2[0] + NOUN[own(i).base][0] : own(i).stems[nodes[i].is === 'yes' ? 0 : 1]; }, sense = (i) => { const s2 = second(i); return s2 ? `${s2[1]} ${NOUN[own(i).base][1]}` : own(i).senses[nodes[i].is === 'yes' ? 0 : 1]; };
  const end = (st, d) => (d <= 2 ? st + 'zoa' : d <= 4 ? st + 'morpha' : st.replace(/o$/, '') + 'ida'), order = [...nodes.keys()].sort((a, b) => depth(a) - depth(b));
  for (const i of order) { const d = depth(i), q = nodes[i]; if (!d) { q.name = 'Leniazoa'; q.meaning = 'the creatures of Lenia'; continue; } let st = stem(i), mean = `${st.toLowerCase()}-, ${sense(i)}`, up = q.up; while (used.has(end(st, d)) && depth(up)) { st = stem(up) + st.toLowerCase(); mean = `${stem(up).toLowerCase()}-, ${sense(up)}; ` + mean; up = nodes[up].up; } q.name = end(st, d); q.meaning = mean; used.add(q.name); }
  if (used.size !== nodes.length - 1) throw new Error('two groups share a name');
  // Faces: the member nearest the middle of the group, then members far from those already shown.
  const faces = (q) => { const o = sums(q.I), mu = o.s.map((v) => v / o.n), near = q.I.slice().sort((a, b) => M.distance(X[a], mu) - M.distance(X[b], mu)), pool = near.slice(0, Math.max(6, Math.ceil(near.length * 0.6))), got = [near[0]]; while (got.length < Math.min(5, pool.length)) got.push(pool.reduce((m, j) => { const v = Math.min(...got.map((g) => M.distance(X[g], X[j]))); return v > m[1] ? [j, v] : m; }, [pool[0], -1])[0]); return [...new Set(got)].map((j) => L[j].id); };
  const out = nodes.map((q, i) => ({ name: q.name, meaning: q.meaning, up: q.up, is: q.is, ch: q.ch, yes: q.yes, no: q.no, n: q.I.length, support: i ? +sup[i].toFixed(2) : undefined, found: i ? +again[i].toFixed(2) : undefined, faces: faces(q) }));
  const f = (i) => tips[i], meta = { creatures: L.length, tips: nTips, grown: TIPS, merged: weak.length, keep: KEEP, plain: PLAIN, runs: RUNS, explained: err, within: +(1 - nodes.filter((q) => !q.ch).reduce((a, q) => a + sse(sums(q.I)), 0) / total).toFixed(3), descent: { pairs: pairs.length, same: +agree(pairs, f).toFixed(3), chance: +luck(pairs, f).toFixed(3) }, families: { creatures: K.length, same: +(sf / sfn).toFixed(3), chance: +(an / ann).toFixed(3) } };
  fs.writeFileSync(path.join(__dirname, '../data/clades.js'), '/* Generated by tools/clades.js: the classification key and how well it holds. */\n(function(r,d){if(typeof module==="object"&&module.exports)module.exports=d;else (r.LC=r.LC||{}).cladeData=d;})(typeof self!=="undefined"?self:this,' + JSON.stringify({ meta, nodes: out }) + ');\n');
  const show = (i) => { const q = out[i]; console.log('  '.repeat(depth(i)) + `${q.name} [${q.n}] ${i ? CH[out[q.up].ch][q.is] : ''}  support ${q.support} back ${q.found}`); if (q.ch) { show(q.yes); show(q.no); } }; show(0); console.log(meta);
}
