"""Look for glider guns on the GPU: many small dishes at once, each with its own single-channel rule.
   python3 tools/gunhunt.py <seconds> <seed> <kernels> <mode: asym|clip|both>   Results: work/guns-<seed>.json
   asym: A += dt (T(K*A) - A). clip: A = clip(A + dt (2T(K*A) - 1)). T is a Gaussian bump."""
import sys, time, json, os
import pickle, numpy as np, mlx.core as mx
secs, seed, K, mode = float(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
SHIP = mode == 'ship'  # the single-channel glider that Chan's Mother ship fires, plus kernels only dense bodies can feel
WIDE = SHIP or mode == 'wide'  # many broad kernels and coarse steps, the regime of Chan's Mother ship
N, R, DT, B1, B2 = (128, 10, 1 / 1.4, 128, 64) if SHIP else (128, 10, 0.5, 128, 64) if WIDE else (160, 12, 0.1, 192, 96)
rng = np.random.default_rng(seed); out = os.path.join(os.path.dirname(__file__), f'../work/guns-{seed}.json')
yy, xx = np.mgrid[:N, :N]; d = np.hypot((xx + N // 2) % N - N // 2, (yy + N // 2) % N - N // 2) / R
ring = np.minimum(np.minimum(xx, N - 1 - xx), np.minimum(yy, N - 1 - yy))
OPEN = mx.array((ring >= 10).astype(np.float32)); BAND = mx.array(((ring >= 10) & (ring < 24)).astype(np.float32)); IN = mx.array((ring >= 24).astype(np.float32))

DD = mx.array(d.astype(np.float32))
def kernels(b, r):  # b: (n, K, 4) ring heights, -1 where there is no ring; r: (n, K) relative radius
    nb = mx.array((b >= 0).sum(-1).astype(np.float32))[..., None, None]; D = DD / mx.array(r[..., None, None].astype(np.float32)); q = D * nb; i = mx.minimum(mx.floor(q), nb - 1); f = mx.clip(q - mx.floor(q), 1e-6, 1 - 1e-6)
    h = sum(mx.array(np.maximum(b[..., j], 0).astype(np.float32))[..., None, None] * (i == j) for j in range(4)); k = mx.where(D < 1, (mx.exp(4 - 1 / (f * (1 - f))) if WIDE else mx.square(mx.square(4 * f * (1 - f)))) * h, 0.); return k / k.sum((-1, -2), keepdims=True)
def ship(n):
    p = plain(n); f = lambda v: np.broadcast_to(np.array(v), (n, 3)); p['b'][:, :3] = -1; p['b'][:, :3, 0] = 1; p['m'][:, :3], p['s'][:, :3], p['h'][:, :3], p['r'][:, :3] = f([.168, .1, .265]), f([.062, .1495, .0488]), f([.109, .803, .783]), f([.58, .68, .5])
    X = slice(3, K); p['m'][:, X] = rng.uniform(.22, .85, (n, K - 3)); p['s'][:, X] = p['m'][:, X] * rng.uniform(.1, .33, (n, K - 3)); e = rng.uniform(.1, 1, (n, K - 3)); p['h'][:, X] = e / e.sum(1, keepdims=True) * 1.163 * rng.uniform(.9, 1.1, (n, 1)); return p
def fresh(n): return ship(n) if SHIP else plain(n)
def plain(n):
    if WIDE:
        nb = rng.choice([1, 2, 3], (n, K), p=[.6, .3, .1]); b = rng.integers(0, 13, (n, K, 4)) / 12.; b[np.arange(n)[:, None], np.arange(K)[None], rng.integers(0, nb)] = 1; b = np.where(np.arange(4) < nb[..., None], b, -1)
        m = rng.uniform(.1, .6, (n, K)); s = np.maximum(.03, m * np.exp(rng.uniform(np.log(.13), np.log(.6), (n, K)))); h = rng.uniform(.1, 1, (n, K)); w = h / h.sum(1, keepdims=True); bad = ((2 * np.exp(-(m / s) ** 2 / 2) - 1) * w).sum(1) > -.3; s[bad] = m[bad] * .25
        return dict(b=b, m=m, s=s, h=h, r=rng.uniform(.5, 1, (n, K)), a=np.zeros(n, bool))
    nb = rng.choice([1, 2, 3, 4], (n, K), p=[.3, .3, .25, .15]); b = rng.integers(0, 13, (n, K, 4)) / 12.; b[..., 0] = np.where(rng.random((n, K)) < .5, 1, b[..., 0])
    b = np.where(np.arange(4) < nb[..., None], b, -1); top = b.max(-1, keepdims=True); b = np.where(b >= 0, np.where(top > 0, b / np.maximum(top, 1e-9), 1), -1)
    m = np.exp(rng.uniform(np.log(.07), np.log(.65), (n, K))); s = m * np.exp(rng.uniform(np.log(.012), np.log(.24), (n, K))); h = np.where(np.arange(K) == 0, 1., rng.uniform(.1, 1, (n, K))); r = np.where(np.arange(K) == 0, 1., rng.uniform(.4, 1, (n, K)))
    a = np.ones(n, bool) if mode == 'asym' else np.zeros(n, bool) if mode == 'clip' else rng.random(n) < .5
    return dict(b=b, m=m, s=s, h=h, r=r, a=a)
SEEDS = [q for q in json.load(open(os.path.join(os.path.dirname(__file__), '../work/seeds.json'))) if q['K'] <= K and (q['K'] == K or K > 1)]
for q in SEEDS: q['P'] = np.array(q['P'], np.float32).reshape(q['h'], q['w'])
def known(n):  # rules of creatures that move, slightly changed, with their own bodies thrown together or a soup
    ids = rng.integers(0, len(SEEDS), n); b = -np.ones((n, K, 4)); m, s, h, r = np.full((n, K), .1), np.full((n, K), .02), np.zeros((n, K)), np.ones((n, K)); b[..., 0] = 1; A = soup(n)
    for i, j in enumerate(ids):
        q = SEEDS[j]
        for k, z in enumerate(q['k']): b[i, k] = -1; b[i, k, :len(z['b'])] = z['b']; m[i, k], s[i, k], h[i, k], r[i, k] = z['m'], z['s'], z['h'], z['r']
        if rng.random() < .65:
            A[i] = 0; P = q['P']
            for _ in range(rng.integers(1, 5)):
                T = np.rot90(P, rng.integers(4)); T = T[::-1] if rng.random() < .5 else T; T = T * rng.uniform(.8, 1.1); y, x = ((N - np.array(T.shape)) / 2 + rng.normal(size=2) * R * 1.1).astype(int); y, x = np.clip(y, 12, N - T.shape[0] - 12), np.clip(x, 12, N - T.shape[1] - 12); A[i, y:y + T.shape[0], x:x + T.shape[1]] += T
    return mutate(dict(b=b, m=m, s=s, h=h, r=r, a=rng.random(n) < (1 if mode == 'asym' else 0 if mode == 'clip' else .3)), n), np.clip(A, 0, 1), [SEEDS[j]['id'] for j in ids]
def soup(n):
    A = np.zeros((n, N, N), np.float32)
    for i in range(n):
        w = int(R * rng.uniform(2, 5)); c = max(2, int(R * rng.uniform(.25, .9))); g = int(np.ceil(w / c)) + 2; v = rng.random((g, g)) * (rng.random((g, g)) < rng.uniform(.4, .9)) * rng.uniform(.5, 1)
        t = np.arange(w) / c; j = t.astype(int); f = t - j; p = v[j] * (1 - f)[:, None] + v[j + 1] * f[:, None]; p = p[:, j] * (1 - f) + p[:, j + 1] * f
        if rng.random() < .3: p = (p + p[:, ::-1]) / 2
        o = (N - w) // 2; A[i, o:o + w, o:o + w] = p
    return A
@mx.compile
def step(A, F, m, s, h, a):
    U = mx.fft.irfft2(mx.fft.rfft2(A)[:, None] * F, s=(N, N)); T = ((mx.exp(-mx.square((U - m) / s) / 2) if WIDE else mx.square(mx.square(mx.maximum(1 - mx.square((U - m) / s) / 9, 0)))) * h).sum(1)
    return mx.where(a, A + DT * (T - A), mx.clip(A + DT * (2 * T - 1), 0, 1)) * OPEN
def arrays(p):
    e = lambda v: mx.array(v[..., None, None].astype(np.float32)); return mx.fft.rfft2(kernels(p['b'], p['r'])), e(p['m']), e(p['s']), e(p['h'] / p['h'].sum(-1, keepdims=True)), mx.array(p['a'][:, None, None])
def run(A, p, units, rec=False):
    P = arrays(p); A = mx.array(A); log = []
    for t in range(units):
        for _ in range(10): A = step(A, *P)
        if rec: log.append(mx.stack([(A * IN).sum((1, 2)), (A * BAND).sum((1, 2)), ((A > .1) * IN).mean((1, 2))]))
        if t % 2: mx.eval(A, *log[-2:])
    mx.eval(A); return np.array(A), np.array(mx.stack(log)) if rec else None
take = lambda p, i: {k: v[i] for k, v in p.items()}; cat = lambda q: {k: np.concatenate([x[k] for x in q]) for k in q[0]}
def mutate(p, n):  # small changes of the rule; the pattern is whatever the parent had become
    q = take(p, np.arange(n) % len(p['m'])); e = rng.choice([.004, .012, .03], (n, 1)); q['m'] = q['m'] * np.exp(e * rng.normal(size=q['m'].shape)); q['s'] = q['s'] * np.exp(1.5 * e * rng.normal(size=q['s'].shape)); q['h'] = q['h'] * np.exp(3 * e * rng.normal(size=q['h'].shape)); q['r'] = np.clip(q['r'] * np.exp(e * rng.normal(size=q['r'].shape)), .3, 1)
    if SHIP: # leave the glider's own kernels nearly alone
        for v in ('m', 's'): q[v][:, :3] = p[v][np.arange(n) % len(p['m']), :3] * np.exp(.002 * rng.normal(size=(n, 3)))
    j = (q['b'] >= 0) & (rng.random(q['b'].shape) < .3); q['b'] = np.where(j, np.clip(q['b'] + 4 * e[..., None] * rng.normal(size=q['b'].shape), 0, 1), q['b']); return q
def pulses(band):  # each time something enters the empty border band and then leaves it
    top = band.max(); hi, lo = band > max(.5, .25 * top), band < .1 * max(top, 1e-9); state, when = 0, []
    for t in range(len(band)):
        if state == 0 and hi[t]: state = 1; when.append(t)
        elif state and lo[t]: state = 0
    return when, state
gl, sh, hits, wait, tried, t0, last, stat = [], [], [], [], 0, time.time(), time.time(), dict(gliders=0, sheds=0, long=0, fires=0)
for f in sys.argv[5:]:  # carry on from earlier runs
    if os.path.exists(f): q = pickle.load(open(f, 'rb')); gl += q[0]; sh += q[1]
def centre(A):  # put the mass in the middle, so only what really travels reaches the edge
    w = A.astype(np.float64) ** 2; t = 2 * np.pi * np.arange(N) / N; y = np.angle((w.sum(1) * np.exp(1j * t)).sum()); x = np.angle((w.sum(0) * np.exp(1j * t)).sum()); return np.roll(A, (N // 2 - int(round(y * N / 2 / np.pi)), N // 2 - int(round(x * N / 2 / np.pi))), (0, 1))
def add(L, e, cap, each):  # keep the best few of every family
    L.append(e); L.sort(key=lambda x: -x['score']); n = {}; L[:] = [x for x in L if n.setdefault(x['root'], []).append(1) or len(n[x['root']]) <= each][:cap]
while time.time() - t0 < secs:
    c = rng.random(); src = sh if sh and c < .45 else gl if gl and c < .6 else None
    if src:
        w = np.array([e['score'] for e in src]); pick = rng.choice(len(src), B1, p=w / w.sum()); p = mutate(cat([src[i]['p'] for i in pick]), B1); root = [src[i]['root'] for i in pick]; A = soup(B1)
        if src is sh:
            for j, i in enumerate(pick):
                if rng.random() < .5: A[j] = src[i]['A']
    elif c < .97 and not WIDE: p, A, root = known(B1)
    else: p, A, root = fresh(B1), soup(B1), [f'{seed}-{tried + i}' for i in range(B1)]
    tried += B1; A0 = A; A, L = run(A, p, 70, True)
    for i in range(B1):
        inn, band, ar = L[:, 0, i], L[:, 1, i], L[:, 2, i]; when, on = pulses(band); when = [t for t in when if t > 12]
        if ar[12:].max() > .3: continue
        if inn[-1] < .5:
            if when and not on and ar[12:].max() < .1: stat['gliders'] += 1; add(gl, dict(p=take(p, [i]), root=root[i], score=1.), 300, 6)
            continue
        if when: stat['sheds'] += 1; add(sh, dict(p=take(p, [i]), A=A[i], root=root[i], score=(1. + len(when)) * float(np.exp(-20 * ar[-1]))), 200, 8)
        if when or inn[-25:].std() > .01 * inn[-25:].mean(): wait.append((take(p, [i]), centre(A[i]), root[i]))
    while len(wait) >= B2:
        g, wait = wait[:B2], wait[B2:]; p2 = cat([x[0] for x in g]); A2, L = run(np.stack([x[1] for x in g]), p2, 240, True); stat['long'] += B2
        for i in range(B2):
            inn, band, ar = L[:, 0, i], L[:, 1, i], L[:, 2, i]
            if inn.min() < 2 or inn.min() < .3 * inn.mean() or ar.max() > .2: continue
            when, _ = pulses(band)
            base = np.median(inn); when = [t for t in when if inn[t:t + 6].min() > .8 * base]  # the source must stay whole while a shot leaves
            if len(when) < 2 or np.median(inn) < 2.5 * np.median([band[t:t + 8].max() for t in when]): continue
            late = sum(t > 120 for t in when); hold = float(abs(inn[120:].mean() / inn[:120].mean() - 1)); gaps = np.diff(when); jit = float(gaps.std() / gaps.mean()) if len(gaps) > 1 else 9.
            add(sh, dict(p=take(p2, [i]), A=centre(A2[i]), root=g[i][2], score=(4 + 4 * min(late, 8)) * (2 if hold < .25 else .5) * (3 if jit < .15 and len(when) > 3 else 1) * float(np.exp(-20 * ar[120:].mean()))), 200, 8)
            if late >= 2 and len(when) >= 4 and hold < .4:
                stat['fires'] += 1; add(hits, dict(root=g[i][2], score=-(jit + hold + 5 * float(ar[120:].mean())), pulses=len(when), jit=jit, hold=hold, area=float(ar.mean()), gap=float(gaps.mean()), asym=bool(p2['a'][i]), wide=WIDE, T=1 / DT, kernels=[dict(b=[round(float(v), 5) for v in p2['b'][i, k] if v >= 0], m=float(p2['m'][i, k]), s=float(p2['s'][i, k]), h=float(p2['h'][i, k]), r=float(p2['r'][i, k])) for k in range(K)], A=[round(float(v), 3) for v in centre(A2[i]).ravel()]), 120, 5)
    if time.time() - last > 60: last = time.time(); json.dump(hits, open(out, 'w')); pickle.dump((gl, sh), open(out.replace('.json', '.pkl'), 'wb')); print(int(last - t0), 's', tried, stat, 'glider rules', len({e['root'] for e in gl}), 'shedding', len({e['root'] for e in sh}), 'hits', len({h['root'] for h in hits}), flush=True)
json.dump(hits, open(out, 'w')); pickle.dump((gl, sh), open(out.replace('.json', '.pkl'), 'wb')); print('done', tried, stat, 'glider rules', len({e['root'] for e in gl}), 'asym', len({e['root'] for e in gl if e['p']['a'][0]}), 'shedding', len({e['root'] for e in sh}))
best = {}; [best.setdefault(h['root'], h) for h in hits]
for h in list(best.values())[:25]: print(h['root'], 'asym' if h['asym'] else 'clip', 'pulses', h['pulses'], 'jit', round(h['jit'], 2), 'gap', round(h['gap'], 1), 'hold', round(h['hold'], 2), 'area', round(h['area'], 3), [(k['b'], round(k['m'], 3), round(k['s'], 3)) for k in h['kernels']][:2])
