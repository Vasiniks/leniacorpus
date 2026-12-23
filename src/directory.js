/* Directory: every creature drawn at the same scale, filtered by shared traits. */
(function () {
  'use strict';
  const { ui, data, describe } = LC, { $, h, cat } = ui, root = $('#view-directory'); let ready = false, el = {};
  const f = { q: '', src: 'all', tags: new Set(), fam: '', sort: 'taxon', size: 'true', limit: 160 };
  const SORTS = { taxon: ['Classification', () => 0], complexity: ['Most complex', (c) => -c.traits.complexity], big: ['Largest', (c) => -c.traits.gyradius], small: ['Smallest', (c) => c.traits.gyradius], fast: ['Fastest', (c) => -c.traits.drift], novel: ['Furthest from known', (c) => -((c.kin && c.kin.d) || 0)], name: ['Name', null] };
  const match = (c, skipTag) => c.traits && (f.src === 'all' || c.source === f.src) && (!f.fam || ui.family(c) === f.fam) && (!f.q || (c.name + ' ' + c.code + ' ' + (c.cname || '')).toLowerCase().includes(f.q)) && [...f.tags].every((t) => t === skipTag || (c.tags || []).includes(t));
  const PER_R = 24;
  function specimen(c) { return h('a.specimen', { href: ui.href(c), onmouseenter: (e) => ui.showTip(e, h('b.binomial', c.name), h('span', ui.SOURCES[c.source]), h('span', describe.sentence(c.traits))), onmouseleave: ui.hideTip, onclick: ui.hideTip }, ui.plate(c, f.size === 'true' ? { perR: PER_R } : { box: 104 }), h('span.binomial', c.name), c.source === 'corpus' && h('span.new', 'new')); }
  function draw() {
    const hits = cat.all.filter((c) => match(c)), s = SORTS[f.sort]; if (f.sort === 'name') hits.sort((a, b) => a.name.localeCompare(b.name)); else if (f.sort !== 'taxon') hits.sort((a, b) => s[1](a) - s[1](b));
    el.count.textContent = hits.length === 1 ? '1 creature' : hits.length + ' creatures'; el.clear.hidden = !(f.tags.size || f.fam || f.q || f.src !== 'all');
    const page = hits.slice(0, f.limit); el.ruler.hidden = f.size !== 'true';
    el.grid.replaceChildren(...(page.length ? page.map(specimen) : [h('p', 'Nothing has all of these traits. Remove one to widen the search.')])); el.more.hidden = hits.length <= f.limit; el.more.textContent = `Show ${Math.min(160, hits.length - f.limit)} more`;
    ui.$$('[data-tag]', el.tags).forEach((b) => { const t = b.dataset.tag, on = f.tags.has(t), n = cat.all.filter((c) => match(c, t) && (c.tags || []).includes(t)).length; b.setAttribute('aria-pressed', String(on)); b.textContent = `${ui.tagInfo.get(t).label} ${n}`; b.disabled = !n && !on; });
  }
  const change = () => { f.limit = 160; draw(); };
  function init() {
    ready = true; const groups = {}; ui.tagInfo.forEach((t) => (groups[t.group] = groups[t.group] || []).push(t));
    el.tags = h('div.tagpanel', Object.entries(groups).map(([g, ts]) => h('div', h('h3', g), h('div.chips', ts.map((t) => h('button.chip', { type: 'button', 'data-tag': t.key, title: t.rule, 'aria-pressed': 'false', onclick: () => { f.tags.has(t.key) ? f.tags.delete(t.key) : f.tags.add(t.key); change(); } }, t.label))))));
    el.q = h('input.field', { type: 'search', placeholder: 'Name or code', 'aria-label': 'Search the directory', oninput: () => { f.q = el.q.value.trim().toLowerCase(); change(); } });
    el.src = h('select', { 'aria-label': 'Source', onchange: () => { f.src = el.src.value; change(); } }, h('option', { value: 'all' }, 'All sources'), Object.entries(ui.SOURCES).map(([k, v]) => h('option', { value: k }, v)));
    el.fam = h('select', { 'aria-label': 'Family', onchange: () => { f.fam = el.fam.value; change(); } }, h('option', { value: '' }, 'All families'), [...new Set(cat.base.filter((c) => c.traits).map(ui.family))].map((x) => h('option', { value: x }, x)));
    const sort = h('select', { 'aria-label': 'Order', onchange: () => { f.sort = sort.value; change(); } }, Object.entries(SORTS).map(([k, v]) => h('option', { value: k }, v[0])));
    el.count = h('strong'); el.clear = h('button.btn', { type: 'button', onclick: () => { f.tags.clear(); f.fam = f.q = el.q.value = el.fam.value = ''; f.src = el.src.value = 'all'; change(); } }, 'Clear filters'); el.ruler = h('span.ruler', h('i', { style: `width:${PER_R}px` }), 'one kernel radius'); el.grid = h('div.plates'); el.more = h('button.btn', { type: 'button', style: 'margin-top:26px', onclick: () => { f.limit += 160; draw(); } });
    root.append(h('div.page', h('h1', 'Directory'), h('p.lede', `${cat.base.filter((c) => c.source === 'chan' && c.traits).length} creatures from Bert Chan's directory and ${data.meta.counts.corpus} new ones, drawn at the same scale so their sizes can be compared directly. Choose traits to see what shares them.`), h('div.filters', el.q, el.src, el.fam, sort, ui.segmented('Drawing size', [['true', 'True size'], ['fit', 'Fit to box']], 'true', (v) => { f.size = v; draw(); }), el.count, el.clear, el.ruler), el.tags, el.grid, el.more));
  }
  LC.views.directory = { show(arg) { root.hidden = false; document.title = 'Directory, Leniacorpus'; if (!ready) init(); if (arg) { f.tags = new Set(arg.split('-').filter((t) => ui.tagInfo.has(t))); f.fam = el.fam.value = ''; f.src = el.src.value = 'all'; f.q = el.q.value = ''; } change(); }, hide() { root.hidden = true; ui.hideTip(); } };
})();
