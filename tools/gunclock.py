"""Build a glider gun from up to six channels, one part at a time, so that every part is known to work before the next is added.
   paper    where gliders form and leave; it feels only the stamp
   stamp    a fast channel that is blank between shots. It copies a stencil while the gate is open
   stencil  one or two creatures that sit still; a kernel turns their bodies into a shape
   gate     a fast channel that is on only near the peak of the clock
   clock    a creature that beats in place, slowed until the paper has time to clear
   python3 tools/gunclock.py stamps <seconds> <seed>   find stamps that, pressed once on empty paper, leave exactly one or a few gliders and nothing else
   python3 tools/gunclock.py guns <seconds> <seed> work/gunclock-stamps-*.json   find stamps that work under the opening of a real clock's gate, starting from those given, and count what the whole machine fires. Results: work/gunclock-guns-<seed>.json
   python3 tools/gunclock.py firm <seconds> <seed> work/gunclock-stamps-*.json   breed sturdier ones, for tools/revolver.js
   Needs work/gunclock-parts.json and work/gunparts.json. Results: work/gunclock-stamps-<seed>.json"""
import sys, time, json, os
ARGS = sys.argv[:]; sys.argv = [ARGS[0], '0', ARGS[3], 'round']; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gunpair import *
mode, secs, seed = ARGS[1], float(ARGS[2]), int(ARGS[3]); PARTS = json.load(open('work/gunclock-parts-still.json' if os.path.exists('work/gunclock-parts-still.json') else 'work/gunclock-parts.json')); STILL, CLOCK = PARTS['stills'], PARTS['clocks']
GATE, SHAPE, GROUND = 1., 1.5, .75; REST = 60; LOOK = 20  # with the gate shut the stamp always shrinks: -1 + 1.5 - .75 < 0
PAIRS = [tuple(int(v) for v in q.split(',')) for q in os.environ.get('STENCILS', '').split(';') if q]  # use these pairs of still creatures only, such as STENCILS='8,4;4,8'
def two(): return PAIRS[int(rng.integers(len(PAIRS)))] if PAIRS else (int(rng.integers(len(STILL))), int(rng.integers(len(STILL))))
if os.environ.get('GLIDERS'): FAST = [int(v) for v in os.environ['GLIDERS'].split(',')]  # aim at these gliders only (numbers in work/gunparts.json, those lighter than 260)
f3 = lambda q: mx.array(np.asarray(q)[:, None, None].astype(np.float32)); FIELD = {}
def settled(i):  # a stencil creature after settling, and what each ring of the bank sees of it. None if it does not live at this time step
    if i not in FIELD:
        ks = own(STILL[i]); Z = mx.array(put(STILL[i]))[None]
        for t in range(40 * T): Z = mx.clip(Z + grow(mx.fft.rfft2(Z), ks) / T, 0, 1); (t % 20 == 19) and mx.eval(Z)
        a = np.array(Z[0]); FIELD[i] = (a, np.array(mx.fft.irfft2(mx.fft.rfft2(Z) * BANK, s=(N, N)))) if a.sum() > .5 * STILL[i]['mass'] else None
    return FIELD[i]
KEYS = dict(b=4, m=4, s=2, h=2, r=4)  # four kernels: stencil one and two to the stamp, then two from the stamp to the paper
def fresh(n):
    nb = rng.choice([1, 2, 3], (n, 4), p=[.6, .25, .15]); b = rng.random((n, 4, 3)); b[np.arange(n)[:, None], np.arange(4)[None], rng.integers(0, nb)] = 1; b = np.where(np.arange(3) < nb[..., None], b, -1); m = np.exp(rng.uniform(np.log(.05), np.log(.8), (n, 4))); m[:, 2:] = rng.uniform(.15, 1.1, (n, 2)); h = np.exp(rng.uniform(np.log(.4), np.log(5), (n, 2))); h[rng.random(n) < .5, 1] = .02; a = rng.uniform(0, 2 * np.pi, n); d = rng.uniform(0, 1.8 * R, n)
    return dict(b=b, m=m, s=m[:, :2] * np.exp(rng.uniform(np.log(.05), np.log(.6), (n, 2))), h=h, r=rng.integers(0, 7, (n, 4)).astype(float), mix=np.where(rng.random(n) < .4, 1., rng.random(n)), at=np.stack([d * np.sin(a), d * np.cos(a)], 1), press=np.exp(rng.uniform(np.log(.6), np.log(12), n)))
