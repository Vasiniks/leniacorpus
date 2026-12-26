"""Compound guns: two copies of a proven gun, one turned or mirrored, placed so that their streams meet. What leaves?
   node tools/guncross.js && python3 tools/guncross.py LG01 [beats] [reach]   Tries all seven ways round and every second sideways miss. Results: work/guncross-<code>.json
   Turning by quarter turns and mirroring map the grid onto itself, so a copy is exactly as good a gun as the original. Everything runs in the gun's own six-channel rule."""
import json, sys, time, numpy as np, mlx.core as mx
from scipy import ndimage as nd
CODE, BEATS, REACH = sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else 3, float(sys.argv[3]) if len(sys.argv) > 3 else 46
U = [u for u in json.load(open('work/guncross-units.json')) if u['code'] == CODE][0]; RULE, R, T, C = U['rule'], U['rule']['R'], U['rule']['T'], U['rule']['C']; BEAT = U['interval'] * T; N = 256
CELLS = np.stack([np.array(p['data'], np.float32).reshape(p['h'], p['w']) for p in U['cells']])
def kernel(k, N):  # as kernelGrid in src/core.js, for the two kinds of ring used here
    x = np.fft.fftfreq(N) * N; r = np.hypot(x[:, None], x[None]) / R / k['r']; b = np.array(k['b'], float); q = len(b) * r; i = np.minimum(np.floor(q), len(b) - 1).astype(int); f = np.minimum(q - i, 1); p = f * (1 - f)
    v = np.where(r < 1, ((4 * p) ** 4 if k['kn'] == 1 else np.where(p > 1e-9, np.exp(4 - 1 / np.maximum(p, 1e-9)), 0)) * b[i], 0); return v / v.sum()
def engine(N):
    tot = np.zeros(C); [tot.__setitem__(k['c'][1], tot[k['c'][1]] + k['h']) for k in RULE['kernels']]; KS = [(mx.fft.rfft2(mx.array(kernel(k, N).astype(np.float32))), k['c'][0], k['c'][1], k['m'], k['s'], k['gn'], float(k['h'] / tot[k['c'][1]])) for k in RULE['kernels']]; mx.eval([k[0] for k in KS])
    y, x = np.mgrid[:N, :N]; edge = np.minimum(np.minimum(x, N - 1 - x), np.minimum(y, N - 1 - y)); keep = mx.array((edge >= 8).astype(np.float32))
    @mx.compile
    def step(Z):
        F = mx.fft.rfft2(Z); D = [0] * C
        for K, a, b, m, s, gn, h in KS:
            u = mx.fft.irfft2(F[:, a] * K, s=(N, N)); d = mx.square((u - m) / s); D[b] = D[b] + h * (2 * mx.square(mx.square(mx.maximum(1 - d / 9, 0))) - 1 if gn == 1 else 2 * mx.exp(-d / 2) - 1 if gn == 2 else mx.where(d <= 1, 1., -1.))
        return mx.clip(Z + mx.stack(D, 1) / T, 0, 1) * keep
    return step
def seen(F):
    lab, n = nd.label(nd.maximum_filter(F > .1, 7)); return [(float(F[lab == i].sum()), *nd.center_of_mass(F * (lab == i))) for i in range(1, n + 1) if F[lab == i].sum() > 8]
def turned(P, k, flip): return np.ascontiguousarray(np.rot90(P[:, ::-1] if flip else P, k, axes=(1, 2)))
def lay(Z, P, y, x): h, w = P.shape[1:]; Z[:, y:y + h, x:x + w] = np.maximum(Z[:, y:y + h, x:x + w], P)
def track(P, steps, step):  # where the first shot of one unit is, step by step, from the unit's corner
    h, w = P.shape[1:]; y0, x0 = N // 2 - h // 2, N // 2 - w // 2; Z = np.zeros((1, C, N, N), np.float32); lay(Z[0], P, y0, x0); Z = mx.array(Z); out = []
    for t in range(steps):
        Z = step(Z)
        if t % 10 == 9:
            B = [b for b in seen(np.array(Z[0, 0])) if np.hypot(b[1] - N / 2, b[2] - N / 2) > 34]
            if B: b = max(B, key=lambda b: np.hypot(b[1] - N / 2, b[2] - N / 2)); out.append((t + 1, b[1] - y0, b[2] - x0, b[0]))
            if out and np.hypot(out[-1][1] - h / 2, out[-1][2] - w / 2) > 80: break
    a, b = out[0], out[-1]; v = np.array([b[1] - a[1], b[2] - a[2]]) / (b[0] - a[0]); return a[0], np.array(a[1:3]), v, b[3]
