"""Guns of two channels: the paper, and one channel that holds a clock and a still creature under one rule (tools/sharedrule.py).
   There is no stamp. Two things push the paper up: the shape that kernels make of the still creature, and the clock, felt through the wide kernel, which gives an even push for a moment once a beat.
   Empty paper sinks at a rate of 1. The shape alone lifts by less than that, and so does the clock alone, so a mark is left only where and when both push. Between beats and far from the shape both pushes are exactly nothing, so a glider obeys its own rule.
   python3 tools/gunpress.py <seconds> <seed> [earlier results]   GLIDERS=1,12 and STENCILS=13;14 choose what to aim at. Results: work/gunpress-<seed>.json, for `node tools/revolver.js two`."""
import json, os, sys, time
MINE = sys.argv[:]; sys.argv = [MINE[0], 'press', MINE[1], MINE[2]]; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gunclock import *
from gunclock import f3, settled, own, grow, left, grade, bump, STILL, G, N, T, R, BANK
SECS, SEED = float(MINE[1]), int(MINE[2]); out = f'work/gunpress-{SEED}.json'; B = 96; rng = np.random.default_rng(SEED); AIM = [int(v) for v in os.environ.get('GLIDERS', '1,12').split(',')]; SHAPES = [int(v) for v in os.environ.get('STENCILS', '13;14;15;16;17').split(';')]
def fresh2(n):
    nb = rng.choice([1, 2, 3], (n, 2), p=[.5, .3, .2]); b = rng.random((n, 2, 3)); b[np.arange(n)[:, None], np.arange(2)[None], rng.integers(0, nb)] = 1; b = np.where(np.arange(3) < nb[..., None], b, -1); h = rng.uniform(.08, .48, (n, 2)); h[rng.random(n) < .4, 1] = .001; m = np.exp(rng.uniform(np.log(.03), np.log(.8), (n, 2)))
    return dict(b=b, m=m, s=m * np.exp(rng.uniform(np.log(.05), np.log(.7), (n, 2))), h=h, r=rng.integers(0, 7, (n, 2)).astype(float), gate=rng.uniform(.15, .49, n), press=np.exp(rng.uniform(np.log(1), np.log(12), n)))
def child2(e):
    g = rng.choice([.01, .04, .12]); q = {k: np.array(v, float) for k, v in e.items()}
    for k in ('m', 's', 'h', 'press', 'gate'): q[k] = q[k] * np.exp(g * rng.normal(size=q[k].shape))
    q['h'] = np.clip(q['h'], .001, .6); q['gate'] = np.clip(q['gate'], .05, .49); q['press'] = np.clip(q['press'], .6, 14); q['r'] = np.clip(q['r'] + (rng.random(2) < .08) * rng.choice([-1, 1], 2), 0, 6); j = (q['b'] >= 0) & (rng.random((2, 3)) < .5); q['b'] = np.where(j, np.clip(q['b'] + 2 * g * rng.normal(size=(2, 3)), 0, 1), q['b']); return q