ONE = 'ONE' in os.environ  # ONE=1: the stamp looks at the first still creature only
if ONE: fresh_ = fresh; fresh = lambda n: dict(fresh_(n), mix=np.ones(n))
def child(e):
    g = rng.choice([.01, .04, .12]); q = {k: np.array(v, float) for k, v in e.items()}
    for k in ('m', 's', 'h', 'press'): q[k] = q[k] * np.exp(g * rng.normal(size=q[k].shape))
    q['h'] = np.clip(q['h'], .02, 6); q['press'] = np.clip(q['press'], .4, 14); q['mix'] = 1. if ONE else np.clip(q['mix'] + g * rng.normal(), 0, 1); q['at'] = q['at'] + g * 2 * R * rng.normal(size=2); q['r'] = np.clip(q['r'] + (rng.random(4) < .08) * rng.choice([-1, 1], 4), 0, 6); j = (q['b'] >= 0) & (rng.random((4, 3)) < .5); q['b'] = np.where(j, np.clip(q['b'] + 2 * g * rng.normal(size=(4, 3)), 0, 1), q['b']); return q
def weights(p): return np.concatenate([np.array(mix(p['b'][:, :2], p['r'][:, :2])).reshape(len(p['m']), 2, -1), np.array(mix(p['b'][:, 2:], p['r'][:, 2:])).reshape(len(p['m']), 2, -1)], 1)
def shape(p, i, j, W):  # how the stamp wants to grow because of the stencils alone, -1 to 1
    U = np.stack([np.einsum('nk,kyx->nyx', W[:, 0], settled(i)[1]), np.einsum('nk,kyx->nyx', W[:, 1], settled(j)[1])]); 
    for n in range(len(U[1])): U[1, n] = np.roll(U[1, n], (int(round(p['at'][n, 0])), int(round(p['at'][n, 1]))), (0, 1))
    s = [bump(mx.array(U[q].astype(np.float32)), f3(p['m'][:, q]), f3(p['s'][:, q]), 1) for q in (0, 1)]; w = f3(p['mix']); return w * s[0] + (1 - w) * s[1]
def left(A, g):  # nothing pushes any more: let the paper settle under the glider's own rule, then weigh and follow what is there
    kg = own(g); free = mx.compile(lambda A: mx.clip(A + grow(mx.fft.rfft2(A), kg) / T, 0, 1))
    if not (np.array(A.sum((1, 2))) > .2 * g['mass']).any(): return None
    cx, cy = mx.exp(2j * np.pi * mx.array(xx.astype(np.float32)) / N), mx.exp(2j * np.pi * mx.array(yy.astype(np.float32)) / N); peak = A.sum((1, 2)); M, X = [], []
    for t in range(REST + LOOK):
        for _ in range(T): A = free(A)
        peak = mx.maximum(peak, A.sum((1, 2)))
        if t >= REST: M.append(A.sum((1, 2))); X.append(mx.stack([(A * cx).sum((1, 2)), (A * cy).sum((1, 2))]))
        mx.eval(A, peak)
    M = np.array(mx.stack(M)) / g['mass']; X = np.array(mx.stack(X)); go = np.diff(np.unwrap(np.angle(X), axis=0), axis=0).mean(0) * N / 2 / np.pi / R; return np.array(peak) / g['mass'], M, np.hypot(*go), np.array(A)
def press(p, i, j, g):  # press once on empty paper, let go, and see what is left when it has settled
    W = weights(p); want = shape(p, i, j, W); kg = own(g); h1, h2 = f3(p['h'][:, 0]), f3(p['h'][:, 1]); H = 1 + h1 + h2; m1, m2 = f3(p['m'][:, 2]), f3(p['m'][:, 3]); K = mx.stack([(mx.array(W[:, q].astype(np.float32)) @ mx.stack(bank).reshape(len(bank), -1)).reshape(-1, N, N) for q in (2, 3)]); FK = mx.fft.rfft2(K); A = mx.zeros((len(p['m']), N, N)); L = mx.zeros_like(A); hold = f3(p['press'] * T); tot = GATE + SHAPE + GROUND
    @mx.compile
    def step(A, L, on):
        FL = mx.fft.rfft2(L); d = h1 * bump(mx.fft.irfft2(FL * FK[0], s=(N, N)), m1, m1 / TIE, 1) + h2 * bump(mx.fft.irfft2(FL * FK[1], s=(N, N)), m2, m2 / TIE, 1); return mx.clip(A + (grow(mx.fft.rfft2(A), kg) + d) / T, 0, 1), mx.clip(L + H / T * (GATE * on + SHAPE * want - GROUND) / tot, 0, 1)
    most = int(np.ceil(p['press'].max() * T)) + 4 * T
    for t in range(most):
        A, L = step(A, L, mx.where(t < hold, 1., -1.))
        if t % 10 == 9: mx.eval(A, L)
    return left(A, g)
