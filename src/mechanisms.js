/* Mechanisms: patterns judged by what they make rather than by staying the same. */
(function () {
  'use strict';
  const { ui } = LC, { $, h, cat } = ui, root = $('#view-mechanisms'), M = LC.mechanisms, KINDS = ui.KINDS, f2 = LC.describe.f2; let ready = false, el = {}; const f = { kind: 'all', src: 'all' };
  /* Three stages of growth at one scale, so the change can be compared directly. */
  function strip(c) {
    const st = [{ t: 0, cells: c.cells, R: c.rule.R }].concat(c.mech.stages || []), ext = Math.max(...st.map((s) => Math.max(...ui.extentR({ id: c.id + '@' + s.t, cells: s.cells, rule: { R: s.R } })))), perR = Math.min(30, 84 / ext);
    return h('div.stages', st.map((s) => h('figure', h('div.dish', ui.plate({ id: c.id + '@' + s.t, cells: s.cells, rule: { R: s.R } }, { perR })), h('figcaption', s.t === 0 ? 'Start' : `+${s.t}`))));
  }
  const entry = (c) => h('a.mech', { href: ui.href(c) }, strip(c), h('div', h('span.binomial', c.name), c.source === 'corpus' && h('span.new', 'new'), h('p', ui.mechSentence(c)), c.note && h('p', c.note), h('p.quiet', c.code, ', R ' + c.rule.R + ', ', c.rule.kernels.length === 1 ? '1 kernel' : c.rule.kernels.length + ' kernels', c.roles ? `, ${c.rule.C} channels` : c.share ? `, ${c.share.filter((v) => v >= 0.03).length} channels` : '')));
  function draw() {
    const all = cat.base.filter((c) => c.mech && (f.src === 'all' || c.source === f.src)), out = [];
    for (const k in KINDS) { if (f.kind !== 'all' && f.kind !== k) continue; const L = all.filter((c) => c.mech.kind === k); if (!L.length) continue; out.push(h('section', h('h2', KINDS[k].many, h('span.count', String(L.length))), h('p.lede', KINDS[k].rule, k === 'gun' && !L.some((c) => c.source === 'corpus') && f.src !== 'corpus' ? ` The ones here are from Conway's Game of Life, which is a special case of Lenia. A search of about ${(Math.round(M.meta.tried / 1000) * 1000).toLocaleString('en')} patterns under smooth Lenia rules, and a second of about ${(Math.round((M.meta.hunted || 0) / 1000) * 1000).toLocaleString('en')} aimed at guns, found none, nor did a test of Chan's unnamed patterns of several channels. The nearest thing is the expanding emitter below.` : ''), h('div.mechs', L.map(entry)))); }
    el.list.replaceChildren(...(out.length ? out : [h('p.quiet', 'None of this kind from this source.')]));
  }
  function init() {
    ready = true; el.list = h('div'); const has = new Set(cat.base.filter((c) => c.mech).map((c) => c.mech.kind));
    root.append(h('div.page', h('h1', 'Mechanisms'), h('p.lede', 'A creature stays itself. These patterns are listed for what they make: bodies that fire others, leave a trail, copy themselves or keep growing. Numbers under the pictures are time units.'),
      h('div.filters', (el.kind = ui.segmented('Kind', [['all', 'All']].concat(Object.keys(KINDS).filter((k) => has.has(k)).map((k) => [k, KINDS[k].many])), 'all', (v) => { f.kind = v; draw(); })), ui.segmented('Source', [['all', 'All sources'], ['chan', 'Known'], ['found', 'Found by Chan'], ['corpus', 'New']], 'all', (v) => { f.src = v; draw(); })), el.list)); draw();
  }
  LC.views.mechanisms = { show(arg) { root.hidden = false; document.title = 'Mechanisms, Leniacorpus'; if (!ready) init(); if (KINDS[arg]) { f.kind = arg; el.kind.set(arg); draw(); } }, hide() { root.hidden = true; } };
})();
