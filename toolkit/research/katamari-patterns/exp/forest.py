"""Step 1-2 of the re-description: label copies (echo, doubling, rhythm-locked chord notes), resolve chains to roots."""
import numpy as np, collections, sys
sys.path.insert(0, __file__.rsplit('/', 1)[0])
def label(S, W=24, thr=0.8, dmax=12, minn=4, chords=False):
    """(B,t) -> (A,d,k). d>0: k in {0,+-12} (echo, maybe at the octave). d=0: any k, A<B (rhythm-locked doubling or chord note)."""
    n = S & 127; C, T = S.shape; ton = (n > 1) & (n < 100)
    idx = [np.nonzero(ton[q])[0] for q in range(C)]; lab = {}
    for B in range(C):
        tb = idx[B]
        if len(tb) == 0: continue
        lo = np.searchsorted(tb, tb - W); hi = np.searchsorted(tb, tb + W, side='right'); cnt = hi - lo
        best = np.zeros(len(tb)); who = [None] * len(tb)
        for A in range(C):
            if len(idx[A]) == 0: continue
            for d in range(0, dmax + 1):
                if d == 0 and A >= B: continue
                ta = tb - d; ok = ta >= 0
                hit = np.zeros(len(tb), bool); hit[ok] = ton[A, ta[ok]]
                if hit.sum() < minn: continue
                diff = np.full(len(tb), 99); diff[hit] = n[B, tb[hit]] - n[A, ta[hit]]
                for k in ([None] if d == 0 and chords else [0, 12, -12]):
                    m = hit if k is None else hit & (diff == k)
                    if A == B: m = m & (cnt > 0)
                    if m.sum() < minn: continue
                    cs = np.concatenate([[0], np.cumsum(m)]); frac = (cs[hi] - cs[lo]) / cnt
                    score = frac - 0.001 * d - (0.002 if k else 0) - (0.3 if A == B else 0) + (0.01 if d == 0 else 0)
                    for i in np.nonzero(m & (frac >= thr) & (cnt >= minn) & (score > best))[0]:
                        best[i] = score[i]; who[i] = (A, d, int(diff[i]))
        for i, w in enumerate(who):
            if w: lab[(B, int(tb[i]))] = w
    return lab
def roots(S, lab):
    """(B,t) -> (rootB, rootT, total delay, total transposition) for every copy."""
    out = {}
    def res(key):
        if key in out: return out[key]
        if key not in lab: return None
        A, d, k = lab[key]; par = (A, key[1] - d); r = res(par)
        out[key] = (par[0], par[1], d, k) if r is None else (r[0], r[1], r[2] + d, r[3] + k)
        return out[key]
    for key in lab: res(key)
    return out
if __name__ == '__main__':
    import notes
    D = sys.argv[1]; S = notes.load(D); lab = label(S); R = roots(S, lab); lv = S >> 7 & 7; vo = S >> 10
    print('copies', len(lab), 'self-channel', sum(1 for (B, t), (A, d, k) in lab.items() if A == B))
    sig = collections.defaultdict(list)
    for (B, t), (rb, rt, d, k) in R.items(): sig[(rb, rt)].append((d, k, int(lv[B, t] - lv[rb, rt])))
    H = collections.Counter(frozenset((d, k) for d, k, l in v) for v in sig.values())
    print('roots with children', len(sig), 'distinct (d,k) sets', len(H))
    for s, c in H.most_common(40): print(c, sorted(s))
    HT = collections.Counter(); HL = collections.defaultdict(collections.Counter)
    for v in sig.values():
        for d, k, l in v: HT[(d, k)] += 1; HL[(d, k)][l] += 1
    print([(k, c, HL[k].most_common(3)) for k, c in HT.most_common(30)])