def opening(c, ring, share, want):  # one beat of a real clock: where the gate channel is told to grow, step by step. None if it is not one short opening
    per, U = beat(c); level = float(np.quantile(U[:, ring], 1 - share)); slow = want / per; ks = own(CLOCK[c]); Z = ripe(c); F, PEAK = [], []
    if level > .97: return None  # at the ceiling the gate would open or not by rounding
    for t in range(int(5.6 * want * T)):  # four whole beats, because they differ a little
        u_ = mx.fft.irfft2(mx.fft.rfft2(Z) * BANK[ring], s=(N, N))[0]; F.append(u_ >= level); PEAK.append(u_.max()); Z = mx.clip(Z + grow(mx.fft.rfft2(Z), ks) / T / slow, 0, 1); (t % 20 == 19) and mx.eval(Z, *F[-20:], *PEAK[-20:])
    F = np.array(mx.stack(F)); FELT = np.array(mx.stack(PEAK)); on = F.any((1, 2)); up = np.nonzero(on[1:] & ~on[:-1])[0] + 1; up = [u for a, u in enumerate(up) if a == 0 or u - up[a - 1] > .5 * want * T][:4]; long = int(.6 * want * T)
    if len(up) < 4 or np.std(np.diff(up)) > .03 * want * T: return None
    out = []
    for u in up:
        rest = np.nonzero(on[u:u + long])[0]; last = int(rest.max()) + 1
        if last > 14 * T or last > .5 * want * T or on[u:u + last].mean() < .9: return None
        out.append(last)
    if max(out) - min(out) > 2: return None
    for f_ in (.985, 1.015):  # a trigger a little higher or lower must open at nearly the same moment and for nearly as long
        for u, last in zip(up, out):
            w = FELT[max(0, u - T * 4):u + last + 4 * T] >= level * f_
            if abs(int(w.sum()) - last) > max(3, .2 * last): return None
    return [F[u:u + max(out) + 1].astype(np.float32) for u in up], level, slow
def pressed(p, i, j, g, F):  # like press, but opened by a recorded gate instead of all at once
    n = len(p['m']); W = weights(p); want = shape(p, i, j, W); kg = own(g); h1, h2 = f3(p['h'][:, 0]), f3(p['h'][:, 1]); H = 1 + h1 + h2; m1, m2 = f3(p['m'][:, 2]), f3(p['m'][:, 3]); FK = mx.fft.rfft2(mx.stack([(mx.array(W[:, q].astype(np.float32)) @ mx.stack(bank).reshape(len(bank), -1)).reshape(-1, N, N) for q in (2, 3)])); tot = GATE + SHAPE + GROUND
    fy, fx = np.fft.fftfreq(N)[:, None], np.fft.rfftfreq(N)[None]; WAVE = BANK[SLOT[4, 1, 0]] * mx.array(np.exp(-2j * np.pi * (fy * np.round(p['cat'][:, 0])[:, None, None] + fx * np.round(p['cat'][:, 1])[:, None, None])).astype(np.complex64)); F = mx.array(F); A, L, Q = (mx.zeros((n, N, N)) for _ in range(3))
    @mx.compile
    def step(A, L, Q, open_):
        FL = mx.fft.rfft2(L); d = h1 * bump(mx.fft.irfft2(FL * FK[0], s=(N, N)), m1, m1 / TIE, 1) + h2 * bump(mx.fft.irfft2(FL * FK[1], s=(N, N)), m2, m2 / TIE, 1); gate = mx.where(mx.fft.irfft2(mx.fft.rfft2(Q) * WAVE, s=(N, N)) >= FEEL, 1., -1.)
        return mx.clip(A + (grow(mx.fft.rfft2(A), kg) + d) / T, 0, 1), mx.clip(L + H / T * (GATE * gate + SHAPE * want - GROUND) / tot, 0, 1), mx.clip(Q + H / T * (2 * open_ - 1), 0, 1)
    for t in range(len(F) + 5 * T): A, L, Q = step(A, L, Q, F[t] if t < len(F) else mx.zeros((N, N))); (t % 10 == 9) and mx.eval(A, L, Q)
    return left(A, g)
def grade(peak, M, v, g):
    q, wob = M.mean(0), M.std(0) / np.maximum(M.mean(0), 1e-6); k = np.clip(np.round(q), 1, 6); live = (q > .4) & (q < 6.5); near = np.clip(1 - np.abs(q - k) / .15, 0, 1); calm = np.clip(1 - wob / .1, 0, 1); goes = np.where(k == 1, np.clip(v / g['v'], 0, 1), .8)
    return .5 * np.clip(peak, 0, 1) + live * (.5 + near + calm + near * goes), live & (near > .6) & (calm > .6) & (goes > .7), k
