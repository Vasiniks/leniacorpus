"""Run the variations written by `node tools/revolver.js near ...` on the usual grid and on one 1.5 times as fine, and rank them: python3 tools/bothgrids.py <beats> [noise] [out.json] [one]
   A stream is a set of whole gliders that leave within 25 degrees of one another. A stream counts by the share of beats on which it fired; the score is the best stream's share on the worse of the two grids, then the second's, and so on.
   one: look for a single clean stream instead, so whatever else leaves counts against it, and so does a heading that wanders."""
import json, subprocess, sys
beats, noise, out = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else '0.02', sys.argv[3] if len(sys.argv) > 3 else 'work/bothgrids.json'
for a, b, n, k in (('gunrun-in', 'gunrun-usual', '224', '20'), ('gunrun-in-fine', 'gunrun-fine', '336', '10')): subprocess.run([sys.executable, 'tools/gunrun.py', f'work/{a}.json', f'work/{b}.json', beats, n, noise, k], check=True, stdout=subprocess.DEVNULL)
off = lambda a, b: abs((a - b + 180) % 360 - 180)
def streams(r):
    S = []; want = int(float(beats) - 1.3); E = [e for e in r['events'] if e[0] > 1]; junk = sum(not .85 < e[1] < 1.15 for e in E)
    for e in E:
        if .85 < e[1] < 1.15:
            for s in S:
                if off(s[0][2], e[2]) < 25: s.append(e); break
            else: S.append([e])
    return [(round(s[0][2]), min(1, len({int(e[0] - s[0][0] % 1 + .5) for e in s}) / want), max(off(e[2], s[0][2]) for e in s)) for s in S], junk
ONE = 'one' in sys.argv
U = {r['id']: r for r in json.load(open('work/gunrun-usual.json'))}; L = []
for r in json.load(open('work/gunrun-fine.json')):
    (a, ja), (b, jb) = streams(U[r['id']]), streams(r); both = sorted((min(p[1], q[1]) for p in a for q in b if off(p[0], q[0]) < 25), reverse=True); extra = sum(p[1] for p in a + b) - 2 * sum(both)
    L.append(dict(id=r['id'], stamp=r['stamp'], score=round((max((min(p[1], q[1]) ** 3 - max(p[2], q[2]) / 60 - .8 * (sum(z[1] for z in a + b) - p[1] - q[1]) for p in a for q in b if off(p[0], q[0]) < 25), default=-9) if ONE else sum(v ** 3 for v in both) - .6 * extra) - .5 * (ja + jb > 0), 3), both=both, usual=a, fine=b, junk=[ja, jb]))
L.sort(key=lambda q: -q['score']); json.dump(L, open(out, 'w'))
for q in L[:8]: print(q['id'], q['score'], 'usual', [(s[0], round(s[1], 2), round(s[2])) for s in q['usual']], 'fine', [(s[0], round(s[1], 2), round(s[2])) for s in q['fine']], 'junk', q['junk'])
