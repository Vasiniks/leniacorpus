"""Build glider guns from two channels: a steady, rhythmic creature drives a channel that can carry gliders, and never feels them.
   So the source cannot swell or starve, which is what spoiled every firing pattern found before.
   python3 tools/gunpair.py <seconds> <seed>   Needs work/gunparts.json. Results: work/gunpair-<seed>.json
   Each coupling kernel is balanced to add exactly nothing where the source is not felt, so a glider that gets away obeys its own rule.
   Time here runs at the glider's own pace: one step is 1/5. The source runs `slow` times slower. gunpair-check.js turns that into an ordinary rule,
   with T = 5 / (1 + h1 + h2) and a brake: a kernel so broad that it adds nothing and only takes up weight in the source's average."""
import os, sys, time, json, numpy as np, mlx.core as mx
secs, seed, ROUND = float(sys.argv[1]), int(sys.argv[2]), 'round' in sys.argv  # round: only sources that swim in circles, whose body is copied into the glider's channel
R = int(os.environ.get('GRID', 13)); FINE = R / 13  # GRID=20 draws everything on a grid about 1.5 times as fine
N, T, B, UNITS, WARM = int((160 if ROUND else 128) * (1 if R == 13 else np.ceil(FINE * 8) / 8)), 5, 96 if ROUND else 128, 260, 40
TIE = 3 * np.sqrt(1 - .5 ** .25)  # m = TIE * s makes the growth at zero exactly zero
rng = np.random.default_rng(seed); parts = json.load(open('work/gunparts.json')); S = parts['sources']; G = [g for g in parts['gliders'] if g['mass'] < 260]; [g.update(mass=g['mass'] * FINE ** 2) for g in G]; FAST = [i for i, g in enumerate(G) if g['v'] > .18]; BEAT = np.array([x['beat'] for x in S]) + .01; BEAT = np.minimum(BEAT, .1) * np.where([x['period'] > 0 for x in S], 2, 1); BEAT = np.array([float('round' in x) for x in S]) if ROUND else BEAT * [float('round' not in x) for x in S]; BEAT = BEAT / BEAT.sum(); out = f'work/gunpair-{seed}.json'
yy, xx = np.mgrid[:N, :N]; dist = np.hypot((xx + N // 2) % N - N // 2, (yy + N // 2) % N - N // 2) / R; ring = np.minimum(np.minimum(xx, N - 1 - xx), np.minimum(yy, N - 1 - yy))
OPEN, WIDE, OUT = (mx.array(v.astype(np.float32)) for v in (ring >= 6, ring >= 16, (ring >= 16) & (np.hypot(xx - N / 2, yy - N / 2) > (3.7 if ROUND else 2.7) * R)))
D = mx.array(dist.astype(np.float32)); e4 = lambda v: mx.array(np.asarray(v)[..., None, None].astype(np.float32))

def kernel(b, r, kn=1):  # b: (..., rings) heights, -1 where there is no ring
    b = np.asarray(b, float); nb = e4((b >= 0).sum(-1)); x = D / e4(r); q = x * nb; i = mx.minimum(mx.floor(q), nb - 1); f = mx.clip(q - i, 1e-6, 1 - 1e-6)
    c = mx.square(mx.square(4 * f * (1 - f))) if kn == 1 else mx.exp(4 - 1 / (f * (1 - f)))
    k = mx.where(x < 1, c * sum(e4(np.maximum(b[..., j], 0)) * (i == j) for j in range(b.shape[-1])), 0.); return k / k.sum((-1, -2), keepdims=True)
# A bank of single rings, one for each size, ring count and place. Every coupling kernel is a mix of these, so the source is transformed once for the whole batch.
SIZES = np.array([.4, .55, .7, .85, 1., .17, .27]); SLOT = {}; bank = []
for a, r_ in enumerate(SIZES):
    for nb in (1, 2, 3):
        for i in range(nb): b_ = -np.ones(3); b_[:nb] = 0; b_[i] = 1; raw = kernel(b_, r_); SLOT[a, nb, i] = len(bank); bank.append(raw)
AREA = []  # how much each ring weighs before it is scaled to one
for a, r_ in enumerate(SIZES):
    for nb in (1, 2, 3):
        for i in range(nb): x = dist / r_ * nb; f_ = x - i; AREA.append(float(np.where((x >= i) & (x < i + 1) & (dist < r_), (4 * f_ * (1 - f_)) ** 4, 0).sum()))
BANK = mx.fft.rfft2(mx.stack(bank)); mx.eval(BANK)
def mix(b, a):  # (n, 2, 3) ring heights and (n, 2) sizes to (2n, bank) weights
    n = len(b); W = np.zeros((n, 2, len(bank)), np.float32)
    for j in range(n):
        for k in range(2):
            nb = int((b[j, k] >= 0).sum())
            for i in range(nb): c = SLOT[int(a[j, k]), nb, i]; W[j, k, c] = b[j, k, i] * AREA[c]
    return mx.array((W / W.sum(-1, keepdims=True)).reshape(2 * n, -1))
def bump(U, m, s, gn): return 2 * mx.square(mx.square(mx.maximum(1 - mx.square((U - m) / s) / 9, 0))) - 1 if gn == 1 else 2 * mx.exp(-mx.square((U - m) / s) / 2) - 1
def own(p): return [(mx.fft.rfft2(kernel(k['b'], k['r'], k['kn'])), k['m'], k['s'], k['h'], k['gn']) for k in p['k']]
def grow(F, ks, a=1, b=1): return sum(h * bump(mx.fft.irfft2(F * K, s=(N, N)), m * a, s * b, gn) for K, m, s, h, gn in ks)
def finer(P):  # the same body with more cells, by the same rule as resample() in src/core.js: the middle stays the middle
    h, w = (max(1, round(v * FINE)) + 2 for v in P.shape); y, x = ((np.arange(n) - (n - 1) / 2) / FINE + (m - 1) / 2 for n, m in zip((h, w), P.shape)); Q = np.pad(P, 1); y, x = np.clip(y + 1, 0, P.shape[0] + 1), np.clip(x + 1, 0, P.shape[1] + 1); a, b = np.minimum(y.astype(int), P.shape[0]), np.minimum(x.astype(int), P.shape[1]); f, g = (y - a)[:, None], (x - b)[None]
    return ((1 - f) * ((1 - g) * Q[a][:, b] + g * Q[a][:, b + 1]) + f * ((1 - g) * Q[a + 1][:, b] + g * Q[a + 1][:, b + 1])).astype(np.float32)
def put(p, y=N / 2, x=N / 2, turn=0, flip=False):
    P = np.array(p['P'], np.float32).reshape(p['h'], p['w']); P = finer(P) if R != 13 else P; P = np.rot90(P, turn); P = P[::-1] if flip else P; A = np.zeros((N, N), np.float32)
    a, b = np.clip(int(y - P.shape[0] / 2), 0, N - P.shape[0]), np.clip(int(x - P.shape[1] / 2), 0, N - P.shape[1]); A[a:a + P.shape[0], b:b + P.shape[1]] = P; return A
def begin(g):  # an empty dish, or a glider or two near the source. Large random patches fill the dish under many glider rules, with or without a source
    A = np.zeros((B, N, N), np.float32)
    for i in range(B):
        for _ in range(rng.integers(0, 3)): A[i] += put(g, N / 2 + rng.normal() * R * 1.2, N / 2 + rng.normal() * R * 1.2, rng.integers(4), rng.random() < .5)
    return np.clip(A, 0, 1)
def fresh(n):
    nb = rng.choice([1, 2, 3], (n, 2), p=[.45, .35, .2]); b = rng.random((n, 2, 3)); b[np.arange(n)[:, None], np.arange(2)[None], rng.integers(0, nb)] = 1; b = np.where(np.arange(3) < nb[..., None], b, -1)
    q = dict(b=b, m=np.exp(rng.uniform(np.log(.02), np.log(.6), (n, 2))), h=np.stack([np.exp(rng.uniform(np.log(.7), np.log(5), n)), np.exp(rng.uniform(np.log(.1), np.log(4), n))], 1), r=np.stack([rng.integers(5, 7, n) if ROUND else rng.integers(0, 7, n), rng.integers(0, 7, n)], 1), g=np.exp(rng.normal(size=(n, 2)) * [.02, .05]))  # g: small changes of the glider's own m and s
    if ROUND:  # copying: one narrow kernel, so its strength and threshold are nearly all there is to try. A second kernel only sometimes
        q['b'][:, 0] = [1, -1, -1]; q['m'][:, 0] = rng.uniform(.06, .9, n); q['h'][:, 0] = np.exp(rng.uniform(np.log(.25), np.log(4), n)); q['h'][rng.random(n) < .65, 1] = .02
    return q
def child(e):
    g = rng.choice([.01, .04, .12]); q = {k: np.array(v, float) for k, v in e.items()}
    q['m'] *= np.exp(g * rng.normal(size=2)); q['h'] = np.clip(q['h'] * np.exp(2 * g * rng.normal(size=2)), .02, 8); q['r'] = np.clip(q['r'] + (rng.random(2) < .15) * rng.choice([-1, 1], 2), 0, len(SIZES) - 1)
    q['g'] = np.clip(q['g'] * np.exp(g * rng.normal(size=2) * [.1, .3]), .85, 1.15); j = (q['b'] >= 0) & (rng.random((2, 3)) < .5); q['b'] = np.where(j, np.clip(q['b'] + 2 * g * rng.normal(size=(2, 3)), 0, 1), q['b']); return q
PLACE = {}
def place(s):  # where to start the source so that its circle is centred, and how far from the middle it then reaches, in cells
    if (s['id'], s['f']) in PLACE: return PLACE[s['id'], s['f']]
    ks = own(s); Z = mx.array(put(s))[None]; F = []
    for t in range(120 * T):
        Z = mx.clip(Z + grow(mx.fft.rfft2(Z), ks) / T, 0, 1)
        if t % T == T - 1: F.append(Z[0]); mx.eval(Z)
    F = np.array(mx.stack(F)); w = F.sum((1, 2))[60:]
    if w.min() < .6 * s['mass'] or w.max() > 1.5 * s['mass']: PLACE[s['id'], s['f']] = (0, 0, 1e9); return PLACE[s['id'], s['f']]  # it does not survive the coarser step
    F = F > .05; ys, xs = np.nonzero(F.any(0)); dy, dx = N / 2 - (ys.min() + ys.max()) / 2, N / 2 - (xs.min() + xs.max()) / 2; PLACE[s['id'], s['f']] = (dy, dx, float(np.hypot(ys + dy - N / 2, xs + dx - N / 2).max())); return PLACE[s['id'], s['f']]
def run(s, g, slow, p, A):
    ks, kg = own(s), own(g); W = mix(p['b'], p['r']); m = e4(p['m']); sg = m / TIE; gm, gs = (mx.array(p['g'][:, i, None, None].astype(np.float32)) for i in (0, 1)); h = e4(p['h']); dy, dx, _ = place(s); Z = mx.array(put(s, N / 2 + dy, N / 2 + dx))[None]; A = mx.array(A)
    @mx.compile
    def step(A, Z, lost, drive):
        FZ = mx.fft.rfft2(Z); a = mx.clip(A + (grow(mx.fft.rfft2(A), kg, gm, gs) + drive) / T, 0, 1); z = mx.clip(Z + grow(FZ, ks) / T / slow, 0, 1); return a * OPEN, z, lost + (a * (1 - OPEN)).sum((1, 2))
    @mx.compile
    def push(Z):
        FZ = mx.fft.rfft2(Z); return (h * bump((W @ mx.fft.irfft2(FZ * BANK, s=(N, N)).reshape(len(bank), -1)).reshape(B, 2, N, N), m, sg, 1)).sum(1)
    lost = mx.zeros(B); L = []
    for t in range(UNITS):
        for i in range(T):
            if (t * T + i) % 2 == 0: drive = push(Z)  # it changes slowly, so every other step will do for a search
            A, Z, lost = step(A, Z, lost, drive)
        if t % 3 == 2: lost = lost + (A * (1 - WIDE)).sum((1, 2)); A = A * WIDE
        L.append(mx.stack([lost, A.sum((1, 2)), (A * OUT).sum((1, 2))]))
        if t % 5 == 4: mx.eval(A, Z, *L[-5:])
        if t == 119 and not (np.array(L[-1][0] - L[WARM][0]) > .4 * g['mass']).any(): break  # nothing has left in any of these dishes
    return np.array(mx.stack(L)), np.array(A), np.array(Z[0])
def shots(lost, M):  # mass going over the edge in one lump, in glider masses
    d = np.diff(lost, prepend=0); on = d > .01 * M; ev, t = [], 0
    while t < len(d):
        if on[t]:
            e = t
            while e + 1 < len(d) and on[e + 1:e + 5].any(): e += 1
            ev.append((t, d[t:e + 1].sum() / M)); t = e + 1
        else: t += 1
    return ev
def trips(far, M):  # how often something goes out past the source's reach and is gone again
    n, out_ = 0, False
    for v in far:
        if not out_ and v > .5 * M: out_ = True
        elif out_ and v < .15 * M: out_ = False; n += 1
    return n
if __name__ == '__main__':
    roots, hits, t0, last, tried = {}, [], time.time(), time.time(), 0
    while time.time() - t0 < secs:
        live = sorted((k for k in roots if roots[k]['best'] > 1.5), key=lambda k: -roots[k]['best'] / (1 + .03 * roots[k]['n']))
        key = live[min(len(live) - 1, int(rng.exponential(5)))] if live and rng.random() < .6 else (int(rng.choice(len(S), p=BEAT)), int(rng.choice(FAST)), float(rng.choice([.8, 1., 1.25, 1.6] if ROUND else [1, 2, 3, 5])))
        s, g = S[key[0]], G[key[1]]
        if place(s)[2] > N / 2 - 16 - 1.1 * R: continue  # its circle comes too near the edge: whatever rides on it would be cut off once a lap and pass for a shot
        q = roots.setdefault(key, dict(best=0, n=0, pool=[])); q['n'] += 1; M = g['mass']
        L = [child(q['pool'][int(rng.integers(len(q['pool'])))]['p']) if q['pool'] and rng.random() < .75 else None for _ in range(B)]; f = fresh(B); p = {k: np.stack([c[k] if c else f[k][i] for i, c in enumerate(L)]) for k in f}
        log, A, Z = run(s, g, key[2], p, begin(g)); tried += B
        for i in range(B):
            lost, late, far = log[:, 0, i], log[WARM:, 1, i], log[WARM:, 2, i]
            if late.max() > min(.25 * N * N, 12 * M): continue
            ev = [e for e in shots(lost, M) if e[0] > WARM]; good = [e for e in ev if .45 < e[1] < (1.7 if ROUND else 12)]; when = [e[0] for e in good]; gaps = np.diff(when); jit = float(gaps.std() / gaps.mean()) if len(gaps) > 1 else 1.; clean = len(good) / max(1, len(ev))
            sc = (late.min() > .1 * M) * .5 + min(1, float(late.std() / M)) + min(1, float(far.max() / M)) + .7 * min(4, trips(far, M)) + clean * (1.5 * min(len(good), 6) + (4 * max(0, 1 - 3 * jit) if len(gaps) > 1 else 0))
            e = dict(p={k: np.round(v[i], 6).tolist() for k, v in p.items()}, score=float(sc), shots=len(good), jit=jit, clean=clean, gap=float(gaps.mean()) if len(gaps) else 0, size=[round(float(x[1]), 2) for x in good][:8]); q['pool'].append(e); q['best'] = max(q['best'], sc)
            if len(good) >= 3 and clean > .7:
                cells = lambda F: [[int(y), int(x), round(float(F[y, x]), 3)] for y, x in zip(*np.nonzero(F > .004))]; hits.append(dict(e, s=key[0], g=key[1], slow=key[2], T=T, A=cells(A[i]), Z=cells(Z)))
        q['pool'].sort(key=lambda e: -e['score']); q['pool'] = q['pool'][:12]
        if time.time() - last > 30 or time.time() - t0 >= secs:
            last = time.time(); hits.sort(key=lambda h: -h['score']); c = {}; hits = [h for h in hits if c.setdefault((h['s'], h['g'], h['slow']), []).append(1) or len(c[(h['s'], h['g'], h['slow'])]) <= 5][:150]; json.dump(hits, open(out, 'w'))
            print(int(last - t0), 's', tried, 'pairs', len(roots), 'best', [round(roots[k]['best'], 1) for k in sorted(roots, key=lambda k: -roots[k]['best'])[:6]], 'firing pairs', len({(h['s'], h['g'], h['slow']) for h in hits}), *[(S[h['s']]['name'], G[h['g']]['name'], h['shots'], round(h['jit'], 2), round(h['gap'], 1), h['size'][:3]) for h in hits[:3]], flush=True)