if __name__ == '__main__' and mode == 'hold':  # which still creatures never drift? Start each with 5% noise, wait 500 units, and compare what a stencil kernel sees of it then and 600 units later
    L = json.load(open('work/gunclock-still.json')); held = []; t0 = time.time(); see = BANK[SLOT[2, 1, 0]]
    for a in range(0, len(L), 96):
        S = L[a:a + 96]; KS = [own(q) for q in S]; Z = mx.array(np.stack([put(q) for q in S])); Z = mx.clip(Z * (1 + .05 * mx.random.normal(Z.shape)), 0, 1); most = max(len(k) for k in KS); C = []
        for q in range(most): pick = [k[q] if q < len(k) else (k[0][0], 1., 1., 0., 1) for k in KS]; C.append((mx.stack([k[0] for k in pick]), *[f3(np.array([k[x] for k in pick], float)) for x in (1, 2, 3)], f3(np.array([k[4] == 1 for k in pick], float)) > .5))
        @mx.compile
        def step(Z):
            F = mx.fft.rfft2(Z); d = 0
            for K, m, s_, h, one in C: U = mx.fft.irfft2(F * K, s=(N, N)); d = d + h * mx.where(one, bump(U, m, s_, 1), bump(U, m, s_, 2))
            return mx.clip(Z + d / T, 0, 1)
        eye = lambda Z: np.array(mx.fft.irfft2(mx.fft.rfft2(Z) * see, s=(N, N)))
        for t in range(1100 * T):
            Z = step(Z); (t % 10 == 9) and mx.eval(Z)
            if t + 1 == 500 * T: was = eye(Z)
        now = eye(Z); mass = np.array(Z.sum((1, 2))); end = np.array(Z)
        for q, s_ in enumerate(S):
            d = float(np.abs(now[q] - was[q]).max() / max(now[q].max(), 1e-9)); E = end[q]; ys, xs = np.nonzero(E > 1e-3)
            if mass[q] < 5 or d > .01 or not len(ys) or max(np.ptp(ys), np.ptp(xs)) > 60 * FINE: continue
            box = E[ys.min():ys.max() + 1, xs.min():xs.max() + 1]; held.append(dict(s_, P=np.round(box, 5).ravel().tolist(), w=box.shape[1], h=box.shape[0], mass=float(mass[q]), drift=round(d, 5)))
        print(a + len(S), 'tested', len(held), 'hold', int(time.time() - t0), 's', flush=True)
    seen, keep = {}, []
    for s_ in sorted(held, key=lambda s_: s_['drift']):  # no more than four of a genus
        k = s_['name'].split(' ')[0]; seen[k] = seen.get(k, 0) + 1
        if seen[k] <= 4: keep.append(s_)
    if os.environ.get('GRID'): json.dump(held, open(f'work/gunclock-hold-{R}.json', 'w')); print(len(held), 'hold at R', R, ':', ', '.join(f"{s_['name']} {s_['drift']}" for s_ in sorted(held, key=lambda s_: s_['drift']))); sys.exit()
    P = json.load(open('work/gunclock-parts.json')); P['stills'] = keep; json.dump(P, open('work/gunclock-parts-still.json', 'w')); print(len(keep), 'kept:', ', '.join(f"{s_['name']} ({s_['mass']:.0f}, {s_['drift']})" for s_ in keep))
