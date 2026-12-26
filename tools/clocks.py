"""Which beating creatures keep time at any speed? node tools/clocks.js && python3 tools/clocks.py   Reads work/clocks-in.json, writes work/clocks.json.
Each runs alone, 5% shaken, slowed 5, 8 and 13 times, for 260 of its own time units. A clock is good if at every speed it lives, stays put,
its whole mass swings by 4% or more, rises through the middle once a beat, and beats evenly to 2%."""
import json, sys, time, numpy as np, mlx.core as mx
L = json.load(open('work/clocks-in.json')); N, T, SLOW, UNITS, SIZE = 96, 5, (5, 8, 13), 260, 128; t0 = time.time(); rng = np.random.default_rng(3); TIE = 3 * np.sqrt(1 - .5 ** .25); f3 = lambda v: mx.array(np.asarray(v, np.float32)[:, None, None])
def kernel(k, R):
    x = np.fft.fftfreq(N) * N; r = np.hypot(x[:, None], x[None]) / R / k['r']; b = np.array(k['b'], float); q = len(b) * r; i = np.minimum(np.floor(q), len(b) - 1).astype(int); f = np.minimum(q - i, 1); p = f * (1 - f)
    v = np.where(r < 1, ((4 * p) ** 4 if k['kn'] == 1 else np.where(p > 1e-9, np.exp(4 - 1 / np.maximum(p, 1e-9)), 0) if k['kn'] == 2 else ((f >= .25) & (f <= .75)) * 1.) * b[i], 0); return v / v.sum()
if len(sys.argv) > 2: L = [c for c in L if c['id'] in sys.argv[1].split(',')]; SLOW = [float(v) for v in sys.argv[2].split(',')]  # python3 tools/clocks.py <ids> <speeds> <starts>: a closer look at a few, written to the screen only
REP = int(sys.argv[3]) if len(sys.argv) > 3 else 1; jobs = [(i, s) for s in SLOW for i in range(len(L)) for _ in range(REP)]; out = {i: [] for i in range(len(L))}
for a in range(0, len(jobs), SIZE):
    J = jobs[a:a + SIZE]; K = max(len(L[i]['kernels']) for i, _ in J); Z = np.zeros((len(J), N, N), np.float32); slow = np.array([s for _, s in J], float); S = []
    for z, (i, _) in zip(Z, J): c = L[i]; P = np.array(c['P'], float).reshape(c['h'], c['w']); P = np.clip(P * (1 + .05 * rng.normal(size=P.shape)), 0, 1); y, x = (N - c['h']) // 2, (N - c['w']) // 2; z[y:y + c['h'], x:x + c['w']] = P
    for q in range(K): ks = [L[i]['kernels'][q] if q < len(L[i]['kernels']) else None for i, _ in J]; S.append((mx.fft.rfft2(mx.array(np.stack([kernel(k, L[i]['R']) if k else np.zeros((N, N)) for k, (i, _) in zip(ks, J)]).astype(np.float32))), *[f3([k[v] if k else 1. for k in ks]) for v in ('m', 's')], f3([k['gn'] if k else 1 for k in ks]), f3([k['h'] / sum(e['h'] for e in L[i]['kernels']) if k else 0. for k, (i, _) in zip(ks, J)])))
    mx.eval([v for s in S for v in s]); Z = mx.array(Z); w = f3(slow); steps = int(UNITS * T * max(slow)); M, X = [], []
    cx, cy = mx.exp(mx.array(2j * np.pi * np.arange(N) / N).astype(mx.complex64))[None, None, :], mx.exp(mx.array(2j * np.pi * np.arange(N) / N).astype(mx.complex64))[None, :, None]
    @mx.compile
    def step(Z):
        F = mx.fft.rfft2(Z); d = 0
        for k, m, s, gn, h in S: u = mx.fft.irfft2(F * k, s=(N, N)); e = mx.square((u - m) / s); d = d + h * mx.where(gn == 1, 2 * mx.square(mx.square(mx.maximum(1 - e / 9, 0))) - 1, mx.where(gn == 2, 2 * mx.exp(-e / 2) - 1, mx.where(e <= 1, 1., -1.)))
        return mx.clip(Z + d / T / w, 0, 1)
    for t in range(steps):
        Z = step(Z)
        if t % 2 == 1: M.append(Z.sum((1, 2)))
        if t % 200 == 199: X.append(mx.stack([(Z * cx).sum((1, 2)), (Z * cy).sum((1, 2))])); mx.eval(Z, X[-1], *M[-100:])
    M = np.array(mx.stack(M)); X = np.unwrap(np.angle(np.array(mx.stack(X))), axis=0) * N / 2 / np.pi
    for j, (i, s) in enumerate(J):
        n = int(UNITS * T * s / 2); m = M[:n, j][n // 3:]; r = dict(slow=s, alive=bool(m[-1] > .3 * m[0]) and bool(m.min() > 1)); x = X[len(X) * n // len(M) // 3:len(X) * n // len(M), :, j]
        if r['alive']:
            lo, hi = np.quantile(m, [.02, .98]); mid = (lo + hi) / 2; up = np.nonzero((m[1:] >= mid) & (m[:-1] < mid))[0]; frac = up + (mid - m[up]) / np.maximum(m[up + 1] - m[up], 1e-9); g = np.diff(frac) * 2 / T / s
            if len(g) > 5: pk = [m[a_:b_].max() for a_, b_ in zip(up[:-1], up[1:])]; r |= dict(period=round(float(g.mean()), 3), jitter=round(float(g.std() / g.mean()), 4), swing=round(float(hi / lo - 1), 4), peaks=round(float(np.std(pk) / np.mean(pk) / max(hi / lo - 1, 1e-9)), 3), drift=round(float(np.hypot(*(x[-1] - x[0]))), 2), wander=round(float(np.ptp(x, axis=0).max()), 2))
        out[i].append(r)
    print(a + len(J), 'of', len(jobs), round(time.time() - t0), 's', flush=True)
ok = lambda r: r['alive'] and 'period' in r and r['jitter'] < .02 and r['swing'] > .04 and r['peaks'] < .1 and r['drift'] < 1.5 and r['wander'] < 4
if len(sys.argv) > 2:
    for i, v in out.items():
        for s in SLOW: print(L[i]['name'], f'x{s:g}', '  '.join(f"{'ok' if ok(q) else '--'} {q.get('period')} j{q.get('jitter')} s{q.get('swing')}" if q['alive'] else 'dies' for q in v if q['slow'] == s))
    sys.exit()
res = [dict(id=L[i]['id'], name=L[i]['name'], runs=v, good=sum(map(ok, v))) for i, v in out.items()]; json.dump(res, open('work/clocks.json', 'w')); res.sort(key=lambda r: (-r['good'], max((q.get('jitter', 9) for q in r['runs']))))
print(len(res), 'tested,', sum(r['good'] == 3 for r in res), 'good at all speeds,', sum(r['good'] == 2 for r in res), 'at two')
for r in res[:24]: print(r['good'], r['id'], r['name'], ' | '.join(f"x{q['slow']} per {q.get('period')} jit {q.get('jitter')} swing {q.get('swing')} peaks {q.get('peaks')} drift {q.get('drift')}" if q['alive'] else f"x{q['slow']} dies" for q in r['runs']))
