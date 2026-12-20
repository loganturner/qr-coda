#!/usr/bin/env python3
"""Replace note-off cells by per-voice gates (exp/codec-03.cjs): python3 exp/gate.py in.json out.json [--variants N] [--tol 0.05]
A voice gets gate g (rows) when nearly all its notes end with a note off exactly g rows later; the few longer ones are cut to g.
With --variants, a voice whose notes split between 'off after g' and 'longer' is duplicated: one copy with the gate, one without."""
import argparse, json, collections
ap = argparse.ArgumentParser(); ap.add_argument('inp'); ap.add_argument('out'); ap.add_argument('--variants', type=int, default=0); ap.add_argument('--tol', type=float, default=.05); ap.add_argument('--min', type=int, default=30)
a = ap.parse_args(); J = json.load(open(a.inp)); V = [list(v) + [4] * (5 - len(v)) + [0] for v in J['voices']]; V = [v[:6] for v in V]
def scan():
    st = collections.defaultdict(collections.Counter)     # voice -> Counter(('off', g) | ('long',))
    for row in J['score']:
        ev = [(t, c) for t, c in enumerate(row) if c] + [(len(row), 0)]
        for (t, c), (t2, c2) in zip(ev, ev[1:]):
            if 1 < (c & 127) < 100: st[c >> 10][('off', t2 - t) if (c2 & 127) == 1 else ('next', t2 - t)] += 1
    return st
st = scan(); removed = 0; plan = {}
for v, c in st.items():
    offs = [(n, k[1]) for k, n in c.items() if k[0] == 'off' and k[1] <= 9]
    if not offs: continue
    n, g = max(offs); longer = sum(x for k, x in c.items() if k[1] > g); tot = n + longer
    if n < a.min: continue
    if longer <= a.tol * tot: plan[v] = (g, v)
    elif a.variants and len(V) < 32: a.variants -= 1; V.append(V[v][:5] + [g]); plan[v] = (g, len(V) - 1); continue
    if plan.get(v, (0, 0))[1] == v: V[v][5] = g
for row in J['score']:
    ev = [(t, c) for t, c in enumerate(row) if c] + [(len(row), 0)]
    for (t, c), (t2, c2) in zip(ev, ev[1:]):
        if 1 < (c & 127) < 100 and c >> 10 in plan:
            g, nv = plan[c >> 10]
            if (c2 & 127) == 1 and t2 - t == g: row[t2] = 0; removed += 1; row[t] = (c & 1023) | nv << 10
            elif nv == c >> 10 and t2 - t > g and (c2 & 127) == 1: row[t2] = 0; removed += 1     # same voice gated: a later off is redundant
J['voices'] = V; json.dump(J, open(a.out, 'w')); print('gates', {v: p for v, p in plan.items()}, 'offs removed', removed, 'voices', len(V))
