/* Leniacorpus core: rules, pattern codec, scaling and the reference (CPU) simulator.
   Loaded as a plain script in the page and with require() in Node, so the
   catalogue and the page always use the same arithmetic. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.LC = root.LC || {}).core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------- rules
  const parseNum = (s) => {
    if (typeof s === 'number') return s;
    const [a, b] = String(s).split('/');
    return b === undefined ? parseFloat(a) : parseFloat(a) / parseFloat(b);
  };
  const parseB = (b) => (Array.isArray(b) ? b.map(parseNum) : String(b).split(',').map(parseNum));

  /* Accepts Chan's single-kernel object or multi-kernel array and returns
     { R, T, C, kernels: [{ b, m, s, h, r, kn, gn, c }] }. */
  function normaliseRule(p) {
    if (p.kernels) p = p.kernels.map((k) => Object.assign({ R: p.R, T: p.T }, k));
    const list = Array.isArray(p) ? p : [p];
    let C = 1;
    const kernels = list.map((k) => {
      const c = k.c ? k.c.slice() : [0, 0];
      C = Math.max(C, c[0] + 1, c[1] + 1);
      return {
        b: parseB(k.b), m: +k.m, s: +k.s,
        h: k.h === undefined ? 1 : +k.h, r: k.r === undefined ? 1 : +k.r,
        kn: k.kn || 1, gn: k.gn || 1, c,
      };
    });
    return { R: list[0].R, T: list[0].T, C, kernels };
  }

  const kernelCore = {
    1: (r) => { const q = 4 * r * (1 - r); return q * q * q * q; },
    2: (r) => { const q = r * (1 - r); return q <= 0 ? 0 : Math.exp(4 - 1 / q); },
    3: (r) => (r >= 0.25 && r <= 0.75 ? 1 : 0),
    4: (r) => (r < 0.25 ? 0.5 : r <= 0.75 ? 1 : 0),
  };
  const growthFn = {
    1: (u, m, s) => { const q = Math.max(0, 1 - ((u - m) * (u - m)) / (9 * s * s)); return q * q * q * q * 2 - 1; },
    2: (u, m, s) => Math.exp(-((u - m) * (u - m)) / (2 * s * s)) * 2 - 1,
    3: (u, m, s) => (Math.abs(u - m) <= s ? 1 : -1),
  };
  /* Unnormalised kernel value at distance d, measured in units of R. */
  function kernelShell(k, d) {
    const r = d / k.r;
    if (r >= 1) return 0;
    const Br = k.b.length * r;
    const i = Math.min(Math.floor(Br), k.b.length - 1);
    return kernelCore[k.kn](Math.min(Br - i, 1)) * k.b[i];
  }

  // ---------------------------------------------------------------- codec
  // Chan's run-length format: '.'=0, A..X=1..24, pA..yO=25..255, '$' ends a row.
  function decodeRLE(st) {
    const rows = [[]];
    let count = '', prefix = '';
    for (const ch of st) {
      if (ch === '!') break;
      if (ch >= '0' && ch <= '9') { count += ch; continue; }
      if (ch >= 'p' && ch <= 'y') { prefix = ch; continue; }
      const n = count === '' ? 1 : parseInt(count, 10);
      if (ch === '$') { for (let i = 0; i < n; i++) rows.push([]); }
      else {
        let v;
        if (prefix) v = (prefix.charCodeAt(0) - 112) * 24 + (ch.charCodeAt(0) - 65 + 25);
        else if (ch === '.' || ch === 'b') v = 0;
        else if (ch === 'o') v = 255;
        else v = ch.charCodeAt(0) - 64;
        const row = rows[rows.length - 1];
        for (let i = 0; i < n; i++) row.push(v / 255);
      }
      count = ''; prefix = '';
    }
    while (rows.length > 1 && rows[rows.length - 1].length === 0) rows.pop();
    const h = rows.length, w = Math.max(1, ...rows.map((r) => r.length));
    const data = new Float64Array(h * w);
    rows.forEach((r, y) => r.forEach((v, x) => { data[y * w + x] = v; }));
    return { h, w, data };
  }
  function encodeRLE(p) {
    const sym = (v) => {
      v = Math.max(0, Math.min(255, Math.round(v * 255)));
      if (v === 0) return '.';
      if (v < 25) return String.fromCharCode(64 + v);
      return String.fromCharCode(112 + Math.floor((v - 25) / 24)) + String.fromCharCode(65 + ((v - 25) % 24));
    };
    let out = '', blankRows = 0;
    const flushRows = () => { if (blankRows) { out += (blankRows > 1 ? blankRows : '') + '$'; blankRows = 0; } };
    for (let y = 0; y < p.h; y++) {
      if (y) blankRows++;
      let end = p.w;
      while (end > 0 && sym(p.data[y * p.w + end - 1]) === '.') end--;
      if (!end) continue;
      flushRows();
      for (let x = 0; x < end;) {
        const s = sym(p.data[y * p.w + x]);
        let n = 1;
        while (x + n < end && sym(p.data[y * p.w + x + n]) === s) n++;
        out += (n > 1 ? n : '') + s;
        x += n;
      }
    }
    return out + '!';
  }
  /* One pattern per channel. Channels share their top left corner, and writing trims each one separately,
     so they are padded back to one size. Otherwise centring them would slide them against each other. */
  function decodeCells(cells) {
    const ps = (Array.isArray(cells) ? cells : [cells]).map(decodeRLE), w = Math.max(...ps.map((p) => p.w)), h = Math.max(...ps.map((p) => p.h));
    return ps.map((p) => { if (p.w === w && p.h === h) return p; const data = new Float64Array(w * h); for (let y = 0; y < p.h; y++) data.set(p.data.subarray(y * p.w, (y + 1) * p.w), y * w); return { w, h, data }; });
  }

  // ---------------------------------------------------------------- scaling
  const sampler = (p) => {
    const at = (x, y) => (x < 0 || y < 0 || x >= p.w || y >= p.h ? 0 : p.data[y * p.w + x]);
    return (x, y) => {
      const x0 = Math.floor(x), y0 = Math.floor(y), a = x - x0, b = y - y0;
      return (at(x0, y0) * (1 - a) + at(x0 + 1, y0) * a) * (1 - b) + (at(x0, y0 + 1) * (1 - a) + at(x0 + 1, y0 + 1) * a) * b;
    };
  };
  /* Resample a pattern by factor f. In the continuum A'(x) = A(x / f) together
     with R' = f R is the same creature. Downscaling averages over the source
     footprint so that mass / R^2 is preserved. */
  function resample(p, f) {
    if (f === 1) return p;
    const w = Math.max(1, Math.round(p.w * f)) + 2, h = Math.max(1, Math.round(p.h * f)) + 2;
    const data = new Float64Array(w * h), bil = sampler(p);
    const ss = Math.max(1, Math.ceil(2 / f));
    const cx = (w - 1) / 2, cy = (h - 1) / 2, sx = (p.w - 1) / 2, sy = (p.h - 1) / 2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
        sum += bil(sx + (x - cx + (i + 0.5) / ss - 0.5) / f, sy + (y - cy + (j + 0.5) / ss - 0.5) / f);
      }
      data[y * w + x] = sum / (ss * ss);
    }
    return { w, h, data };
  }
  function rotatePattern(p, angle) {
    const c = Math.cos(angle), s = Math.sin(angle), bil = sampler(p);
    const w = Math.ceil(Math.abs(p.w * c) + Math.abs(p.h * s)) + 2, h = Math.ceil(Math.abs(p.w * s) + Math.abs(p.h * c)) + 2;
    const data = new Float64Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x - (w - 1) / 2, v = y - (h - 1) / 2;
      data[y * w + x] = bil(c * u + s * v + (p.w - 1) / 2, -s * u + c * v + (p.h - 1) / 2);
    }
    return { w, h, data };
  }

  // ---------------------------------------------------------------- FFT
  /* Every transform runs down the rows (axis 0) with the column loop innermost,
     so memory access is sequential. Two radix-2 stages are fused per pass. */
  const plans = {};
  function plan(N) {
    if (plans[N]) return plans[N];
    const bits = Math.round(Math.log2(N));
    if (1 << bits !== N) throw new Error('grid size must be a power of two');
    const rev = new Uint32Array(N), cos = new Float64Array(N), sin = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
      rev[i] = r;
      cos[i] = Math.cos((2 * Math.PI * i) / N);
      sin[i] = -Math.sin((2 * Math.PI * i) / N);
    }
    return (plans[N] = { N, bits, rev, cos, sin });
  }
  function fftRows(re, im, N, stride, lo, hi, inverse) {
    const P = plan(N), rev = P.rev, sg = inverse ? -1 : 1;
    for (let i = 0; i < N; i++) {
      const j = rev[i];
      if (j > i) {
        for (let c = lo, a = i * stride + lo, b = j * stride + lo; c < hi; c++, a++, b++) {
          const t = re[a]; re[a] = re[b]; re[b] = t;
          const u = im[a]; im[a] = im[b]; im[b] = u;
        }
      }
    }
    let L = 1;
    if (P.bits & 1) {
      for (let i = 0; i < N; i += 2) {
        for (let c = lo, a = i * stride + lo, b = a + stride; c < hi; c++, a++, b++) {
          const xr = re[b], xi = im[b];
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        }
      }
      L = 2;
    }
    for (; L < N; L *= 4) {
      const st2 = N / (4 * L), st1 = 2 * st2, s = L * stride;
      for (let k = 0; k < L; k++) {
        const w1r = P.cos[k * st1], w1i = sg * P.sin[k * st1], w2r = P.cos[k * st2], w2i = sg * P.sin[k * st2];
        for (let base = k; base < N; base += 4 * L) {
          let a = base * stride + lo, b = a + s, c = b + s, d = c + s;
          for (let n = lo; n < hi; n++, a++, b++, c++, d++) {
            const br = re[b] * w1r - im[b] * w1i, bi = re[b] * w1i + im[b] * w1r;
            const dr = re[d] * w1r - im[d] * w1i, di = re[d] * w1i + im[d] * w1r;
            const ar0 = re[a], ai0 = im[a], cr0 = re[c], ci0 = im[c];
            const ar = ar0 + br, ai = ai0 + bi, br2 = ar0 - br, bi2 = ai0 - bi;
            const cr = cr0 + dr, ci = ci0 + di, dr2 = cr0 - dr, di2 = ci0 - di;
            const xr = cr * w2r - ci * w2i, xi = cr * w2i + ci * w2r;
            const yr0 = dr2 * w2r - di2 * w2i, yi0 = dr2 * w2i + di2 * w2r;
            const yr = sg * yi0, yi = -sg * yr0;
            re[a] = ar + xr; im[a] = ai + xi; re[c] = ar - xr; im[c] = ai - xi;
            re[b] = br2 + yr; im[b] = bi2 + yi; re[d] = br2 - yr; im[d] = bi2 - yi;
          }
        }
      }
    }
  }

  class RFFT2 {
    constructor(N) {
      this.N = N; this.H = N / 2; this.M = N / 2 + 1;
      this.ar = new Float64Array(N * this.H); this.ai = new Float64Array(N * this.H);
    }
    /* Real N x N -> half spectrum stored as [kx][ky], ky = 0..N/2. x0..x1 bounds the non-zero columns. */
    forward(A, re, im, x0 = 0, x1 = this.N) {
      const { N, H, M, ar, ai } = this;
      const lo = x0 >> 1, hi = Math.min(H, (x1 + 1) >> 1);
      for (let y = 0; y < N; y++) for (let j = lo, i = y * N + 2 * lo, o = y * H + lo; j < hi; j++, i += 2, o++) { ar[o] = A[i]; ai[o] = A[i + 1]; }
      fftRows(ar, ai, N, H, lo, hi, false);
      re.fill(0); im.fill(0);
      for (let k = 0; k < M; k++) {
        const p = k * H, q = ((N - k) % N) * H;
        for (let j = lo; j < hi; j++) {
          const zr = ar[p + j], zi = ai[p + j], wr = ar[q + j], wi = ai[q + j];
          const e = 2 * j * M + k, o = e + M;
          re[e] = 0.5 * (zr + wr); im[e] = 0.5 * (zi - wi);
          re[o] = 0.5 * (zi + wi); im[o] = 0.5 * (wr - zr);
        }
      }
      fftRows(re, im, N, M, 0, M, false);
    }
    /* Destroys re, im. Only columns x0..x1 of the output are written. */
    inverse(re, im, A, x0 = 0, x1 = this.N) {
      const { N, H, M, ar, ai } = this;
      const lo = x0 >> 1, hi = Math.min(H, (x1 + 1) >> 1);
      fftRows(re, im, N, M, 0, M, true);
      for (let k = 0; k < M; k++) {
        const p = k * H, q = ((N - k) % N) * H, self = k === 0 || k === H;
        for (let j = lo; j < hi; j++) {
          const e = 2 * j * M + k, o = e + M;
          const er = re[e], ei = im[e], or = re[o], oi = im[o];
          ar[p + j] = er - oi; ai[p + j] = ei + or;
          if (!self) { ar[q + j] = er + oi; ai[q + j] = or - ei; }
        }
      }
      fftRows(ar, ai, N, H, lo, hi, true);
      const s = 1 / (N * N);
      for (let y = 0; y < N; y++) for (let j = lo, i = y * N + 2 * lo, o = y * H + lo; j < hi; j++, i += 2, o++) { A[i] = ar[o] * s; A[i + 1] = ai[o] * s; }
    }
  }

  /* Kernel k at resolution R on an N x N torus, normalised to unit sum, origin at (0,0). */
  function kernelGrid(k, R, N) {
    const K = new Float64Array(N * N), lim = Math.min(Math.ceil(R * k.r), N / 2 - 1);
    let sum = 0;
    for (let y = -lim; y <= lim; y++) for (let x = -lim; x <= lim; x++) {
      const v = kernelShell(k, Math.sqrt(x * x + y * y) / R);
      if (v > 0) { K[((y + N) % N) * N + ((x + N) % N)] = v; sum += v; }
    }
    for (let i = 0; i < K.length; i++) K[i] /= sum;
    return K;
  }

  // ---------------------------------------------------------------- simulator
  class Sim {
    constructor(N, rule) {
      this.N = N; this.fft = new RFFT2(N);
      const S = N * (N / 2 + 1);
      this.re = new Float64Array(S); this.im = new Float64Array(S);
      this.U = new Float64Array(N * N);
      this.gen = 0; this.delta = 0;
      this.setRule(rule);
      this.A = Array.from({ length: this.rule.C }, () => new Float64Array(N * N));
      this.next = this.A.map(() => new Float64Array(N * N));
      this.specs = this.A.map(() => ({ re: new Float64Array(S), im: new Float64Array(S) }));
    }
    setRule(rule) {
      this.rule = rule.kernels && rule.C ? rule : normaliseRule(rule);
      const S = this.re.length, tmp = new Float64Array(S);
      this.spectra = this.rule.kernels.map((k) => {
        const re = new Float64Array(S);
        this.fft.forward(kernelGrid(k, this.rule.R, this.N), re, tmp);
        return re; // the kernel is even, so its spectrum is real
      });
      this.hsum = new Float64Array(this.rule.C);
      const g0 = new Float64Array(this.rule.C);
      for (const k of this.rule.kernels) { this.hsum[k.c[1]] += k.h; g0[k.c[1]] += k.h * growthFn[k.gn](0, k.m, k.s); }
      // Empty space stays empty unless growth is positive at zero potential.
      this.vacuumStable = g0.every((v) => v <= 0);
    }
    clear() { this.A.forEach((a) => a.fill(0)); this.gen = 0; }
    /* Add patterns (one per channel) centred at (cx, cy). */
    place(patterns, cx = this.N / 2, cy = this.N / 2) {
      const N = this.N;
      patterns.forEach((p, c) => {
        if (!this.A[c]) return;
        const ox = Math.round(cx - p.w / 2), oy = Math.round(cy - p.h / 2);
        for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
          const v = p.data[y * p.w + x];
          if (v > 0) { const i = (((y + oy) % N + N) % N) * N + (((x + ox) % N + N) % N); this.A[c][i] = Math.min(1, this.A[c][i] + v); }
        }
      });
    }
    /* Column range holding every non-zero cell. */
    columnRange() {
      const N = this.N; let lo = N, hi = 0;
      for (const A of this.A) for (let y = 0; y < N; y++) {
        const o = y * N;
        for (let x = 0; x < lo; x++) if (A[o + x] > 0) { lo = x; break; }
        for (let x = N - 1; x >= hi; x--) if (A[o + x] > 0) { hi = x + 1; break; }
      }
      return lo >= hi ? [0, 0] : [lo, hi];
    }
    step() {
      const { N, rule, fft } = this, dt = 1 / rule.T, R = Math.ceil(rule.R * rule.kernels.reduce((v, k) => Math.max(v, k.r), 1)); // a kernel may reach further than R
      const [lo, hi] = this.columnRange();
      // Beyond R of the support the potential is zero, so those columns can be skipped.
      let u0 = lo - R - 1, u1 = hi + R + 1;
      if (!this.vacuumStable || u0 < 0 || u1 > N) { u0 = 0; u1 = N; }
      u0 &= ~1; u1 = Math.min(N, (u1 + 1) & ~1);
      this.A.forEach((A, c) => { fft.forward(A, this.specs[c].re, this.specs[c].im, lo, hi); this.next[c].fill(0); });
      rule.kernels.forEach((k, i) => {
        const src = this.specs[k.c[0]], K = this.spectra[i], re = this.re, im = this.im;
        for (let j = 0; j < K.length; j++) { re[j] = src.re[j] * K[j]; im[j] = src.im[j] * K[j]; }
        fft.inverse(re, im, this.U, u0, u1);
        const U = this.U, D = this.next[k.c[1]], w = k.h / (this.hsum[k.c[1]] || 1), m = k.m, s = k.s;
        if (k.gn === 1) {
          const q0 = 1 / (9 * s * s);
          for (let y = 0; y < N; y++) for (let x = u0, j = y * N + u0; x < u1; x++, j++) {
            const d = U[j] - m; let q = 1 - d * d * q0; q = q > 0 ? q * q : 0; D[j] += w * (q * q * 2 - 1);
          }
        } else {
          const g = growthFn[k.gn];
          for (let y = 0; y < N; y++) for (let x = u0, j = y * N + u0; x < u1; x++, j++) D[j] += w * g(U[j], m, s);
        }
      });
      let delta = 0;
      this.A.forEach((A, c) => {
        const D = this.next[c];
        for (let y = 0; y < N; y++) for (let x = u0, j = y * N + u0; x < u1; x++, j++) {
          const a = A[j]; let v = a + dt * D[j];
          v = v > 0 ? (v < 1 ? v : 1) : 0;
          delta += v > a ? v - a : a - v; A[j] = v;
        }
      });
      this.delta = delta; // total |change| in the last step
      this.gen++;
    }
    /* Sum over channels (the single field itself when there is one channel). */
    total() {
      if (this.A.length === 1) return this.A[0];
      const out = this.sum || (this.sum = new Float64Array(this.N * this.N));
      out.fill(0);
      for (const A of this.A) for (let i = 0; i < out.length; i++) out[i] += A[i];
      return out;
    }
    /* Cut the creature out of the torus, one pattern per channel. */
    extract() {
      const N = this.N, T = this.total(), eps = 0.5 / 255;
      const cols = new Uint8Array(N), rows = new Uint8Array(N);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (T[y * N + x] > eps) { cols[x] = 1; rows[y] = 1; }
      const X = circularExtent(cols), Y = circularExtent(rows);
      return this.A.map((A) => {
        const data = new Float64Array(X.length * Y.length);
        for (let y = 0; y < Y.length; y++) for (let x = 0; x < X.length; x++) data[y * X.length + x] = A[((Y.start + y) % N) * N + ((X.start + x) % N)];
        return { w: X.length, h: Y.length, data };
      });
    }
  }
  /* Shortest arc on a ring that covers every occupied slot; `gap` is the empty remainder. */
  function circularExtent(occ) {
    const N = occ.length; let best = 0, at = -1;
    for (let i = 0; i < N; i++) if (occ[i]) { let g = 1; while (g < N && !occ[(i + g) % N]) g++; if (g > best) { best = g; at = i; } }
    if (at < 0) return { start: 0, length: 0, gap: N };
    return { start: (at + best) % N, length: N - best + 1, gap: best - 1 };
  }
  /* Smallest power-of-two torus leaving `margin` kernel radii on each side of the pattern. */
  function gridFor(patterns, R, margin = 2, max = 1024) {
    const ext = Math.max(...patterns.map((p) => Math.max(p.w, p.h)));
    let N = 64;
    while (N < ext + 2 * margin * R && N < max) N *= 2;
    return N;
  }
  /* Deterministic random numbers (mulberry32), so every search result can be replayed. */
  function rng(seed) {
    let a = seed >>> 0;
    const f = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    f.normal = () => Math.sqrt(-2 * Math.log(1 - f())) * Math.cos(2 * Math.PI * f());
    f.pick = (arr) => arr[Math.floor(f() * arr.length)];
    return f;
  }

  return { parseB, normaliseRule, kernelCore, growthFn, kernelShell, kernelGrid, decodeRLE, encodeRLE, decodeCells, resample, rotatePattern, RFFT2, Sim, circularExtent, gridFor, rng };
});