def press2(p, i, g):  # push once on empty paper, let go with the still creature in place, then weigh what has got away
    n = len(p['m']); W = np.array(mix(p['b'], p['r'])).reshape(n, 2, -1); F = settled(i)[1]; kg = own(g); S = 0
    for q in (0, 1): S = S + f3(p['h'][:, q]) * (bump(mx.array(np.einsum('nk,kyx->nyx', W[:, q], F).astype(np.float32)), f3(p['m'][:, q]), f3(p['s'][:, q]), 1) + 1)
    lift = f3(2 * p['gate']); hold = f3(p['press'] * T); A = mx.zeros((n, N, N))
    @mx.compile
    def step(A, on): return mx.clip(A + (grow(mx.fft.rfft2(A), kg) + S + lift * on) / T, 0, 1)
    for t in range(12 * T):
        A = step(A, 0.)
        if t % 10 == 9: mx.eval(A)
    early = np.array(A.sum((1, 2))) > 1  # marks the paper without the clock
    A = mx.where(mx.array(early)[:, None, None], 0., A)
    for t in range(int(np.ceil(p['press'].max() * T)) + 34 * T):
        A = step(A, mx.where(t < hold, 1., 0.))
        if t % 10 == 9: mx.eval(A)
    near = np.array(A[:, N // 2 - 6:N // 2 + 6, N // 2 - 6:N // 2 + 6].sum((1, 2))); r = left(A, g); return None if r is None else (r[:3], early | (near > 2))
NUDGE = np.array([.003, .003, .01, .01, .02, .02, .03, .03]); pools, t0, last, tried = {}, time.time(), time.time(), 0; take = lambda p, L: {k: np.stack([p[k][i] for i in L]) for k in p}
for h in [h for f in MINE[3:] for h in json.load(open(f))]: pools.setdefault((h['i'], h['g']), dict(n=0, best=2., pool=[], sure=[]))['pool'].append((3., {k: np.array(v, float) for k, v in h['p'].items()}))
def note():
    L = sorted((dict(i=k[0], g=k[1], gliders=e[3], margin=e[1], score=round(e[0], 3), p={a: np.round(v, 7).tolist() for a, v in e[2].items()}) for k, q in pools.items() for e in q['sure']), key=lambda h: -h['score']); json.dump(L, open(out, 'w'))
    print(int(time.time() - t0), 's', tried, 'tried |', '  '.join(f"{G[k[1]]['name'][:8]} from {STILL[k[0]]['name']} best {q['best']:.2f} sturdy {[(e[1], e[3]) for e in q['sure'][:4]]}" for k, q in sorted(pools.items(), key=lambda e: -e[1]['best'])[:5]), flush=True)
while time.time() - t0 < SECS:
    live = [k for k in pools if pools[k]['best'] > 1.2]; key = live[int(rng.integers(len(live)))] if live and rng.random() < .75 else (int(rng.choice(SHAPES)), int(rng.choice(AIM))); i, gi = key
    if settled(i) is None: SHAPES.remove(i); continue
    q = pools.setdefault(key, dict(n=0, best=0., pool=[], sure=[])); q['n'] += 1; f = fresh2(B); src = [e[2] for e in q['sure'][:8]] * 2 + [e[1] for e in q['pool']]; L = [child2(src[int(rng.integers(len(src)))]) if src and rng.random() < .8 else None for _ in range(B)]; p = {k: np.stack([c[k] if c else f[k][a] for a, c in enumerate(L)]) for k in f}; tried += B; res = press2(p, i, G[gi])
    if res is None: continue
    sc, ok, k = grade(*res[0], G[gi]); sc = np.where(res[1], 0, sc); ok = ok & ~res[1]; q['pool'] = sorted(q['pool'] + [(float(sc[a]), {c: v[a] for c, v in p.items()}) for a in np.argsort(-sc)[:16] if sc[a] > .3], key=lambda e: -e[0])[:16]; q['best'] = max(q['best'], float(sc.max())); good = np.nonzero(ok)[0]; good = good[np.argsort(-sc[good])][:12]
    if len(good):  # does it bear being nudged?
        e = take(p, [a for a in good for _ in range(8)]); d = np.tile(NUDGE, len(good))
        for c in ('m', 's', 'h', 'press', 'gate'): e[c] = e[c] * (1 + d.reshape(-1, *[1] * (e[c].ndim - 1)) * rng.normal(size=e[c].shape))
        r2 = press2(e, i, G[gi])
        if r2 is not None:
            s2, ok2, k2 = grade(*r2[0], G[gi]); v = (ok2 & ~r2[1] & (k2 == np.repeat(k[good], 8))).reshape(-1, 8).sum(1); q['sure'] = sorted(q['sure'] + [(float(v[a] + .3 * min(sc[c], 5)), int(v[a]), {z: w[c] for z, w in p.items()}, int(k[c])) for a, c in enumerate(good) if v[a] >= 3], key=lambda e: -e[0])[:24]
            if q['n'] % 5 == 0 and q['sure']: e0 = q['sure'].pop(0); q['sure'].append((e0[0] * .9, *e0[1:])); q['sure'].sort(key=lambda e: -e[0])  # luck does not keep the first place for ever
    if time.time() - last > 25: last = time.time(); note()
note()
