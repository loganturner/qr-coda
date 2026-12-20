#!/usr/bin/env python3
"""Re-describe a song as dry lines plus layers (delayed / transposed / re-voiced copies rendered by the player).

  python3 exp/transcribe.py $D out.json [--classes 9] [--thr 0.8] [--smooth 1]
Reads $D/grid.npz and $D/song-full.json; writes a song.json for exp/codec-layers.cjs with `layers`.
"""
import argparse, collections, json, sys
import numpy as np
sys.path.insert(0, __file__.rsplit('/', 1)[0])
import forest

def transcribe(S, J, classes=9, thr=0.8, smooth=1, gap=48, verbose=True, W=24):
    C, T = S.shape; n = S & 127; lv = S >> 7 & 7; vo = S >> 10; ton = (n > 1) & (n < 100)
    lab = {k: v for k, v in forest.label(S, thr=thr, W=W).items() if v[0] != k[0]}
    R = forest.roots(S, lab)
    end = np.full((C, T), T)
    for q in range(C):
        nxt = T
        for t in range(T - 1, -1, -1):
            end[q, t] = nxt
            if S[q, t]: nxt = t
    kids = collections.defaultdict(list)
    for (B, t), (rb, rt, d, k) in R.items(): kids[(rb, rt)].append((B, t, d, k))
    ideal = {r: frozenset((d, k) for _, _, d, k in v) for r, v in kids.items()}
    H = collections.Counter(); 
    for s in ideal.values(): H[s] += len(s)
    allowed = [s for s, _ in H.most_common(classes)]
    def fit(s):
        best = frozenset()
        for a in allowed:
            if a <= s and len(a) > len(best): best = a
        return best
    cls = {}
    for q in range(C):
        for t in np.nonzero(ton[q])[0]:
            if (q, int(t)) not in R: cls[(q, int(t))] = fit(ideal.get((q, int(t)), frozenset()))
    if smooth:
        new = {}
        for q in range(C):
            ks = sorted(k for k in cls if k[0] == q)
            for i, key in enumerate(ks):
                nb = [cls[k2] for k2 in ks[max(0, i - 3):i + 4] if abs(k2[1] - key[1]) <= 32]
                c, m = collections.Counter(nb).most_common(1)[0]
                new[key] = c if m * 2 > len(nb) and len(nb) >= 3 else cls[key]
        cls = new
    covered = {}
    for y, (rb, rt, d, k) in R.items():
        if (d, k) in cls[(rb, rt)]: covered[y] = (rb, rt, d, k)
        else: cls[y] = frozenset()
    # layer parameters per (class, tap): level add and voice map, by mode over the covered copies
    lev = collections.defaultdict(collections.Counter); vm = collections.defaultdict(collections.Counter)
    for (B, t), (rb, rt, d, k) in covered.items():
        key = (cls[(rb, rt)], (d, k)); lev[key][int(lv[B, t] - lv[rb, rt])] += 1; vm[key][(int(vo[rb, rt]), int(vo[B, t]))] += 1
    nv = len(J['voices'])
    def params(key):
        l = max(0, lev[key].most_common(1)[0][0]) if lev[key] else 0; m = ''
        for v in range(nv):
            c = collections.Counter({b: x for (a, b), x in vm[key].items() if a == v}); m += '0123456789abcdefghijklmnopqrstuvwxyz'[c.most_common(1)[0][0] if c else v]
        return l, m
    # units: runs of dry notes of one class in one original channel
    units = []
    for q in range(C):
        ks = sorted(k for k in cls if k[0] == q); cur = None
        for key in ks:
            if cur and cls[key] == cur['cls'] and key[1] - cur['notes'][-1][1] <= gap: cur['notes'].append(key)
            else: cur = {'cls': cls[key], 'q': q, 'notes': [key]}; units.append(cur)
    dec = [v[1] for v in J['voices']]     # a note holds its channel until its end, capped: 12 rows for plucked voices (decay >= 4), 48 for sustained ones
    hold = lambda q2, t2: min(int(end[q2, t2]), t2 + (12 if dec[int(vo[q2, t2])] >= 4 else 48))
    for u in units: u['t0'] = u['notes'][0][1]; u['t1'] = max(hold(q2, t2) for q2, t2 in u['notes'])
    units.sort(key=lambda u: (u['t0'], u['q']))
    chans = collections.defaultdict(list)     # class -> list of {free, last, cells}
    for u in units:
        L = chans[u['cls']]; ok = [c for c in L if c['free'] <= u['t0']]
        same = [c for c in ok if c['last'] == u['q']]
        c = same[0] if same else max(ok, key=lambda c: c['free']) if ok else None
        if c is None: c = {'free': 0, 'last': None, 'cells': np.zeros(T, np.int64)}; L.append(c)
        inu = set(u['notes'])
        for (q, t) in u['notes']:
            c['cells'][t] = S[q, t]; e = int(end[q, t])
            if e < T and e <= u['t1'] and (q, e) not in inu and c['cells'][e] == 0: c['cells'][e] = 1
        c['free'] = u['t1'] + 1; c['last'] = u['q']
    drums = [np.where(n[q] >= 100, S[q], 0) for q in range(C) if (n[q] >= 100).any()]
    order = sorted(chans, key=lambda s: (len(s), sorted(s)))
    score = [d.tolist() for d in drums]; layers = []; roles = [1] * len(drums); info = []
    for s in order:
        for c in chans[s]:
            src = len(score); score.append(c['cells'].tolist()); roles.append(0); info.append((sorted(s), int((c['cells'] > 1).sum())))
            for tap in sorted(s):
                l, m = params((s, tap)); layers.append([src, tap[0], l, tap[1], m])
    out = dict(J); out['score'] = score; out['layers'] = layers; out['roles'] = roles
    if verbose:
        dry = sum(1 for k in cls); print(f'tonal {int(ton.sum())}: dry {dry}, covered copies {len(covered)}; coded channels {len(score)}, layers {len(layers)}, rendered {len(score) + len(layers)}', file=sys.stderr)
        for i in info: print('  ', i, file=sys.stderr)
    return out

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('D'); ap.add_argument('out'); ap.add_argument('--classes', type=int, default=9); ap.add_argument('--thr', type=float, default=0.8); ap.add_argument('--smooth', type=int, default=1)
    a = ap.parse_args(); S = np.load(f'{a.D}/grid.npz')['score'].astype(np.int64); J = json.load(open(f'{a.D}/song-full.json'))
    json.dump(transcribe(S, J, a.classes, a.thr, a.smooth), open(a.out, 'w'))
