/* Trees: likeness (computed), classification (Chan's, extended) and descent (search history). */
(function () {
  'use strict';
  const { ui, data } = LC, { $, h, cat } = ui, root = $('#view-trees'), SVG = 'http://www.w3.org/2000/svg'; let ready = false, box, note, kind = 'clades', groups = 24, chosen = 0;
  const s = (n, a, ...k) => { const e = document.createElementNS(SVG, n); for (const i in a) if (a[i] !== undefined) (typeof a[i] === 'function' ? e.addEventListener(i.slice(2), a[i]) : e.setAttribute(i, a[i])); k.flat().forEach((c) => c && e.append(c)); return e; };
  const C = data.creatures, NODES = data.tree, live = C.filter((c) => c.traits && c.tags), base = {};
  live.forEach((c) => c.tags.forEach((t) => { base[t] = (base[t] || 0) + 1; }));
  // Node ids: >= 0 a creature, < 0 an internal node (-1 is the first merge).
  const kids = (n) => NODES[-n - 1], height = (n) => (n >= 0 ? 0 : kids(n)[2]), memo = new Map();
  const leaves = (n) => { if (n >= 0) return [n]; if (!memo.has(n)) memo.set(n, leaves(kids(n)[0]).concat(leaves(kids(n)[1]))); return memo.get(n); };
  /* Traits held by at least 80% of a group and at least 1.5 times as common as overall. */
  function shared(list) { const n = list.length, c = {}; list.forEach((x) => (x.tags || []).forEach((t) => { c[t] = (c[t] || 0) + 1; })); return Object.keys(c).filter((t) => c[t] / n >= 0.8 && c[t] / n / (base[t] / live.length) >= 1.5).sort((a, b) => c[b] / base[b] - c[a] / base[a]); }
  const open = new Set(), top = -NODES.length;
  function cut(k) { open.clear(); let f = [top]; while (f.length < k) { f.sort((a, b) => height(b) - height(a)); const n = f.shift(); if (n >= 0) break; open.add(n); f.push(kids(n)[0], kids(n)[1]); } }

  function likeness() {
    const rows = [], W = 1330, X0 = 14, X1 = 500, H = 34, max = height(top), x = (v) => X0 + (1 - v / max) * (X1 - X0), lines = [], joints = [];
    const walk = (n) => {
      if (n >= 0 || !open.has(n)) { rows.push(n); return (rows.length - 0.5) * H + 34; }
      const [a, b, d] = kids(n), ya = walk(a), yb = walk(b), X = x(d), y = (ya + yb) / 2; for (const [c, yc] of [[a, ya], [b, yb]]) lines.push(`M${X} ${y}V${yc}H${x(height(c))}`);
      const close = () => { open.delete(n); draw(); }; joints.push(s('circle', { class: 'joint', cx: X, cy: y, r: 5, tabindex: 0, role: 'button', 'aria-label': `Close a group of ${leaves(n).length}`, onclick: close, onkeydown: (e) => { if (e.key === 'Enter') close(); }, onmousemove: (e) => tipFor(e, n), onmouseleave: ui.hideTip })); return y;
    };
    walk(top); const Ht = rows.length * H + 50, g = s('svg', { viewBox: `0 0 ${W} ${Ht}`, width: W, height: Ht, role: 'group', 'aria-label': 'Likeness tree' });
    const dx = x(data.meta.delta); g.append(s('line', { x1: dx, x2: dx, y1: 24, y2: Ht - 10, stroke: '#d6009e', 'stroke-dasharray': '3 4' }), s('text', { x: dx, y: 16, 'text-anchor': 'middle', class: 'mut' }, 'same creature to the right of this line'), s('text', { x: X0, y: 16, class: 'mut' }, 'less alike'));
    rows.forEach((n, i) => {
      const y = i * H + 34, mid = y + H / 2, L = leaves(n).map((q) => C[q]), one = L.length === 1, go = one ? () => { location.hash = ui.href(L[0]); } : () => { open.add(n); ui.hideTip(); draw(); };
      const line = s('g', { class: 'line', tabindex: 0, role: one ? 'link' : 'button', onclick: go, onkeydown: (e) => { if (e.key === 'Enter') go(); }, onmousemove: (e) => (one ? ui.showTip(e, ...ui.hoverCard(L[0])) : tipFor(e, n)), onmouseleave: ui.hideTip }, s('rect', { class: 'hit', x: X1 - 4, y, width: W - X1, height: H }));
      if (!one) line.append(s('path', { d: `M${x(height(n))} ${mid}L${X1 - 4} ${mid - 9}V${mid + 9}Z`, fill: '#cfe3f8' }));
      const mids = one ? L : [0, 0.25, 0.5, 0.75].slice(0, Math.min(4, L.length)).map((q) => L[Math.floor(q * L.length)]);
      mids.forEach((c, j) => { const fo = s('foreignObject', { x: X1 + 4 + j * 34, y: y + 1, width: 32, height: 32 }); fo.append(ui.plate(c, { box: 32 })); line.append(fo); }); const tx = X1 + 14 + (one ? 1 : 4) * 34;
      if (one) line.append(s('text', { class: 'sp', x: tx, y: mid + 5 }, L[0].name + (L[0].source === 'corpus' ? '  (new)' : '')));
      else { const sh = shared(L).slice(0, 5).map((t) => ui.tagInfo.get(t).label.toLowerCase()), nn = L.filter((c) => c.source === 'corpus').length; line.append(s('text', { x: tx, y: mid + 5 }, `${L.length} creatures${nn ? `, ${nn} new` : ''}`), s('text', { class: 'mut', x: tx + 160, y: mid + 5 }, sh.length ? 'share: ' + sh.join(', ') : 'no single trait in common')); }
      g.append(line);
    });
    g.prepend(s('path', { class: 'branch', d: lines.join('') })); g.append(...joints); return h('div.dendro', g);
  }
  function tipFor(e, n) { const L = leaves(n).map((q) => C[q]), fam = {}; L.forEach((c) => { if (c.source === 'chan' || c.partners) fam[ui.family(c)] = (fam[ui.family(c)] || 0) + 1; }); const top3 = Object.entries(fam).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${v}`).join(', '); ui.showTip(e, h('b', `${L.length} creatures`), h('span', `Join at distance ${height(n)}`), top3 && h('span', 'Families: ' + top3)); }

  /* The clade tree. Every fork is a question of the key; the branches carry the answers. */
  const narrow = matchMedia('(max-width: 760px)');
  function keyList() { // the same tree as an indented key, for small screens
    const K = ui.clade.nodes, item = (i) => { const q = K[i]; return h('li', i ? h('a.row' + (i === chosen ? '.on' : ''), { href: '#trees-' + q.name }, !q.ch && h('span.dish.tiny', ui.plate(ui.byId(q.faces[0]), { box: 34 })), h('span', h('span.key-name', q.name), h('span.quiet', ui.clade.says(i) + (q.support < 0.75 ? ' (uncertain)' : '')))) : null, q.ch ? h('ul', item(q.yes), item(q.no)) : null); };
    const size = K.map(() => 0); cat.all.forEach((c) => ui.clade.way(c).forEach((i) => { size[i]++; })); return h('div.cladogram', h('div.keylist', h('ul', item(0))), about(chosen, size));
  }
  function clades() {
    if (narrow.matches) return keyList();
    const K = ui.clade.nodes, tips = [], pos = [], STEP = 78, X0 = 10, H = 56, deep = Math.max(...K.map((_, i) => ui.clade.up(i).length - 1)), XT = X0 + deep * STEP + 14, W = XT + 400, size = K.map(() => 0); cat.all.forEach((c) => ui.clade.way(c).forEach((i) => { size[i]++; }));
    const walk = (i, d) => { const q = K[i]; let y; if (q.ch) { const a = walk(q.yes, d + 1), b = walk(q.no, d + 1); y = (a + b) / 2; } else { tips.push(i); y = (tips.length - 0.5) * H + 6; } pos[i] = [X0 + d * STEP, y]; return y; }; walk(0, 0);
    const Ht = tips.length * H + 12, g = s('svg', { viewBox: `0 0 ${W} ${Ht}`, width: W, height: Ht, role: 'group', 'aria-label': 'Clade tree' }), way = new Set(ui.clade.up(chosen)), pick = (i) => () => { location.hash = '#trees-' + K[i].name; }, keyed = (i) => (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(i)(); } };
    const seen = (i) => { for (let k = i; k !== undefined; k = K[k].up) if (k === chosen) return true; return false; };
    K.forEach((q, i) => {
      if (!i) return; const [x, y] = pos[i], [px, py] = pos[q.up], end = q.ch ? x : XT, on = chosen && (way.has(i) || seen(i)), up = y < py;
      g.append(s('g', { class: 'fork' + (on ? ' on' : '') + (q.support < 0.75 ? ' soft' : ''), tabindex: 0, role: 'link', 'aria-label': `${q.name}: ${ui.clade.says(i)}`, onclick: pick(i), onkeydown: keyed(i), onmousemove: (e) => ui.showTip(e, h('b', q.name), h('span', ui.clade.says(i)), h('span', `${size[i].toLocaleString('en')} creatures, support ${q.support}`)), onmouseleave: ui.hideTip },
        s('rect', { class: 'hit', x: px, y: y - 20, width: STEP, height: 28 }), s('path', { d: `M${px} ${py}V${y + (up ? 7 : -7)}Q${px} ${y} ${px + 7} ${y}H${end}` }), s('text', { x: px + 9, y: y - 6 }, ui.clade.short(i))));
    });
    tips.forEach((i) => {
      const y = pos[i][1], q = K[i], row = s('g', { class: 'tip' + (i === chosen ? ' on' : ''), tabindex: 0, role: 'link', 'aria-label': q.name, onclick: pick(i), onkeydown: keyed(i) }, s('rect', { class: 'hit', x: XT, y: y - H / 2 + 2, width: W - XT, height: H - 4, rx: 6 }));
      q.faces.slice(0, 3).forEach((id, j) => { const fo = s('foreignObject', { x: XT + 6 + j * 50, y: y - 24, width: 48, height: 48 }); fo.append(h('span.dish.tiny', ui.plate(ui.byId(id), { box: 34 }))); row.append(fo); });
      row.append(s('text', { class: 'name', x: XT + 166, y: y + 1 }, q.name), s('text', { class: 'mut', x: XT + 166, y: y + 19 }, `${size[i].toLocaleString('en')} creatures`)); g.append(row);
    });
    return h('div.cladogram', h('div.dendro', g), about(chosen, size));
  }
  function about(i, size) {
    const K = ui.clade.nodes, q = K[i], L = ui.clade.members(i), fam = {}, by = {}; L.forEach((c) => { by[c.source] = (by[c.source] || 0) + 1; if (c.source === 'chan' && !c.partners) { const f = ui.family(c); fam[f] = (fam[f] || 0) + 1; } });
    const top3 = Object.entries(fam).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${v}`).join(', '), sh = shared(L.filter((c) => c.tags)).slice(0, 6), many = L.filter((c) => c.traits.inUse > 1).length;
    return h('aside.clade', { 'aria-live': 'polite' }, h('h2', q.name), h('p.quiet', q.meaning[0].toUpperCase() + q.meaning.slice(1) + '.'), h('div.faces', q.faces.map((id) => ui.byId(id)).map((c) => h('a', { href: ui.href(c), title: c.name, 'aria-label': c.name }, h('span.dish', ui.plate(c, { box: 56 }))))),
      i ? [h('h3', 'What defines it'), h('ol.way', ui.clade.up(i).slice(1).map((k) => h('li', k === i ? h('b', K[k].name) : h('a', { href: '#trees-' + K[k].name }, K[k].name), h('span.quiet', ui.clade.says(k)))))] : h('p', 'Select a branch or a group to see what defines it.'),
      h('p', `${size[i].toLocaleString('en')} creatures: ${[['chan', 'named by Chan'], ['found', 'found by Chan, named here'], ['corpus', 'new'], ['mine', 'yours']].filter(([k]) => by[k]).map(([k, t]) => `${by[k].toLocaleString('en')} ${t}`).join(', ')}. ${many ? `${ui.pct(many / L.length)} use several channels.` : 'All use one channel.'}`),
      i && sh.length ? h('p', 'Also shared by most: ' + sh.map((t) => ui.tagInfo.get(t).label.toLowerCase()).join(', ') + '.') : null, i && top3 ? h('p', `Chan's families in it: ${top3}.`) : null,
      i ? h('p', `Support ${q.support}. `, h('span.quiet', q.support >= 0.75 ? 'When the tree is rebuilt from other samples, most of the same creatures come back together.' : 'When the tree is rebuilt from other samples, only part of it comes back together, so its limits are uncertain.')) : null,
      h('a.btn.primary', { href: i ? '#directory-' + q.name : '#directory' }, `See ${i ? 'all ' + size[i].toLocaleString('en') : 'the directory'}`));
  }

  const leaf = (c, extra) => h('a.row.leaf', { href: ui.href(c), onmouseenter: (e) => ui.showTip(e, ...ui.hoverCard(c)), onmouseleave: ui.hideTip, onclick: ui.hideTip }, ui.plate(c, { box: 34 }), h('span', h('span.binomial', c.name), extra));
  function lazy(sum, fill, isOpen) { const d = h('details', sum); const go = () => { if (d.open && !d._f) { d._f = true; d.append(fill()); } }; d.addEventListener('toggle', go); if (isOpen) { d.open = true; go(); } return d; }
  function classification() {
    const tree = {}; C.forEach((c) => { if (!c.traits && c.source !== 'chan') return; let n = tree; c.path.forEach((p) => { if (!p) return; n.k = n.k || new Map(); if (!n.k.has(p)) n.k.set(p, {}); n = n.k.get(p); }); (n.l = n.l || []).push(c); });
    const all = (n) => (n.l || []).concat(...[...(n.k || new Map()).values()].map(all));
    const render = (n, depth) => h('ul', [...(n.k || new Map())].map(([name, m]) => { const L = all(m), nn = L.filter((c) => c.source === 'corpus').length, near = /^near /.test(name), sh = depth >= 2 ? shared(L.filter((c) => c.tags)).slice(0, 3).map((t) => ui.tagInfo.get(t).label.toLowerCase()) : []; return h('li', lazy(h('summary', near ? 'New, placed ' + name : name.replace(/^[A-Z][a-z]? (?=[A-Z])/, ''), h('small', `${L.length}${nn && !near ? `, ${nn} new` : ''}${sh.length ? '. Shared: ' + sh.join(', ') : ''}`)), () => h('div', m.k && render(m, depth + 1), m.l && h('div.leaves', m.l.map((c) => leaf(c, !c.traits && h('span.quiet', ' (not a stable creature)'))))), depth < 2)); }));
    return h('div.taxa', render(tree, 0));
  }
  function descent() {
    const by = new Map(); C.forEach((c) => { if (c.parent) { if (!by.has(c.parent)) by.set(c.parent, []); by.get(c.parent).push(c); } }); const count = (id) => (by.get(id) || []).reduce((a, c) => a + 1 + count(c.id), 0);
    const OP = { drift: 'drift', leap: 'leap', shell: 'new kernel shape', colony: 'two bodies joined', cut: 'cut and regrown', swell: 'resized', layer: 'added kernel', partner: 'given another channel' };
    const item = (c, depth) => { const k = by.get(c.id), extra = c.op && h('span.quiet', ' by ' + (c.generations > 1 ? c.generations + ' steps, last ' : '') + OP[c.op]); return h('li', leaf(c, extra), k && lazy(h('summary', h('small', `${count(c.id)} descendant${count(c.id) > 1 ? 's' : ''}`)), () => h('ul', k.map((x) => item(x, depth + 1))), depth > 0)); };
    return h('div.taxa', h('ul', C.filter((c) => !c.parent && by.has(c.id)).sort((a, b) => count(b.id) - count(a.id)).map((c) => item(c, 0))));
  }
  const NOTE = {
    clades: () => { const m = ui.clade.meta; return h('p.lede', `Every creature, sorted by a key of ${m.tips - 1} yes-or-no questions into ${m.tips} groups. ${narrow.matches ? 'The less certain ones are marked.' : 'Dashed branches are the less certain ones.'} These are groups of likeness, not proven ancestry, though a bred creature lands in its parent's group ${ui.pct(m.descent.same)} of the time, against ${ui.pct(m.descent.chance)} by chance.`); },
    likeness: () => h('p.lede', 'Creatures grouped only by how they look and behave, never by name or rule. Branches that join further right are more alike. Select a group to split it, or a joint to close it.'),
    classification: () => h('p.lede', `Chan's classes, orders and families, with the new creatures placed next to the family they most resemble. Creatures of several channels have a class of their own, divided by number of channels, layout and partnership. On creatures whose family is known, that placement is right ${ui.pct(data.meta.familyVote.accuracy)} of the time, so treat it as a suggestion.`),
    descent: () => h('p.lede', 'Which known creature each new one was bred from, and what was changed. This is the history of the search, not a claim about natural relationship.'),
  };
  narrow.addEventListener('change', () => { if (ready && kind === 'clades') draw(); });
  function draw() { note.replaceChildren(NOTE[kind]()); const slot = kind === 'likeness' ? [h('div.filters', h('label', 'Split into ', h('select', { 'aria-label': 'Number of groups', onchange: (e) => { groups = +e.target.value; cut(groups); draw(); } }, [12, 24, 48, 96].map((n) => h('option', { value: String(n), selected: n === groups }, n + ' groups')))), h('button.btn', { type: 'button', onclick: () => { cut(groups); draw(); } }, 'Reset')), likeness()] : [kind === 'clades' ? clades() : kind === 'descent' ? descent() : classification()]; const y = scrollY; box.replaceChildren(...slot); scrollTo(0, y); }
  function init() { ready = true; cut(24); note = h('div'); box = h('div'); root.append(h('div.page', h('h1', 'Trees'), h('div', { style: 'margin:14px 0 4px' }, (root._seg = ui.segmented('Tree', [['clades', 'Clades'], ['likeness', 'Likeness'], ['classification', 'Chan\'s families'], ['descent', 'Descent']], kind, (v) => { location.hash = '#trees-' + v; }))), note, box)); }
  LC.views.trees = { show(arg) { root.hidden = false; document.title = 'Trees, Leniacorpus'; const first = !ready; if (first) init(); const at = ui.clade.named.get(String(arg).toLowerCase()), k = at !== undefined ? 'clades' : NOTE[arg] ? arg : kind, moved = at !== undefined && at !== chosen; if (at !== undefined) chosen = at; if (first || k !== kind || moved) { kind = k; root._seg.set(k); draw(); if (moved && narrow.matches) $('.clade', root).scrollIntoView(); } }, hide() { root.hidden = true; ui.hideTip(); } };
})();
