/* Shared page helpers: catalogue lookup, stains, micrographs, tooltips. */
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
  const cat = { base: data.creatures, mine: store.get(), get all() { return cat.mine.concat(cat.base); } };
  const byId = (id) => cat.all.find((c) => c.id === id || c.code === id);
  const linkId = (c) => (c.source === 'corpus' ? c.code : c.id.replace(':', '-'));
  const href = (c) => '#c-' + linkId(c);
  const tagInfo = new Map(describe.TAGS.map((t) => [t.key, t]));
  tagInfo.set('scalefree', { key: 'scalefree', label: 'Same at every size', rule: 'lives and keeps its measurements at every size tested', group: 'Rule and scale' });
  const SOURCES = { chan: 'Chan\'s directory', corpus: 'New in Leniacorpus', mine: 'Your specimens' };
  const family = (c) => (c.path && c.path[2] ? c.path[2].replace(/^[A-Z][a-z]? (?=[A-Z])/, '') : 'Unplaced');

  // ---------------------------------------------------------------- stains
  const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  const STAINS = {
    slide: { label: 'Stained slide', stops: [[0, '#f6f7fb'], [0.1, '#f9e3ea'], [0.32, '#ee9db6'], [0.55, '#d4476f'], [0.76, '#74328c'], [1, '#231b45']] },
    dark: { label: 'Dark field', stops: [[0, '#0c0a1e'], [0.2, '#2c2168'], [0.45, '#8a3c97'], [0.7, '#ea7288'], [0.88, '#ffd0a6'], [1, '#fffaf0']] },
    classic: { label: 'Classic Lenia', stops: [[0, '#ffffff'], [0.12, '#c9defa'], [0.3, '#3d7be0'], [0.5, '#2fc08a'], [0.68, '#f2dc3d'], [0.85, '#e8632c'], [1, '#8c1222']] },
    ink: { label: 'Grey', stops: [[0, '#f8f8f9'], [1, '#101014']] },
  };
  for (const k in STAINS) {
    const st = STAINS[k].stops, lut = (STAINS[k].lut = new Uint8Array(1024));
    for (let i = 0; i < 256; i++) { const v = i / 255; let j = 1; while (j < st.length - 1 && v > st[j][0]) j++; const [a, A] = st[j - 1], [b, B] = st[j], f = (v - a) / (b - a), p = hex(A), q = hex(B); for (let c = 0; c < 3; c++) lut[i * 4 + c] = Math.round(p[c] + (q[c] - p[c]) * f); lut[i * 4 + 3] = 255; }
  }
  const CH = [[0.29, 0.23, 0.62], [0.88, 0.33, 0.5], [0.1, 0.6, 0.62]];
  /* Pattern -> small canvas, one pixel per cell; the empty background is transparent. */
  function raster(cells) {
    const ps = core.decodeCells(cells), w = Math.max(...ps.map((p) => p.w)), ht = Math.max(...ps.map((p) => p.h)), cv = document.createElement('canvas'); cv.width = w + 2; cv.height = ht + 2;
    const peak = ps.reduce((a, p) => p.data.reduce((b, v) => (v > b ? v : b), a), 0), boost = peak > 0 && peak < 0.3 ? 0.3 / peak : 1, cx = cv.getContext('2d'), img = cx.createImageData(w + 2, ht + 2), lut = STAINS.slide.lut;
    for (let y = 0; y < ht; y++) for (let x = 0; x < w; x++) {
      const v = ps.map((p) => (x < p.w && y < p.h ? Math.min(1, p.data[y * p.w + x] * boost) : 0)), top = Math.max(...v), o = ((y + 1) * (w + 2) + x + 1) * 4; if (top <= 0) continue;
      if (ps.length === 1) { const i = Math.round(v[0] * 255) * 4; img.data[o] = lut[i]; img.data[o + 1] = lut[i + 1]; img.data[o + 2] = lut[i + 2]; }
      else for (let c = 0; c < 3; c++) img.data[o + c] = 247 * v.reduce((a, q, k) => a * (1 - q + q * CH[k][c]), 1);
      img.data[o + 3] = Math.min(255, top * 1400);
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
  function plate(c, { box, perR } = {}) {
    const [ew, eh] = extentR(c), k = perR || (box * 0.92) / Math.max(ew, eh, box > 60 ? 1.6 : 0.1), w = box || Math.max(8, Math.ceil(ew * k)), ht = box || Math.max(8, Math.ceil(eh * k)), el = h('canvas.plate', { 'aria-hidden': 'true' }), dpr = Math.min(2, devicePixelRatio || 1);
    el.style.width = w + 'px'; el.style.height = ht + 'px';
    drawQueue.set(el, () => { const r = raster(c.cells), x = el.getContext('2d'); el.width = w * dpr; el.height = ht * dpr; const s = (k / c.rule.R) * dpr; x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; const gx = el.getContext('2d'); gx.drawImage(r.cv, (el.width - r.cv.width * s) / 2, (el.height - r.cv.height * s) / 2, r.cv.width * s, r.cv.height * s); });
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
  const hoverCard = (c) => [plate(c, { box: 96 }), h('b.binomial', c.name), h('span', SOURCES[c.source]), c.traits && h('span', describe.sentence(c.traits))];
  function segmented(label, opts, value, on) {
    const el = h('div.seg', { role: 'group', 'aria-label': label });
    const set = (v) => $$('button', el).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === String(v))));
    opts.forEach(([v, text]) => el.append(h('button', { type: 'button', 'data-v': String(v), onclick: () => { set(v); on(v); } }, text))); set(value); el.set = set; return el;
  }
  const tagChip = (key, extra) => { const t = tagInfo.get(key); return h('a.chip', Object.assign({ href: '#directory-' + key, title: t.rule }, extra), t.label); };
  const pct = (v) => Math.round(v * 100) + '%';

  LC.ui = { $, $$, h, cat, store, byId, linkId, href, tagInfo, SOURCES, family, STAINS, plate, extentR, showTip, hideTip, toast, hoverCard, segmented, tagChip, pct };
  LC.views = {};
})();