if __name__ == '__main__' and mode == 'firm':  # python3 tools/gunclock.py firm <seconds> <seed> work/gunclock-stamps-*.json   Breed stamps that bear being nudged by up to 3%, for guns whose gates open everywhere at once (tools/revolver.js)
    NUDGE = np.array([.003, .003, .01, .01, .02, .02, .03, .03]); pools, t0, last, tried, out = {}, time.time(), time.time(), 0, f'work/gunclock-firm-{seed}.json'
    for h in [h for f in ARGS[4:] for h in json.load(open(f))]:
        if h['g'] in FAST and settled(h['i']) is not None and settled(h['j']) is not None: pools.setdefault((h['i'], h['j'], h['g'], h['gliders']), dict(n=0, new=[], pool=[]))['new'].append({k: np.array(v, float) * (FINE if k == 'at' else 1) for k, v in h['p'].items()})
    def note(): L = sorted((dict(i=k[0], j=k[1], g=k[2], gliders=k[3], sure=1., margin=e[1], score=round(e[0], 3), p={a: np.round(v / (FINE if a == 'at' else 1), 7).tolist() for a, v in e[2].items()}) for k, q in pools.items() for e in q['pool'] if e[1] >= 2), key=lambda h: -h['score']); json.dump(L, open(out, 'w')); print(int(time.time() - t0), 's', tried, 'tried;', '  '.join(f"{G[k[2]]['name']} x{k[3]} ({k[0]},{k[1]}): {[e[1] for e in q['pool'][:6]]}" for k, q in sorted(pools.items(), key=lambda e: -(e[1]['pool'][0][0] if e[1]['pool'] else 0))[:7]), flush=True)
    while time.time() - t0 < secs:
        pools = {k: q for k, q in pools.items() if q['new'] or q['pool']}  # some leave nothing on the paper at all
        key = max(pools, key=lambda k: (len(pools[k]['new']) > 0, (pools[k]['pool'][0][0] if pools[k]['pool'] else 0) * .3 - pools[k]['n'] * .1 + rng.random() * 2)); q = pools[key]; q['n'] += 1; i, j, gi, want = key; E = [q['new'].pop() for _ in range(min(12, len(q['new'])))]; E += [child(q['pool'][min(len(q['pool']) - 1, int(rng.exponential(4)))][2] if q['pool'] else E[int(rng.integers(len(E)))]) for _ in range(12 - len(E))]; p = {k: np.stack([e[k] for e in E for _ in range(8)]) for k in E[0]}; d = np.tile(NUDGE, 12); tried += 12
        for a in ('m', 's', 'h', 'press'): p[a] = p[a] * (1 + d.reshape(-1, *[1] * (p[a].ndim - 1)) * rng.normal(size=p[a].shape))
        r = press(p, i, j, G[gi])
        if r is None: continue
        sc, ok, k = grade(*r[:3], G[gi]); v = (ok & (k == want)).reshape(12, 8); s_ = np.minimum(sc, 5).reshape(12, 8).mean(1)
        for e, v_, x in zip(E, v, s_): q['pool'].append((float(v_.sum() + .3 * x), int(v_.sum()), e))
        q['pool'] = sorted(q['pool'], key=lambda e: -e[0])[:24]
        if q['n'] % 3 == 0:  # look at the best again, so that luck does not keep them there
            e = q['pool'].pop(0); q['pool'].append((e[0] * .85, e[1], e[2])); q['new'].append(e[2]); q['pool'].sort(key=lambda e: -e[0])
        if time.time() - last > 30: last = time.time(); note()
    note()
if __name__ == '__main__' and mode == 'stamps':
    out = f'work/gunclock-stamps-{seed}.json'; roots, found, t0, last, tried = {}, [], time.time(), time.time(), 0; take = lambda p, L: {k: np.stack([p[k][i] for i in L]) for k in p}
    def note(): json.dump(sorted(found, key=lambda h: (-h['sure'], h['gliders'])), open(out, 'w')); print(int(time.time() - t0), 's', tried, 'stamps tried,', len(roots), 'pairings, best', [round(v, 2) for v in sorted((q['best'] for q in roots.values()), reverse=True)[:6]], '| clean', len(found), 'of which sure', sum(h['sure'] >= .9 for h in found), 'single glider', sum(h['sure'] >= .9 and h['gliders'] == 1 for h in found), 'glider kinds', len({h['g'] for h in found if h['sure'] >= .9}), flush=True)
    while time.time() - t0 < secs:
        live = sorted((k for k in roots if roots[k]['best'] > 1.2), key=lambda k: -roots[k]['best'] / (1 + .05 * roots[k]['n'])); key = live[min(len(live) - 1, int(rng.exponential(4)))] if live and rng.random() < .6 else (*two(), int(rng.choice(FAST)))
        if settled(key[0]) is None or settled(key[1]) is None: continue
        g = G[key[2]]; q = roots.setdefault(key, dict(best=0, n=0, pool=[])); q['n'] += 1; f = fresh(B); L = [child(q['pool'][int(rng.integers(len(q['pool'])))][1]) if q['pool'] and rng.random() < .75 else None for _ in range(B)]; p = {k: np.stack([c[k] if c else f[k][i] for i, c in enumerate(L)]) for k in f}; tried += B; res = press(p, key[0], key[1], g)
        if res is None: continue
        sc, ok, k = grade(*res[:3], g); q['pool'] = sorted(q['pool'] + [(float(sc[i]), {a: v[i] for a, v in p.items()}) for i in range(B)], key=lambda e: -e[0])[:16]; q['best'] = max(q['best'], float(sc.max())); good = sorted(np.nonzero(ok)[0], key=lambda i: k[i])[:12]
        if len(good):  # press each again eight times, every number changed by about a thousandth and the press by a step or so
            t = take(p, [i for i in good for _ in range(8)]); n = len(good) * 8
            for a in ('m', 's', 'h'): t[a] = t[a] * (1 + 1e-3 * rng.normal(size=t[a].shape))
            t['press'] = t['press'] + rng.choice([-1, 0, 1], n) / T; r2 = press(t, key[0], key[1], g)
            if r2 is not None:
                _, ok2, k2 = grade(*r2[:3], g)
                for a, i in enumerate(good): same = ok2[a * 8:a * 8 + 8] & (k2[a * 8:a * 8 + 8] == k[i]); found.append(dict(i=key[0], j=key[1], g=key[2], gliders=int(k[i]), sure=float(same.mean()), mass=round(float(res[1][:, i].mean()), 3), speed=round(float(res[2][i]), 3), p={a_: np.round(v[i] / (FINE if a_ == 'at' else 1), 7).tolist() for a_, v in p.items()}))
                if len(found) > 3000: found.sort(key=lambda h: -h['sure']); found[:] = found[:1500]
        if time.time() - last > 30: last = time.time(); note()
    note()

