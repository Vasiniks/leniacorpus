/* Turns measured traits into tags, names and plain sentences.
   A genus name states the diagnosis (how it moves + how it is built); the
   epithet states the trait in which the specimen stands out most in its genus. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.LC = root.LC || {}).describe = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // [key, label, definition shown to the reader, test]
  const TAGS = [
    ['straight', 'Moves straight', 'net speed at least 90% of path speed', (t) => t.movement === 'straight', 'Movement'],
    ['circling', 'Circles', 'heading turns at a constant rate', (t) => t.movement === 'circling', 'Movement'],
    ['wandering', 'Wanders', 'moves, but neither straight nor in a circle', (t) => t.movement === 'wandering', 'Movement'],
    ['spinning', 'Spins in place', 'body rotates steadily, centroid stays within 0.15 R', (t) => t.movement === 'spinning', 'Movement'],
    ['stationary', 'Stays put', 'centroid stays within 0.15 R, no steady rotation', (t) => t.movement === 'stationary', 'Movement'],
    ['fast', 'Fast', 'path speed above 0.4 R per time unit', (t) => t.speed > 0.4, 'Movement'],
    ['steady', 'Constant form', 'mass, size and turnover vary by less than 2%', (t) => t.rhythm === 'steady', 'Rhythm'],
    ['periodic', 'Rhythmic', 'mass, size or turnover repeats (autocorrelation at least 0.9)', (t) => t.rhythm === 'periodic', 'Rhythm'],
    ['irregular', 'Irregular rhythm', 'varies by more than 2% without repeating', (t) => t.rhythm === 'irregular', 'Rhythm'],
    ['pulsing', 'Pulses', 'mass varies by more than 5%', (t) => t.massCV > 0.05, 'Rhythm'],
    ['radial', 'Disc or ring', 'less than 1% of its energy depends on angle', (t) => t.symmetry === 0, 'Form'],
    ['twofold', 'Two-fold symmetry', 'looks the same after half a turn', (t) => t.symmetry === 2, 'Form'],
    ['manyfold', 'Star symmetry', 'three-fold rotational symmetry or higher', (t) => t.symmetry >= 3, 'Form'],
    ['bilateral', 'Mirror symmetric', 'correlates at least 0.9 with its reflection', (t) => t.bilateral, 'Form'],
    ['chiral', 'Handed', 'correlates less than 0.6 with its best reflection', (t) => t.mirror < 0.6 && t.symmetry !== 0, 'Form'],
    ['vacuolate', 'Has holes', 'one or more enclosed holes of at least 0.02 R²', (t) => t.vacuoles >= 1, 'Form'],
    ['sieve', 'Many holes', 'four or more enclosed holes', (t) => t.vacuoles >= 4, 'Form'],
    ['multinucleate', 'Several nuclei', 'three or more separate dense cores', (t) => t.nuclei >= 3, 'Form'],
    ['large', 'Large', 'gyradius above 1.2 R', (t) => t.gyradius > 1.2, 'Form'],
    ['small', 'Small', 'gyradius below 0.5 R', (t) => t.gyradius < 0.5, 'Form'],
    ['intricate', 'Intricate', 'structural complexity above 10 (a Gaussian blob is 1)', (t) => t.complexity > 10, 'Form'],
    ['multikernel', 'Several kernels', 'its rule uses more than one kernel', (t) => t.kernels > 1, 'Rule and scale'],
    ['ringed', 'Multi-ring kernel', 'its first kernel has two or more rings', (t) => t.rings > 1, 'Rule and scale'],
    ['twochannel', 'Two channels', 'two channels each hold at least 3% of its mass', (t) => t.inUse === 2, 'Channels'],
    ['threechannel', 'Three channels', 'three channels each hold at least 3% of its mass', (t) => t.inUse === 3, 'Channels'],
    ['manychannel', 'Four channels or more', 'at least four channels each hold at least 3% of its mass', (t) => t.inUse >= 4, 'Channels'],
    ['mutual', 'Channels need each other', 'run with the others held empty, no channel survives', (t) => t.partnership === 'mutual', 'Channels'],
    ['carried', 'One channel carries another', 'run with the others held empty, some channels survive and some do not', (t) => t.partnership === 'carried', 'Channels'],
    ['loose', 'Channels can part', 'every channel survives without the others, but not unchanged', (t) => t.partnership === 'loose', 'Channels'],
    ['apart', 'Colours kept apart', 'at least half of its mass lies where one channel holds 80% or more', (t) => t.apart >= 0.5, 'Channels'],
    ['level', 'Channels level', 'the channels share a centre and a size', (t) => t.layout === 'level', 'Channels'],
    ['nested', 'One inside another', 'the channels share a centre, but one reaches at least 1.3 times as far out as another', (t) => t.layout === 'nested', 'Channels'],
    ['beside', 'Side by side', 'the centres of two channels lie at least half a gyradius apart', (t) => t.layout === 'beside', 'Channels'],
  ].map(([key, label, rule, test, group]) => ({ key, label, rule, test, group }));
  const tagsOf = (t) => TAGS.filter((g) => g.test(t)).map((g) => g.key);

  // ---------------------------------------------------------------- names
  // All roots are neuter, so every epithet below is in the neuter form.
  const MOVE = { straight: ['Dromo', 'runner'], circling: ['Cyclo', 'circle'], wandering: ['Plano', 'wanderer'], spinning: ['Strobo', 'whirling'], stationary: ['Hedro', 'seat'] };
  const NUM = { 3: 'tria', 4: 'tetra', 5: 'penta', 6: 'hexa', 7: 'hepta', 8: 'octa', 9: 'ennea', 10: 'deca', 11: 'hendeca', 12: 'dodeca' };
  function build(t) {
    if (t.symmetry === 0) return ['orbiculum', 'small disc'];
    if (t.symmetry >= 3) return [NUM[t.symmetry] + 'strum', `star with ${t.symmetry} equal parts`];
    if (t.symmetry === 2) return ['geminum', 'twinned, two equal halves'];
    if (t.vacuoles >= 4) return ['cribrum', 'sieve, four or more holes'];
    if (t.nuclei >= 3) return ['morum', 'mulberry, three or more nuclei'];
    if (t.gyradius * t.gyradius > 0.45 * t.volume) return ['nema', 'thread, stretched out'];
    return ['soma', 'plain body'];
  }
  const LAYOUT = { level: ['Syn', 'together, its channels in one place'], nested: ['Endo', 'within, one channel inside another'], beside: ['Para', 'beside, its channels side by side'] };
  function genusOf(t) {
    const m = MOVE[t.movement], b = build(t), multi = LAYOUT[t.layout];
    const stem = /^o/.test(b[0]) ? m[0].replace(/o$/, '') : m[0]; // no doubled o
    return { name: (multi ? multi[0] + stem.toLowerCase() : stem) + b[0], meaning: `${multi ? `${multi[0].toLowerCase()}-, ${multi[1]}; ` : ''}${m[0].toLowerCase()}-, ${m[1]}; -${b[0]}, ${b[1]}` };
  }
  const EPITHETS = [
    ['mass', (t) => Math.log(t.mass), ['grave', 'ponderosum'], ['leve', 'exiguum'], 'heavy', 'light'],
    ['gyradius', (t) => Math.log(t.gyradius), ['latum', 'extensum'], ['minutum', 'contractum'], 'wide', 'compact'],
    ['density', (t) => t.density, ['densum', 'solidum'], ['tenue', 'rarum'], 'dense', 'thin'],
    ['speed', (t) => t.speed, ['velox', 'citatum'], ['tardum', 'lentum'], 'fast', 'slow'],
    ['turnover', (t) => Math.log(t.turnover + 1e-3), ['fervidum', 'ardens'], ['placidum', 'quietum'], 'rapid turnover', 'slow turnover'],
    ['complexity', (t) => Math.log(t.complexity), ['intricatum', 'multiforme'], ['simplex', 'nudum'], 'intricate', 'simple'],
    ['anisotropy', (t) => t.anisotropy, ['angulatum', 'lobatum'], ['rotundum', 'teres'], 'angular', 'round'],
    ['mirror', (t) => t.mirror, ['aequale', 'concinnum'], ['obliquum', 'tortum'], 'mirror-like', 'handed'],
    ['vacuoles', (t) => Math.sqrt(t.vacuoles), ['cavernosum', 'fenestratum'], ['plenum', 'integrum'], 'many holes', 'few holes'],
    ['nuclei', (t) => Math.sqrt(t.nuclei), ['granulosum', 'nucleatum'], ['unicum', 'uniforme'], 'many nuclei', 'few nuclei'],
    ['massCV', (t) => Math.sqrt(t.massCV), ['pulsans', 'spirans'], ['constans', 'stabile'], 'pulsing', 'constant mass'],
    ['sizeCV', (t) => Math.sqrt(t.sizeCV), ['palpitans', 'mutabile'], ['rigidum', 'firmum'], 'changing size', 'constant size'],
    ['rotation', (t) => Math.sqrt(Math.abs(t.spin) + Math.abs(t.turn)), ['volubile', 'gyrans'], ['rectum', 'directum'], 'fast turning', 'little turning'],
  ];
  /* Name a list of { traits } together. `taken` holds names already in use.
     With `only`, the rest of the list is just the cohort that one specimen is compared with. */
  function nameAll(list, taken, only) {
    const stat = (xs) => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return { m, sd: Math.sqrt(xs.reduce((a, b) => a + (b - m) * (b - m), 0) / xs.length) || 1 }; };
    const global = EPITHETS.map((e) => stat(list.map((c) => e[1](c.traits)))), genera = {};
    list.forEach((c) => { c.genus = genusOf(c.traits); (genera[c.genus.name] = genera[c.genus.name] || []).push(c); });
    for (const g in genera) {
      const G = genera[g], local = EPITHETS.map((e, i) => (G.length > 3 ? stat(G.map((c) => e[1](c.traits))) : global[i])), bids = [];
      G.forEach((c, k) => (only && c !== only ? 0 : EPITHETS.forEach((e, i) => { const z = (e[1](c.traits) - local[i].m) / Math.max(local[i].sd, 0.15 * global[i].sd); [0, 1].forEach((s) => bids.push({ c, k, w: Math.abs(z) - s * 0.6, z, word: e[z > 0 ? 2 : 3][s], sense: e[z > 0 ? 4 : 5] })); })));
      bids.sort((a, b) => b.w - a.w || a.k - b.k);
      const used = new Set(); // strongest claim to an epithet gets it
      for (const b of bids) if (!b.c.name && !used.has(b.word) && !taken.has(g + ' ' + b.word)) { used.add(b.word); give(b); }
      for (const c of G) if (!c.name && !(only && c !== only)) { // genus larger than the vocabulary: add a second epithet
        const mine = bids.filter((b) => b.c === c); let done = false;
        for (const a of mine) { for (const b of mine) if (a.sense !== b.sense && !used.has(a.word + ' ' + b.word) && !taken.has(g + ' ' + a.word + ' ' + b.word)) { used.add(a.word + ' ' + b.word); give(Object.assign({}, a, { word: a.word + ' ' + b.word, sense: a.sense + ' and ' + b.sense })); done = true; break; } if (done) break; }
      }
      function give(b) { b.c.name = g + ' ' + b.word; b.c.etymology = `${b.c.genus.meaning}. ${b.word}: ${b.sense} (${b.z > 0 ? '+' : '−'}${Math.abs(b.z).toFixed(1)} SD in its ${G.length > 3 ? 'genus' : 'cohort'}).`; }
    }
    return list;
  }

  // ---------------------------------------------------------------- prose
  const f2 = (v) => (v >= 10 ? v.toFixed(1) : v >= 0.1 ? v.toFixed(2) : v.toPrecision(2));
  function sentence(t) {
    const size = t.gyradius > 1.2 ? 'A large' : t.gyradius < 0.5 ? 'A small' : 'A mid-sized';
    const form = t.symmetry === 0 ? 'disc or ring' : t.symmetry >= 2 ? `body with ${t.symmetry}-fold symmetry` : t.bilateral ? 'mirror-symmetric body' : t.mirror < 0.6 ? 'handed body' : 'lopsided body';
    const holes = t.vacuoles ? ` with ${t.vacuoles} hole${t.vacuoles > 1 ? 's' : ''}` : '';
    const move = { straight: `moves straight at ${f2(t.speed)} R per time unit`, circling: `circles, turning once every ${f2((2 * Math.PI) / Math.abs(t.turn || 1))} time units`, wandering: `wanders at ${f2(t.speed)} R per time unit`, spinning: `spins in place once every ${f2((2 * Math.PI) / Math.abs(t.spin || 1))} time units`, stationary: 'stays in place' }[t.movement];
    const beat = t.rhythm === 'periodic' ? `Its form repeats every ${f2(t.period)} time units.` : t.rhythm === 'steady' ? 'Its form is constant.' : 'Its form fluctuates without a clear period.';
    return `${size} ${form}${holes} that ${move}. ${beat}`;
  }
  /* What the channels of a creature are to each other. */
  function channelSentence(t) {
    if (!t.layout) return ''; const n = ['two', 'three', 'four', 'five', 'six'][t.inUse - 2], where = { level: 'lie in the same place', nested: 'lie one inside another', beside: 'lie side by side' }[t.layout];
    return `Its ${n} channels ${where}, ${t.apart >= 0.5 ? 'with their colours kept apart' : 'with their colours mixed'}. ` + { mutual: 'None survives without the others.', carried: t.inUse === 2 ? 'One survives alone and carries the other.' : 'Not all survive alone: some are carried by the rest.', loose: 'Each survives alone, but changes.' }[t.partnership];
  }
  /* Copies the verdict of partners.js into the traits. */
  const withChannels = (t, p) => (p && p.layout ? Object.assign({}, t, { inUse: p.used.length, partnership: p.partnership, layout: p.layout.kind, apart: p.layout.apart }) : t);
  return { TAGS, tagsOf, genusOf, nameAll, sentence, channelSentence, withChannels, f2 };
});
