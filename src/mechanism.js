/* What does a pattern make? Runs it on open ground: separate bodies that reach the edge are counted and
   removed, so a gun can fire for ever, while a body that itself reaches the edge is expanding.
   kinds: gun, emitter (irregular gun), puffer (fires or leaves debris while travelling), replicator, stretcher, spreader, expander (fires like an emitter but never stops growing); anything else is not a mechanism. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(require('./core.js')); else root.LC.mechanism = make(root.LC.core); })(typeof self !== 'undefined' ? self : this, function (core) {
  'use strict';
  const K = { BODY: 0.1, SHOTS: 4, REGULAR: 0.15, HOLD: 0.3, GROWN: 2, LINE: 1.5 };
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, cv = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((v) => (v - m) ** 2))) / m; };
  const slope = (x, y) => { const a = mean(x), b = mean(y); let p = 0, q = 0; x.forEach((v, i) => { p += (v - a) * (y[i] - b); q += (v - a) ** 2; }); return p / q; };
  /* Bodies: cells above BODY, joined when closer than about one kernel radius. */
  function bodies(A, N, R) {
    const r = Math.max(1, Math.round(R / 2)), H = new Uint8Array(N * N), D = new Uint8Array(N * N);
    for (let y = 0; y < N; y++) { let last = -1e9; for (let x = 0; x < N; x++) { if (A[y * N + x] > K.BODY) { for (let i = Math.max(0, x - r, last + 1); i <= Math.min(N - 1, x + r); i++) H[y * N + i] = 1; last = x + r; } } }
    for (let x = 0; x < N; x++) { let last = -1e9; for (let y = 0; y < N; y++) { if (H[y * N + x]) { for (let i = Math.max(0, y - r, last + 1); i <= Math.min(N - 1, y + r); i++) D[i * N + x] = 1; last = y + r; } } }
    const out = [], stack = [];
    for (let s = 0; s < N * N; s++) if (D[s] === 1) {
      const b = { m: 0, x: 0, y: 0, x0: N, x1: 0, y0: N, y1: 0, cells: [] }; D[s] = 2; stack.push(s);
      while (stack.length) { const i = stack.pop(), x = i % N, y = (i - x) / N, v = A[i]; b.cells.push(i); b.m += v; b.x += v * x; b.y += v * y; if (v > K.BODY) { b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y); }
        if (x > 0 && D[i - 1] === 1) { D[i - 1] = 2; stack.push(i - 1); } if (x < N - 1 && D[i + 1] === 1) { D[i + 1] = 2; stack.push(i + 1); } if (y > 0 && D[i - N] === 1) { D[i - N] = 2; stack.push(i - N); } if (y < N - 1 && D[i + N] === 1) { D[i + N] = 2; stack.push(i + N); } }
      b.x /= b.m; b.y /= b.m; out.push(b);
    }
    return out.sort((a, b) => b.m - a.m);
  }
  /* The field shifted round so that its mass sits in the middle. Without this a body crossing the edge of a dish that wraps round is seen as two. */
  function centred(A, N) {
    let cx = 0, sx = 0, cy = 0, sy = 0; const w = (2 * Math.PI) / N; for (let i = 0; i < N * N; i++) if (A[i]) { const x = (i % N) * w, y = Math.floor(i / N) * w; cx += A[i] * Math.cos(x); sx += A[i] * Math.sin(x); cy += A[i] * Math.cos(y); sy += A[i] * Math.sin(y); }
    const dx = Math.round(Math.atan2(sx, cx) / w) + N / 2, dy = Math.round(Math.atan2(sy, cy) / w) + N / 2, out = new Float64Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) out[y * N + x] = A[((y + dy + N) % N) * N + ((x + dx + N) % N)]; return out;
  }
  /* What becomes of a shot left alone: it dies, lives on as one body, or multiplies in its turn. */
  function fate(rule, ps, span = rule.T <= 2 ? 120 : 60) {
    ps = [].concat(ps); const N = Math.max(ps[0].w, ps[0].h) > 128 - 5 * rule.R && rule.R > 13 ? 256 : 128, sim = new core.Sim(N, rule); if (Math.max(ps[0].w, ps[0].h) > N - 5 * rule.R) return 'multiplies'; sim.place(ps); let m0 = 0; ps.forEach((p) => p.data.forEach((v) => { m0 += v; })); let g = 0;
    for (let t = 1; t <= span; t++) { while (g < Math.round(t * rule.T)) { sim.step(); g++; } if (t % 5) continue; const B = bodies(centred(sim.total(), N), N, rule.R); if (!B.length || B[0].m < 0.02 * rule.R * rule.R) return 'dies'; const m = B.reduce((a, b) => a + b.m, 0); if (B.filter((b) => b.m > 0.25 * m0).length > 1 || m > 3 * m0) return 'multiplies'; }
    return 'lives';
  }
  /* One pattern per channel, all of one size. */
  const cut = (b, As, N) => As.map((A) => { const w = b.x1 - b.x0 + 5, h = b.y1 - b.y0 + 5, data = new Float64Array(w * h); b.cells.forEach((i) => { const x = (i % N) - b.x0 + 2, y = Math.floor(i / N) - b.y0 + 2; if (x >= 0 && y >= 0 && x < w && y < h) data[y * w + x] = A[i]; }); return { w, h, data }; });
  /* The shots of a gun with several barrels, sorted into streams by the side on which they leave: a new stream starts where 20 degrees of the rim are empty. */
  function streams(shots) {
    const L = shots.filter((s) => s.at !== undefined).sort((a, b) => a.at - b.at), n = L.length, out = []; if (!n) return out; let cut0 = 0, wide = -1; L.forEach((s, i) => { const d = i ? s.at - L[i - 1].at : s.at - L[n - 1].at + 2 * Math.PI; if (d > wide) { wide = d; cut0 = i; } });
    for (let j = 0; j < n; j++) { const s = L[(cut0 + j) % n], p = L[(cut0 + j - 1 + n) % n], d = (s.at - p.at + 4 * Math.PI) % (2 * Math.PI); if (!j || d > Math.PI / 9) out.push([]); out[out.length - 1].push(s); }
    return out.map((q) => { const t = q.map((s) => s.t).sort((a, b) => a - b), g = t.slice(1).map((v, i) => v - t[i]); return { shots: q.length, angle: Math.atan2(mean(q.map((s) => Math.sin(s.at))), mean(q.map((s) => Math.cos(s.at)))), interval: g.length ? mean(g) : 0, jitter: g.length > 1 ? cv(g) : Infinity, last: t[t.length - 1] }; });
  }
  /* barrels: how many streams the pattern is built to fire. Each is then judged by itself, because after a disturbance they need not reach the edge at the same moment; the worst of them counts.
     N: dish size. time: longest run. quick: give up then if nothing has happened. span: how long a shot is watched alone. */
  function study(params, patterns, { N = 256, time = 240, quick = 40, span, probe, barrels } = {}) {
    const rule = core.normaliseRule(params); 
    const sim = new core.Sim(N, rule), R = rule.R, T = rule.T; if (!sim.vacuumStable) return { kind: 'none', why: 'empty space is unstable' };
    if (Math.max(patterns[0].w, patterns[0].h) > N - 4 * R) return { kind: 'none', why: 'too big' }; sim.place(patterns);
    const edge = Math.max(3, Math.ceil(1.2 * R)), dt = 1, log = [], shots = [], near = (b) => b.x0 < edge || b.y0 < edge || b.x1 > N - 1 - edge || b.y1 > N - 1 - edge;
    let filled = false, g = 0, moved = [0, 0], start = null, why = 'steady';
    const wipe = (b) => sim.A.forEach((A) => b.cells.forEach((i) => { A[i] = 0; }));
    for (let t = 0; t <= time; t += dt) {
      let B = bodies(sim.total(), N, R); if (!B.length || B[0].m < 0.02 * R * R) return { kind: 'none', why: 'extinct', shots: shots.length };
      const M = B[0]; if (near(M) && Math.max(M.x1 - M.x0, M.y1 - M.y0) > 0.6 * N) { filled = true; }
      if (!filled) for (const b of B.slice(1)) if (near(b)) { shots.push({ t, m: b.m / M.m, p: cut(b, sim.A, N), at: Math.atan2(b.y - N / 2, b.x - N / 2) }); wipe(b); b.gone = true; }
      B = B.filter((b) => !b.gone);
      if (!filled && near(M)) { // it has travelled: bring it back to the middle and drop whatever would wrap round
        const sx = Math.round(N / 2 - (M.x0 + M.x1) / 2), sy = Math.round(N / 2 - (M.y0 + M.y1) / 2), from = sim.A.map((A) => A.slice()); moved[0] -= sx; moved[1] -= sy;
        sim.A.forEach((A, c) => { const o = from[c]; A.fill(0); for (let y = Math.max(0, -sy); y < Math.min(N, N - sy); y++) for (let x = Math.max(0, -sx); x < Math.min(N, N - sx); x++) A[(y + sy) * N + x + sx] = o[y * N + x]; });
        for (const b of B.slice(1)) if (b.x0 + sx < 1 || b.y0 + sy < 1 || b.x1 + sx > N - 2 || b.y1 + sy > N - 2) shots.push({ t, m: b.m / M.m, left: true }); B = bodies(sim.total(), N, R);
      }
      const all = sim.total(); let m = 0, x = 0, y = 0, q = 0; B.forEach((b) => { m += b.m; x += b.m * b.x; y += b.m * b.y; }); x /= m; y /= m; B.forEach((b) => b.cells.forEach((i) => { const v = all[i], X = i % N; q += v * ((X - x) ** 2 + ((i - X) / N - y) ** 2); }));
      const at = [B[0].x + moved[0], B[0].y + moved[1]]; if (!start) start = at; log.push({ t, m: m / (R * R), rg: Math.sqrt(q / m) / R, n: B.length, top: B[0].m / (R * R), med: B[B.length >> 1].m / B[0].m, at });
      if (filled) break; if (t >= quick && !shots.length && B.length === 1 && m / (R * R) < 1.25 * mean(log.slice(0, 10).map((l) => l.m))) break;
      while (g < Math.round((t + dt) * T)) { sim.step(); g++; } // T need not be whole
    }
    const z = log[log.length - 1], base = mean(log.slice(0, 3).map((l) => l.m)), h = log.length >> 1, late = log.slice(h), out = { kind: 'none', why, time: z.t, growth: z.m / base, bodies: z.n, shots: shots.length, filled };
    const v = late.length > 3 ? Math.hypot(z.at[0] - late[0].at[0], z.at[1] - late[0].at[1]) / R / (z.t - late[0].t) : 0;
    if (probe && shots.length) out.probe = shots.filter((s) => s.p).slice(-2).map((s) => fate(rule, s.p));
    // Volleys: shots within 2 time units leave together. It must still be firing: a burst that dies out is not a gun.
    const vol = []; shots.forEach((s) => { if (!vol.length || s.t - vol[vol.length - 1] > 2) vol.push(s.t); }); const gaps = vol.slice(1).map((t, i) => t - vol[i]);
    const firing = () => z.t - vol[vol.length - 1] <= 2.5 * mean(gaps) && vol.filter((t) => t > (z.t + vol[0]) / 2).length >= vol.length / 3;
    const fates = () => { const whole = shots.filter((s) => s.p), pick = [0.25, 0.5, 0.7, 0.85, 1].map((q) => whole[Math.floor(q * (whole.length - 1))]).filter(Boolean), F = pick.map((s) => fate(rule, s.p, span)); out.fates = F; if (rule.C > 1) out.shotChannels = whole.reduce((a, s) => a.map((v, c) => v + s.p[c].data.reduce((p, q) => p + q, 0)), new Array(rule.C).fill(0)).map((v, _, a) => +(v / a.reduce((p, q) => p + q, 0)).toFixed(3)); return (k) => F.filter((x) => x === k).length; };
    if (shots.length >= K.SHOTS && !filled) {
      const src = log.filter((l) => l.t >= vol[0]), q = src.length >> 1;
      out.hold = Math.abs(mean(src.slice(q).map((l) => l.top)) / mean(src.slice(0, q).map((l) => l.top)) - 1); out.volleys = vol.length;
      if (gaps.length >= 3) { out.interval = mean(gaps); out.jitter = cv(gaps); if (barrels > 1) { const q = streams(shots); out.streams = q.map((s) => ({ shots: s.shots, angle: +((s.angle * 180) / Math.PI).toFixed(1), interval: +s.interval.toFixed(2), jitter: +s.jitter.toFixed(4) })); out.jitter = q.length === barrels ? Math.max(...q.map((s) => s.jitter)) : 1; out.interval = mean(q.map((s) => s.interval)); } if (firing() && out.hold <= K.HOLD && z.t > 1.5 * vol[0]) { out.speed = v; out.shot = mean(shots.map((s) => s.m));
        const n = fates();
        out.kind = n('multiplies') >= 2 ? 'replicator' : v > 0.05 && shots.some((s) => s.left) ? 'puffer' : out.jitter <= K.REGULAR ? 'gun' : 'emitter'; out.shotsLive = n('lives') >= n('dies'); if (out.kind === 'replicator') { delete out.interval; delete out.jitter; delete out.speed; out.budding = true; } return out; } }
      out.why = 'stops'; delete out.interval; delete out.jitter;
    }
    if (z.m >= K.GROWN * base && late.length > 5) {
      const thirds = [0, 1, 2, 3].map((i) => log[Math.round((i * (log.length - 1)) / 3)].m); if (thirds[3] > 1.15 * thirds[2] && thirds[2] > thirds[1]) {
        out.dimension = slope(late.map((l) => Math.log(l.rg)), late.map((l) => Math.log(l.m))); out.spread = (z.rg - late[0].rg) / (z.t - late[0].t); out.kind = z.n >= 4 && z.med > 0.4 ? 'replicator' : out.dimension < K.LINE ? 'stretcher' : 'spreader';
        if (out.kind !== 'replicator' && gaps.length >= 3 && firing()) { const n = fates(); if (n('multiplies') < 2 && n('lives') > n('dies')) { out.kind = 'expander'; out.volleys = vol.length; out.shot = mean(shots.map((s) => s.m)); } }
      } else out.why = 'levels off';
    }
    return out;
  }
  return { K, bodies, study, fate };
});
