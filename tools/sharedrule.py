"""Is there a rule under which one creature beats and another sits still? Then a gun's clock and stencil could share a channel.
   python3 tools/sharedrule.py <seconds>   Drops the body of every single-channel creature into the rules of the best clocks (work/clocks.json) and of the still creatures (work/gunclock-parts-still.json), waits 100 units and watches 100 more. Writes work/sharedrule.json.
   python3 tools/sharedrule.py <seconds> wide   The rules of every creature that pulses, strongest first, and only beats that swing by 12% or more: a gun whose clock swings by less keeps poor time. Resumable. Writes work/sharedrule-wide.json {rules done, found}."""
import json, os, subprocess, sys, time, numpy as np, mlx.core as mx
SECS = float(sys.argv[1]) if len(sys.argv) > 1 else 400; N, T, SIZE = 64, 5, 256; t0 = time.time(); f3 = lambda v: mx.array(np.asarray(v, np.float32)[:, None, None])
node = r"""const core=require('./src/core.js'),out=[];for(const c of require('./data/multichannel.js').creatures){if(!c.traits)continue;const r=core.normaliseRule(c.rule);if(r.C!==1||r.R<5)continue;const p=core.resample(core.decodeCells([].concat(c.cells))[0],13/r.R);if(Math.max(p.w,p.h)>46)continue;out.push({id:c.id,name:c.name,w:p.w,h:p.h,P:Array.from(p.data,v=>+v.toFixed(4))});}process.stdout.write(JSON.stringify(out));"""
SEEDS = json.loads(subprocess.run(['node', '-e', node], capture_output=True, text=True, check=True).stdout); by = {c['id']: c for c in json.load(open('work/clocks-in.json'))}
RULES = [(c['id'], c['name'], by[c['id']]['kernels']) for c in json.load(open('work/clocks.json')) if c['good'] >= 2 or c['id'] in ('chan:483', 'find:1000284')] + [(s['id'], s['name'], s['k']) for s in json.load(open('work/gunclock-parts-still.json'))['stills']]
WIDE = 'wide' in sys.argv; SWING = .12 if WIDE else .04; OUT = 'work/sharedrule-wide.json' if WIDE else 'work/sharedrule.json'; done = {}
if WIDE:
    old = {r[0] for r in RULES}; RULES = [(c['id'], c['name'], c['kernels']) for c in sorted(by.values(), key=lambda c: -c['massCV']) if c['id'] not in old]
    if os.path.exists(OUT): q = json.load(open(OUT)); done, res0 = q['done'], q['found']; RULES = [r for r in RULES if r[0] not in done]
RULES.sort(key=lambda r: r[0] not in ('chan:483', 'find:1000284')); print(len(SEEDS), 'bodies,', len(RULES), 'rules', flush=True); x = np.fft.fftfreq(N) * N; D = np.hypot(x[:, None], x[None]) / 13
def kernel(k):
    r = D / k['r']; b = np.array([v for v in k['b'] if v >= 0], float); q = len(b) * r; i = np.minimum(np.floor(q), len(b) - 1).astype(int); f = np.minimum(q - i, 1); p = f * (1 - f)
    v = np.where(r < 1, ((4 * p) ** 4 if k['kn'] == 1 else np.where(p > 1e-9, np.exp(4 - 1 / np.maximum(p, 1e-9)), 0) if k['kn'] == 2 else ((f >= .25) & (f <= .75)) * 1.) * b[i], 0); return mx.array(np.fft.rfft2(v / v.sum()).astype(np.complex64))
yy, xx = np.mgrid[:N, :N]; wave = [mx.array(np.exp(2j * np.pi * a / N).astype(np.complex64)) for a in (yy, xx)]; res = res0 if WIDE and done else []
for rid, name, ks in RULES:
    if time.time() - t0 > SECS: print('out of time before', name); break
    K = [(kernel(k), k['m'], k['s'], k['h'], k['gn']) for k in ks]; tot = sum(k['h'] for k in ks); found = {'still': [], 'beat': []}
    @mx.compile
    def step(Z):
        F = mx.fft.rfft2(Z); d = 0
        for k, m, s, h, gn in K: q = mx.square((mx.fft.irfft2(F * k, s=(N, N)) - m) / s); d = d + h * (2 * mx.square(mx.square(mx.maximum(1 - q / 9, 0))) - 1 if gn == 1 else 2 * mx.exp(-q / 2) - 1 if gn == 2 else mx.where(q <= 1, 1., -1.))
        return mx.clip(Z + d / tot / T, 0, 1)
    for a in range(0, len(SEEDS), SIZE):
        S = SEEDS[a:a + SIZE]; Z = np.zeros((len(S), N, N), np.float32)
        for z, s in zip(Z, S): y0, x0 = (N - s['h']) // 2, (N - s['w']) // 2; z[y0:y0 + s['h'], x0:x0 + s['w']] = np.array(s['P'], np.float32).reshape(s['h'], s['w'])
        Z = mx.array(Z); M, C = [], []
        for t in range(200 * T):
            Z = step(Z)
            if t == 100 * T: was = Z
            if t >= 100 * T: M.append(Z.sum((1, 2))); C += [mx.stack([(Z * w).sum((1, 2)) for w in wave])] if t % T == 0 else []
            if t % 20 == 19: mx.eval(Z, *M[-20:], *C[-4:])
        M = np.array(mx.stack(M)); C = np.array(mx.stack(C)); moved = np.array(mx.abs(Z - was).max((1, 2))); go = np.abs(np.diff(np.unwrap(np.angle(C), axis=0), axis=0).sum(0)).max(0) * N / 2 / np.pi; end = np.array(Z)
        for i, s in enumerate(S):
            if M[:, i].min() < 8 or M[:, i].max() > 900: continue
            swing = float(M[:, i].max() / M[:, i].min() - 1); mid = (M[:, i].max() + M[:, i].min()) / 2; up = np.nonzero((M[1:, i] > mid) & (M[:-1, i] <= mid))[0]; gap = np.diff(up)
            body = lambda: dict(id=s['id'], name=s['name'], mass=round(float(M[:, i].mean()), 2), P=np.round(end[i], 5).tolist())
            if swing < .002 and go[i] < .2 and moved[i] < .02: found['still'].append(dict(body(), moved=round(float(moved[i]), 4)))
            elif swing > SWING and go[i] < 1.5 and len(gap) > 4 and gap.std() / gap.mean() < .08: found['beat'].append(dict(body(), swing=round(swing, 3), period=round(float(gap.mean()) / T, 2)))
    for k in found:  # one of each mass
        L, seen = [], []; [(L.append(b), seen.append(b['mass'])) for b in found[k] if all(abs(b['mass'] - v) > .02 * v for v in seen)]; found[k] = L
    if found['still'] and found['beat']: res.append(dict(id=rid, name=name, kernels=ks, **found))
    done[rid] = [len(found['still']), len(found['beat'])]; json.dump(dict(done=done, found=res) if WIDE else res, open(OUT, 'w'))
    print(int(time.time() - t0), 's', rid, name, '| still:', [(b['name'], b['mass']) for b in found['still']][:4], '| beating:', [(b['name'], b['mass'], b['swing'], b['period']) for b in found['beat']][:4], flush=True)
print(len(res), 'rules hold both')