WAKE = 50; RIPE = {}  # clocks start settled, so only the first shots are left out
STEADY = [7, 13]  # clocks whose beat varies by about 1% or less at this time step and that stay put for 800 units after a 5% shake (Dilapillium inversus, Hedrorbiculum palpitans)
TRACE = {}; FEEL = .0005  # the stamp's gate is a step: open wherever the gate channel is felt at all
def ripe(c):  # the clock after 90 of its own time units, when it has found its beat (at 15 it had not, and stamps tuned to that failed later)
    if c not in RIPE:
        ks = own(CLOCK[c]); Z = mx.array(put(CLOCK[c]))[None]
        for t in range(90 * T * 4): Z = mx.clip(Z + grow(mx.fft.rfft2(Z), ks) / T / 4, 0, 1); (t % 20 == 19) and mx.eval(Z)
        mx.eval(Z); RIPE[c] = Z
    return RIPE[c]
def beat(c):  # the clock alone: its period, and for every ring of the bank how strongly it is felt at its strongest place, over time
    if c not in TRACE:
        ks = own(CLOCK[c]); Z = mx.array(put(CLOCK[c]))[None]; tr = []
        for t in range(160 * T * 3):
            if t >= 60 * T * 3: tr.append(mx.fft.irfft2(mx.fft.rfft2(Z) * BANK, s=(N, N)).max((1, 2)))
            Z = mx.clip(Z + grow(mx.fft.rfft2(Z), ks) / T / 3, 0, 1); (t % 20 == 19) and mx.eval(Z, *tr[-20:])
        U = np.array(mx.stack(tr)); k = int(np.argmax(U.std(0) / U.mean(0))); on = U[:, k] > np.median(U[:, k]); up = np.nonzero(on[1:] & ~on[:-1])[0]; TRACE[c] = float(np.diff(up).mean() / T / 3), U
    return TRACE[c]
