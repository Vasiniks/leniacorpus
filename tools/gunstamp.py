"""Build glider guns from three channels, like a printing press: a creature that swims in a circle (hammer) passes a creature that sits still (anvil),
   and only where both are felt does anything grow in the third channel (paper). So a blob is stamped once a lap and then let go.
   python3 tools/gunstamp.py <seconds> <seed> [hammer:anvil:glider:slow to stay with one press]   Needs work/gunparts.json with anvils. Results: work/gunstamp-<seed>.json
   Neither can start growth alone: the empty paper pulls at -1, hammer and anvil push at most h1 < 1 and h2 < 1, and h1 + h2 > 1."""
import sys, time, json, os
ARGS = sys.argv[:]; sys.argv = [ARGS[0], '0', ARGS[2], 'round']; sys.path.insert(0, os.path.dirname(__file__))
from gunpair import *
from gunpair import trips
secs, seed, STAY = float(ARGS[1]), int(ARGS[2]), ARGS[3] if len(ARGS) > 3 else None; out = f'work/gunstamp-{seed}.json'; ANV = parts['anvils']; HAM = [i for i, s in enumerate(S) if 'round' in s]; UNITS = 280; MASS = .05
FIELD = {}
def anvil(i):  # its settled body, and what each ring of the bank sees of it
    if i not in FIELD:
        ks = own(ANV[i]); Z = mx.array(put(ANV[i]))[None]
        for t in range(40 * T): Z = mx.clip(Z + grow(mx.fft.rfft2(Z), ks) / T, 0, 1); (t % 20 == 19) and mx.eval(Z)
        FIELD[i] = np.array(Z[0]), np.array(mx.fft.irfft2(mx.fft.rfft2(Z) * BANK, s=(N, N))) if float(Z.sum()) > .5 * ANV[i]['mass'] else None
    return FIELD[i]
def fresh(n, reach):
    nb = rng.choice([1, 2, 3], (n, 2), p=[.7, .2, .1]); b = rng.random((n, 2, 3)); b[np.arange(n)[:, None], np.arange(2)[None], rng.integers(0, nb)] = 1; b = np.where(np.arange(3) < nb[..., None], b, -1)
    h = rng.uniform(.5, .98, (n, 2)); low = h.sum(1) < 1.15; h[low] = rng.uniform(.75, .98, (int(low.sum()), 2)); a = rng.uniform(0, 2 * np.pi, n); d = rng.uniform(0, reach + .9 * R, n)
    return dict(b=b, m=np.exp(rng.uniform(np.log(.04), np.log(.7), (n, 2))), h=h, r=rng.choice([0, 1, 2, 5, 6], (n, 2)), g=np.exp(rng.normal(size=(n, 2)) * [.015, .04]), at=np.stack([d * np.sin(a), d * np.cos(a)], 1))
def child(e):
    g = rng.choice([.01, .04, .12]); q = {k: np.array(v, float) for k, v in e.items()}; q['m'] *= np.exp(g * rng.normal(size=2)); q['h'] = np.clip(q['h'] * np.exp(g * rng.normal(size=2)), .2, .98); q['r'] = np.clip(q['r'] + (rng.random(2) < .1) * rng.choice([-1, 1], 2), 0, len(SIZES) - 1); q['at'] = q['at'] + g * 2 * R * rng.normal(size=2)
    q['g'] = np.clip(q['g'] * np.exp(g * rng.normal(size=2) * [.1, .3]), .85, 1.15); j = (q['b'] >= 0) & (rng.random((2, 3)) < .5); q['b'] = np.where(j, np.clip(q['b'] + 2 * g * rng.normal(size=(2, 3)), 0, 1), q['b']); return q
def run(s, v, g, slow, p, units=UNITS):
    ks, kg = own(s), own(g); W = np.array(mix(p['b'], p['r'])).reshape(B, 2, -1); W1 = mx.array(W[:, 0]); U2 = np.einsum('nk,kyx->nyx', W[:, 1], anvil(v)[1]); f = lambda q: mx.array(np.asarray(q)[:, None, None].astype(np.float32))
    for i in range(B): U2[i] = np.roll(U2[i], (int(round(p['at'][i, 0])), int(round(p['at'][i, 1]))), (0, 1))
    m1, m2, h1, h2, gm, gs = (f(q) for q in (p['m'][:, 0], p['m'][:, 1], p['h'][:, 0], p['h'][:, 1], p['g'][:, 0], p['g'][:, 1])); still = h2 * bump(mx.array(U2.astype(np.float32)), m2, m2 / TIE, 1); dy, dx, _ = place(s); Z = mx.array(put(s, N / 2 + dy, N / 2 + dx))[None]; A = mx.zeros((B, N, N))
    @mx.compile
    def step(A, Z, lost, drive):
        a = mx.clip(A + (grow(mx.fft.rfft2(A), kg, gm, gs) + drive) / T, 0, 1); z = mx.clip(Z + grow(mx.fft.rfft2(Z), ks) / T / slow, 0, 1); return a * OPEN, z, lost + (a * (1 - OPEN)).sum((1, 2))
    @mx.compile
    def push(Z): return still + h1 * bump((W1 @ mx.fft.irfft2(mx.fft.rfft2(Z) * BANK, s=(N, N)).reshape(len(bank), -1)).reshape(B, N, N), m1, m1 / TIE, 1)
    lost = mx.zeros(B); L = []
    for t in range(units):
        for i in range(T):
            if (t * T + i) % 2 == 0: drive = push(Z)
            A, Z, lost = step(A, Z, lost, drive)
        if t % 3 == 2: lost = lost + (A * (1 - WIDE)).sum((1, 2)); A = A * WIDE
        L.append(mx.stack([lost, A.sum((1, 2)), (A * OUT).sum((1, 2))]))
        if t % 5 == 4: mx.eval(A, Z, *L[-5:])
        if t == 129 and not (np.array(L[-1][0]) > .4 * g['mass']).any(): break
    return np.array(mx.stack(L)), np.array(A), np.array(Z[0])
