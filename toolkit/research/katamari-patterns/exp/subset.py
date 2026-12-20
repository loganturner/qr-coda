#!/usr/bin/env python3
"""Keep a subset of the song in place (original channel positions): python3 exp/subset.py $D out.json SPEC [LAYERS]
SPEC is a comma list of items: 'dr' (all drum cells), 'drN' (drum cells of channel N), 'N' (channel N, all tonal notes), 'Nd' (channel N, dry notes only:
those not labelled as an echo / doubling / rhythm-locked harmony of another channel). Channels left empty are dropped."""
import json, sys, numpy as np
sys.path.insert(0, __file__.rsplit('/', 1)[0]); import forest
def build(S, spec, lab):
    C, T = S.shape; n = S & 127; keep = np.zeros_like(S, bool)
    for it in spec.split(','):
        if it == 'dr': keep |= n >= 100
        elif it.startswith('dr'): keep[int(it[2:])] |= n[int(it[2:])] >= 100
        else:
            q = int(it.rstrip('ds')); m = (n[q] > 1) & (n[q] < 100)
            if it.endswith('d'): m &= ~np.array([(q, t) in lab for t in range(T)])
            keep[q] |= m
    out = np.zeros_like(S)
    for q in range(C):
        last = 0     # 0 silent, 1 kept note sounding
        for t in range(T):
            c = S[q, t]
            if not c: continue
            if keep[q, t]: out[q, t] = c; last = 1
            elif last: out[q, t] = 1; last = 0     # a removed note or a note off ends the kept note that was sounding
    return out
if __name__ == '__main__':
    D, o, spec = sys.argv[1:4]; S = np.load(f'{D}/grid.npz')['score'].astype(np.int64); J = json.load(open(f'{D}/song-full.json'))
    lab = {k: v for k, v in forest.label(S, chords=True, thr=0.8).items() if v[0] != k[0]}
    out = build(S, spec, lab); ch = [q for q in range(len(out)) if out[q].any()]
    J['score'] = [out[q].tolist() for q in ch]; J['roles'] = [J['roles'][q] for q in ch]
    if len(sys.argv) > 4 and sys.argv[4]:     # layers: 'src:delay:level:transpose:voicemap;...' with src an original channel number
        J['layers'] = [[ch.index(int(a)), int(d), int(l), int(k), m] for a, d, l, k, m in (x.split(':') for x in sys.argv[4].split(';'))]
    json.dump(J, open(o, 'w'))
    print('kept notes', int(((out & 127) > 1).sum()), 'channels', ch)
