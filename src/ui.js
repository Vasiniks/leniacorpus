/* Shared page helpers: catalogue lookup, colours, micrographs, tooltips. */
(function () {
  'use strict';
  const { core, describe, data } = LC;
  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  /* h('div.cls#id', {attrs}, children...) */
  h.n = 0;
  function h(spec, attrs, ...kids) {
    if (attrs instanceof Node || typeof attrs !== 'object' || Array.isArray(attrs)) { kids.unshift(attrs); attrs = null; }
    const [, tag, id, cls] = /^([a-z0-9]+)?(?:#([\w-]+))?((?:\.[\w-]+)*)$/i.exec(spec), el = document.createElement(tag || 'div');
    if (id) el.id = id; if (cls) el.className = cls.slice(1).replace(/\./g, ' ');
    for (const k in attrs || {}) { const v = attrs[k]; if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v; else el.setAttribute(k, v === true ? '' : v); }
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) && !el.id) el.name = 'field-' + ++h.n;
    kids.flat(9).forEach((c) => { if (c !== undefined && c !== null && c !== false) el.append(c); });
    return el;
  }

  // ---------------------------------------------------------------- catalogue
  const store = { get() { try { return JSON.parse(localStorage.getItem('leniacorpus.specimens') || '[]'); } catch (e) { return []; } }, set(v) { try { localStorage.setItem('leniacorpus.specimens', JSON.stringify(v)); return true; } catch (e) { return false; } } };
  /* Mechanisms: new ones join the list, known ones are marked on Chan's own entries. */
  const MX = LC.mechanisms || { items: [], known: {} }; data.creatures.forEach((c) => { if (MX.known[c.id]) c.mech = MX.known[c.id]; });
  const KINDS = {
    gun: { one: 'gun', many: 'Guns', rule: 'Stays put and fires separate bodies at a regular beat, for as long as it was watched.' },
    emitter: { one: 'emitter', many: 'Emitters', rule: 'Keeps firing separate bodies while staying itself, but at uneven intervals.' },
    expander: { one: 'expanding emitter', many: 'Expanding emitters', rule: 'Keeps firing separate bodies that live on, while its own body keeps growing. A gun has to keep its size, so this is not one.' },
    puffer: { one: 'puffer', many: 'Puffers', rule: 'Travels, and keeps leaving or throwing off bodies as it goes.' },
    replicator: { one: 'replicator', many: 'Replicators', rule: 'Divides or buds, and its offspring do the same in their turn.' },
    stretcher: { one: 'stretcher', many: 'Stretchers', rule: 'One body that lengthens without limit. Its mass grows roughly in proportion to its length.' },
    spreader: { one: 'spreader', many: 'Spreaders', rule: 'One body that expands in every direction and fills the plane.' },
  };
  function mechSentence(c) {
    const m = c.mech, f = describe.f2; if (m.kind === 'expander') return `Fired ${m.shots} bodies in ${m.time.toLocaleString('en')} time units, at uneven intervals, while its mass grew ${f(m.growth)}-fold. Most of the shots tested live on.`; if (m.kind === 'puffer') return `Travels at ${f(m.speed)} R per time unit and left ${m.shots} bodies behind in ${m.time} time units.`; if (m.interval) return `Fires every ${f(m.interval)} time units${m.jitter > 0.15 ? ' on average, unevenly' : ''}${m.streams ? `, ${['', '', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'][m.streams.length] || m.streams.length} gliders at a time` : ''}. What it fires ${m.shotsLive ? 'lives on' : 'soon dies'}. Seen ${m.streams ? Math.min(...m.streams.map((s) => s.shots)) : m.volleys} times in ${m.time.toLocaleString('en')} time units.`;
    return m.kind === 'replicator' ? m.budding ? `Threw off ${m.shots} bodies in ${m.time} time units, and most of those tested multiplied in turn.` : `Reached ${m.bodies} separate bodies in ${m.time} time units.` : `Mass grew ${f(m.growth)}-fold in ${m.time} time units, as size to the power ${f(m.dimension)}.`;
  }
  const cat = { base: data.creatures.concat(MX.items), mine: store.get(), get all() { return cat.mine.concat(cat.base); } };
  const byId = (id) => cat.all.find((c) => c.id === id || c.code === id);
  const linkId = (c) => (c.source === 'corpus' ? c.code : c.id.replace(':', '-'));
  const href = (c) => '#c-' + linkId(c);
  const tagInfo = new Map(describe.TAGS.map((t) => [t.key, t]));
  tagInfo.set('scalefree', { key: 'scalefree', label: 'Same at every size', rule: 'lives and keeps its measurements at every size tested', group: 'Rule and scale' });
  tagInfo.set('fleeting', { key: 'fleeting', label: 'Does not last', rule: 'dies, spreads, divides or changes size within 1,000 time units', group: 'Rhythm' });
  const fadeSentence = (c) => { const f = c.fades, n = f.at; return `It does not last: ${{ dies: `it dies after about ${n} time units`, spreads: `it spreads without limit after about ${n} time units`, divides: 'it comes apart within 1,000 time units', changes: `it changes into something else after about ${n} time units` }[f.why]}.`; };
  const SOURCES = { chan: 'Chan\'s directory', found: 'Found by Chan, named here', corpus: 'New in Leniacorpus', mine: 'Your specimens' };
  const family = (c) => (c.path && c.path[2] ? c.path[2].replace(/^[A-Z][a-z]? (?=[A-Z])/, '') : 'Unplaced');

  // ---------------------------------------------------------------- colours
  /* The first three are the palettes of Chan's viewer, digit for digit (0 to 15 per channel): ten flat steps for values
     from 0 to 1, one colour for exactly 1, then three marks: growth at its peak, near zero, and at its floor. */
  const CHAN = {
    blue: ['Blue', '9ff 6df 3bf 09f 38f 67f 96f b4f d2f f0f b05', 'ff0 f70 fb7', [[0, 0.6, 1], [1, 0.05, 0.8], [1, 0.85, 0.1]]],
    green: ['Green', '9f9 7d7 5b5 3a3 5a3 8a1 b80 d63 f46 f29 907', '0ff 09f 7bf', [[0.2, 0.65, 0.2], [1, 0.15, 0.6], [0.1, 0.6, 1]]],
    grey: ['Grey', 'ddd ccc bbb aaa 999 888 777 666 555 444 111', '0ff 09f 7bf', [[0.15, 0.45, 0.85], [0.9, 0.35, 0.1], [0.3, 0.65, 0.3]]],
  };
  const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)), short = (s) => s.split(' ').map((c) => [...c].map((d) => parseInt(d, 16) * 17));
  const MORE = [[0.35, 0.72, 0.25], [0.95, 0.5, 0.15], [0.5, 0.42, 0.42]], PALETTES = {}; // channels 4 to 6
  for (const k in CHAN) { const [label, ramp, marks, chan] = CHAN[k], col = short(ramp), lut = new Uint8Array(1024); for (let i = 0; i < 256; i++) lut.set([...col[i === 255 ? 10 : Math.min(9, Math.floor(i / 25.5))], 255], i * 4); PALETTES[k] = { label, steps: 10, lut, zero: [1, 1, 1], marks: short(marks).map((c) => c.map((v) => v / 255)), chan: chan.concat(MORE) }; }
  for (const [k, label, stops, chan] of [
    ['slide', 'Stained slide, smooth ramp', [[0, '#f6f7fb'], [0.1, '#f9e3ea'], [0.32, '#ee9db6'], [0.55, '#d4476f'], [0.76, '#74328c'], [1, '#231b45']], [[0.29, 0.23, 0.62], [0.88, 0.33, 0.5], [0.1, 0.6, 0.62]]],
    ['dark', 'Dark field, smooth ramp', [[0, '#0c0a1e'], [0.2, '#2c2168'], [0.45, '#8a3c97'], [0.7, '#ea7288'], [0.88, '#ffd0a6'], [1, '#fffaf0']], [[0.4, 0.35, 0.95], [0.95, 0.4, 0.55], [0.15, 0.75, 0.75]]]]) {
    const lut = new Uint8Array(1024); for (let i = 0; i < 256; i++) { const v = i / 255; let j = 1; while (j < stops.length - 1 && v > stops[j][0]) j++; const [p, P] = stops[j - 1], [q, Q] = stops[j], f = (v - p) / (q - p), A = hex(P), B = hex(Q); for (let c = 0; c < 3; c++) lut[i * 4 + c] = Math.round(A[c] + (B[c] - A[c]) * f); lut[i * 4 + 3] = 255; }
    PALETTES[k] = { label, steps: 0, lut, zero: [0, 1, 2].map((c) => lut[c] / 255), marks: short(CHAN.blue[2]).map((c) => c.map((v) => v / 255)), chan: chan.concat(MORE) };
  }
  /* Pattern -> small canvas, one pixel per cell; the empty background is transparent. */
  function raster(cells, only) { // `only`: show one channel, in its own colour and in its true place
    const ps = core.decodeCells(cells).map((p, i) => (only === undefined || only === i ? p : { w: p.w, h: p.h, data: new Float64Array(p.data.length) })), w = Math.max(...ps.map((p) => p.w)), ht = Math.max(...ps.map((p) => p.h)), cv = document.createElement('canvas'); cv.width = w + 2; cv.height = ht + 2;
    const peak = ps.reduce((a, p) => p.data.reduce((b, v) => (v > b ? v : b), a), 0), boost = peak > 0 && peak < 0.3 ? 0.3 / peak : 1, cx = cv.getContext('2d'), img = cx.createImageData(w + 2, ht + 2), P = PALETTES.blue, lut = P.lut, level = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : (Math.floor(v * 10) + 1) / 11);
    for (let y = 0; y < ht; y++) for (let x = 0; x < w; x++) {
      const v = ps.map((p) => (x < p.w && y < p.h ? Math.min(1, p.data[y * p.w + x] * boost) : 0)), top = Math.max(...v), o = ((y + 1) * (w + 2) + x + 1) * 4; if (top <= 0) continue;
      if (ps.length === 1) { const i = (v[0] >= 1 ? 255 : Math.floor(Math.floor(v[0] * 10) * 25.5 + 12)) * 4; img.data[o] = lut[i]; img.data[o + 1] = lut[i + 1]; img.data[o + 2] = lut[i + 2]; }
      else for (let c = 0; c < 3; c++) img.data[o + c] = 255 * v.reduce((a, q, k) => a * (1 + (P.chan[k][c] - 1) * level(q)), 1);
      img.data[o + 3] = 255;
    }
    cx.putImageData(img, 0, 0); return { cv, w, h: ht };
  }
  const extents = new Map();
  function extentR(c) { // width and height in kernel radii, without decoding twice
    if (!extents.has(c.id)) { const ps = core.decodeCells(c.cells); extents.set(c.id, [Math.max(...ps.map((p) => p.w)) / c.rule.R, Math.max(...ps.map((p) => p.h)) / c.rule.R]); }
    return extents.get(c.id);
  }
  const drawQueue = new Map();
  const seen = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { seen.unobserve(e.target); const f = drawQueue.get(e.target); drawQueue.delete(e.target); if (f) f(); } }), { rootMargin: '300px' });
  /* A micrograph. Either a fixed box, or `perR` pixels per kernel radius (true relative size). */
  function plate(c, { box, perR, only } = {}) {
    const [ew, eh] = extentR(c), k = perR || (box * 0.92) / Math.max(ew, eh, box > 60 ? 1.6 : 0.1), w = box || Math.max(8, Math.ceil(ew * k)), ht = box || Math.max(8, Math.ceil(eh * k)), el = h('canvas.plate', { 'aria-hidden': 'true' }), dpr = Math.min(2, devicePixelRatio || 1);
    el.style.width = w + 'px'; el.style.height = ht + 'px';
    drawQueue.set(el, () => { const r = raster(c.cells, only), x = el.getContext('2d'); el.width = w * dpr; el.height = ht * dpr; const s = (k / c.rule.R) * dpr; x.imageSmoothingEnabled = s < 1; x.imageSmoothingQuality = 'high'; x.drawImage(r.cv, (el.width - r.cv.width * s) / 2, (el.height - r.cv.height * s) / 2, r.cv.width * s, r.cv.height * s); });
    seen.observe(el); return el;
  }

  // ---------------------------------------------------------------- small parts
  const tip = $('#tip');
  function showTip(e, ...content) {
    tip.replaceChildren(...content.flat().filter(Boolean)); tip.hidden = false;
    const r = e.currentTarget && e.type === 'focus' ? e.currentTarget.getBoundingClientRect() : null, x = r ? r.right : e.clientX, y = r ? r.top : e.clientY, b = tip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(innerWidth - b.width - 8, x + 14)) + 'px'; tip.style.top = Math.max(8, y + 16 + b.height > innerHeight ? y - b.height - 10 : y + 16) + 'px';
  }
  const hideTip = () => { tip.hidden = true; };
  let toastT; function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 4200); }
  /* Clades: groups made by a key, so anything measured can be placed, a visitor's own specimens too. */
  const KEY = LC.cladeData.nodes, placed = new WeakMap(), named = new Map(KEY.map((q, i) => [q.name.toLowerCase(), i]));
  const clade = {
    nodes: KEY, meta: LC.cladeData.meta, named, way: (c) => { if (!c.traits) return []; if (!placed.has(c.traits)) placed.set(c.traits, LC.clades.place(KEY, c.traits)); return placed.get(c.traits); }, tip: (c) => clade.way(c).slice(-1)[0],
    says: (i) => LC.clades.CH[KEY[KEY[i].up].ch][KEY[i].is], short: (i) => LC.clades.CH[KEY[KEY[i].up].ch].short[KEY[i].is === 'yes' ? 0 : 1], brief: (i) => clade.up(i).slice(1).map((k) => clade.short(k).replace(/^under \d+$/, (m) => m + (/^nuclei/.test(KEY[KEY[k].up].ch) ? ' nuclei' : ' holes'))).join(', '), up: (i) => { const w = []; for (let k = i; k !== undefined; k = KEY[k].up) w.unshift(k); return w; }, members: (i) => cat.all.filter((c) => c.traits && clade.way(c).includes(i)),
  };
  const hoverCard = (c) => [plate(c, { box: 96 }), h('b.binomial', c.name), h('span', c.traits ? KEY[clade.tip(c)].name + '. ' : '', SOURCES[c.source]), c.traits && h('span', describe.sentence(c.traits) + ' ' + describe.channelSentence(c.traits))];
  function segmented(label, opts, value, on) {
    const el = h('div.seg', { role: 'group', 'aria-label': label });
    const set = (v) => $$('button', el).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === String(v))));
    opts.forEach(([v, text]) => el.append(h('button', { type: 'button', 'data-v': String(v), onclick: () => { set(v); on(v); } }, text))); set(value); el.set = set; return el;
  }
  const tagChip = (key, extra) => { const t = tagInfo.get(key); return h('a.chip', Object.assign({ href: '#directory-' + key, title: t.rule }, extra), t.label); };
  const pct = (v) => Math.round(v * 100) + '%';

  LC.ui = { fadeSentence, clade, KINDS, mechSentence, $, $$, h, cat, store, byId, linkId, href, tagInfo, SOURCES, family, PALETTES, plate, extentR, showTip, hideTip, toast, hoverCard, segmented, tagChip, pct };
  LC.views = {};
})();
