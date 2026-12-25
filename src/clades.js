/* Classification by a key. Every fork is one measured character with a fixed threshold, so any creature can be placed by answering the questions in turn.
   tools/clades.js chooses which character is asked where; this file holds the characters and follows the key. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else (root.LC = root.LC || {}).clades = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const n = (v) => String(v);
  // [key, test, words for yes, words for no, name stem for yes, for no, meaning of the stem for yes, for no]
  const yesno = [
    ['travels', (t) => t.roam >= 0.15 && t.movement !== 'stationary' && t.movement !== 'spinning', 'travels', 'stays within 0.15 R', 'Kineto', 'Hedro', 'moving', 'seated'],
    ['straight', (t) => t.movement === 'straight', 'moves straight', 'does not move straight', 'Dromo', 'Plano', 'running', 'wandering'],
    ['circling', (t) => t.movement === 'circling', 'swims in a circle', 'does not circle', 'Cyclo', 'Acyclo', 'circle', 'without a circle'],
    ['turning', (t) => t.movement === 'circling' || t.movement === 'spinning', 'turns steadily, by circling or spinning', 'does not turn steadily', 'Gyro', 'Agyro', 'turning', 'not turning'],
    ['spinning', (t) => t.movement === 'spinning', 'spins in place', 'does not spin', 'Strobo', 'Astrobo', 'whirling', 'not whirling'],
    ['steady', (t) => t.rhythm === 'steady', 'keeps a constant form (varies by less than 2%)', 'changes form as it lives', 'Stereo', 'Tropo', 'firm', 'changing'],
    ['radial', (t) => t.symmetry === 0, 'is a disc or ring', 'is not a plain disc or ring', 'Disco', 'Adisco', 'disc', 'not a disc'],
    ['rayed', (t) => t.symmetry === 0 || t.symmetry >= 2, 'has rotational symmetry', 'has no rotational symmetry', 'Actino', 'Anactino', 'rayed', 'without rays'],
    ['star', (t) => t.symmetry >= 3, 'is a star, with three or more equal parts', 'is not a star', 'Astro', 'Anastro', 'star', 'not a star'],
    ['twofold', (t) => t.symmetry === 2, 'has two equal halves', 'does not have two equal halves', 'Didymo', 'Adidymo', 'twin', 'not twinned'],
    ['bilateral', (t) => !!t.bilateral, 'is mirror symmetric (0.9 or better)', 'is not mirror symmetric', 'Amphi', 'Loxo', 'on both sides', 'slanted'],
  ];
  const cuts = [
    ['mass', (t) => t.mass, 'R²', [0.5, 1, 1.5, 2, 3, 5], 'mass', 'Bary', 'Lepto', 'heavy', 'slight'],
    ['gyradius', (t) => t.gyradius, 'R', [0.5, 0.7, 0.9, 1.2, 1.5], 'gyradius', 'Macro', 'Micro', 'large', 'small'],
    ['density', (t) => t.density, '', [0.3, 0.5, 0.7, 0.9], 'density', 'Pycno', 'Mano', 'dense', 'thin'],
    ['turnover', (t) => t.turnover, 'per time unit', [0.05, 0.1, 0.2, 0.5, 1], 'turnover', 'Thermo', 'Psychro', 'warm, renewed quickly', 'cool, renewed slowly'],
    ['speed', (t) => t.speed, 'R per time unit', [0.01, 0.03, 0.05, 0.1, 0.2, 0.4], 'speed', 'Tachy', 'Brady', 'fast', 'slow'],
    ['complexity', (t) => t.complexity, '', [5, 10, 20, 40, 80], 'complexity', 'Daedalo', 'Haplo', 'intricate', 'simple'],
    ['anisotropy', (t) => t.anisotropy, '', [0.05, 0.1, 0.2, 0.3, 0.5], 'angular share', 'Gonio', 'Cyclico', 'angled', 'rounded'],
    ['mirror', (t) => t.mirror, '', [0.3, 0.6], 'likeness to its mirror image', 'Homo', 'Cheiro', 'alike', 'handed'],
    ['vacuoles', (t) => t.vacuoles, 'holes', [1, 2, 4, 8], 'holes', 'Tremato', 'Atremato', 'pierced', 'hardly pierced'],
    ['nuclei', (t) => t.nuclei, 'nuclei', [2, 3, 5, 9], 'nuclei', 'Polycaryo', 'Oligocaryo', 'many kernels', 'few kernels'],
    ['massCV', (t) => t.massCV, '', [0.01, 0.02, 0.05, 0.1], 'beat of its mass', 'Palmo', 'Apalmo', 'beating', 'not beating'],
    ['sizeCV', (t) => t.sizeCV, '', [0.01, 0.02, 0.05], 'beat of its size', 'Physo', 'Aphyso', 'breathing', 'not breathing'],
  ];
  const CH = {}; yesno.forEach(([key, test, yes, no, a, b, am, bm]) => { CH[key] = { key, base: key, test, yes, no, stems: [a, b], senses: [am, bm] }; });
  cuts.forEach(([key, get, unit, at, word, a, b, am, bm]) => at.forEach((v) => {
    const whole = /holes|nuclei/.test(word), pct = /beat/.test(word), q = pct ? n(+(v * 100).toFixed(1)) + '%' : n(v) + (unit && !whole ? ' ' + unit : ''), one = v === 1;
    CH[key + '>' + v] = { key: key + '>' + v, base: key, test: (t) => get(t) >= v, yes: whole ? (one ? `has a ${word === 'holes' ? 'hole' : 'nucleus'}` : `has ${v} or more ${word}`) : `${word} ${q} or more`, no: whole ? (one ? `has no ${word}` : `has fewer than ${v} ${word}`) : `${word} below ${q}`, stems: [a, b], senses: [am, bm] };
  }));
  // One or two words for a branch of the tree.
  const SHORT = { travels: ['travels', 'sits'], straight: ['straight', 'not straight'], circling: ['circles', 'no circles'], turning: ['turns', 'no turning'], spinning: ['spins', 'no spin'], steady: ['constant', 'changing'], radial: ['disc', 'not a disc'], rayed: ['rays', 'no rays'], star: ['star', 'not a star'], twofold: ['two halves', 'no halves'], bilateral: ['mirrored', 'not mirrored'], mass: ['heavier', 'lighter'], gyradius: ['larger', 'smaller'], density: ['denser', 'thinner'], turnover: ['quick', 'slow'], speed: ['faster', 'slower'], complexity: ['intricate', 'simple'], anisotropy: ['angled', 'rounded'], mirror: ['alike', 'handed'], massCV: ['beats', 'no beat'], sizeCV: ['breathes', 'even'] };
  for (const k in CH) { const c = CH[k], v = +k.split('>')[1]; c.short = c.base === 'nuclei' || c.base === 'vacuoles' ? (v === 1 ? [c.base === 'nuclei' ? 'nucleus' : 'pierced', c.base === 'nuclei' ? 'no nucleus' : 'whole'] : [`${v}+ ${c.base === 'nuclei' ? 'nuclei' : 'holes'}`, `under ${v}`]) : SHORT[c.base]; }
  /* Follow the key. nodes[0] is the root; an inner node is { ch, yes, no }, a tip has neither. Returns the indices passed, root first. */
  function place(nodes, traits) { const way = [0]; let i = 0; while (nodes[i].ch) { i = CH[nodes[i].ch].test(traits) ? nodes[i].yes : nodes[i].no; way.push(i); } return way; }
  return { CH, place };
});
