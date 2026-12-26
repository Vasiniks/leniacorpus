"""A long watch of many creatures at once: python3 tools/longevity.py [seconds]   See tools/longevity.js.
Each starts shaken by 1%, so that a balance too fine to last gives way. Its mean mass and size over the last 40 units must be within 15% of what they were after 60 units,
the limits of the creature test, and it must neither die nor fill the dish on the way. Reads work/long-in.json, writes work/long-out.jsonl."""
import json, os, sys, time
import numpy as np, mlx.core as mx
SECS = float(sys.argv[1]) if len(sys.argv) > 1 else 1e9; UNITS, AFTER, SPAN, DRIFT = 1000, 60, 40, .15; OUT = 'work/long-out.jsonl'
have = {json.loads(l)['id'] for l in open(OUT)} if os.path.exists(OUT) else set(); todo = [c for c in json.load(open('work/long-in.json')) if c['id'] not in have]; rng = np.random.default_rng(1)
def core_(kn, r):
    if kn == 1: return (4 * r * (1 - r)) ** 4
    q = r * (1 - r)
    if kn == 2: return np.where(q > 1e-9, np.exp(4 - 1 / np.maximum(q, 1e-9)), 0)
    return np.where((r >= .25) & (r <= .75), 1., 0) if kn == 3 else np.where(r < .25, .5, np.where(r <= .75, 1., 0))
def kernel(k, R, N):  # as kernelGrid in src/core.js
    x = np.fft.fftfreq(N) * N; r = np.hypot(x[:, None], x[None]) / R / k['r']; b = np.array(k['b'], float); q = len(b) * r; i = np.minimum(np.floor(q), len(b) - 1).astype(int); v = np.where(r < 1, core_(k['kn'], np.minimum(q - i, 1)) * b[i], 0); return np.maximum(v, 0) / v.sum()
groups = {}
for c in todo: groups.setdefault((c['N'], c['T'], c['C']), []).append(c)
batches = []
for (N, T, C), L in groups.items():
    L.sort(key=lambda c: len(c['kernels'])); size = max(4, int(96 * (128 / N) ** 2 / max(1, C / 2))); batches += [((N, T, C), L[a:a + size]) for a in range(0, len(L), size)]