def machine(p, i, j, g, c, slow, units, film=()):  # everything at once. p also has ring (which ring of the bank reads the clock), level (gate threshold) and cat (where the clock sits)
    W = weights(p); n = len(p['m']); want = shape(p, i, j, W); kg, kc = own(g), own(CLOCK[c]); h1, h2 = f3(p['h'][:, 0]), f3(p['h'][:, 1]); H = 1 + h1 + h2; m1, m2 = f3(p['m'][:, 2]), f3(p['m'][:, 3]); FK = mx.fft.rfft2(mx.stack([(mx.array(W[:, q].astype(np.float32)) @ mx.stack(bank).reshape(len(bank), -1)).reshape(-1, N, N) for q in (2, 3)])); tot = GATE + SHAPE + GROUND
    fy, fx = np.fft.fftfreq(N)[:, None], np.fft.rfftfreq(N)[None]; READ = BANK[mx.array(p['ring'].astype(int))] * mx.array(np.exp(-2j * np.pi * (fy * np.round(p['cat'][:, 0])[:, None, None] + fx * np.round(p['cat'][:, 1])[:, None, None])).astype(np.complex64)); WAVE = BANK[SLOT[4, 1, 0]]; level = f3(p['level'])
    Z = ripe(c); A, L, Q = (mx.zeros((n, N, N)) for _ in range(3)); lost = mx.zeros(n); log, on, pics = [], [], []
    @mx.compile
    def step(A, L, Q, Z, lost):
        FL, FZ = mx.fft.rfft2(L), mx.fft.rfft2(Z); d = h1 * bump(mx.fft.irfft2(FL * FK[0], s=(N, N)), m1, m1 / TIE, 1) + h2 * bump(mx.fft.irfft2(FL * FK[1], s=(N, N)), m2, m2 / TIE, 1); a = mx.clip(A + (grow(mx.fft.rfft2(A), kg) + d) / T, 0, 1)
        felt = mx.fft.irfft2(mx.fft.rfft2(Q) * WAVE, s=(N, N)); gate = mx.where(felt >= FEEL, 1., -1.); l = mx.clip(L + H / T * (GATE * gate + SHAPE * want - GROUND) / tot, 0, 1); q = mx.clip(Q + H / T * mx.where(mx.fft.irfft2(FZ * READ, s=(N, N)) >= level, 1., -1.), 0, 1)
        return a * OPEN, l, q, mx.clip(Z + grow(FZ, kc) / T / slow, 0, 1), lost + (a * (1 - OPEN)).sum((1, 2))
    for t in range(units):
        for _ in range(T): A, L, Q, Z, lost = step(A, L, Q, Z, lost)
        if t % 3 == 2: lost = lost + (A * (1 - WIDE)).sum((1, 2)); A = A * WIDE
        log.append(mx.stack([lost, A.sum((1, 2)), Q.sum((1, 2))])); mx.eval(A, L, Q, Z, lost, log[-1])
        if t in film: pics.append([np.array(v) for v in (A, L, Q, Z)])
    return np.array(mx.stack(log)), [np.array(v) for v in (A, L, Q, Z)], pics
