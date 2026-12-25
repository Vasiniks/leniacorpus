"""Breed one kind of candidate gun: a dense body that stays alive while glider-sized bodies leave it.
   python3 tools/gunclimb.py <seconds> <seed> <earlier work/guns-*.pkl ...>   Results: work/guns-<seed>.json, .pkl
   One channel, clip rule, exponential kernels, R 10, T 1.4. The first three kernels carry the glider and are left nearly alone."""
import sys, time, json, pickle, numpy as np, mlx.core as mx
from scipy import ndimage
secs, seed = float(sys.argv[1]), int(sys.argv[2]); N, R, T, B, UNITS, SNAP = 128, 10, 1.4, 64, 420, 14  # 4,200 steps, a snapshot every 140
rng = np.random.default_rng(seed); out = f'work/guns-{seed}'
yy, xx = np.mgrid[:N, :N]; D = mx.array((np.hypot((xx + N // 2) % N - N // 2, (yy + N // 2) % N - N // 2) / R).astype(np.float32))
OPEN = mx.array((np.minimum(np.minimum(xx, N - 1 - xx), np.minimum(yy, N - 1 - yy)) >= 10).astype(np.float32)); e4 = lambda v: mx.array(np.asarray(v)[..., None, None].astype(np.float32))
def kernels(b, r):
    nb = e4((b >= 0).sum(-1)); x = D / e4(r); q = x * nb; i = mx.minimum(mx.floor(q), nb - 1); f = mx.clip(q - mx.floor(q), 1e-6, 1 - 1e-6)
    k = mx.where(x < 1, mx.exp(4 - 1 / (f * (1 - f))) * sum(e4(np.maximum(b[..., j], 0)) * (i == j) for j in range(b.shape[-1])), 0.); return k / k.sum((-1, -2), keepdims=True)
@mx.compile
def step(A, lost, F, m, s, h):
    U = mx.fft.irfft2(mx.fft.rfft2(A)[:, None] * F, s=(N, N)); A = mx.clip(A + (2 * (mx.exp(-mx.square((U - m) / s) / 2) * h).sum(1) - 1) / T, 0, 1); return A * OPEN, lost + (A * (1 - OPEN)).sum((1, 2))
def run(A, p):
    P = mx.fft.rfft2(kernels(p['b'], p['r'])), e4(p['m']), e4(p['s']), e4(p['h'] / p['h'].sum(-1, keepdims=True)); A = mx.array(A); lost = mx.zeros(len(A)); L, S = [], []
    for t in range(UNITS):
        for _ in range(10): A, lost = step(A, lost, *P)
        L.append(mx.stack([lost, A.sum((1, 2))]))
        if t % SNAP == SNAP - 1: S.append(A)
        if t % 2: mx.eval(A, lost, *L[-2:])
    return np.array(mx.stack(L)), np.array(mx.stack(S))
def bodies(A):
    l, n = ndimage.label(ndimage.uniform_filter((A > .1).astype(np.float32), 5) > 0); return np.sort(ndimage.sum(A, l, range(1, n + 1)))[::-1] / R ** 2 if n else np.zeros(1)
take = lambda p, i: {k: v[i] for k, v in p.items()}
def centre(A):
    l, n = ndimage.label(ndimage.uniform_filter((A > .1).astype(np.float32), 5) > 0)
    if not n: return A
    y, x = ndimage.center_of_mass(A, l, int(np.argmax(ndimage.sum(A, l, range(1, n + 1)))) + 1); return np.roll(A, (N // 2 - int(round(y)), N // 2 - int(round(x))), (0, 1))
def child(e):
    q = {k: v.copy() for k, v in e['p'].items()}; g = rng.choice([.004, .015, .05]); z = lambda: rng.normal(size=q['m'][3:].shape); tot = q['h'][3:].sum()
    q['m'][:3] *= np.exp(.002 * rng.normal(size=3)); q['s'][:3] *= np.exp(.002 * rng.normal(size=3)); q['m'][3:] *= np.exp(g * z()); q['s'][3:] *= np.exp(1.5 * g * z()); q['h'][3:] *= np.exp(3 * g * z()); q['h'][3:] *= tot * np.exp(g * rng.normal()) / q['h'][3:].sum(); q['r'][3:] = np.clip(q['r'][3:] * np.exp(g * z()), .3, 1)
    j = (q['b'] >= 0) & (rng.random(q['b'].shape) < .3); j[:3] = False; q['b'] = np.where(j, np.clip(q['b'] + 4 * g * rng.normal(size=q['b'].shape), 0, 1), q['b']); return q
FAMILY = ('42-7942', '42-299')
pool, queue, states, t0, last, tried = [], [], {'lo': [], 'hi': []}, time.time(), time.time(), 0
for f in sys.argv[3:]:
    q = pickle.load(open(f, 'rb')); L = q[1] if isinstance(q, tuple) else q['pool'] if isinstance(q, dict) else q
    if isinstance(q, dict): states = q['states']
    queue += [dict(p={k: v.reshape(v.shape[-2:] if k == 'b' else v.shape[-1:]) for k, v in e['p'].items() if k != 'a'}, A0=e['A0'] if 'A0' in e else e['A'], root=e['root']) for e in L if e['root'] in FAMILY and e['p']['m'].shape[-1] == 6 and (isinstance(q, dict) or e.get('shots', 0) > 1)]
stack = lambda P: {k: np.stack([p[k] for p in P]) for k in P[0]}
def keep(A, m):  # sources of different sizes to start from
    for key, lo, hi in (('lo', 2.2, 4), ('hi', 7.5, 11)):
        if lo < m < hi: states[key].append(centre(A)); states[key] = states[key][-60:]
if not states['lo']:
    P = [queue[i % len(queue)]['p'] for i in range(B)]; A = np.stack([np.clip(centre(queue[i % len(queue)]['A0']) * rng.uniform(.96, 1.04, (N, N)), 0, 1) for i in range(B)]).astype(np.float32); _, S = run(A, stack(P))
    for i in rng.permutation(B):
        for t in range(1, len(S), 3): keep(S[t, i], bodies(S[t, i])[0])
print('rules', len(queue), 'small sources', len(states['lo']), 'large', len(states['hi']), flush=True); seeds = list(queue)
def judge(bs, lost):
    big = np.array([b[0] for b in bs]); life = float((big > 1).mean()) * (big.max() < 22) * (big[-10:].std() > .015 * big[-10:].mean()); jump = np.diff(lost, prepend=0) > .3; when = [t for t in range(1, len(jump)) if jump[t] and not jump[max(0, t - 4):t].any() and .08 < (lost[min(t + 5, len(lost) - 1)] - lost[t - 1]) / R ** 2 < .4 and lost[t - 1] - lost[max(0, t - 5)] < .5]; c = len(big) // 4
    return dict(life=life, end=float(big[-c:].mean()), drift=float(abs(np.log(max(big[-c:].mean(), .1) / max(big[-2 * c:-c].mean(), .1)))), shots=len(when), late=sum(t > UNITS // 2 for t in when), small=float(np.mean([((b[1:] > .05) & (b[1:] < 1)).sum() for b in bs])), when=when)
while time.time() - t0 < secs:
    g = []
    while len(g) < B // 2:
        if queue: e = queue.pop(0); g.append(dict(p=e['p'], root=e['root'], old=None)); continue
        if pool and rng.random() < .2: e = pool[rng.integers(min(12, len(pool)))]; g.append(dict(p=e['p'], root=e['root'], old=e)); continue  # test the best again
        w = np.maximum([e['score'] for e in pool], .1) ** 2 if pool else None; e = pool[rng.choice(len(pool), p=w / w.sum())] if pool else seeds[rng.integers(len(seeds))]; g.append(dict(p=child(e), root=e['root'], old=None))
    A = np.stack([states[k][rng.integers(len(states[k]))] for _ in g for k in ('lo', 'hi')]).astype(np.float32); L, S = run(A, stack([x['p'] for x in g for _ in (0, 1)])); tried += len(g)
    for i, x in enumerate(g):
        a, b = (judge([bodies(S[t, 2 * i + j]) for t in range(len(S))], L[:, 0, 2 * i + j]) for j in (0, 1)); both = a['life'] == b['life'] == 1; calm = float(np.exp(-4 * max(a['drift'], b['drift']))); gap = abs(np.log(max(a['end'], .1) / max(b['end'], .1)))
        s = .1 + a['life'] + b['life'] + both * (3 * max(0, 1 - gap / 1.0) + 2 * calm + calm * (.6 * min(a['shots'], b['shots'], 8) + min(a['small'], b['small'], 2)))
        if both and s > 5: [keep(S[t, 2 * i + j], bodies(S[t, 2 * i + j])[0]) for j in (0, 1) for t in (8, 18)]
        if x['old']: o = x['old']; o['score'] = (o['score'] * o['n'] + s) / (o['n'] + 1); o['n'] += 1; o['ends'] = o['ends'][-6:] + [(round(a['end'], 1), round(b['end'], 1))]; o['fired'] = o['fired'][-6:] + [(a['shots'], b['shots'])]; continue
        pool.append(dict(p=x['p'], A0=centre(S[-1, 2 * i]), root=x['root'], score=float(s), n=1, ends=[(round(a['end'], 1), round(b['end'], 1))], fired=[(a['shots'], b['shots'])], when=a['when']))
    pool.sort(key=lambda e: -(e['score'] - 1.5 / e['n'] ** .5)); pool = pool[:120]
    if time.time() - last > 60 or time.time() - t0 >= secs:
        last = time.time(); print(int(last - t0), 's', tried, *[(round(e['score'], 1), e['n'], e['ends'][-3:], e['fired'][-3:]) for e in pool[:2]], flush=True); pickle.dump(dict(pool=pool, states=states), open(out + '.pkl', 'wb'))
        json.dump([dict(root=e['root'], score=e['score'], n=e['n'], ends=e['ends'], fired=e['fired'], asym=False, wide=True, T=T, kernels=[dict(b=[round(float(v), 5) for v in e['p']['b'][k] if v >= 0], m=float(e['p']['m'][k]), s=float(e['p']['s'][k]), h=float(e['p']['h'][k]), r=float(e['p']['r'][k])) for k in range(6)], A=[round(float(v), 3) for v in e['A0'].ravel()]) for e in pool[:40]], open(out + '.json', 'w'))
for e in pool[:12]: print(e['root'], round(e['score'], 2), 'tests', e['n'], 'final sizes', e['ends'], 'shots', e['fired'])
