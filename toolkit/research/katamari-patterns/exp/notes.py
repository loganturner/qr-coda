"""Shared helpers: load the grid as notes, find per-window copy relations between channels."""
import numpy as np, collections
def load(D):
    g = np.load(f'{D}/grid.npz'); return g['score'].astype(np.int64)
def copy_labels(S, W=24, thr=0.75, dmax=12, minn=4, ks=(0, 12, -12)):
    """For every tonal note in channel B, decide whether it is a copy of a note in channel A at (t-d, p-k).
    A note is a copy when, among B's tonal notes within +-W rows, at least thr are matched by the same (A,d,k).
    Returns dict (B,t) -> (A, d, k). Sources earlier in time, or same time with A != B."""
    n = S & 127; C, T = S.shape; ton = (n > 1) & (n < 100)
    lab = {}
    idx = [np.nonzero(ton[q])[0] for q in range(C)]
    for B in range(C):
        tb = idx[B]
        if len(tb) == 0: continue
        cand = {}
        for A in range(C):
            if len(idx[A]) == 0: continue
            for d in range(0, dmax + 1):
                if A == B and d == 0: continue
                ta = tb - d; ok = ta >= 0
                hit = np.zeros(len(tb), bool); hit[ok] = ton[A, ta[ok]]
                if hit.sum() < minn: continue
                diff = np.zeros(len(tb), int); diff[hit] = n[B, tb[hit]] - n[A, ta[hit]]
                for k in ks:
                    m = hit & (diff == k)
                    if m.sum() >= minn: cand[(A, d, k)] = m
        best = np.zeros(len(tb)); who = [None] * len(tb)
        for key, m in cand.items():
            cs = np.concatenate([[0], np.cumsum(m)])
            lo = np.searchsorted(tb, tb - W); hi = np.searchsorted(tb, tb + W, side='right')
            cnt = hi - lo; frac = (cs[hi] - cs[lo]) / cnt
            score = frac - 0.001 * key[1] - (0.002 if key[2] else 0) - (0.003 if key[0] == B else 0)   # prefer short delay, unison, another channel
            for i in np.nonzero(m & (frac >= thr) & (cnt >= minn) & (score > best))[0]:
                best[i] = score[i]; who[i] = key
        for i, w in enumerate(who):
            if w: lab[(B, int(tb[i]))] = w
    return lab