batches.sort(key=lambda b: b[0][1] * len(b[1][-1]['kernels']) * (b[0][0] / 128) ** 2 * len(b[1])); t0, n = time.time(), 0; print(len(todo), 'creatures in', len(batches), 'batches', flush=True); f1 = lambda a: mx.array(np.asarray(a, np.float32)[:, None, None])
for (N, T, C), L in batches:
    if time.time() - t0 > SECS: break
    B, K = len(L), max(len(c['kernels']) for c in L); Z = np.zeros((B, C, N, N), np.float32); total = np.zeros((B, C))
    for i, c in enumerate(L):
        for k in c['kernels']: total[i, k['c'][1]] += k['h']
        step3 = all(k['gn'] == 3 for k in c['kernels'])
        for q, p in enumerate(c['cells'][:C]):
            if not p['w']: continue
            P = np.array(p['P'], float).reshape(p['h'], p['w']); P = P if step3 else np.clip(P * (1 + .01 * rng.normal(size=P.shape)), 0, 1); y, x = (N - p['h']) // 2, (N - p['w']) // 2; Z[i, q, y:y + p['h'], x:x + p['w']] = P
    S = []
    for q in range(K):
        ks = [c['kernels'][q] if q < len(c['kernels']) else None for c in L]; F = mx.fft.rfft2(mx.array(np.stack([kernel(k, c['R'], N) if k else np.zeros((N, N)) for k, c in zip(ks, L)]).astype(np.float32))); w = np.zeros((B, C), np.float32)
        for i, k in enumerate(ks):
            if k: w[i, k['c'][1]] = k['h'] / max(total[i, k['c'][1]], 1e-9)
        S.append((F, mx.array(np.array([k['c'][0] if k else 0 for k in ks]))[:, None, None, None], *[f1([k[a] if k else 1. for k in ks]) for a in ('m', 's')], f1([k['gn'] if k else 1 for k in ks]), mx.array(w)[:, :, None, None]))
    mx.eval([v for s in S for v in s]); Z = mx.array(Z)
    @mx.compile
    def step(Z):
        F = mx.fft.rfft2(Z); D = 0
        for K_, src, m, s, gn, w in S:
            U = mx.fft.irfft2(mx.take_along_axis(F, src, 1)[:, 0] * K_, s=(N, N)); d = mx.square(U - m); g = mx.where(gn == 1, 2 * mx.square(mx.square(mx.maximum(1 - d / (9 * s * s), 0))) - 1, mx.where(gn == 2, 2 * mx.exp(-d / (2 * s * s)) - 1, mx.where(mx.abs(U - m) <= s, 1., -1.))); D = D + w * g[:, None]
        return mx.clip(Z + D / T, 0, 1)
    R = np.array([c['R'] for c in L], float); th = 2 * np.pi * np.arange(N) / N; res = [None] * B; first = [None] * B; hist = np.zeros((UNITS + 1, B, 2)); g = 0; ref = None
    def spread(p):  # variance about the circular mean, for each row of a projection
        c = np.arctan2(p @ np.sin(th), p @ np.cos(th)) * N / 2 / np.pi; d = np.arange(N)[None] - c[:, None]; d -= N * np.round(d / N); m = np.maximum(p.sum(1), 1e-9); return (p * d * d).sum(1) / m
    def gap(o):  # widest empty stretch round the dish
        out = np.full(len(o), N)
        for i, r in enumerate(o):
            at = np.nonzero(r)[0]
            if len(at): out[i] = (np.diff(np.append(at, at[0] + N)) - 1).max()
        return out
    for t in range(1, UNITS + 1):
        while g < round(t * T): Z = step(Z); g += 1; (g % 10 == 0) and mx.eval(Z)
        A = Z.sum(1); a, b, ox, oy = A.sum(1), A.sum(2), (A > .002).any(1), (A > .002).any(2); mx.eval(Z, a, b, ox, oy); a, b = np.array(a, float), np.array(b, float); m = a.sum(1) / R ** 2; hist[t, :, 0] = m; hist[t, :, 1] = np.sqrt(spread(a) + spread(b)) / R
        room = np.minimum(gap(np.array(ox)), gap(np.array(oy))) / R if t > 20 and t % 5 == 0 else None
        for i in range(B):
            if res[i]: continue
            if not m[i] > .01: res[i] = dict(ok=False, why='dies', at=t)
            elif room is not None and room[i] < 1: res[i] = dict(ok=False, why='spreads', at=t)
        if t == AFTER: ref = hist[t - SPAN + 1:t + 1].mean(0)
        if t > AFTER and t % 5 == 0:
            now = hist[t - SPAN + 1:t + 1].mean(0); d = np.abs(now / np.maximum(ref, 1e-9) - 1).max(1)
            for i in range(B):
                if not res[i] and not first[i] and d[i] > DRIFT: first[i] = dict(at=t)
        if all(res): break
    end = np.array(Z); last = hist[max(1, t - SPAN + 1):t + 1].mean(0)
    with open(OUT, 'a') as out:
        for i, c in enumerate(L):
            r = res[i] or (dict(ok=False, why='changes', at=first[i]['at'], ends=[round(float(v), 2) for v in last[i] / ref[i]]) if first[i] else dict(ok=True))
            if res[i] and first[i]: r['at'] = min(r['at'], first[i]['at'])
            if r['ok']: r.update(N=N, R=c['R'], end=[dict(w=N, h=N, P=np.round(e, 2).ravel().tolist()) for e in end[i]])
            out.write(json.dumps(dict(id=c['id'], mark=c['mark'], **r)) + '\n')
    n += B; print(int(time.time() - t0), 's', n, 'of', len(todo), 'N', N, 'T', T, 'C', C, 'K', K, '| last' , sum(not r and not f for r, f in zip(res, first)), 'of', B, flush=True)