if __name__ == '__main__' and mode == 'guns':
    out = f'work/gunclock-guns-{seed}.json'; ST = [h for f in ARGS[4:] if f != 'watch' for h in json.load(open(f)) if h['sure'] >= .9]; kinds = {}
    for h in ST: kinds.setdefault((h['i'], h['j'], h['g']), []).append(h)
    print(len(ST), 'stamps of', len(kinds), 'kinds', flush=True); guns, t0, last, tried, roots, sures = [], time.time(), time.time(), 0, {}, 0; take = lambda p, L: {k: np.stack([p[k][i] for i in L]) for k in p}
    def note(): guns.sort(key=lambda h: (-h['score'])); json.dump(guns[:300], open(out, 'w')); print(int(time.time() - t0), 's', tried, 'stamps,', len(roots), 'set-ups, best', [round(v, 2) for v in sorted((q['best'] for q in roots.values()), reverse=True)[:5]], '| sure', sures, '|', len(guns), 'fire steadily,', len({(h['i'], h['j'], h['g']) for h in guns}), 'kinds', [(float(h['score']), h['shots'], 'margin', h['margin'], 'every', h['gap'], 'jitter', h['jit'], h['sizes'][:4], G[h['g']]['name'], CLOCK[h['c']]['name']) for h in guns[:3]], flush=True)
    def more(q): e = child(q); e['cat'] = q['cat'] + rng.choice([.02, .1]) * R * rng.normal(size=2); return e
    while time.time() - t0 < secs:
        live = sorted((k for k in roots if roots[k]['best'] > 1.2), key=lambda k: -roots[k]['best'] / (1 + .05 * roots[k]['n']))
        if live and rng.random() < .65: key = live[min(len(live) - 1, int(rng.exponential(3)))]
        else:
            known = kinds and rng.random() < .6; i, j, gi = list(kinds)[int(rng.integers(len(kinds)))] if known else (*two(), int(rng.choice(FAST))); c = STEADY[0] if rng.random() < .7 else STEADY[int(rng.integers(len(STEADY)))]; U = beat(c)[1]; ring = int(rng.choice(np.argsort(-U.std(0) / U.mean(0))[:12])); want = float(rng.choice([24, 30, 38, 48])); share = float(np.clip(np.exp(rng.uniform(np.log(1.5), np.log(11))) / want, .02, .45)); key = (i, j, gi, c, ring, round(share, 4), want)
            if settled(i) is None or settled(j) is None: continue
            F = opening(c, ring, share, want)
            if F is None: continue
            roots[key] = dict(best=0, n=0, F=F, pool=[(1., dict({k: np.array(v, float) for k, v in h['p'].items()}, cat=np.array(h['p']['at']) * rng.random())) for h in kinds.get((i, j, gi), [])[:16]])
        q = roots[key]; q['n'] += 1; i, j, gi, c, ring, share, want = key; F, level, slow = q['F']; g = G[gi]; f = fresh(B); f['cat'] = rng.normal(size=(B, 2)) * .5 * R; L = [more(q['pool'][int(rng.integers(len(q['pool'])))][1]) if q['pool'] and rng.random() < .8 else None for _ in range(B)]; p = {k: np.stack([e[k] if e else f[k][a] for a, e in enumerate(L)]) for k in f}; tried += B; res = pressed(p, i, j, g, F[q['n'] % 4])
        if res is None: continue
        sc, ok, k = grade(*res[:3], g); q['pool'] = sorted(q['pool'] + [(float(sc[a]), {x: v[a] for x, v in p.items()}) for a in range(B)], key=lambda e: -e[0])[:16]; q['best'] = max(q['best'], float(sc.max())); good = sorted(np.nonzero(ok)[0], key=lambda a: -sc[a])[:12]
        if len(good):
            t = take(p, [a for a in good for _ in range(8)]); firm, wide = [], {}; votes = np.zeros((len(good), 8), bool); part = np.arange(len(good) * 8) % 8  # half are changed by 0.3%, half by 1%, each on two different beats
            for a in ('m', 's', 'h'): t[a] = t[a] * (1 + np.where(part < 4, 3e-3, 1e-2).reshape(-1, *[1] * (t[a].ndim - 1)) * rng.normal(size=t[a].shape))
            for f_ in (F[(q['n'] + 1) % 4], F[(q['n'] + 2) % 4]):
                r2 = pressed(t, i, j, g, f_)
                if r2 is None: votes[:] = False; break
                _, ok2, k2 = grade(*r2[:3], g); v = (ok2 & (k2 == np.repeat(k[good], 8))).reshape(-1, 8); votes = v if f_ is F[(q['n'] + 1) % 4] else votes & v
            firm = [i_ for a, i_ in enumerate(good) if votes[a, :4].all() and votes[a, 4:].sum() >= 3]; wide = {i_: int(votes[a].sum()) for a, i_ in enumerate(good)}; sures += len(firm)
            for a, i_ in enumerate(good): q['pool'].append((float(sc[i_]) + .25 * int(votes[a].sum()), {x: v[i_] for x, v in p.items()}))  # breed from the ones that bear being nudged
            q['pool'] = sorted(q['pool'], key=lambda e: -e[0])[:16]; q['best'] = max(q['best'], q['pool'][0][0])
            if firm and q.get('tested', 0) < 4:  # the whole machine, for eight beats
                q['tested'] = q.get('tested', 0) + 1; e = take(p, firm); e['ring'] = np.full(len(firm), float(ring)); e['level'] = np.full(len(firm), level); units = int(WAKE + 12.5 * want); log, _, _ = machine(e, i, j, g, c, slow, units)
                if 'watch' in ARGS: np.savez('work/gunclock-watch.npz', log=log, key=np.array(key), mass=g['mass'], slow=slow, **e); print(key, G[gi]['name'], 'mass', round(g['mass']), [[(int(x[0]), round(float(x[1]), 2)) for x in shots(log[:, 0, a], g['mass']) if x[1] > .02][:9] for a in range(min(3, len(firm)))], 'paper', np.round(log[::10, 1, 0] / g['mass'], 1).tolist(), 'gate', np.round(log[:, 2, 0]).astype(int)[60:125].tolist(), flush=True)
                for a, w in enumerate(firm):  # the size read at the edge depends on the moment it is read (every third unit), so shots are judged by their timing and by what is left on the paper
                    ev = [x for x in shots(log[:, 0, a], g['mass']) if x[1] > .05 and x[0] > WAKE]; good_ = ev; when = [x[0] for x in good_]; gaps = np.diff(when)
                    if len(good_) < 9 or log[:, 1, a].max() > 20 * g['mass']: continue
                    jit = float(gaps.std() / gaps.mean()); rest = log[WAKE:, 1, a] / g['mass']; low = np.percentile(rest, 20); junk = float(abs(low - round(low))); size = np.array([x[1] for x in good_])
                    if jit < .12 and junk < .15 and abs(gaps.mean() / want - 1) < .1: guns.append(dict(i=i, j=j, g=gi, c=c, slow=slow, gliders=int(k[w]), margin=wide[w], score=round(len(good_) * (1 - jit) * (1 - junk), 2), shots=len(good_), gap=round(float(gaps.mean()), 2), jit=round(jit, 3), junk=round(float(junk), 3), sizes=[round(float(v), 2) for v in size][:12], p={x: np.round(v[a], 7).tolist() for x, v in e.items()}))
        if time.time() - last > 30: last = time.time(); note()
    note()
