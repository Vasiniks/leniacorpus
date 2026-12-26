/* What are the channels of a pattern to each other? Decided by experiment, not by colour: each channel is run on its own
   under the unchanged rule, with the others held empty, and compared with how it does in company.
   partnership: single (one channel in use), mutual (no channel lives alone), carried (some do, some do not),
                loose (all live alone but at least one is altered), none (all live alone unaltered: two creatures, not one).
   layout: beside (their centres lie apart), nested (one reaches much further out) or level (same place and size).
   apart: share of the mass lying where one channel holds at least 80% of what is there. At half or more, the colours count as kept apart. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(require('./core.js'), require('./measure.js')); else root.LC.partners = make(root.LC.core, root.LC.measure); })(typeof self !== 'undefined' ? self : this, function (core, M) {
  'use strict';
  const K = { USED: 0.03, SAME: 0.15, SPEED: 0.05, APART: 0.5, PURE: 0.8, NESTED: 1.3, BESIDE: 0.5, SETTLE: 25, WATCH: 25 }, mean = M.mean;
  /* Run with only the channels in `on`, and report on the channels in `watch`. Kernels that feed a held channel are dropped, so it stays empty;
     kernels that read from it stay, because its absence is what the others would feel. */
  function run(rule, ps, on, watch, units = K.SETTLE + K.WATCH) {
    const r = Object.assign({}, rule, { kernels: rule.kernels.filter((k) => on.includes(k.c[1])) }), N = core.gridFor(ps, rule.R, 1.5), sim = new core.Sim(N, r); sim.C = rule.C; sim.place(ps.map((p, c) => (on.includes(c) ? p : { w: p.w, h: p.h, data: new Float64Array(p.data.length) })));
    const logs = watch.map(() => []), T = rule.T, every = Math.max(1, Math.round(T / 2)), steps = Math.round(units * T), from = Math.round((units - K.WATCH) * T), dt = every / T;
    for (let g = 0; g <= steps; g++) {
      if (g % every === 0) for (let i = 0; i < watch.length; i++) { const f = M.frame({ N, rule: r, delta: 0, total: () => sum(sim, watch[i]) }); if (!(f.mass > M.K.MIN_MASS)) { if (watch.length === 1) return [{ lives: false, why: 'dies' }]; f.mass = 0; } else if (f.gap < 0.5) return watch.map(() => ({ lives: false, why: 'spreads' })); if (g >= from) logs[i].push(f); }
      sim.step();
    }
    const L = N / rule.R; return logs.map((l) => { if (l.some((f) => !f.mass)) return { lives: false, why: 'dies' }; let p = 0; const lag = Math.max(1, Math.round(1 / dt)); let n = 0; for (let i = 0; i + lag < l.length; i += lag) { let dx = l[i + lag].x - l[i].x, dy = l[i + lag].y - l[i].y; dx -= L * Math.round(dx / L); dy -= L * Math.round(dy / L); p += Math.hypot(dx, dy); n += lag * dt; } return { lives: true, mass: mean(l.map((f) => f.mass)), size: mean(l.map((f) => f.rg)), speed: n ? p / n : 0 }; });
  }
  const sum = (sim, w) => { if (w.length === 1) return sim.A[w[0]]; const o = new Float64Array(sim.N * sim.N); w.forEach((c) => { const a = sim.A[c]; for (let i = 0; i < o.length; i++) o[i] += a[i]; }); return o; };
  const same = (a, b) => a.lives && b.lives && Math.abs(Math.log(a.mass / b.mass)) < K.SAME && Math.abs(Math.log(a.size / b.size)) < K.SAME && Math.abs(a.speed - b.speed) < K.SPEED + 0.15 * a.speed;
  function layout(ps, used) {
    const at = used.map((c) => { const p = ps[c]; let m = 0, x = 0, y = 0, q = 0; p.data.forEach((v, i) => { m += v; x += v * (i % p.w); y += v * Math.floor(i / p.w); }); x /= m; y /= m; p.data.forEach((v, i) => { q += v * (((i % p.w) - x) ** 2 + (Math.floor(i / p.w) - y) ** 2); }); return { x, y, rg: Math.sqrt(q / m) }; });
    let off = 0, ratio = 1, pure = 0, all = 0; for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) { off = Math.max(off, Math.hypot(at[i].x - at[j].x, at[i].y - at[j].y) / ((at[i].rg + at[j].rg) / 2)); ratio = Math.max(ratio, Math.max(at[i].rg, at[j].rg) / Math.min(at[i].rg, at[j].rg)); }
    for (let i = 0; i < ps[0].data.length; i++) { let s = 0, top = 0; for (const c of used) { const v = ps[c].data[i]; s += v; if (v > top) top = v; } all += s; if (top >= K.PURE * s) pure += s; }
    return { kind: off >= K.BESIDE ? 'beside' : ratio >= K.NESTED ? 'nested' : 'level', apart: +(pure / all).toFixed(3), offset: +off.toFixed(3), ratio: +ratio.toFixed(3) };
  }
  /* rule and settled patterns, one per channel, all of one size. */
  function study(params, ps) {
    const rule = params.kernels && params.C ? params : core.normaliseRule(params), C = rule.C, all = Array.from({ length: C }, (_, i) => i), mass = ps.map((p) => p.data.reduce((a, b) => a + b, 0)), tot = mass.reduce((a, b) => a + b, 0), share = mass.map((m) => +(m / tot).toFixed(3)), used = all.filter((c) => share[c] >= K.USED);
    if (used.length < 2) return { channels: C, used, share, partnership: 'single' };
    const inCompany = run(rule, ps, all, used.map((c) => [c])), alone = used.map((c, i) => { const r = run(rule, ps, [c], [[c]])[0]; return !r.lives ? r.why : same(inCompany[i], r) ? 'same' : 'altered'; });
    const alive = alone.filter((a) => a === 'same' || a === 'altered').length, out = { channels: C, used, share, alone, partnership: !alive ? 'mutual' : alive < used.length ? 'carried' : alone.every((a) => a === 'same') ? 'none' : 'loose', layout: layout(ps, used) };
    if (used.length === 3) { out.without = used.map((c) => { const rest = used.filter((x) => x !== c), a = run(rule, ps, all, [rest])[0], b = run(rule, ps, all.filter((x) => x !== c), [rest])[0]; return !b.lives ? b.why : same(a, b) ? 'same' : 'altered'; }); if (out.partnership === 'none' && out.without.some((w) => w !== 'same')) out.partnership = 'loose'; }
    // Four channels or more could be two creatures of several channels each. Try every way to part them in two: if both halves live on unchanged without the other, it is not one creature.
    if (used.length > 3) { const keeps = (g) => { const a = run(rule, ps, all, [g])[0], b = run(rule, ps, g, [g])[0]; return b.lives && same(a, b); }; let parts = false; for (let bits = 1; bits < 1 << (used.length - 1) && !parts; bits++) { const g = used.filter((c, i) => (bits >> i) & 1), h = used.filter((c, i) => !((bits >> i) & 1)), [few, many] = g.length < h.length ? [g, h] : [h, g]; parts = keeps(few) && keeps(many); } out.parts = parts; if (parts) out.partnership = 'none'; else if (out.partnership === 'none') out.partnership = 'loose'; }
    return out;
  }
  return { K, study };
});
