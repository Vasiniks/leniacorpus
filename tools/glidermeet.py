"""What happens when two gliders meet? Fires one glider at another at every angle that guns on a square grid can give, and every sideways miss.
   python3 tools/glidermeet.py work/shot-LG01.json work/shot-LG03.json   The first is kept as it is; the others, and the first itself, come at it turned and mirrored.
   Results: work/glidermeet.json [{by, turn, flip, angle, miss, bodies: [[mass, heading, speed]]}]"""
import sys, json, time
FILES = sys.argv[1:]; sys.argv = [sys.argv[0], '0', '1', 'round']
from gunpair import *
from scipy import ndimage as nd
g = G[1]; kg = own(g); t0 = time.time(); SHOT = [json.load(open(f)) for f in FILES]; pic = [np.array(s['shot']['data'], np.float32).reshape(s['shot']['h'], s['shot']['w']) for s in SHOT]; MASS = float(pic[0].sum())
run = mx.compile(lambda A: mx.clip(A + grow(mx.fft.rfft2(A), kg) / T, 0, 1))
def seen(F):  # bodies on open ground: mass and place
    lab, n = nd.label(nd.maximum_filter(F > .1, 7)); return [(float(F[lab == i].sum()), *nd.center_of_mass(F * (lab == i))) for i in range(1, n + 1) if F[lab == i].sum() > 5]
def go(P):  # heading in radians (y down) and speed in cells a unit, measured, not assumed
    A = np.zeros((1, N, N), np.float32); y, x = N // 2 - P.shape[0] // 2, N // 2 - P.shape[1] // 2; A[0, y:y + P.shape[0], x:x + P.shape[1]] = P; A = mx.array(A); at = []
    for t in range(9 * T):
        A = run(A)
        if t in (T * 3 - 1, T * 9 - 1): at.append(seen(np.array(A[0]))[0])
    dy, dx = at[1][1] - at[0][1], at[1][2] - at[0][2]; return np.arctan2(dy, dx), np.hypot(dx, dy) / 6
def lay(F, P, y, x): y, x = int(round(y - P.shape[0] / 2)), int(round(x - P.shape[1] / 2)); F[y:y + P.shape[0], x:x + P.shape[1]] = np.maximum(F[y:y + P.shape[0], x:x + P.shape[1]], P)
a0, v0 = go(pic[0]); jobs = []; AWAY = 5
for by, P in enumerate(pic):
    for flip in (0, 1):
        for turn in range(4):
            Q = np.rot90(P[::-1] if flip else P, turn); a, v = go(Q); rel = np.degrees((a - a0 + np.pi) % (2 * np.pi) - np.pi)
            if abs(rel) < 8: continue
            d = np.array([v * np.sin(a) - v0 * np.sin(a0), v * np.cos(a) - v0 * np.cos(a0)]); d = np.array([-d[1], d[0]]) / np.hypot(*d)
            for miss in range(-22, 23, 1): jobs.append(dict(by=by, turn=turn, flip=flip, angle=round(float(rel), 1), miss=miss, Q=Q, a=a, v=v, off=d * miss))
out = []
for s in range(0, len(jobs), 96):
    J = jobs[s:s + 96]; F = np.zeros((len(J), N, N), np.float32)
    for f, j in zip(F, J): lay(f, pic[0], N / 2 - AWAY * v0 * np.sin(a0), N / 2 - AWAY * v0 * np.cos(a0)); lay(f, j['Q'], N / 2 - AWAY * j['v'] * np.sin(j['a']) + j['off'][0], N / 2 - AWAY * j['v'] * np.cos(j['a']) + j['off'][1])
    A = mx.array(F); snap = []
    for t in range(17 * T):
        A = run(A); (t % 10 == 9) and mx.eval(A)
        if t in (14 * T - 1, 17 * T - 1): snap.append(np.array(A))
    for i, j in enumerate(J):
        p, q = seen(snap[0][i]), seen(snap[1][i]); B = []
        for m, y, x in q:
            if p: k = min(p, key=lambda b: np.hypot(b[1] - y, b[2] - x)); dy, dx = y - k[1], x - k[2]; B.append([round(m / MASS, 2), round(float(np.degrees((np.arctan2(dy, dx) - a0 + np.pi) % (2 * np.pi) - np.pi)), 0), round(float(np.hypot(dy, dx) / 3 / v0), 2)])
        out.append({k: j[k] for k in ('by', 'turn', 'flip', 'angle', 'miss')} | dict(bodies=B))
json.dump(out, open('work/glidermeet.json', 'w')); print(len(out), 'meetings', round(time.time() - t0), 's; heading of the first', round(float(np.degrees(a0)), 1), 'speed', round(float(v0 / R), 3))
def word(o):  # headings are relative to the first glider, whose own is 0
    B = o['bodies']; near = lambda b, a: abs((b[1] - a + 180) % 360 - 180) < 6 and abs(b[0] - 1) < .1 and b[2] > .8
    one, two = any(near(b, 0) for b in B), any(near(b, o['angle']) for b in B)
    return '.' if not B else 'P' if one and two and len(B) == 2 else '1' if one and len(B) == 1 else '2' if two and len(B) == 1 else 't' if len(B) == 1 and abs(B[0][0] - 1) < .1 and B[0][2] > .8 else 'T' if len(B) == 2 and all(abs(b[0] - 1) < .1 and b[2] > .8 for b in B) else '#' if sum(b[0] for b in B) > 4 else 'x'
print('miss -22..22. P both pass, 1 only the first lives, 2 only the second, t one turned, T two turned, . both die, # overgrown, x other')
for k in sorted({(o['by'], o['angle'], o['turn'], o['flip']) for o in out}, key=lambda k: abs(k[1])): print(k, ''.join(word(o) for o in out if (o['by'], o['angle'], o['turn'], o['flip']) == k))
print([o for o in out if word(o) == 'x'][:12])
