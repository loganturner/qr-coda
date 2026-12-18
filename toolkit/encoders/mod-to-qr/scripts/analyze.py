"""Turn a parsed module into the compact score the QR player understands.

Score cell S[channel][row]: 0 nothing, 1 off, else pitch + 128*attribute
  pitch 2..99 tonal (pitch 50 = REF Hz), 100+k = drum k;  attribute = voice*8 + level (3 dB steps, 0 loudest)
"""
import numpy as np
from modparse import walk

SR = 44100
REF = 266.2
DEC = [.3 * 2 ** d for d in range(10)]          # decay digit -> 1/s; must match player.js
ENVHOP = 256


class Song: pass


def sample_env(s):
    if not hasattr(s, '_env'):
        n = max(1, len(s.data) // ENVHOP + 1); p = np.pad(s.data, (0, n * ENVHOP - len(s.data))).reshape(n, ENVHOP)
        s._env = np.sqrt((p ** 2).mean(1)); s.rms = float(np.sqrt((s.data ** 2).mean())) + 1e-9
        s._lrms = float(np.sqrt((s.data[s.loop[0]:s.loop[0] + s.loop[1]] ** 2).mean())) if s.loop else 0
    return s._env


def amp_at(s, pos):
    """RMS amplitude of the sample at source positions pos (array)."""
    e = sample_env(s); L = len(s.data); k = (pos / ENVHOP).astype(int); out = np.where(k < len(e), e[np.minimum(k, len(e) - 1)], 0.)
    if s.loop:
        st, ln = s.loop; inl = pos >= st + ln
        if ln < 4 * ENVHOP: out = np.where(pos >= st, s._lrms, out)
        else: out = np.where(inl, e[np.minimum(((st + (pos - st) % ln) / ENVHOP).astype(int), len(e) - 1)], out)
    return np.where((pos < L) | bool(s.loop), out, 0.)


def env_at(I, tick, off):
    """Instrument volume envelope value (0..1)."""
    if not I.env: return 1. if off is None else (max(0., 1 - I.fade * (tick - off)) if I.fade else 0.)
    P = I.env; t = tick
    if I.sus is not None and I.sus < len(P):
        st = P[I.sus][0]
        t = min(t, st) if off is None else (tick - off + min(off, st))
    if I.envloop and off is None:
        a, b = P[min(I.envloop[0], len(P) - 1)][0], P[min(I.envloop[1], len(P) - 1)][0]
        if b > a and t > b: t = a + (t - a) % (b - a)
    v = P[-1][1]
    for (x0, y0), (x1, y1) in zip(P, P[1:]):
        if t <= x1: v = y0 + (y1 - y0) * max(0, t - x0) / max(1, x1 - x0); break
    return v / 64 * (1. if off is None else max(0., 1 - I.fade * (tick - off)))


def period(s):
    """Fundamental period in samples and a 0..1 confidence."""
    if hasattr(s, '_per'): return s._per
    d = s.data
    if s.loop and s.loop[1] <= 4096:
        st, ln = s.loop; seg = np.tile(d[st:st + ln], max(2, 8192 // ln + 1))[:8192]
    else:
        sample_env(s); k = int(np.argmax(s._env)) * ENVHOP; a = min(k + 600, max(0, len(d) - 4096)); seg = d[a:a + 8192]
    if len(seg) < 64: s._per = (len(seg) or 1, 0.); return s._per
    seg = seg - seg.mean(); n = len(seg); m = min(n // 2, 2048); F = np.fft.rfft(seg, 4 * n); ac = np.fft.irfft(abs(F) ** 2)[:m]
    c = np.concatenate([[0], np.cumsum(seg ** 2)]); tau = np.arange(m); en = c[n - tau] + (c[n] - c[tau]); nsd = 2 * ac / (en + 1e-9)
    neg = np.where(nsd < 0)[0]
    if not len(neg): s._per = (m, 0.); return s._per
    k0 = neg[0]; pk = [i for i in range(max(k0, 2), m - 1) if nsd[i] > nsd[i - 1] and nsd[i] >= nsd[i + 1]]
    if not pk: s._per = (m, 0.); return s._per
    best = max(nsd[i] for i in pk); i = next(i for i in pk if nsd[i] >= .93 * best)
    a, b, g = nsd[i - 1], nsd[i], nsd[i + 1]; p = i + .5 * (a - g) / (a - 2 * b + g - 1e-12)
    if s.loop and s.loop[1] <= 4096: p = s.loop[1] / max(1, round(s.loop[1] / p))
    s._per = (p, float(max(0, best))); return s._per


def noisiness(s):
    """Spectral flatness: near 0 for tones and chords, above about 0.05 for noise."""
    d = s.data[:65536]
    if len(d) < 16: return 1.
    P = abs(np.fft.rfft(d * np.hanning(len(d)))) ** 2 + 1e-12; return float(np.exp(np.log(P).mean()) / P.mean())


def swells(s, rate):
    """A long sound that peaks late, such as a reverse cymbal. The drum synth can only decay, so it would crash early instead."""
    if len(s.data) < 16: return False
    e = sample_env(s); pk = int(np.argmax(e)) * ENVHOP / rate; n = max(1, int(.15 * rate / ENVHOP)); return not s.loop and pk > .4 and e[:n].max() < .4 * e.max()


def cycle(s, N=64):
    """One averaged cycle, zero mean, peak 1."""
    p, _ = period(s); d = s.data
    if s.loop and s.loop[1] <= 4096: st = s.loop[0]; m = max(1, round(s.loop[1] / p)); d = np.concatenate([d[:st + s.loop[1]], d[st:st + s.loop[1]]])
    else: st = int(np.argmax(sample_env(s))) * ENVHOP + 600; st = max(0, min(st, int(len(d) - 5 * p))); m = max(1, min(4, int((len(d) - st) / p)))
    x = np.arange(len(d)); w = np.zeros(N * 4)
    for k in range(m): w += np.interp(st + p * (k + np.arange(N * 4) / (N * 4)), x, d)
    w = w.reshape(N, 4).mean(1); w -= w.mean(); return w / (abs(w).max() + 1e-9)


def fit_decay(seq, dt):
    """Best (amplitude, decay digit) for an amplitude sequence sampled every dt seconds."""
    t = np.arange(len(seq)) * dt; best = None
    for d, r in enumerate(DEC):
        e = np.exp(-r * t); A = (seq * e).sum() / (e * e).sum(); err = ((seq - A * e) ** 2).sum()
        if best is None or err < best[0] * .98: best = (err, A, d)
    return best[1], best[2]


def notes_of(m, W, cfg):
    """Simulate volumes tick by tick. Returns note dicts and off events per channel."""
    notes = []; offs = []
    arp_rows = vib_rows = tp_notes = 0
    for c in range(m.channels):
        cur = None; ins = 0; vol = 0; mem = 0; arpm = (0, 0); cv = m.chanvol[c] if m.chanvol else 1
        for t, (oi, p, r, sp, te, gv, pd) in enumerate(W):
            nt, i, v, fx = m.patterns[p][r][c]; tick = 2.5 / te; D = dict((f[0], f[1:]) for f in fx)
            if i: ins = i
            I = m.instruments.get(ins); delay = min(D['delay'][0], sp) if 'delay' in D else 0; smp = None
            if nt > 0 and I: smp, sh = I.sample(nt)
            if nt > 0 and smp is not None and delay < sp:
                if i or cur is None: vol = smp.vol
                rate = smp.rate * 2 ** ((nt + sh - 60) / 12); slide = 'tp' in D and cur is not None and cur['ins'] == ins
                if cur is not None and slide: pos, tk = cur['pos'], cur['tk']; tp_notes += 1
                else: pos, tk = float(0), 0
                cur = dict(v0=vol if v < 0 else v, sig=(D.get('vs'), 'tp' in D), c=c, t=t, ins=ins, smp=smp, I=I, rate=rate, pos=pos, tk=tk, off=None, seq=[], rows=[], arp=None, dt=tick, slide=slide); notes.append(cur)
            elif nt > 0 and I and smp is None and cur is not None: offs.append((c, t)); cur = None
            elif i and cur is not None and m.kind != 'XM': vol = cur['smp'].vol
            elif i and cur is not None and nt == 0: vol = cur['smp'].vol; cur['tk'] = 0
            if v >= 0: vol = v
            if 'setvol' in D: vol = D['setvol'][0]
            if 'fvs' in D: vol += D['fvs'][0]
            if nt == -1 and cur is not None: cur['off'] = cur['tk']
            if nt == -2 and cur is not None: offs.append((c, t)); cur = None
            vs = 0
            if 'vs' in D: vs = D['vs'][0]; vs = mem if vs is None else vs; mem = vs
            vol = max(0, min(64, vol))
            if cur is None: continue
            if 'arp' in D:
                a = D['arp']; arpm = arpm if a[0] is None else a; arp_rows += 1
                if cur['arp'] is None and t - cur['t'] < 2: cur['arp'] = arpm
            vib_rows += 'vib' in D
            for k in range(sp * (1 + pd)):
                if k and vs: vol = max(0, min(64, vol + vs))
                if 'cut' in D and k >= D['cut'][0]: vol = 0
                a = vol / 64 * gv / 64 * cv * env_at(cur['I'], cur['tk'], cur['off']) * float(amp_at(cur['smp'], np.array([cur['pos']]))[0])
                cur['seq'].append(a); cur['rows'].append(t); cur['tk'] += 1; cur['pos'] += cur['rate'] * tick
                # follow decays only as long as they matter
            if cur['off'] is not None and not cur['I'].env and not cur['I'].fade: offs.append((c, t)); cur = None
            elif len(cur['seq']) > 3 and max(cur['seq'][-3:]) <= 0 and vol == 0 and vs <= 0 and v < 0: pass
    return notes, offs, dict(arp=arp_rows, vib=vib_rows, tp=tp_notes)


def mel(x, n=32, W=1024, H=256):
    x = np.pad(x, (W // 2, W)); fr = np.lib.stride_tricks.sliding_window_view(x, W)[::H] * np.hanning(W); P = abs(np.fft.rfft(fr)) ** 2
    f = np.fft.rfftfreq(W, 1 / SR); g = lambda f: 2595 * np.log10(1 + f / 700); b = np.clip((g(f) - g(40)) / (g(18000) - g(40)) * n, 0, n - .01).astype(int)
    out = np.zeros((len(P), n)); np.add.at(out.T, b, P.T); return out


NOISE = np.random.default_rng(1).uniform(-1, 1, SR)


def drum_synth(p, L):
    from scipy.signal import lfilter
    gn, h, d, gt, F = p; tt = np.arange(L) / SR; H = 2. ** -h; w = NOISE[:L]; lp = lfilter([H], [1, H - 1], w)
    return ((2 ** (gn / 2 - 3.5) if gn else 0) * (w - lp) + (2 ** (gt / 2 - 3.5) if gt else 0) * np.sin(F * 20 * np.sqrt(tt))) * np.exp(-tt * (d * 6 + 2))


def fit_drum(args):
    """Fit the 5-digit drum (noise gain, brightness, decay, tone gain, tone pitch) to a sample played at rate."""
    data, rate = args; L = int(min(len(data) / rate, .5) * SR)
    if L < 64: return [1, 2, 9, 0, 0]
    y = np.interp(np.arange(L) * rate / SR, np.arange(len(data)), data); y = y / (abs(y).max() + 1e-9); A = mel(y); fl = A.max() * 1e-4; la = np.log(A + fl); wa = A ** .25; wa /= wa.sum()
    def cost(p):
        if not (p[0] and p[1]) and not (p[3] and p[4]): return 1e9
        B = mel(drum_synth(p, L)); wb = B ** .25; return (abs(la - np.log(B + fl)) * (wa + wb / (wb.sum() + 1e-9))).sum()
    best = None
    for st in ([5, 9, 3, 7, 6], [6, 2, 3, 0, 5], [5, 5, 1, 4, 8]):
        p = list(st); c = cost(p); ch = True
        while ch:
            ch = False
            for j in range(5):
                for v in range(10):
                    if v == p[j] or (j == 4 and (not p[3] or not v)) or (j == 1 and (not p[0] or not v)): continue
                    q = p[:]; q[j] = v; cq = cost(q)
                    if cq < c - 1e-9: c, p, ch = cq, q, True
        if best is None or c < best[0]: best = (c, p)
    p = best[1]; e = np.sqrt((y ** 2).mean()); g = int(round(2 * np.log2(e / (np.sqrt((drum_synth(p, L) ** 2).mean()) + 1e-9))))      # match loudness, keep the noise/tone balance
    if abs(g) < 2: return p
    for i in (0, 3):
        if p[i]: p[i] = int(min(9, max(1, p[i] + g)))
    return p


def quantize(S, N):
    S.N = N; S.waves = []
    for w in S.raw:
        x = w.reshape(N, -1).mean(1); x = x / (abs(x).max() + 1e-9); S.waves.append([int(round((v + 1) * 4.5)) for v in x])


def spec(w): return abs(np.fft.rfft(w))[1:24]


def build(m, cfg):
    S = Song(); W = walk(m)
    if cfg.get('start') or cfg.get('end'):
        tm = np.concatenate([[0], np.cumsum([w[3] * (1 + w[6]) * 2.5 / w[4] for w in W])])
        a, b = np.searchsorted(tm, cfg.get('start') or 0), np.searchsorted(tm, cfg.get('end') or 1e9); W = W[a:b]
    if not W: raise SystemExit('no playable rows in that range')
    notes, offs, stats = notes_of(m, W, cfg); S.stats = stats; S.W = W
    drop = set(cfg.get('drop_channels', [])); notes = [n for n in notes if n['c'] not in drop and n['seq']]; offs = [o for o in offs if o[0] not in drop]
    over = {int(k): v for k, v in cfg.get('instruments', {}).items()}; muted = {k for k, v in over.items() if v == 'mute'}
    for n in notes:
        n['mute'] = n['ins'] in muted; n['key'] = (n['ins'], id(n['smp'])); n['seq'] = np.array(n['seq']); n['E'] = float((n['seq'] ** 2).sum() * n['dt'])
    # --- tonal or drum?
    groups = {}
    for n in notes: groups.setdefault(n['key'], []).append(n)
    S.instr = []; kinds = {}
    for k, g in groups.items():
        s = g[0]['smp']; p, conf = period(s); npitch = len({round(12 * np.log2(x['rate'])) for x in g}); short = s.loop and s.loop[1] / g[0]['rate'] < .1
        dur = len(s.data) / g[0]['rate']
        nz = noisiness(s)
        # Many pitches alone do not make an instrument melodic: cymbals, snares and shakers get tuned too, and
        # playing noise as a held tone is the worst mistake this tool can make. Chord samples score low on conf but are not noisy.
        kind = 'tonal' if (conf > .68 and (npitch >= 4 or short)) or conf > .85 or (npitch >= 6 and conf > .3 and nz < .06) else 'drum'
        if kind == 'drum' and swells(s, g[0]['rate']): kind = 'swell'
        kind = over.get(k[0], kind); kinds[k] = kind = 'drum' if kind == 'mute' else kind
        if kind == 'swell':
            for x in g: x['mute'] = True
        S.instr.append(dict(ins=k[0], name=(m.instruments[k[0]].name or s.name), kind=kind, notes=len(g), pitches=npitch, conf=round(conf, 2), dur=round(dur, 2), energy=sum(x['E'] for x in g)))
    et = sum(x['energy'] for x in S.instr) + 1e-12
    for x in S.instr: x['energy'] = round(x['energy'] / et, 4)
    notes = [n for n in notes if not n['mute']]
    # --- pitches
    ton = [n for n in notes if kinds[n['key']] == 'tonal']
    for n in ton: n['semi'] = 50 + 12 * np.log2(n['rate'] / period(n['smp'])[0] / REF)
    sh = 0.
    if ton:
        ph = sum(np.sqrt(n['E']) * np.exp(2j * np.pi * n['semi']) for n in ton); sh = float(np.angle(ph) / 2 / np.pi)
    S.tune = sh
    for n in ton:
        y = int(round(n['semi'] - sh))
        while y < 2: y += 12
        while y > 99: y -= 12
        n['y'] = y
    # --- drums: cluster (sample, pitch)
    dk = {}
    for n in notes:
        if kinds[n['key']] == 'drum': n['dk'] = (n['key'], int(round(12 * np.log2(n['rate'])))); dk.setdefault(n['dk'], []).append(n)
    rank = sorted(dk, key=lambda k: -sum(x['E'] ** .5 for x in dk[k])); keep = []
    maxd = cfg.get('max_drums', 10)
    for k in rank:
        near = [q for q in keep if q[0] == k[0] and abs(q[1] - k[1]) <= cfg.get('drum_merge', 4)]
        if not near and len(keep) < maxd: keep.append(k)
    def dmap(k):
        same = [q for q in keep if q[0] == k[0]]
        if same: return min(same, key=lambda q: abs(q[1] - k[1]))
        a = mel(np.resize(dk[k][0]['smp'].data, 4096)).mean(0); return min(keep, key=lambda q: -np.corrcoef(np.log(a + 1e-6), np.log(mel(np.resize(dk[q][0]['smp'].data, 4096)).mean(0) + 1e-6))[0, 1])
    S.drums = []
    if keep:
        from multiprocessing import Pool
        jobs = [(dk[k][0]['smp'].data[:200000], dk[k][0]['rate']) for k in keep]
        with Pool(min(4, len(jobs))) as P: S.drums = P.map(fit_drum, jobs)
    for k, g in dk.items():
        j = keep.index(dmap(k))
        for n in g: n['y'] = 100 + j; n['gain'] = float(abs(n['smp'].data).max()) * max(n['seq'][:2]) / (amp_at(n['smp'], np.array([0.]))[0] + 1e-9) if amp_at(n['smp'], np.array([0.]))[0] > 1e-4 else float(max(n['seq'])); n['voice'] = 0
    S.drum_src = [(k[0][0], k[1]) for k in keep]
    # --- voices: (waveform, decay digit, arpeggio)
    arps_on = cfg.get('arps', 'auto'); tot = sum(n['E'] ** .5 for n in notes) + 1e-9
    aw = sum(n['E'] ** .5 for n in ton if n['arp'] and any(n['arp'])) / tot; arps_on = aw > .015 if arps_on == 'auto' else arps_on; S.arps = bool(arps_on)
    for n in ton:
        lim = min(len(n['seq']), max(1, int(2 / n['dt']))); n['A'], n['d'] = fit_decay(n['seq'][:lim], n['dt'])
        n['d'] = 0 if len(n['seq']) < 3 and n['d'] < 5 else n['d']; n['ar'] = tuple(sorted(n['arp'])) if arps_on and n['arp'] and any(n['arp']) else (0, 0)
    # equivalent notes must get identical settings: small differences cost more bytes than they are worth in sound
    grp = {}
    for n in ton: grp.setdefault((n['key'], n['v0'], n['sig'], n['ar']), []).append(n)
    for g in grp.values():
        w = np.array([n['E'] ** .5 + 1e-9 for n in g]); ds = [n['d'] for n in g]; d = max(set(ds), key=lambda d: sum(x for x, q in zip(w, ds) if q == d))
        same = sorted((n['A'], x) for n, x, q in zip(g, w, ds) if q == d); cs = np.cumsum([x for _, x in same]); A = same[int(np.searchsorted(cs, cs[-1] / 2))][0]
        for n in g:
            if n['d'] == d or abs(n['d'] - d) <= 3 or len(n['seq']) < 12: n['d'] = d
            if n['d'] == d and .5 < n['A'] / (A + 1e-12) < 2: n['A'] = A
    waves = {}
    for n in ton: waves.setdefault(n['key'], [cycle(n['smp']), 0.]); waves[n['key']][1] += n['E'] ** .5
    wl = [[[k], w, e] for k, (w, e) in sorted(waves.items(), key=lambda z: -z[1][1])]
    def wd(a, b): A, B = spec(a) * np.arange(1, 24) ** .5, spec(b) * np.arange(1, 24) ** .5; return float(np.linalg.norm(A / np.linalg.norm(A) - B / np.linalg.norm(B)))
    maxw = cfg.get('max_waves', 5); wt = cfg.get('wave_merge', .12)
    while len(wl) > 1:
        b = min(((wd(wl[i][1], wl[j][1]) * (min(wl[i][2], wl[j][2]) / tot) ** .3, i, j) for i in range(len(wl)) for j in range(i)), key=lambda z: z[0])
        if len(wl) <= maxw and b[0] > wt: break
        _, i, j = b; i, j = (i, j) if wl[i][2] < wl[j][2] else (j, i); wl[j][0] += wl[i][0]; wl[j][2] += wl[i][2]; del wl[i]
    widx = {k: i for i, w in enumerate(wl) for k in w[0]}; S.raw = [w[1] for w in wl]; quantize(S, cfg.get('wave_points') or 16)
    vw = {}
    for n in ton: n['vk'] = (widx[n['key']], n['d'], n['ar']); vw[n['vk']] = vw.get(n['vk'], 0) + n['E'] ** .5
    vm = {k: k for k in vw}; vs = dict(vw); maxv = min(16, cfg.get('max_voices', 8))
    def vd(a, b): return (1. if a[0] != b[0] else 0) + .3 * abs(a[1] - b[1]) + (0 if a[2] == b[2] else .5 if (0, 0) in (a[2], b[2]) else 2.)
    while len(vs) > 1:
        k = min(vs, key=lambda q: vs[q] * min(vd(q, z) for z in vs if z != q)); q = min((z for z in vs if z != k), key=lambda z: vd(k, z))
        if len(vs) <= maxv and vs[k] * vd(k, q) > cfg.get('voice_merge', .006) * tot: break
        e = vs.pop(k); vs[q] += e
        for a in vm:
            if vm[a] == k: vm[a] = q
    S.voices = sorted(vs, key=lambda q: -vs[q]); S.arps = any(v[2] != (0, 0) for v in S.voices); wr = [np.sqrt(np.mean((np.array(w) / 4.5 - 1) ** 2)) + 1e-6 for w in S.waves]
    for n in ton: n['voice'] = S.voices.index(vm[n['vk']]); n['gain'] = n['A'] / wr[S.voices[n['voice']][0]]
    # --- levels
    g = np.array([n['gain'] for n in notes]); e = np.array([max(n['E'], 1e-12) ** .5 for n in notes]); o = np.argsort(-g); cs = np.cumsum(e[o]); gref = g[o[min(len(o) - 1, int(np.searchsorted(cs, cs[-1] * .03)))]]; S.gref = float(gref)
    lev = lambda x: int(min(7, max(0, round(-2 * np.log2(max(x, 1e-9) / gref)))))
    # --- time grid: sections at a multiple of the fastest common speed are subdivided so repeats line up
    sps = {}
    for w in W: sps[w[3]] = sps.get(w[3], 0) + 1
    common = [s for s in sps if sps[s] >= .08 * len(W)] or list(sps); base = min(common); sub = [w[3] // base if w[3] % base == 0 and w[3] // base in (2, 3, 4) and cfg.get('regrid', True) else 1 for w in W]
    pos = np.concatenate([[0], np.cumsum(sub)]).astype(int); T = int(pos[-1]); S.T = T; S.C = m.channels
    S.dur = np.zeros(T); S.ticks = np.ones(T, int)
    for t, w in enumerate(W):
        tk = w[3] * (1 + w[6]); d = tk * 2.5 / w[4] * SR; S.dur[pos[t]:pos[t + 1]] = d / sub[t]; S.ticks[pos[t]:pos[t + 1]] = max(1, round(tk / sub[t]))
    A = np.zeros((m.channels, T), np.int32); thr = gref * 2 ** -4.2
    for c, t in offs: A[c, pos[t]] = 1
    for n in notes:
        if n['gain'] < thr: A[n['c'], pos[n['t']]] = 1; continue
        A[n['c'], pos[n['t']]] = n['y'] + 128 * (n['voice'] * 8 + lev(n['gain']))
        if n['y'] < 100:
            s = n['seq']; pk = s.max(); r = DEC[S.voices[n['voice']][1]]; mod = n['A'] * np.exp(-r * np.arange(len(s)) * n['dt']); rows = np.array(n['rows'])
            quiet = np.where((s < pk * .06) & (mod > pk * .12))[0]
            if len(quiet) and (s[quiet[0]:] < pk * .1).all() and rows[quiet[0]] > n['t']: A[n['c'], pos[rows[quiet[0]]]] = 1; end = rows[quiet[0]]
            else: end = rows[-1] + 1
            if cfg.get('dynamics', True) and len(s) * n['dt'] > 1.5 and S.voices[n['voice']][1] <= 2:      # swells: restate a held note when its level moves
                step = cfg.get('dynamics_rows', 8); last = None
                for k in range(n['t'], end, step):
                    q = (rows >= k) & (rows < min(k + step, end))
                    if not q.any(): continue
                    l = lev(np.sqrt((s[q] ** 2).mean()) / wr[S.voices[n['voice']][0]])
                    if last is None or abs(l - last) >= 2:
                        if k - n['t'] < 2 or end - k >= step // 2: A[n['c'], pos[k]] = n['y'] + 128 * (n['voice'] * 8 + l); last = l
    for c in range(m.channels):      # offs that silence nothing
        live = False
        for t in np.nonzero(A[c])[0]:
            if A[c, t] == 1:
                if not live: A[c, t] = 0
                live = False
            else: live = True
    used = [c for c in range(m.channels) if (A[c] > 1).any()]; S.chan = used; S.score = A[used]; S.C = len(used); S.pos = pos
    g = lambda k, f: cfg[k] if cfg.get(k, 'auto') != 'auto' else f
    S.vib = g('vibrato', stats['vib'] > .02 * len(W) * max(1, len(used)) * .5); S.glide = g('glide', stats['tp'] > .02 * max(1, len(ton)))
    return S


def tempo_runs(S, tol=.0015):
    """Compress per-row durations into [rows, ticks, samples, slope] runs with bounded drift."""
    d = S.dur; out = []; t = 0; T = len(d); drift = 0.
    while t < T:
        best = None; e = t
        while e < T and S.ticks[e] == S.ticks[t] and abs(d[e] - d[t]) <= max(1, tol * d[t]): e += 1
        best = (e, d[t:e].mean(), 0.)
        if e < T and S.ticks[e] == S.ticks[t] and e - t < 12:
            e2 = min(T, t + 4)
            while e2 <= T and (S.ticks[t:e2] == S.ticks[t]).all():
                k = np.arange(e2 - t); sl, b = np.polyfit(k, d[t:e2], 1) if e2 - t > 1 else (0, d[t])
                if abs(np.cumsum(sl * k + b - d[t:e2])).max() > 900: break
                if e2 - t > best[0] - t: best = (e2, b, sl)
                if e2 == T: break
                e2 += 1
        e, b, sl = best; n = e - t; tk = int(S.ticks[t]); per = b / tk; sp = sl / tk
        want = d[t:e].sum() + drift; sq = round(sp, 2) if sp else 0; q = round((want / tk - sq * n * (n - 1) / 2) / n, 2)
        drift = want - sum(tk * (q + sq * k) for k in range(n)); out.append([n, tk, float(q), float(sq)]); t = e
    return out