def crossings(step, S, steps, start, va, MASS, EV=6):  # run them together and note every body that leaves: when, how heavy, and its heading from the first gun's own
    Z = np.zeros((len(S), C, N, N), np.float32)
    for z, (cells, y, x) in zip(Z, S): lay(z, cells, y, x)
    Z = mx.array(Z); out = [[] for _ in S]; before = [[] for _ in S]; rim = lambda b: min(b[1], b[2], N - b[1], N - b[2])
    for t in range(steps):
        Z = step(Z); (t % 8 == 7) and mx.eval(Z)
        if t % EV == EV - 1 and t > start:
            A = np.array(Z[:, 0])
            for i in range(len(S)):
                B = seen(A[i])
                for b in B:
                    was = min(before[i], key=lambda q: np.hypot(q[1] - b[1], q[2] - b[2]), default=None)
                    if rim(b) < 30 and was and rim(was) >= 30: out[i].append((t, round(b[0] / MASS, 2), round(float((np.degrees(np.arctan2(b[1] - was[1], b[2] - was[2]) - np.arctan2(va[0], va[1])) + 180) % 360 - 180))))
                before[i] = B
    return out
def arrange(k, f, dy, dx):  # both units in one frame, and the place of the first in it
    Q = turned(CELLS, k, f); (h0, w0), (h, w) = CELLS.shape[1:], Q.shape[1:]; top, left = min(0, dy), min(0, dx); Z = np.zeros((C, max(h0, dy + h) - top, max(w0, dx + w) - left), np.float32); lay(Z, CELLS, -top, -left); lay(Z, Q, dy - top, dx - left); return Z, -top, -left
if __name__ == '__main__' and 'long' in sys.argv:  # watch the promising ones for eight beats, as they are and twice from a 10% shake
    t0 = time.time(); step = engine(N); ta, pa, va, MASS = track(CELLS, int(1.7 * BEAT), step); res = json.load(open(f'work/guncross-{CODE}.json')); rng = np.random.default_rng(5); off = lambda a, b: abs((a - b + 180) % 360 - 180); last = max(e[0] for r in res for e in r['events']); pick = []
    for r in res:
        E = [e for e in r['events'] if e[0] > last - .8 * BEAT]; new = [e for e in E if min(off(e[2], 0), off(e[2], r['rel'])) > 14 and abs(e[1] - 1) < .1]
        if new: pick.append((len(E) == len(new), -len(E), r))
    pick.sort(key=lambda q: (-q[0], -q[1])); pick = [q[2] for q in pick][:int(sys.argv[sys.argv.index('long') + 1])]; runs = []
    for r in pick:
        Z, y0, x0 = arrange(r['turn'], r['flip'], r['dy'], r['dx']); away = max(0, REACH - np.hypot(pa[0] - CELLS.shape[1] / 2, pa[1] - CELLS.shape[2] / 2)) / np.hypot(*va); meet = pa + va * away + np.array([y0, x0]); y, x = np.round(N / 2 - meet).astype(int); y, x = int(np.clip(y, 12, N - 12 - Z.shape[1])), int(np.clip(x, 12, N - 12 - Z.shape[2]))
        for shake in (0, .1, .1): runs.append((r, shake, (np.clip(Z * (1 + shake * rng.normal(size=Z.shape)), 0, 1).astype(np.float32), y, x)))
    print(len(pick), 'arrangements,', len(runs), 'runs', flush=True); out = []
    for s in range(0, len(runs), 20):
        J = runs[s:s + 20]
        for (r, shake, _), ev in zip(J, crossings(step, [j[2] for j in J], int((BEATS + .6) * BEAT), .8 * BEAT, va, MASS)):
            late = [e for e in ev if e[0] > 2.8 * BEAT]; ang = [e[2] for e in late]; per = len(late) / (BEATS - 2.2); out.append(dict(r, shake=shake, long=ev, per=round(per, 2)))
            print(r['turn'], r['flip'], f"{r['rel']:7.1f} miss {r['miss']:4d} shake {shake}", f'per beat {per:.2f}', ' '.join(f"{int(e[0])}:{e[1]}@{e[2]}" for e in ev), flush=True)
        json.dump(out, open(f'work/guncross-{CODE}-long.json', 'w'))
    print('done', round(time.time() - t0), 's'); sys.exit()
