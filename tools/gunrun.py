"""Run many machines of three to six channels at once on open ground and note every body that leaves: python3 tools/gunrun.py <in.json> <out.json> <beats> [dish] [noise] [size of batch]
   in: [{id, rule, cells: [{w, h, data}], beat, H, mass, ...}]   out: the same without cells, with events [[beat, mass in gliders, heading in degrees (y down), y, x, step]] and what is left on the paper at the end."""
import json, sys, time, numpy as np, mlx.core as mx
from scipy import ndimage as nd
IN, OUT, BEATS, N, NOISE, SIZE = sys.argv[1], sys.argv[2], float(sys.argv[3]), *[(int, float, int)[i](sys.argv[4 + i]) if len(sys.argv) > 4 + i else d for i, d in enumerate((256, 0., 16))]
L = json.load(open(IN)); t0 = time.time(); EV = 6; MARGIN = 26; f3 = lambda v: mx.array(np.asarray(v, np.float32)[:, None, None]); cache = {}
def kernel(k, R):
    key = json.dumps([k['b'], k['r'], k['kn'], R])
    if key not in cache:
        x = np.fft.fftfreq(N) * N; r = np.hypot(x[:, None], x[None]) / R / k['r']; b = np.array(k['b'], float); q = len(b) * r; i = np.minimum(np.floor(q), len(b) - 1).astype(int); f = np.minimum(q - i, 1); p = f * (1 - f)
        v = np.where(r < 1, ((4 * p) ** 4 if k['kn'] == 1 else np.where(p > 1e-9, np.exp(4 - 1 / np.maximum(p, 1e-9)), 0) if k['kn'] == 2 else ((f >= .25) & (f <= .75)) * 1.) * b[i], 0); cache[key] = np.fft.rfft2(v / v.sum()).real.astype(np.float32)  # even, so real
    return cache[key]
def seen(F):
    if F.max() < .1: return []
    lab, n = nd.label(nd.maximum_filter(F > .1, 7)); idx = range(1, n + 1); m = nd.sum(F, lab, idx); c = nd.center_of_mass(F, lab, idx); return [(float(a), *b) for a, b in zip(m, c) if a > 8]
L.sort(key=lambda c: json.dumps([k['c'] for k in c['rule']['kernels']])); groups = {}; [groups.setdefault(json.dumps([[k['c'], k['gn']] for k in c['rule']['kernels']]), []).append(c) for c in L]; done = 0
y, x = np.mgrid[:N, :N]; keep = mx.array((np.minimum(np.minimum(x, N - 1 - x), np.minimum(y, N - 1 - y)) >= 8).astype(np.float32)); rim = lambda b: min(b[1], b[2], N - b[1], N - b[2]); res = []
for G in groups.values():
    for a in range(0, len(G), SIZE):
        J = G[a:a + SIZE]; C = J[0]['rule']['C']; Z = np.zeros((len(J), C, N, N), np.float32); ks = J[0]['rule']['kernels']; tot = np.zeros((len(J), C)); rng = np.random.default_rng(11)
        for z, c, t in zip(Z, J, tot):
            for k in c['rule']['kernels']: t[k['c'][1]] += k['h']
            for q, p in enumerate(c['cells']): P = np.array(p['data'], np.float32).reshape(p['h'], p['w']); P = np.clip(P * (1 + NOISE * rng.normal(size=P.shape)), 0, 1) if NOISE else P; y0, x0 = (N - p['h']) // 2, (N - p['w']) // 2; z[q, y0:y0 + p['h'], x0:x0 + p['w']] = P
        S = []
        for q, k in enumerate(ks): e = [c['rule']['kernels'][q] for c in J]; S.append((mx.array(np.stack([kernel(v, c['rule']['R']) for v, c in zip(e, J)])), k['c'][0], k['c'][1], f3([v['m'] for v in e]), f3([v['s'] for v in e]), k['gn'], f3([v['h'] / t[v['c'][1]] for v, t in zip(e, tot)])))
        dt = mx.array(np.array([1 / c['rule']['T'] for c in J], np.float32)[:, None, None, None]); mx.eval([v for s in S for v in s if isinstance(v, mx.array)]); Z = mx.array(Z); out = [[] for _ in J]; before = [[] for _ in J]
        @mx.compile
        def step(Z):
            F = mx.fft.rfft2(Z); D = [0] * C
            for K, i, o, m, s, gn, h in S: u = mx.fft.irfft2(F[:, i] * K, s=(N, N)); d = mx.square((u - m) / s); D[o] = D[o] + h * (2 * mx.square(mx.square(mx.maximum(1 - d / 9, 0))) - 1 if gn == 1 else 2 * mx.exp(-d / 2) - 1 if gn == 2 else mx.where(d <= 1, 1., -1.))
            return mx.clip(Z + mx.stack(D, 1) * dt, 0, 1) * keep
        steps = int(BEATS * max(c['beat'] for c in J) * 5)
        for t in range(steps):
            Z = step(Z); (t % EV == EV - 1) and mx.eval(Z)
            if t % EV == EV - 1:
                A = np.array(Z[:, 0])
                for i, c in enumerate(J):
                    B = seen(A[i])
                    for b in B:
                        was = min(before[i], key=lambda q: np.hypot(q[1] - b[1], q[2] - b[2]), default=None)
                        if rim(b) < MARGIN and was and rim(was) >= MARGIN: out[i].append((round(t / 5 / c['beat'], 3), round(b[0] / c['mass'], 2), round(float(np.degrees(np.arctan2(b[1] - was[1], b[2] - was[2]))), 1), round(b[1], 2), round(b[2], 2), t + 1))
                    before[i] = B
        mass = np.array(Z.sum((2, 3)))
        for i, c in enumerate(J): res.append({k: v for k, v in c.items() if k not in ('cells',)} | dict(events=out[i], left=[round(b[0] / c['mass'], 2) for b in before[i]], end=[round(float(v), 1) for v in mass[i]], noise=NOISE, dish=N))
        done += len(J); json.dump(res, open(OUT, 'w')); print(done, 'of', len(L), round(time.time() - t0), 's', flush=True)
