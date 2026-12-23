/* Observe: the live simulator, the creature list and the specimen card. */
(function () {
  'use strict';
  const { core, measure, describe, data, ui } = LC, { $, $$, h, cat, byId, STAINS, toast } = ui, f2 = describe.f2;
  const root = $('#view-observe'), DEFAULT = 'chan:' + data.creatures[0].id.split(':')[1];
  let engine, canvas, glass, S = null, ready = false, el = {};
  const st = { playing: true, rate: 1, debt: 0, follow: true, mode: 0, stain: 'slide', tool: 'pan', x: 0, y: 0, span: 0, live: null, track: [] };

  // ---------------------------------------------------------------- world
  const worldFor = (ext, R) => { let N = 128; const want = Math.max(ext + 5 * R, 13 * R); while (N < want && N < 1024) N *= 2; return N; };
  function toWorld(patterns, N, C) {
    const A = Array.from({ length: C }, () => new Float64Array(N * N));
    patterns.forEach((p, c) => { if (!A[c]) return; const ox = Math.round((N - p.w) / 2), oy = Math.round((N - p.h) / 2); for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const X = x + ox, Y = y + oy; if (X >= 0 && Y >= 0 && X < N && Y < N) A[c][Y * N + X] = p.data[y * p.w + x]; } });
    return A;
  }
  function start(patterns, rule, keepView) {
    const ext = Math.max(...patterns.map((p) => Math.max(p.w, p.h))), N = worldFor(ext, rule.R), oldR = S && S.rule.R;
    engine.resize(N); engine.setRule(rule); engine.setField(toWorld(patterns, N, rule.C)); engine.gen = 0; engine.setColours(STAINS[st.stain].lut);
    S = Object.assign(S || {}, { rule, N }); st.x = st.y = N / 2; st.track = []; st.live = null; st.debt = 0;
    st.span = Math.min(N, keepView && oldR ? (st.span / oldR) * rule.R : Math.max(5 * rule.R, ext * 1.9)); hide(el.notice);
  }
  function load(c) {
    const rule = core.normaliseRule(c.rule); S = { c, base: rule, rule }; start(core.decodeCells(c.cells), clone(rule)); setPlaying(true); card(c); rail(c);
    document.title = c.name + ', Leniacorpus';
  }
  const clone = (r) => ({ R: r.R, T: r.T, C: r.C, kernels: r.kernels.map((k) => Object.assign({}, k, { b: k.b.slice(), c: k.c.slice() })) });
  /* The live field cut out of the torus. */
  function current() { const sim = { N: S.N, A: engine.getField(), rule: S.rule, total: core.Sim.prototype.total }; return core.Sim.prototype.extract.call(sim); }
  /* Redraw whatever is alive now at another resolution; in units of R nothing changes. */
  function redrawAt(R) { if (R === S.rule.R) return; const ps = current(), f = R / S.rule.R, r = clone(S.rule); if (!ps[0].w) return toast('The dish is empty. Restart the creature first.'); r.R = R; start(ps.map((p) => core.resample(p, f)), r, true); showScale(); }
  function restart() { const R = S.rule.R, f = R / S.base.R; S.rule = S.rule; start(core.decodeCells(S.c.cells).map((p) => core.resample(p, f)), S.rule, true); setPlaying(true); }
  const hide = (n) => { n.hidden = true; };
  function setPlaying(v) { st.playing = v; el.play.textContent = v ? 'Pause' : 'Play'; el.play.setAttribute('aria-pressed', String(v)); }

  // ---------------------------------------------------------------- loop
  function onField(chs, gen) {
    if (!S) return; const N = S.N; let T = chs[0]; if (chs.length > 1) { T = chs[0].slice(); for (let c = 1; c < chs.length; c++) for (let i = 0; i < T.length; i++) T[i] += chs[c][i]; }
    const f = measure.frame({ N, rule: S.rule, delta: 0, total: () => T });
    if (!(f.mass > 0.001)) { st.live = { empty: true }; el.noticeText.textContent = 'Nothing is left alive.'; el.notice.hidden = false; return readout(); }
    const L = N / S.rule.R, last = st.track[st.track.length - 1]; let x = f.x, y = f.y; if (last) { x = last.x + ((f.x - last.x + L * 1.5) % L + L) % L - L / 2; y = last.y + ((f.y - last.y + L * 1.5) % L + L) % L - L / 2; }
    const t = gen / S.rule.T; if (last && t < last.t) st.track = []; st.track.push({ x, y, t }); while (st.track.length > 2 && t - st.track[0].t > 8) st.track.shift();
    const a = st.track[0], dt = t - a.t; st.live = { mass: f.mass, rg: f.rg, speed: dt > 1 ? Math.hypot(x - a.x, y - a.y) / dt : null, spread: f.gap < measure.K.GAP, t }; readout();
  }
  function frame() {
    requestAnimationFrame(frame); if (root.hidden || !S) return;
    const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(glass.clientWidth * dpr), ht = Math.round(glass.clientHeight * dpr); if (!w || !ht) return; if (canvas.width !== w || canvas.height !== ht) { canvas.width = w; canvas.height = ht; }
    if (st.playing) { st.debt += st.rate; const n = Math.floor(st.debt); if (n) { engine.step(n); st.debt -= n; } }
    engine.poll(); engine.requestField(onField);
    if (st.follow && st.track.length && st.tool === 'pan') { const N = S.N, q = st.track[st.track.length - 1], tx = q.x * S.rule.R, ty = q.y * S.rule.R, k = 0.12; st.x += ((tx - st.x + N * 1.5) % N + N) % N * k - (N / 2) * k; st.y += ((ty - st.y + N * 1.5) % N + N) % N * k - (N / 2) * k; }
    engine.render({ x: st.x, y: st.y, span: st.span, mode: st.mode }); bar();
  }
  function bar() { const px = (S.rule.R / st.span) * Math.min(glass.clientWidth, glass.clientHeight), w = Math.round(px), key = w + '/' + S.rule.R; if (el.bar._key !== key) { el.bar._key = key; el.bar.style.width = w + 'px'; el.barText.textContent = `1 R (${S.rule.R} cells)`; } }
  let lastText = 0;
  function readout() {
    const now = performance.now(); if (now - lastText < 180) return; lastText = now; const v = st.live, t = S.c.traits; if (!v) return;
    el.state.textContent = v.empty ? '' : `${v.t.toFixed(0)} time units`; if (el.liveMass) { const d = (n) => (n === null || n === undefined ? '…' : f2(n)); el.liveMass.textContent = v.empty ? '0' : d(v.mass); el.liveRg.textContent = v.empty ? '0' : d(v.rg); el.liveSpeed.textContent = v.empty ? '0' : d(v.speed); }
    if (!v.empty) { if (v.spread && v.t > 5 && t) { el.noticeText.textContent = 'It has spread around the whole dish.'; el.notice.hidden = false; } else if (!v.spread) el.notice.hidden = true; }
  }

  // ---------------------------------------------------------------- pointer
  const cell = (e) => { const r = canvas.getBoundingClientRect(), k = st.span / Math.min(r.width, r.height); return [st.x + (e.clientX - r.left - r.width / 2) * k, st.y + (e.clientY - r.top - r.height / 2) * k]; };
  function edit(fn) { const A = engine.getField(); fn(A); engine.setField(A); }
  function addAt(x, y) {
    const c = byId(el.adder.value) || S.c, r = core.normaliseRule(c.rule), f = S.rule.R / r.R, N = S.N, ps = core.decodeCells(c.cells).map((p) => core.rotatePattern(core.resample(p, f), Math.random() * 2 * Math.PI));
    edit((A) => ps.forEach((p, i) => { if (!A[i]) return; const ox = Math.round(x - p.w / 2), oy = Math.round(y - p.h / 2); for (let j = 0; j < p.h; j++) for (let k = 0; k < p.w; k++) { const v = p.data[j * p.w + k]; if (v > 0) { const q = (((j + oy) % N + N) % N) * N + (((k + ox) % N + N) % N); A[i][q] = Math.min(1, A[i][q] + v); } } }));
  }
  function eraseAt(x, y) { const N = S.N, r = 0.35 * S.rule.R; edit((A) => { for (let j = -Math.ceil(r); j <= r; j++) for (let i = -Math.ceil(r); i <= r; i++) if (i * i + j * j <= r * r) { const q = (((Math.round(y) + j) % N + N) % N) * N + (((Math.round(x) + i) % N + N) % N); A.forEach((a) => { a[q] = 0; }); } }); }
  function zoom(k) { st.span = Math.max(1.5 * S.rule.R, Math.min(S.N, st.span * k)); }
  function pointer() {
    const pts = new Map(); let pinch = 0;
    canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, e); if (st.tool === 'add') addAt(...cell(e)); else if (st.tool === 'erase') eraseAt(...cell(e)); else canvas.classList.add('dragging'); });
    canvas.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId); if (!p) return; const r = canvas.getBoundingClientRect(), k = st.span / Math.min(r.width, r.height);
      if (pts.size === 2) { pts.set(e.pointerId, e); const [a, b] = [...pts.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (pinch) zoom(pinch / d); pinch = d; return; }
      if (st.tool === 'erase') eraseAt(...cell(e)); else if (st.tool === 'pan') { if (Math.hypot(e.clientX - p.clientX, e.clientY - p.clientY) > 2 && st.follow) setFollow(false); st.x -= (e.clientX - p.clientX) * k; st.y -= (e.clientY - p.clientY) * k; } pts.set(e.pointerId, e);
    });
    const up = (e) => { pts.delete(e.pointerId); pinch = 0; canvas.classList.remove('dragging'); }; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0014)); }, { passive: false });
  }
  function setFollow(v) { st.follow = v; el.follow.checked = v; }
  function setTool(v) { st.tool = v; el.tool.set(v); canvas.classList.toggle('adding', v === 'add'); canvas.classList.toggle('erasing', v === 'erase'); el.adderWrap.hidden = v !== 'add'; }

  // ---------------------------------------------------------------- list
  let railState = { q: '', src: 'all' };
  const row = (c) => h('a.row', { href: ui.href(c), 'data-id': c.id }, ui.plate(c, { box: 34 }), h('span.binomial', c.name), c.source === 'corpus' && railState.src !== 'corpus' && h('span.isnew', 'new'));
  function rail(sel) {
    const list = el.list; if (list._key !== railState.q + railState.src + cat.mine.length) {
      list._key = railState.q + railState.src + cat.mine.length; const q = railState.q.toLowerCase(), hit = cat.all.filter((c) => c.traits && (railState.src === 'all' || c.source === railState.src) && (!q || (c.name + ' ' + c.code + ' ' + (c.path || []).join(' ') + ' ' + (c.cname || '')).toLowerCase().includes(q)));
      if (q) list.replaceChildren(...(hit.length ? hit.slice(0, 80).map(row) : [h('p.quiet', { style: 'padding:8px 12px' }, 'No creature matches. Try part of a name, a family or a code such as O2u.')]));
      else { const g = new Map(); hit.forEach((c) => { const k = c.source === 'mine' ? 'Your specimens' : ui.family(c); if (!g.has(k)) g.set(k, []); g.get(k).push(c); }); list.replaceChildren(...[...g].map(([k, cs]) => { const d = h('details', h('summary', k, h('span', String(cs.length)))); d._cs = cs; d.addEventListener('toggle', () => { if (d.open && !d._full) { d._full = true; d.append(...cs.map(row)); mark(); } }); return d; })); }
    }
    if (sel && !railState.q) { const d = $$('details', list).find((x) => x._cs.some((c) => c.id === sel.id)); if (d && !d.open) d.open = true; } setTimeout(() => mark(true), 30);
  }
  function mark(scroll) { $$('.row', el.list).forEach((r) => { if (S && r.dataset.id === S.c.id) { r.setAttribute('aria-current', 'true'); if (scroll) { const a = r.offsetTop - el.list.offsetTop; if (a < el.list.scrollTop || a > el.list.scrollTop + el.list.clientHeight - 40) el.list.scrollTop = a - 90; } } else r.removeAttribute('aria-current'); }); }
  function neighbour(d) { const l = cat.all.filter((c) => c.traits && (railState.src === 'all' || c.source === railState.src)), i = l.findIndex((c) => c.id === S.c.id); location.hash = ui.href(l[(i + d + l.length) % l.length]); }

  // ---------------------------------------------------------------- card
  function card(c) {
    const t = c.traits, kin = c.kin && byId(c.kin.id), parent = c.parent && byId(c.parent), kids = cat.base.filter((x) => x.parent === c.id);
    const fact = (name, v, live) => [h('span', name), h('span.v', v), live || h('span')];
    el.liveMass = h('span.v'); el.liveRg = h('span.v'); el.liveSpeed = h('span.v');
    const why = { extinct: 'It dies out', unbounded: 'It keeps growing until it fills the dish', divided: 'It is several bodies that no longer touch', unsettled: 'It keeps changing size and never settles' }[c.status];
    el.card.replaceChildren(
      h('header', h('h1', c.name), h('p.quiet', c.code, c.cname && /[^\x00-\x7f]/.test(c.cname) ? ', ' + c.cname : '', '. ', c.id === 'opened' ? '' : ui.SOURCES[c.source] + '.'), h('p', t ? describe.sentence(t) : why ? why + ", so it does not meet the definition of a creature used here." : "Not measured yet. Save it as a specimen to test it."), c.tags && h('div.chips', c.tags.map((k) => ui.tagChip(k)))),
      h('details', { open: true }, h('summary', 'Scale'), h('div', h('p.quiet', 'Redraw the living creature with more or fewer cells per kernel radius. Measured in R, it should stay the same.'), h('label.param', h('span', 'R'), (el.R = h('input', { type: 'range', min: 6, max: 60, step: 1, oninput: () => { el.Rout.textContent = el.R.value + ' cells'; }, onchange: () => redrawAt(+el.R.value) })), (el.Rout = h('output'))), c.scale && ladder(c))),
      t && h('details', { open: true }, h('summary', 'Measurements'), h('div', h('div.facts', h('span.hd', 'In units of R and time units'), h('span.hd.v', 'Recorded'), h('span.hd.v', 'Now'), fact('Mass (R²)', f2(t.mass), el.liveMass), fact('Gyradius (R)', f2(t.gyradius), el.liveRg), fact('Speed (R per unit)', f2(t.drift), el.liveSpeed), fact('Turnover (per unit)', f2(t.turnover)), fact('Structural complexity', f2(t.complexity)), fact('Mirror correlation', f2(Math.max(0, t.mirror))), fact('Rotational symmetry', t.symmetry === 0 ? 'any angle' : t.symmetry === 1 ? 'none' : t.symmetry + '-fold'), fact('Holes', String(t.vacuoles)), fact('Nuclei', String(t.nuclei))), h('p', h('a', { href: '#methods' }, 'How these are defined')))),
      h('details', { open: !t }, h('summary', 'Rule'), h('div', (el.rule = h('div')))),
      h('details', { open: c.source !== 'chan' }, h('summary', 'Relations'), h('div', c.path && h('p', c.source === 'corpus' ? `Unplaced, nearest to ${ui.family(c)}.` : c.path.filter(Boolean).join(', ')), c.etymology && h('p', c.etymology), kin && [h('p', `Closest known creature, at distance ${c.kin.d} (anything beyond ${data.meta.delta} counts as different):`), h('div.kin', ui.plate(kin, { box: 46 }), h('a.binomial', { href: ui.href(kin) }, kin.name))], parent && [h('p', c.generations > 1 ? `Bred from this ancestor over ${c.generations} generations, the last by ${opName(c.op)}:` : `Bred from this parent by ${opName(c.op)}:`), h('div.kin', ui.plate(parent, { box: 46 }), h('a.binomial', { href: ui.href(parent) }, parent.name))], kids.length > 0 && h('p', 'Offspring in the corpus: ', kids.slice(0, 12).map((k, i) => [i ? ', ' : '', h('a.binomial', { href: ui.href(k) }, k.name)]), kids.length > 12 ? ` and ${kids.length - 12} more.` : '.'), c.source === 'mine' && c.id !== 'opened' && h('button.btn', { type: 'button', onclick: () => { cat.mine = cat.mine.filter((x) => x.id !== c.id); ui.store.set(cat.mine); toast('Specimen removed.'); location.hash = ui.href(kin || byId(DEFAULT)); } }, 'Remove from your specimens'))),
      h('details', h('summary', 'Save and share'), h('div', h('p.quiet', 'Changed the rule or built something new? Measure it, and if it passes the creature test it gets a name and joins your directory.'), (el.save = h('button.btn.primary', { type: 'button', onclick: save }, 'Save as specimen')), h('button.btn', { type: 'button', onclick: () => { const text = JSON.stringify({ name: c.name, code: c.code, params: S.rule, cells: current().map(core.encodeRLE) }); navigator.clipboard.writeText(text).then(() => toast('Pattern and rule copied as text.'), () => { el.paste.value = text; el.paste.select(); toast('Copying was refused, so the text is in the box below, selected.'); }); } }, 'Copy pattern and rule'), h('label', 'Open a pattern', (el.paste = h('textarea.field', { id: 'paste', rows: 3, placeholder: 'Paste copied text, or an entry from Chan\'s animals.json' }))), h('button.btn', { type: 'button', onclick: openPasted }, 'Open'))));
    el.card.scrollTop = 0; showScale(); ruleEditor();
    if (st.tool === 'add') el.adder.value = c.id;
  }
  function openPasted() {
    try { // plain JSON only; nothing in it is run or shown as markup
      const a = JSON.parse(el.paste.value.trim().replace(/,$/, '')), rule = core.normaliseRule(a.params), cells = [].concat(a.cells), ks = rule.kernels;
      if (!(rule.R >= 2 && rule.R <= 100 && rule.T >= 1) || rule.C > 3 || !ks.length || ks.length > 16 || !cells.every((s) => typeof s === 'string') || ks.some((k) => ![k.m, k.s, k.h, k.r].concat(k.b).every(Number.isFinite) || !core.kernelCore[k.kn] || !core.growthFn[k.gn])) throw new Error('range');
      load({ id: 'opened', code: 'Opened from text', name: String(a.name || 'Unnamed pattern').slice(0, 80), source: 'mine', rule, cells, status: '' });
    } catch (e) { toast('That text is not a Lenia pattern. It needs "params" and "cells", with at most 3 channels and 16 kernels.'); }
  }
  const opName = (o) => ({ drift: 'a small change of growth parameters', leap: 'a large change of growth parameters', shell: 'a changed kernel', colony: 'joining two bodies', cut: 'cutting and regrowth', swell: 'resizing the body under the same rule', layer: 'an added kernel', symbiosis: 'a second, coupled channel' }[o] || o);
  function ladder(c) {
    const rows = c.scale.filter((r) => /^x|dt/.test(r.label)).sort((a, b) => a.T - b.T || a.R - b.R), d = data.meta.delta;
    return [h('table.ladder', h('thead', h('tr', h('th', 'Tested at'), h('th', 'Result'))), h('tbody', rows.map((r) => { const same = r.ok && r.d <= d; return h('tr', h('td', r.label === 'dt/2' ? 'Half the time step' : `R = ${r.R}`), h('td', h('span.dot' + (same ? '.same' : r.ok ? '' : '.dead')), r.ok ? (same ? 'Same creature' : 'Lives, but behaves differently') : r.why === 'too large' ? 'Not tested, too large' : 'Does not hold together')); }))), h('p.quiet', { 'scale-free': 'The same creature at every size tested.', 'needs resolution': 'Holds at finer drawings but not at every coarser one.', 'scale-bound': 'Depends on the size of its cells, so it is partly a product of the grid.' }[c.scaleClass] || '')];
  }
  function showScale() { el.R.value = S.rule.R; el.Rout.textContent = S.rule.R + ' cells'; }
  function ruleEditor() {
    const box = el.rule, r = S.rule; let t = 0; const push = () => { clearTimeout(t); t = setTimeout(() => { engine.setRule(S.rule); draw(); }, 30); }, plot = h('canvas', { width: 620, height: 190, style: 'width:100%;height:95px', role: 'img', 'aria-label': 'Kernel profile on the left, growth curve on the right' });
    const slider = (label, k, key, lo, hi) => { const out = h('output', f2(k[key])), i = h('input', { type: 'range', min: lo, max: hi, step: (hi - lo) / 400, oninput: () => { k[key] = +i.value; out.textContent = (+i.value).toPrecision(3); push(); } }); i.value = k[key]; return h('label.param', h('span', label), i, out); };
    let sel = 0; const body = h('div', { style: 'display:grid;gap:6px' });
    const show = () => { const k = r.kernels[sel], b = S.base.kernels[sel]; body.replaceChildren(slider('Centre μ', k, 'm', b.m * 0.6, b.m * 1.4), slider('Width σ', k, 's', b.s * 0.5, b.s * 1.6), ...(r.kernels.length > 1 ? [slider('Weight', k, 'h', 0, 1)] : []), ...k.b.map((_, i) => slider(k.b.length > 1 ? `Ring ${i + 1}` : 'Ring', k.b, i, 0, 1))); draw(); };
    function draw() {
      const k = r.kernels[sel], g = plot.getContext('2d'), W = 290, H = 160; g.clearRect(0, 0, 620, 190); g.lineWidth = 3; g.font = '24px "Alegreya Sans"';
      const line = (x0, fn, col) => { g.strokeStyle = col; g.beginPath(); for (let i = 0; i <= W; i++) { const y = 8 + (1 - fn(i / W)) * (H - 16); i ? g.lineTo(x0 + i, y) : g.moveTo(x0, y); } g.stroke(); };
      g.fillStyle = '#e9eaf4'; g.fillRect(0, H, W, 2); g.fillRect(330, H / 2, W, 2); line(0, (x) => core.kernelShell(k, x), '#5b49b8'); const span = Math.max(k.m * 2, k.m + 4 * k.s); line(330, (x) => (core.growthFn[k.gn](x * span, k.m, k.s) + 1) / 2, '#d9486f'); g.fillStyle = '#5a5378'; g.fillText('Kernel, 0 to 1 R', 0, 186); g.fillText('Growth, by neighbour sum', 330, 186);
    }
    box.style.cssText = 'display:grid;gap:10px'; box.replaceChildren(...[r.kernels.length > 1 && h('label', 'Kernel ', h('select', { onchange: (e) => { sel = +e.target.value; show(); } }, r.kernels.map((k, i) => h('option', { value: String(i) }, `${i + 1} of ${r.kernels.length}` + (r.C > 1 ? `, channel ${k.c[0] + 1} to ${k.c[1] + 1}` : ''))))), plot, body, h('div', h('button.btn', { type: 'button', onclick: () => { const R = S.rule.R; S.rule = clone(S.base); S.rule.R = R; engine.setRule(S.rule); ruleEditor(); restart(); } }, 'Restore the original rule'))].filter(Boolean)); show(); if (document.fonts) document.fonts.ready.then(draw);
  }
  /* Run the full creature test on what is in the dish. */
  function save() {
    const ps = current(), rule = clone(S.rule); if (!ps[0].w) return toast('The dish is empty, so there is nothing to save.');
    el.save.disabled = true; el.save.textContent = 'Measuring…';
    setTimeout(() => {
      let r; try { r = measure.observe(rule, ps, { N: Math.min(512, core.gridFor(ps, rule.R, 1.5)) }); } catch (e) { r = { ok: false, reason: 'error' }; }
      el.save.disabled = false; el.save.textContent = 'Save as specimen';
      if (!r.ok) return toast({ extinct: 'Not saved: it dies out.', unbounded: 'Not saved: it keeps spreading, or fills the dish.', divided: 'Not saved: it is several separate bodies. Erase all but one and try again.', unsettled: 'Not saved: its size is still changing. Let it run longer, then try again.' }[r.reason] || 'Not saved: it could not be measured.');
      const sp = data.meta.spreads, v = measure.embed(r.traits, sp); let near = null, d = Infinity; cat.all.forEach((c) => { if (!c.traits || c.rule.R <= 2) return; const q = measure.distance(v, measure.embed(c.traits, sp)); if (q < d) { d = q; near = c; } });
      const cohort = cat.all.filter((c) => c.source !== 'chan').map((c) => ({ traits: c.traits })), me = { traits: r.traits }; describe.nameAll(cohort.concat(me), new Set(cat.all.map((c) => c.name)), me);
      const isNew = d > data.meta.delta, id = 'mine:' + Date.now().toString(36), c = { id, code: 'Yours', name: isNew ? me.name : near.name + ' (variant)', source: 'mine', path: near.path, rule, cells: r.settled.map(core.encodeRLE), status: 'creature', traits: r.traits, tags: describe.tagsOf(r.traits), etymology: isNew ? me.etymology : undefined, kin: { id: near.id, d: +d.toFixed(3) } };
      cat.mine = [c].concat(cat.mine); if (!ui.store.set(cat.mine)) toast('Saved for this visit only: the browser refused storage.'); else toast(isNew ? `New to the corpus. Saved as ${c.name}.` : `Saved as a variant of ${near.name}: it is within the same-creature distance.`); location.hash = ui.href(c);
    }, 40);
  }

  // ---------------------------------------------------------------- set-up
  function init() {
    ready = true; canvas = h('canvas', { role: 'img', 'aria-label': 'Live view of the creature' });
    el.play = h('button.btn.primary.play', { type: 'button', title: 'Space', onclick: () => setPlaying(!st.playing) }, 'Pause');
    el.noticeText = h('span'); el.notice = h('div.notice', { hidden: true }, el.noticeText, h('button.btn', { type: 'button', onclick: () => load(S.c) }, 'Start again')); el.bar = h('i'); el.barText = h('span'); el.state = h('div.state');
    glass = h('div.glass', canvas, h('div.scalebar', el.bar, el.barText), el.state, el.notice);
    const rates = [0.25, 0.5, 1, 2, 4, 8, 16], rate = h('input', { type: 'range', min: 0, max: 6, step: 1, 'aria-label': 'Speed', oninput: () => { st.rate = rates[+rate.value]; } }); rate.value = 2;
    el.tool = ui.segmented('Pointer', [['pan', 'Move'], ['add', 'Add'], ['erase', 'Erase']], 'pan', setTool);
    el.adder = h('select', { 'aria-label': 'Creature to add' }, cat.all.filter((c) => c.traits).map((c) => h('option', { value: c.id }, c.name))); el.adderWrap = h('label', { hidden: true }, 'Click the dish to add ', el.adder);
    el.follow = h('input', { type: 'checkbox', checked: true, onchange: () => { st.follow = el.follow.checked; } });
    const tools = h('div.tools', el.play, h('button.btn', { type: 'button', title: 'Period key', onclick: stepOnce }, 'Step'), h('button.btn', { type: 'button', title: 'R', onclick: restart }, 'Restart'), h('label', 'Speed', rate), h('span.seg', h('button', { type: 'button', 'aria-label': 'Zoom out', onclick: () => zoom(1.25) }, '−'), h('button', { type: 'button', 'aria-label': 'Zoom in', onclick: () => zoom(0.8) }, '+')), h('label', el.follow, 'Follow'), el.tool, el.adderWrap,
      h('label', 'Show', h('select', { onchange: (e) => { st.mode = +e.target.value; } }, h('option', { value: '0' }, 'The creature'), h('option', { value: '1' }, 'Neighbour sum'), h('option', { value: '2' }, 'Growth'))), h('label', 'Stain', h('select', { onchange: (e) => { st.stain = e.target.value; engine.setColours(STAINS[st.stain].lut); glass.classList.toggle('dark', st.stain === 'dark'); } }, Object.entries(STAINS).map(([k, s]) => h('option', { value: k }, s.label)))));
    el.search = h('input.field', { type: 'search', placeholder: 'Find by name, family or code', 'aria-label': 'Find a creature', oninput: () => { railState.q = el.search.value.trim(); rail(S && S.c); } }); el.list = h('div.rail-list'); el.card = h('aside.card', { 'aria-label': 'Specimen' });
    root.append(h('aside.rail', { 'aria-label': 'Creatures' }, h('div.rail-head', el.search, ui.segmented('Source', [['all', 'All'], ['chan', 'Known'], ['corpus', 'New']], 'all', (v) => { railState.src = v; rail(S && S.c); })), el.list), h('div.stage', glass, tools), el.card);
    engine = LC.createEngine(canvas); if (engine.kind === 'CPU') toast('This browser has no float graphics support, so the simulation runs on the processor and will be slower.'); pointer();
    addEventListener('keydown', (e) => {
      if (root.hidden || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.key !== 'Escape') return; const onBtn = /^(BUTTON|SUMMARY|A)$/.test(e.target.tagName);
      const k = { ' ': !onBtn && (() => setPlaying(!st.playing)), '.': stepOnce, r: restart, f: () => setFollow(!st.follow), '+': () => zoom(0.8), '=': () => zoom(0.8), '-': () => zoom(1.25), '[': () => neighbour(-1), ']': () => neighbour(1), '/': () => el.search.focus() }[e.key]; if (k) { e.preventDefault(); k(); }
    });
    requestAnimationFrame(frame); LC.live = { get engine() { return engine; }, get S() { return S; }, st, redrawAt, restart };
  }
  function stepOnce() { setPlaying(false); engine.step(1); }
  LC.views.observe = { show(arg) { root.hidden = false; if (!ready) init(); const c = (arg && byId(arg)) || (S && S.c) || byId(DEFAULT); if (!S || S.c !== c) load(c); else document.title = c.name + ', Leniacorpus'; }, hide() { root.hidden = true; } };
})();
