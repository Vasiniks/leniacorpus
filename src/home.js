/* Home: one live dish, and shelves of dishes that open the directory at a trait. */
(function () {
  'use strict';
  const { ui, core } = LC, { $, h, cat } = ui, root = $('#view-home'); let ready = false, live;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, used = new Set(), kinds = () => ui.cat.base.filter((c) => c.mech);
  /* A creature that shows the trait well: compact enough for a dish, detailed, and not already on a shelf. */
  function example(list) {
    const fit = list.filter((c) => { const [w, q] = ui.extentR(c), m = Math.max(w, q); return !used.has(c.id) && c.rule.R >= 10 && m > 1.2 && m < 5 && Math.min(w, q) / m > 0.55; }), from = fit.length ? fit : list;
    const c = from.slice().sort((a, b) => b.traits.complexity - a.traits.complexity || (a.id < b.id ? -1 : 1))[Math.floor(from.length * 0.35)]; if (c) used.add(c.id); return c;
  }
  const SHELVES = [
    ['How they move', [['straight', 'Moves straight'], ['circling', 'Circles'], ['spinning', 'Spins in place'], ['fast', 'Fast']]],
    ['How they are built', [['manyfold', 'Stars'], ['bilateral', 'Mirror symmetric'], ['sieve', 'Many holes'], ['radial', 'Discs and rings']]],
    ['How their channels live together', [['apart', 'Colours kept apart'], ['nested', 'One inside another'], ['beside', 'Side by side'], ['carried', 'One carries another']]],
  ];
  const jar = (href, c, name, n, what) => h('a.jar', { href }, h('span.dish', ui.plate(c, { box: 104 })), h('span.jar-name', name), h('span.quiet', (what ? what + ', ' : '') + n.toLocaleString('en')));
  function shelves() {
    const K = ui.clade.nodes, great = []; { let front = [0]; while (front.length < 4) { front.sort((a, b) => K[b].n - K[a].n); const i = front.shift(); front.push(K[i].yes, K[i].no); } front.sort((a, b) => a - b).forEach((i) => { const c = example(ui.clade.members(i)); great.push(jar('#trees-' + K[i].name, c, K[i].name, ui.clade.members(i).length, ui.clade.brief(i).replace('under 5 nuclei, ', ''))); }); }
    const first = h('section.shelf', h('div', h('h2', 'The main clades'), h('p', h('a', { href: '#trees' }, 'See the whole tree'))), h('div.jars', great)), out = [first].concat(SHELVES.map(([title, items]) => h('section.shelf', h('h2', title), h('div.jars', items.map(([tag, name]) => { const L = cat.base.filter((c) => c.tags && c.tags.includes(tag)), c = L.length && example(L); return c && jar('#directory-' + tag, c, name, L.length); })))));
    const M = kinds(), pick = ['gun', 'expander', 'replicator', 'stretcher', 'spreader'].map((k) => { const L = M.filter((c) => c.mech.kind === k); return L.length && [k, L.find((c) => c.source !== 'chan') || L[0], L.length]; }).filter(Boolean);
    out.push(h('section.shelf', h('h2', 'What some of them make'), h('div.jars', pick.map(([k, c, n]) => { const s = (c.mech.stages || [])[1]; return jar('#mechanisms-' + k, s ? { id: c.id + '@home', cells: s.cells, rule: { R: s.R } } : c, ui.KINDS[k].many, n); }))));
    return out;
  }
  /* The live dish shows the whole wrapped world, so what swims out at one side comes back at the other. */
  function dish() {
    const big = (c) => Math.max(...ui.extentR(c)), pool = cat.base.filter((c) => c.traits && c.traits.inUse > 1 && c.traits.apart > 0.35 && c.rule.kernels.length <= 9 && c.rule.T >= 5 && c.traits.complexity > 12 && c.traits.density > 0.35 && big(c) > 2.3 && big(c) < 3.9), by = (m, key) => pool.filter((c) => c.traits.movement === m).sort((x, y) => key(y) - key(x)).slice(0, 5);
    // Movers first, then a turner, and round again, so the first few already differ.
    const go = by('straight', (c) => c.traits.drift * c.traits.apart), turn = by('circling', (c) => c.traits.speed), spin = by('spinning', (c) => Math.abs(c.traits.spin) * c.traits.apart), list = [0, 1, 2, 3, 4].flatMap((i) => [go[i], turn[i], spin[i]]).filter(Boolean);
    const canvas = h('canvas', { width: 640, height: 640, role: 'img' }), name = h('a.binomial'), note = h('p.quiet'), play = h('button.btn', { type: 'button', onclick: () => run(!on) }), engine = LC.createEngine(canvas); let at = -1, on = !calm, N = 128, debt = 0, drawn = -1;
    engine.setColours(ui.PALETTES.blue);
    function run(v) { on = v; play.textContent = v ? 'Pause' : 'Play'; }
    function next() {
      at = (at + 1) % list.length; const c = list[at], rule = core.normaliseRule(c.rule), ps = core.decodeCells(c.cells); N = Math.max(128, core.gridFor(ps, rule.R, 1.5)); engine.resize(N); engine.setRule(rule); const A = Array.from({ length: rule.C }, () => new Float64Array(N * N));
      // A straight swimmer gets a twin half a world away. Side by side they never meet, and one is always in view.
      const pair = c.traits.movement === 'straight' && Math.max(ps[0].w, ps[0].h) + 2 * rule.R < 0.7 * N; for (const d of pair ? [-N / 4, N / 4] : [0]) ps.forEach((p, i) => { if (!A[i]) return; const ox = ((N - p.w) >> 1) + d, oy = ((N - p.h) >> 1) + d; for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const v = p.data[y * p.w + x]; if (v) A[i][(((y + oy) % N + N) % N) * N + (((x + ox) % N + N) % N)] = v; } }); engine.setField(A); engine.gen = 0; debt = 0;
      name.textContent = c.name; name.href = ui.href(c); note.textContent = LC.describe.sentence(c.traits); canvas.setAttribute('aria-label', `${c.name}, alive in a round dish`);
    }
    function frame() {
      requestAnimationFrame(frame); if (root.hidden || document.hidden || canvas.getBoundingClientRect().bottom < 0) return;
      if (on) { debt += Math.min(1, engine.rule.T / 10); const n = Math.floor(debt); if (n) { engine.step(n); debt -= n; } } if (engine.version === drawn) return; drawn = engine.version;
      engine.render([{ what: 'field', x: 0, y: 0, w: 640, h: 640, cx: N / 2, cy: N / 2, span: 0.84 * N, angle: 0 }]);
    }
    if (!list.length) return null; next(); run(on); frame();
    return h('figure.hero-dish', h('div.dish.big', canvas), h('figcaption', h('div', name, note), h('div.hero-buttons', play, h('button.btn', { type: 'button', onclick: () => { next(); run(true); } }, 'Next creature'))));
  }
  function init() {
    ready = true; const n = cat.base.filter((c) => c.traits && c.rule.R > 2).length, q = h('input.field', { type: 'search', placeholder: 'Name, code or family', 'aria-label': 'Search all creatures', name: 'q' });
    root.append(h('div.home', h('div.hero', h('div.hero-text', h('h1', 'Leniacorpus'), h('p', `A field guide to ${n.toLocaleString('en')} creatures of Lenia, a mathematical world where smooth patterns hold together, swim, spin and pulse as if alive.`), h('form.hero-search', { role: 'search', onsubmit: (e) => { e.preventDefault(); LC.search(q.value); } }, q, h('button.btn.primary', { type: 'submit' }, 'Search')), h('p', h('a', { href: '#directory' }, 'Browse the whole directory'))), dish()), shelves(),
      h('section.guides', [['#observe', 'Observe', 'Put a creature under the lens. Change its rule, its size or its channels and see what survives.'], ['#trees', 'Trees', 'The clades, what defines each one, who resembles whom, and what each new creature was bred from.'], ['#traits', 'Traits', 'Which traits go together more often than chance.'], ['#methods', 'Methods', 'What every word here means, and how it was tested.']].map(([href, t, d]) => h('a', { href }, h('b', t), h('span', d))))));
  }
  LC.views.home = { show() { root.hidden = false; document.title = 'Leniacorpus'; if (!ready) init(); }, hide() { root.hidden = true; } };
})();
