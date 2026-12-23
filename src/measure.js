/* Leniacorpus measurement: decides whether something is a creature and measures
   its traits. Lengths are in kernel radii (R), times in time units (T steps),
   so every number is comparable between creatures drawn at different scales.
   docs/METHODS.md states each definition; this file is what is actually run. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core.js'));
  else (root.LC = root.LC || {}).measure = factory(root.LC.core);
})(typeof self !== 'undefined' ? self : this, function (core) {
  'use strict';

  // Every threshold used by a definition lives here.
  const K = {
    BODY: 0.1,            // a cell is part of the body above this value
    CORE: 0.5,            // a cell is part of a nucleus above this fraction of the peak
    GAP: 2,               // empty margin (in R) needed for the torus not to matter
    REACH: 1,             // parts closer than this (in R) can influence each other
    SETTLE: 20, WINDOW: 60, // time units
    MIN_MASS: 0.01,       // R^2
    DRIFT: 0.15,          // allowed relative change of mean mass and size between window halves
    ROAM: 0.15,           // R; a centroid that stays this close to its mean position is staying in place
    STRAIGHT: 0.9,        // net / path speed of a straight mover
    FIT: 0.95,            // R^2 of the linear phase fit of a steady turn
    SPIN: 0.01,           // rad per time unit
    RADIAL: 0.01,         // below this share of angular energy a body is a disc or ring
    SYMMETRY: 0.9,        // share of angular energy in multiples of n
    MIRROR: 0.9,          // best mirror correlation of a bilateral body
    STEADY: 0.02,         // coefficient of variation below which a signal is constant
    PERIOD: 0.9,          // autocorrelation peak of a periodic signal
    VACUOLE: 0.02,        // R^2, smallest hole that counts
  };
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const cv = (a) => { const m = mean(a); return m ? Math.sqrt(mean(a.map((v) => (v - m) * (v - m)))) / Math.abs(m) : 0; };
  function linfit(ys, dx) {
    const n = ys.length, mx = (n - 1) / 2, my = mean(ys); let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { sxy += (i - mx) * (ys[i] - my); sxx += (i - mx) * (i - mx); syy += (ys[i] - my) * (ys[i] - my); }
    return { slope: sxy / sxx / dx, r2: syy > 0 ? (sxy * sxy) / (sxx * syy) : 0 };
  }
  function unwrap(a, period) {
    const out = [a[0]];
    for (let i = 1; i < a.length; i++) { let d = a[i] - a[i - 1]; d -= period * Math.round(d / period); out.push(out[i - 1] + d); }
    return out;
  }

  // ------------------------------------------------------------ one frame
  /* Mass, centroid, gyradius and the angular harmonics about the centroid. */
  function frame(sim) {
    const N = sim.N, T = sim.total(), R = sim.rule.R;
    const col = new Float64Array(N), row = new Float64Array(N);
    const occX = new Uint8Array(N), occY = new Uint8Array(N);
    for (let y = 0; y < N; y++) { let s = 0; for (let x = 0, i = y * N; x < N; x++, i++) { const v = T[i]; if (v > 0) { s += v; col[x] += v; if (v > 0.002) { occX[x] = 1; occY[y] = 1; } } } row[y] = s; }
    const mass = row.reduce((a, b) => a + b, 0);
    if (!(mass > 0)) return { mass: 0 };
    const centre = (p) => {
      let c = 0, s = 0; for (let i = 0; i < N; i++) { c += p[i] * Math.cos((2 * Math.PI * i) / N); s += p[i] * Math.sin((2 * Math.PI * i) / N); }
      const c0 = (Math.atan2(s, c) * N) / (2 * Math.PI); let m1 = 0, m2 = 0;
      for (let i = 0; i < N; i++) { let d = i - c0; d -= N * Math.round(d / N); m1 += p[i] * d; m2 += p[i] * d * d; }
      m1 /= mass; return { c: c0 + m1, v: m2 / mass - m1 * m1 };
    };
    const X = centre(col), Y = centre(row);
    return {
      mass: mass / (R * R), x: X.c / R, y: Y.c / R, rg: Math.sqrt(Math.max(0, X.v + Y.v)) / R,
      gap: Math.min(core.circularExtent(occX).gap, core.circularExtent(occY).gap) / R,
      turnover: (sim.delta * sim.rule.T) / mass,
    };
  }
  function harmonics(sim, f, M = 8) {
    const N = sim.N, T = sim.total(), R = sim.rule.R, re = new Float64Array(M + 1), im = new Float64Array(M + 1);
    const cx = f.x * R, cy = f.y * R; let tot = 0;
    for (let y = 0; y < N; y++) {
      let dy = y - cy; dy -= N * Math.round(dy / N);
      for (let x = 0, i = y * N; x < N; x++, i++) {
        const v = T[i]; if (v < 0.004) continue;
        let dx = x - cx; dx -= N * Math.round(dx / N);
        const r = Math.sqrt(dx * dx + dy * dy) + 1e-9, c = dx / r, s = -dy / r, w = v * r; tot += w;
        let a = c, b = s; for (let m = 1; m <= M; m++) { re[m] += w * a; im[m] += w * b; const t = a * c - b * s; b = a * s + b * c; a = t; }
      }
    }
    return { amp: Array.from(re, (r, m) => (m ? Math.hypot(r, im[m]) / tot : 0)), phase: Array.from(re, (r, m) => Math.atan2(im[m], r)) };
  }

  // ------------------------------------------------------------ shape
  function sumPatterns(ps) {
    if (ps.length === 1) return ps[0];
    const o = { w: ps[0].w, h: ps[0].h, data: new Float64Array(ps[0].data.length) };
    ps.forEach((p) => p.data.forEach((v, i) => { o.data[i] += v; })); return o;
  }
  /* Label 4-connected (or 8-connected) regions of a mask; returns sizes and whether each touches the border. */
  function regions(mask, w, h, eight) {
    const lab = new Int32Array(w * h), out = [], st = [];
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i] || lab[i]) continue;
      const id = out.length + 1; let size = 0, border = false; st.push(i); lab[i] = id;
      while (st.length) {
        const j = st.pop(), x = j % w, y = (j / w) | 0; size++;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border = true;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if ((!dx && !dy) || (!eight && dx && dy)) continue;
          const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
          const n = Y * w + X; if (mask[n] && !lab[n]) { lab[n] = id; st.push(n); }
        }
      }
      out.push({ size, border });
    }
    return out;
  }
  /* Number of parts that are too far apart to influence each other. */
  function separateParts(p, R) {
    const rad = (K.REACH * R) / 2, pad = Math.ceil(rad) + 1, w = p.w + 2 * pad, h = p.h + 2 * pad, INF = 1e9;
    // Exact squared distance to the body: columns first, then lower envelope along rows by direct search.
    const g = new Float64Array(w * h).fill(INF);
    for (let x = 0; x < p.w; x++) {
      const X = x + pad; let d = INF;
      for (let y = 0; y < h; y++) { const v = y >= pad && y < pad + p.h && p.data[(y - pad) * p.w + x] > K.BODY; d = v ? 0 : d + 1; g[y * w + X] = d; }
      d = INF;
      for (let y = h - 1; y >= 0; y--) { d = g[y * w + X] === 0 ? 0 : d + 1; if (d < g[y * w + X]) g[y * w + X] = d; }
    }
    const mask = new Uint8Array(w * h), lim = Math.floor(rad), r2 = rad * rad;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = -lim; k <= lim; k++) {
      const X = x + k; if (X < 0 || X >= w) continue; const v = g[y * w + X]; if (v * v + k * k <= r2) { mask[y * w + x] = 1; break; }
    }
    return regions(mask, w, h, true).length;
  }
  const TH = 128, MM = 24, cosT = [], sinT = [];
  for (let i = 0; i < TH; i++) { cosT.push(Math.cos((2 * Math.PI * i) / TH)); sinT.push(Math.sin((2 * Math.PI * i) / TH)); }
  /* Angular energy spectrum about the centroid, plus the mirror score. */
  function polar(p, R) {
    let m = 0, cx = 0, cy = 0;
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const v = p.data[y * p.w + x]; m += v; cx += v * x; cy += v * y; }
    cx /= m; cy /= m;
    const at = (x, y) => (x < 0 || y < 0 || x >= p.w || y >= p.h ? 0 : p.data[y * p.w + x]);
    const dr = R / 13, rings = Math.ceil(Math.hypot(Math.max(cx, p.w - cx), Math.max(cy, p.h - cy)) / dr);
    const E = new Float64Array(MM + 1), qr = new Float64Array(MM + 1), qi = new Float64Array(MM + 1), P = new Float64Array(TH); let e0 = 0, ea = 0;
    for (let k = 0; k < rings; k++) {
      const r = (k + 0.5) * dr; let s = 0, s2 = 0;
      for (let t = 0; t < TH; t++) {
        const X = cx + r * cosT[t], Y = cy - r * sinT[t], x0 = Math.floor(X), y0 = Math.floor(Y), a = X - x0, b = Y - y0;
        const v = (at(x0, y0) * (1 - a) + at(x0 + 1, y0) * a) * (1 - b) + (at(x0, y0 + 1) * (1 - a) + at(x0 + 1, y0 + 1) * a) * b;
        P[t] = v; s += v; s2 += v * v;
      }
      s /= TH; s2 /= TH; e0 += r * s * s; ea += r * (s2 - s * s);
      if (s2 - s * s < 1e-9) continue;
      for (let n = 1; n <= MM; n++) {
        let c = 0, d = 0; for (let t = 0; t < TH; t++) { const j = (n * t) % TH; c += P[t] * cosT[j]; d -= P[t] * sinT[j]; }
        c /= TH; d /= TH; E[n] += 2 * r * (c * c + d * d); qr[n] += 2 * r * (c * c - d * d); qi[n] += 4 * r * c * d;
      }
    }
    const tot = E.reduce((a, b) => a + b, 0) || 1; let mirror = -1;
    // Best correlation between the body and its reflection, over all mirror axes.
    for (let i = 0; i < 360; i++) { const al = (Math.PI * i) / 360; let s = 0; for (let n = 1; n <= MM; n++) s += qr[n] * Math.cos(2 * n * al) - qi[n] * Math.sin(2 * n * al); mirror = Math.max(mirror, s / tot); }
    return { anis: ea / (e0 + ea), E: Array.from(E, (v) => v / tot), mirror };
  }
  function symmetryOf(E, anis) {
    if (anis < K.RADIAL) return { order: 0, strength: 1 }; // 0 stands for infinity: a disc or ring
    for (let n = 12; n >= 2; n--) { let s = 0; for (let m = n; m <= MM; m += n) s += E[m]; if (s >= K.SYMMETRY) return { order: n, strength: s }; }
    return { order: 1, strength: 1 };
  }
  /* Structural complexity: area occupied x bandwidth occupied, relative to the
     least possible (a Gaussian blob = 1, by the entropic uncertainty principle). */
  function complexity(sim) {
    const N = sim.N, M = N / 2 + 1; let hx = 0, sx = 0, hk = 0, sk = 0;
    const re = new Float64Array(N * M), im = new Float64Array(N * M);
    for (const A of sim.A) {
      for (let i = 0; i < A.length; i++) if (A[i] > 0) { const q = A[i] * A[i]; sx += q; hx -= q * Math.log(q); }
      sim.fft.forward(A, re, im);
      for (let x = 0; x < N; x++) for (let k = 0; k < M; k++) { const i = x * M + k, q = re[i] * re[i] + im[i] * im[i]; if (q > 0) { const w = k === 0 || k === N / 2 ? 1 : 2; sk += w * q; hk -= w * q * Math.log(q); } }
    }
    const H = hx / sx + Math.log(sx) + hk / sk + Math.log(sk);
    return Math.exp(H) / (N * N) / ((Math.E / 2) * (Math.E / 2));
  }
  function shape(sim) {
    const parts = sim.extract(), p = sumPatterns(parts), R = sim.rule.R, R2 = R * R;
    let peak = 0, vol = 0, mass = 0; for (const v of p.data) { if (v > peak) peak = v; if (v > K.BODY) vol++; mass += v; }
    const w = p.w + 2, h = p.h + 2, body = new Uint8Array(w * h), bg = new Uint8Array(w * h).fill(1), nuc = new Uint8Array(w * h);
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const v = p.data[y * p.w + x], j = (y + 1) * w + x + 1; if (v > K.BODY) { body[j] = 1; bg[j] = 0; } if (v > K.CORE * peak) nuc[j] = 1; }
    const minA = K.VACUOLE * R2, P = polar(p, R);
    return {
      volume: vol / R2, density: mass / Math.max(1, vol), vacuoles: regions(bg, w, h, false).filter((r) => !r.border && r.size >= minA).length,
      nuclei: regions(nuc, w, h, true).filter((r) => r.size >= minA).length, anis: P.anis, E: P.E, mirror: P.mirror, complexity: complexity(sim), parts: separateParts(p, R),
    };
  }

  // ------------------------------------------------------------ time
  function periodOf(sig, dt) {
    if (cv(sig) < K.STEADY) return { kind: 'steady', period: 0, r: 1 };
    const n = sig.length, m = mean(sig), a = sig.map((v) => v - m), maxLag = Math.floor(n / 2.5), ac = [];
    for (let l = 0; l <= maxLag; l++) { let s = 0, p = 0, q = 0; for (let i = 0; i + l < n; i++) { s += a[i] * a[i + l]; p += a[i] * a[i]; q += a[i + l] * a[i + l]; } ac.push(s / (Math.sqrt(p * q) || 1)); }
    let l = 1; while (l < maxLag && ac[l] > 0.5) l++; // leave the central peak first
    for (; l < maxLag; l++) if (ac[l] >= K.PERIOD && ac[l] >= ac[l - 1] && ac[l] >= ac[l + 1]) return { kind: 'periodic', period: l * dt, r: ac[l] };
    return { kind: 'irregular', period: 0, r: Math.max(...ac.slice(1)) };
  }

  /* Run a candidate. Result: { ok, reason, traits, settled } where reason is one of
     extinct | unbounded | divided | unsettled when it is not a creature. */
  function observe(rule, patterns, opt = {}) {
    rule = rule.kernels && rule.C ? rule : core.normaliseRule(rule);
    const T = rule.T, settle = Math.round((opt.settle === undefined ? K.SETTLE : opt.settle) * T), win = Math.round((opt.window || K.WINDOW) * T);
    const N = opt.N || core.gridFor(patterns, rule.R, 1.5), sim = new core.Sim(N, rule); sim.place(patterns);
    const check = (f) => (!(f.mass > K.MIN_MASS) ? 'extinct' : f.gap < K.GAP ? 'unbounded' : null);
    const every = Math.max(1, Math.round(T / 2));
    for (let i = 1; i <= settle; i++) { sim.step(); if (i % every === 0) { const f = frame(sim), bad = f.mass > K.MIN_MASS ? (i > settle / 2 ? check(f) : f.gap <= 0 ? 'unbounded' : null) : 'extinct'; if (bad) return { ok: false, reason: bad, at: i / T, N }; } }
    if (opt.quick) { const f = frame(sim), bad = check(f); return bad ? { ok: false, reason: bad, N } : { ok: true, sim, N }; }
    const settled = sim.extract(), stride = Math.max(1, Math.round(T / 5)), dt = stride / T, fr = [], hs = [], sh = [];
    const shapeEvery = Math.max(1, Math.floor(win / 10));
    for (let i = 0; i < win; i++) {
      if (i % stride === 0) { const f = frame(sim), bad = check(f); if (bad) return { ok: false, reason: bad, at: (settle + i) / T, N }; fr.push(f); hs.push(harmonics(sim, f)); }
      if (i % shapeEvery === 0) { const s = shape(sim); if (s.parts > 1) return { ok: false, reason: 'divided', at: (settle + i) / T, N }; sh.push(s); }
      sim.step();
    }
    const half = fr.length >> 1, a = fr.slice(0, half), b = fr.slice(half), rel = (k) => Math.abs(mean(b.map((f) => f[k])) / mean(a.map((f) => f[k])) - 1);
    if (rel('mass') > K.DRIFT || rel('rg') > K.DRIFT) return { ok: false, reason: 'unsettled', N };

    // Movement of the centroid.
    const L = N / rule.R, xs = unwrap(fr.map((f) => f.x), L), ys = unwrap(fr.map((f) => f.y), L), n = xs.length;
    const lag = Math.max(1, Math.round(1 / dt)), seg = []; for (let i = 0; i + lag < n; i += lag) seg.push([xs[i + lag] - xs[i], ys[i + lag] - ys[i]]);
    const path = mean(seg.map((s) => Math.hypot(s[0], s[1]))) / (lag * dt), net = Math.hypot(xs[n - 1] - xs[0], ys[n - 1] - ys[0]) / ((n - 1) * dt);
    const turn = linfit(unwrap(seg.map((s) => Math.atan2(-s[1], s[0])), 2 * Math.PI), lag * dt);
    // Rotation of the body: phase of its strongest angular harmonic.
    let dom = 1; const amp = hs[0].amp.map((_, m) => mean(hs.map((h) => h.amp[m]))); for (let m = 2; m <= 8; m++) if (amp[m] > amp[dom]) dom = m;
    const rot = linfit(unwrap(hs.map((h) => h.phase[dom]), 2 * Math.PI).map((v) => v / dom), dt);
    const spin = amp[dom] > 0.02 && rot.r2 >= K.FIT && Math.abs(rot.slope) >= K.SPIN ? rot.slope : 0;
    const curving = turn.r2 >= K.FIT && Math.abs(turn.slope) * (n - 1) * dt > Math.PI / 4;
    const mx = mean(xs), my = mean(ys), roam = Math.max(...xs.map((x, i) => Math.hypot(x - mx, ys[i] - my)));
    let movement;
    if (roam < K.ROAM) movement = spin ? 'spinning' : 'stationary';
    else if (net / path >= K.STRAIGHT) movement = 'straight';
    else movement = curving ? 'circling' : 'wandering';

    const E = sh[0].E.map((_, m) => mean(sh.map((s) => s.E[m]))), anis = mean(sh.map((s) => s.anis)), sym = symmetryOf(E, anis), mirror = mean(sh.map((s) => s.mirror));
    const sig = { mass: fr.map((f) => f.mass), rg: fr.map((f) => f.rg), turnover: fr.slice(1).map((f) => f.turnover) };
    const loud = Object.keys(sig).sort((p, q) => cv(sig[q]) - cv(sig[p]))[0], per = periodOf(sig[loud], dt), avg = (k) => mean(sh.map((s) => s[k]));
    const traits = {
      mass: mean(sig.mass), gyradius: mean(sig.rg), volume: avg('volume'), density: avg('density'), turnover: mean(sig.turnover),
      speed: path, drift: net, roam, turn: curving && roam >= K.ROAM ? turn.slope : 0, spin, movement,
      anisotropy: anis, symmetry: sym.order, mirror, bilateral: anis < K.RADIAL || mirror >= K.MIRROR, harmonics: E.slice(1, 9),
      complexity: avg('complexity'), vacuoles: Math.round(avg('vacuoles')), nuclei: Math.round(avg('nuclei')),
      massCV: cv(sig.mass), sizeCV: cv(sig.rg), rhythm: per.kind, period: per.period,
      rings: rule.kernels[0].b.length, kernels: rule.kernels.length, channels: rule.C,
    };
    for (const k in traits) if (typeof traits[k] === 'number') traits[k] = +traits[k].toPrecision(5);
    traits.harmonics = traits.harmonics.map((v) => +v.toFixed(4));
    return { ok: true, traits, settled, N, sim };
  }

  // ------------------------------------------------------------ comparison
  /* Phenotype vector. Only observed form and behaviour enter; the rule and any
     name are left out, so agreement with a taxonomy is informative. */
  const FEATURES = [
    ['mass', (t) => Math.log(t.mass)], ['gyradius', (t) => Math.log(t.gyradius)], ['density', (t) => t.density],
    ['turnover', (t) => Math.log(t.turnover + 1e-3)], ['speed', (t) => Math.sqrt(t.speed)], ['drift', (t) => Math.sqrt(t.drift)],
    ['turn', (t) => Math.sqrt(Math.abs(t.turn))], ['spin', (t) => Math.sqrt(Math.abs(t.spin))],
    ['complexity', (t) => Math.log(t.complexity)], ['anisotropy', (t) => Math.sqrt(t.anisotropy)], ['mirror', (t) => Math.sqrt(t.anisotropy) * t.mirror],
    ['vacuoles', (t) => Math.sqrt(t.vacuoles)], ['nuclei', (t) => Math.sqrt(t.nuclei)], ['massCV', (t) => Math.sqrt(t.massCV)], ['sizeCV', (t) => Math.sqrt(t.sizeCV)],
  ].concat([1, 2, 3, 4, 5, 6].map((m) => ['harmonic' + m, (t) => Math.sqrt(t.anisotropy * t.harmonics[m - 1]), 1 / 6]));
  const phenotype = (t) => FEATURES.map((f) => f[1](t));
  /* Per-feature spread over a reference set, used to put features on one footing. */
  function spreads(list) {
    const V = list.map(phenotype);
    return FEATURES.map((_, i) => { const c = V.map((v) => v[i]), m = mean(c); return { mean: m, sd: Math.sqrt(mean(c.map((v) => (v - m) * (v - m)))) || 1 }; });
  }
  const embed = (t, sp) => phenotype(t).map((v, i) => ((v - sp[i].mean) / sp[i].sd) * Math.sqrt((FEATURES[i][2] || 1) / 16));
  const distance = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) * (a[i] - b[i]); return Math.sqrt(s); };

  return { K, observe, frame, shape, complexity, separateParts, periodOf, FEATURES, phenotype, spreads, embed, distance, mean, cv };
});