if __name__ == '__main__':
    roots, hits, t0, last, tried = {}, [], time.time(), time.time(), 0
    def judge(key, q, p, log, A, Z, least):
        M = G[key[2]]['mass']
        for i in range(B):
            lost, mass, far = log[:, 0, i], log[:, 1, i], log[:, 2, i]
            if mass.max() > 8 * M: continue
            ev = [e for e in shots(lost, M) if e[1] > MASS and e[0] > WARM / 2]; good = [e for e in ev if .7 < e[1] < 1.45]; when = [e[0] for e in good]; gaps = np.diff(when); jit = float(gaps.std() / gaps.mean()) if len(gaps) > 1 else 1.; clean = len(good) / max(1, len(ev))
            sc = min(1, float(mass.max() / M)) * .5 + min(1, float(mass.std() / M)) + min(1, float(far.max() / M)) + .5 * min(4, trips(far, M)) + clean * (1.5 * min(len(good), 6 if least < 5 else 20) + (4 * max(0, 1 - 3 * jit) if len(gaps) > 1 else 0))
            e = dict(p={k: np.round(v[i], 6).tolist() for k, v in p.items()}, score=float(sc), shots=len(good), jit=jit, clean=clean, gap=float(gaps.mean()) if len(gaps) else 0, size=[round(float(x[1]), 2) for x in good][:8]); q['pool'].append(e); q['best'] = max(q['best'], float(sc))
            if len(good) >= least and clean > .7:
                cells = lambda F: [[int(y), int(x), round(float(F[y, x]), 3)] for y, x in zip(*np.nonzero(F > .004))]; an = np.roll(anvil(key[1])[0], (int(round(p['at'][i, 0])), int(round(p['at'][i, 1]))), (0, 1)); hits.append(dict(e, s=key[0], v=key[1], g=key[2], slow=key[3], T=T, A=cells(A[i]), Z=cells(Z), V=cells(an)))
    def note():
        K = lambda h: (h['s'], h['v'], h['g'], h['slow']); hits.sort(key=lambda h: -h['score']); c = {}; hits[:] = [h for h in hits if c.setdefault(K(h), []).append(1) or len(c[K(h)]) <= 5][:150]; json.dump(hits, open(out, 'w'))
        print(int(time.time() - t0), 's', tried, 'presses', len(roots), 'best', [round(roots[k]['best'], 1) for k in sorted(roots, key=lambda k: -roots[k]['best'])[:6]], 'firing', len({K(h) for h in hits}), *[(S[h['s']]['name'], ANV[h['v']]['name'], G[h['g']]['name'], h['slow'], h['shots'], round(h['jit'], 3), round(h['gap'], 1), h['size'][:4]) for h in hits[:3]], flush=True)
    while time.time() - t0 < secs:
        live = sorted((k for k in roots if roots[k]['best'] > 1.5), key=lambda k: -roots[k]['best'] / (1 + .03 * roots[k]['n']))
        if STAY: a, b_, c_, d_ = STAY.split(':'); key = (int(a), int(b_), int(c_), float(d_))
        else: key = live[min(len(live) - 1, int(rng.exponential(4)))] if live and rng.random() < .6 else (int(rng.choice(HAM)), int(rng.integers(len(ANV))), int(rng.choice(FAST)), float(rng.choice([1., 1.5, 2.2, 3.3])))
        s, g = S[key[0]], G[key[2]]; reach = place(s)[2]
        if reach > N / 2 - 16 - .5 * R or anvil(key[1])[1] is None: continue
        q = roots.setdefault(key, dict(best=0, n=0, pool=[])); q['n'] += 1; M = g['mass']; L = [child(q['pool'][int(rng.integers(len(q['pool'])))]['p']) if q['pool'] and rng.random() < .75 else None for _ in range(B)]; f = fresh(B, reach); p = {k: np.stack([c[k] if c else f[k][i] for i, c in enumerate(L)]) for k in f}
        log, A, Z = run(s, key[1], g, key[3], p); tried += B
        judge(key, q, p, log, A, Z, 3)
        q['pool'].sort(key=lambda e: -e['score']); q['pool'] = q['pool'][:12]
        if time.time() - last > 60: last = time.time(); note()
    # Watch the best presses four times as long: a slow hammer makes only two or three laps in the first look.
    for key in sorted((k for k in roots if roots[k]['best'] > 3), key=lambda k: -roots[k]['best'])[:8]:
        q = roots[key]; top = q['pool'][:12]; L = [top[i % len(top)]['p'] if i < len(top) else child(top[i % len(top)]['p']) for i in range(B)]; p = {k: np.stack([np.array(e[k], float) for e in L]) for k in L[0]}; p['r'] = p['r'].astype(int)
        log, A, Z = run(S[key[0]], key[1], G[key[2]], key[3], p, 1100); judge(key, dict(best=0, n=0, pool=[]), p, log, A, Z, 5); note()