if __name__ == '__main__':
    t0 = time.time(); step = engine(N); ways = [(k, f) for f in (0, 1) for k in range(4) if (k, f) != (0, 0)]; one = track(CELLS, int(1.7 * BEAT), step); ta, pa, va, MASS = one; h0, w0 = CELLS.shape[1:]; speed = np.hypot(*va); jobs = []
    print(CODE, 'beat', round(BEAT, 1), 'steps; shot mass', round(MASS, 1), 'heading', round(float(np.degrees(np.arctan2(va[0], va[1]))), 1), 'speed', round(float(speed), 3), 'cells a step', flush=True)
    away = max(0, REACH - np.hypot(pa[0] - h0 / 2, pa[1] - w0 / 2)) / speed
    for k, f in ways:
        Q = turned(CELLS, k, f); _, pb, vb, _ = track(Q, int(1.7 * BEAT), step); rel = float((np.degrees(np.arctan2(vb[0], vb[1]) - np.arctan2(va[0], va[1])) + 180) % 360 - 180); d = vb - va; d = np.array([-d[1], d[0]]) / max(np.hypot(*d), 1e-9)
        for miss in range(-22, 23, 2):
            at = pa + va * away + d * miss - pb - vb * away; dy, dx = int(round(at[0])), int(round(at[1])); h, w = Q.shape[1:]
            gap = max(max(dy, -dy) - (h0 if dy > 0 else h), max(dx, -dx) - (w0 if dx > 0 else w))
            if gap < 1.6 * R: continue  # too near: the two would feel each other
            top, left = min(0, dy), min(0, dx); H, W = max(h0, dy + h) - top, max(w0, dx + w) - left; Z = np.zeros((C, H, W), np.float32); lay(Z, CELLS, -top, -left); lay(Z, Q, dy - top, dx - left)
            if max(H, W) < 150: jobs.append(dict(turn=k, flip=f, miss=miss, rel=round(rel, 1), dy=dy, dx=dx, cells=Z, meet=pa + va * away - np.array([top, left])))
    print(len(jobs), 'arrangements', round(time.time() - t0), 's', flush=True); res = []
    for s in range(0, len(jobs), 20):
        J = jobs[s:s + 20]; Z = np.zeros((len(J), C, N, N), np.float32)
        for z, j in zip(Z, J): y, x = np.round(N / 2 - j['meet']).astype(int); y, x = int(np.clip(y, 12, N - 12 - j['cells'].shape[1])), int(np.clip(x, 12, N - 12 - j['cells'].shape[2])); j['o'] = (y, x); lay(z, j['cells'], y, x)
        Z = mx.array(Z); near = [[] for _ in J]; before = [[] for _ in J]; EV = 6
        for t in range(int((BEATS + 1.4) * BEAT)):
            Z = step(Z); (t % 8 == 7) and mx.eval(Z)
            if t % EV == EV - 1 and t > BEAT * .8:  # a body crossing a line 24 cells inside the border has left. Its heading is read from its last two places
                A = np.array(Z[:, 0])
                for i in range(len(J)):
                    B = seen(A[i])
                    for b in B:
                        e = min(b[1], b[2], N - b[1], N - b[2]); was = min(before[i], key=lambda q: np.hypot(q[1] - b[1], q[2] - b[2]), default=None)
                        if e < 30 and was and min(was[1], was[2], N - was[1], N - was[2]) >= 30: near[i].append((t, round(b[0] / MASS, 2), round(float((np.degrees(np.arctan2(b[1] - was[1], b[2] - was[2]) - np.arctan2(va[0], va[1])) + 180) % 360 - 180))))
                    before[i] = B
        for j, ev, b in zip(J, near, before): res.append(dict({k: j[k] for k in ('turn', 'flip', 'miss', 'rel', 'dy', 'dx')}, events=ev, left=len(b)))
        json.dump(res, open(f'work/guncross-{CODE}.json', 'w')); print(len(res), round(time.time() - t0), 's', flush=True)
    for r in res: print(r['turn'], r['flip'], f"{r['rel']:7.1f} miss {r['miss']:4d}", ' '.join(f"{int(e[0])}:{e[1]}@{e[2]}" for e in r['events']))
