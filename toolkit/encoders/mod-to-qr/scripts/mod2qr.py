#!/usr/bin/env python3
"""Turn a tracker module (MOD/XM/S3M/IT) into one self-playing QR code.

  mod2qr.py inspect song.xm                        what is in the song, and which choices matter
  mod2qr.py build song.xm -o out [--preset P] [--config c.json] [--seconds 60] [--warm other/out.state.npz]
  mod2qr.py compare song.xm -o out --presets balanced,melody    previews only, for choosing
"""
import argparse, json, os, shutil, subprocess, sys, tempfile, time
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import modparse, analyze

PRESETS = {  # how much a note of each role is worth when there is not room for everything
    'balanced': dict(drums=.7, bass=2.1, lead=1.35, harmony=1.0, echo=.6),
    'melody': dict(drums=.6, bass=1.3, lead=2.2, harmony=.8, echo=.4),
    'rhythm': dict(drums=1.8, bass=1.8, lead=1.0, harmony=.7, echo=.4),
    'lush': dict(drums=.7, bass=1.1, lead=1.2, harmony=1.6, echo=1.0)}
LIMIT = 23648; SR = 44100
CODEC = next((c for c in (os.path.join(HERE, 'codec01.js'), os.path.join(HERE, '..', '..', '..', 'codec01', 'codec01.js')) if os.path.exists(c)), None)     # QR Coda format v1; --legacy keeps the old container


def sh(cmd, **k):
    r = subprocess.run(cmd, capture_output=True, text=True, stdin=subprocess.DEVNULL, **k)
    if r.returncode: raise SystemExit(f'{cmd[0]} failed:\n{r.stderr[-1500:] or r.stdout[-1500:]}')
    return r


def need():
    for t in ('node', 'g++'):
        if not shutil.which(t): raise SystemExit(f'missing {t}; run scripts/setup.sh')
    exe = os.path.join(tempfile.gettempdir(), 'mod2qr_optimize_%d' % int(os.path.getmtime(HERE + '/optimize.cpp')))
    if not os.path.exists(exe): sh(['g++', '-O3', '-march=native', '-ffast-math', '-fopenmp', '-o', exe, HERE + '/optimize.cpp'])
    return exe


def reference(fn, S, cfg):
    """Original audio at 24 kHz mono, or None when openmpt123 is missing."""
    if not shutil.which('openmpt123'): return None
    d = tempfile.mkdtemp(); p = os.path.join(d, 'ref' + os.path.splitext(fn)[1].lower()); shutil.copy(fn, p); os.chmod(p, 0o644)
    if subprocess.run(['openmpt123', '--quiet', '--render', '--samplerate', '192000', '--channels', '1', '--force', p], capture_output=True, stdin=subprocess.DEVNULL).returncode: return None
    from scipy.io import wavfile
    import warnings; warnings.simplefilter('ignore'); a = wavfile.read(p + '.wav')[1].astype('f4')     # high rate: OpenMPT rounds tick lengths to whole samples, which drifts at 24 kHz
    from scipy.signal import resample_poly; a = resample_poly(a, 1, 8).astype(float); shutil.rmtree(d)
    full = sum(w[3] * (1 + w[6]) * 2.5 / w[4] for w in S.Wall); S.refdur = len(a) / 24000; S.refok = abs(S.refdur - full) < max(1., .01 * full)
    i = int(S.t0 * 24000); a = a[i:i + int(S.dur.sum() / SR * 24000)]; return a if len(a) > 24000 else None


def bands(x, win=4.):
    """Level in dB per window for low (<160 Hz), mid (300-3000) and everything."""
    from scipy.signal import butter, sosfilt
    n = int(win * 24000); k = max(1, len(x) // n); out = []
    for s in (butter(4, 160, 'low', fs=24000, output='sos'), butter(4, [300, 3000], 'band', fs=24000, output='sos'), None):
        y = x if s is None else sosfilt(s, x); out.append([10 * np.log10((y[i * n:(i + 1) * n] ** 2).mean() + 1e-12) for i in range(k)])
    return np.array(out)


def logmel(x):
    from scipy.signal import stft
    f, t, Z = stft(x, 24000, nperseg=1024, noverlap=544); P = abs(Z) ** 2; m = lambda f: 2595 * np.log10(1 + f / 700); n = 80
    e = np.linspace(m(40), m(11500), n + 2); hz = 700 * (10 ** (e / 2595) - 1)
    W = np.maximum(0, np.minimum((f[None] - hz[:-2, None]) / (hz[1:-1, None] - hz[:-2, None]), (hz[2:, None] - f[None]) / (hz[2:, None] - hz[1:-1, None])))
    for i in np.where(W.sum(1) == 0)[0]: W[i, np.argmin(abs(f - hz[i + 1]))] = 1
    return W @ P


def similarity(a, b):
    n = min(len(a), len(b)); a, b = a[:n], b[:n]; b = b * np.sqrt((a ** 2).mean() / ((b ** 2).mean() + 1e-12)); A, B = logmel(a), logmel(b); fl = A.mean() * 1e-4
    return float(np.corrcoef(np.log(A + fl).ravel(), np.log(B + fl).ravel())[0, 1])


class Job:
    def __init__(j, fn, cfg, tmp, ref=None):
        j.cfg, j.tmp, j.exe = cfg, tmp, need(); j.m = modparse.load(fn); S = j.S = analyze.build(j.m, cfg); S.Wall = modparse.walk(j.m)
        S.t0 = 0.
        if cfg.get('start') or cfg.get('end'):
            k = next(i for i, w in enumerate(S.Wall) if w[:3] == S.W[0][:3]); S.t0 = sum(w[3] * (1 + w[6]) * 2.5 / w[4] for w in S.Wall[:k])
        if not S.C: raise SystemExit('no audible notes found')
        j.runs = analyze.tempo_runs(S); j.len = int(sum(k * (d + e * q) for n, k, d, e in j.runs for q in range(n))) + 9; j.gain = .25; 
        if ref is None: j.ref = reference(fn, S, cfg)
        else: j.ref = ref.ref; S.refok, S.refdur = getattr(ref.S, 'refok', True), getattr(ref.S, 'refdur', 0)
        j.pick_waves()
        j.time = np.concatenate([[0], np.cumsum(S.dur)]) / SR

    def json(j, score):
        S = j.S; c = j.cfg
        return dict(S=[[int(v) for v in r] for r in score], T=S.T, N=S.N, waves=S.waves, voices=[[int(v[0]), int(v[1]), int(v[2][0]), int(v[2][1])] for v in S.voices] or [[0, 0, 0, 0]], drums=S.drums, length=j.len, interp=j.interp,
                    runs=[[int(n), int(k), float(d), float(e)] for n, k, d, e in j.runs], vib=bool(S.vib), glide=bool(S.glide), arps=bool(S.arps), gain=float(j.gain), f0=analyze.REF * 2 ** (S.tune / 12) / SR, loop=c.get('loop', True), title=c.get('title'), labels=c.get('labels'))

    def roles(j, score):
        """Format role per channel (0 other, 1 drum, 2 bass, 3 lead, 4 pad) from the optimizer's note roles."""
        R = getattr(j, 'R', None); out = []
        for q in range(score.shape[0]):
            r = [x for x in R[q][score[q] > 1]] if R is not None and R.shape == score.shape else []
            out.append({'drums': 1, 'bass': 2, 'lead': 3, 'harmony': 4}.get(max(set(r), key=r.count) if r else '', 0))
        return out

    def song01(j, score, roles):
        """The song in codec 01 form (QR Coda format v1): see toolkit/codec01/codec01.js."""
        d = j.json(score); c = j.cfg
        return dict(meta={k: v for k, v in (('title', c.get('title')), ('artist', c.get('artist'))) if v}, score=d['S'], runs=d['runs'], loop=[0 if c.get('loop') is False else 1, 0],
                    gain=d['gain'], tune=1200 * np.log2(d['f0'] * SR / 440), flags=dict(w32=d['N'] == 32, interp=d['interp'], vib=d['vib'], glide=d['glide'], arps=d['arps']),
                    waves=d['waves'], voices=d['voices'], drums=d['drums'], roles=roles, programs=None, **({'output': c['output']} if c.get('output') else {}))

    def enc(j, score, *a, raw=False, roles=None):
        if not raw and (score > 1).any():
            S0 = j.S; ro = j.roles(score); keep = [q for q in range(score.shape[0]) if (score[q] > 1).any()]; j.S, sc = prune(j, score)
            try: return j.enc(sc, *a, raw=True, roles=[ro[q] for q in keep])
            finally: j.S = S0
        p = os.path.join(j.tmp, 'j%d.json' % os.getpid())
        if j.cfg.get('legacy'): json.dump(j.json(score), open(p, 'w')); return json.loads(sh(['node', '--max-old-space-size=6000', HERE + '/encode.js', p, *a]).stdout)
        if not CODEC: raise SystemExit('codec01.js not found; copy toolkit/codec01/codec01.js next to this script, or use --legacy')
        json.dump(j.song01(score, roles or [0] * score.shape[0]), open(p, 'w')); r = json.loads(sh(['node', '--max-old-space-size=6000', CODEC, p, *a]).stdout); r['music'] = r['song']; return r

    def pcm(j, score):
        p = os.path.join(j.tmp, 'p.json')
        if j.cfg.get('legacy'): json.dump(j.json(score), open(p, 'w')); sh(['node', HERE + '/encode.js', p, '--pcm', p + '.f32'])
        else: json.dump(j.song01(score, [0] * score.shape[0]), open(p, 'w')); sh(['node', CODEC, p, '--pcm', p + '.f32'])
        return np.fromfile(p + '.f32', 'f4')

    def r24(j, x):
        from scipy.signal import resample_poly
        return resample_poly(x.astype(float), 80, 147)

    def pick_waves(j):
        """Stepped or interpolated wavetable: keep whichever is closer to the original's spectrum."""
        opt = [j.cfg['interpolate']] if j.cfg.get('interpolate', 'auto') != 'auto' else [False, True]; pts = [j.cfg['wave_points']] if j.cfg.get('wave_points') else [16, 32]; j.interp = opt[-1]; j.sim_full = None
        if j.ref is None or not j.S.waves: return
        r = {}
        for n in pts:
            analyze.quantize(j.S, n)
            for v in opt: j.interp = v; r[n, v] = similarity(j.ref, j.r24(j.pcm(j.S.score))) - (.004 if v else 0) - (.015 if n == 32 and len(pts) > 1 else 0)
        n, j.interp = max(r, key=r.get); analyze.quantize(j.S, n); j.sim_full = r[n, j.interp]

    def weights(j):
        S, c = j.S, j.cfg; pr = dict(PRESETS[c.get('preset', 'balanced')]); pr.update(c.get('weights', {})); C, T = S.C, S.T; P = np.zeros((C, T), int); A = np.zeros((C, T)); R = np.full((C, T), '', object)
        for q in range(C):
            s = a = 0; on = 0
            for t in range(T):
                y = S.score[q, t]
                if y == 1: s = 0
                elif y: s = y & 127; a = 2 ** (-((y >> 7) & 7) / 2); dec = analyze.DEC[S.voices[y >> 10][1]] if s < 100 else 8; on = t
                P[q, t] = s; A[q, t] = a * np.exp(-dec * (j.time[t] - j.time[on])) if s else 0
        for t in range(T):
            ton = [(P[q, t], q) for q in range(C) if 1 < P[q, t] < 100 and A[q, t] > .03]
            for q in range(C):
                if P[q, t] >= 100: R[q, t] = 'drums'
                elif P[q, t]: R[q, t] = 'harmony'
            if ton:
                y, q = min(ton)
                if y < 46: R[q, t] = 'bass'
                hi = [(A[q, t] * (1 + .01 * y), q) for y, q in ton if R[q, t] != 'bass']
                if hi: R[max(hi)[1], t] = 'lead'
        on = S.score > 1; n = 0
        for q in range(C):      # quieter repeat of a note another channel just played
            ech = False
            for t in range(T):
                if on[q, t] and P[q, t] < 100:
                    l = (S.score[q, t] >> 7) & 7; ech = any(on[d, t - k] and P[d, t - k] == P[q, t] and ((S.score[d, t - k] >> 7) & 7) < l for k in range(1, min(9, t + 1)) for d in range(C) if d != q)
                if ech and P[q, t] and R[q, t] != 'bass': R[q, t] = 'echo'
        W = np.ones((C, T))
        for k, v in pr.items(): W[R == k] = v
        for k, v in c.get('channel_weights', {}).items():
            if int(k) - 1 in S.chan: W[S.chan.index(int(k) - 1)] *= v
        for s in c.get('sections', []): W[:, (j.time[:-1] >= s['from']) & (j.time[:-1] < s['to'])] *= s.get('weight', 1.5)
        end = (j.time[:-1] < 8) | (j.time[:-1] > j.time[-1] - 8); W[:, end] *= 1.25     # openings and endings are exposed
        Pn = np.zeros((C, T), int)
        for s in c.get('pins', []):
            ch = [S.chan.index(x - 1) for x in ([s['channel']] if 'channel' in s else [k + 1 for k in S.chan]) if x - 1 in S.chan]; w = (j.time[:-1] >= s.get('from', 0)) & (j.time[:-1] < s.get('to', 1e9))
            for q in ch:
                Pn[q, w] = 1
        j.R, j.P = R, P; return W, Pn

    def optimize(j, W, Pn, start, target, sec, seed=1):
        S = j.S; i, o = os.path.join(j.tmp, 'o.in'), os.path.join(j.tmp, 'o.out'); nv = max(1, len(S.voices)); nb = 3 + int(np.ceil(np.log2(nv)))
        wr = [np.sqrt(np.mean((np.array(w) / 4.5 - 1) ** 2)) for w in S.waves]
        with open(i, 'w') as f:
            print(S.T, S.C, nv, nb, file=f)
            for v in S.voices or [(0, 0)]: print(analyze.DEC[v[1]], wr[v[0]] / .577 if wr else 1, file=f)
            np.savetxt(f, [S.dur / SR], fmt='%.5f')
            for a, fm in ((S.score, '%d'), (start, '%d'), (W, '%.3f'), (Pn, '%d')): np.savetxt(f, a, fmt=fm)
        r = sh([j.exe, i, o, str(target), str(sec), str(seed)]); j.log = r.stderr
        if r.stdout.startswith('0.0 '): r = sh([j.exe, i, o, str(target), str(max(20, sec * 3)), str(seed + 100)]); j.log = r.stderr     # time-bounded search: one longer retry before giving up
        if r.stdout.startswith('0.0 '): raise SystemExit('could not reach the size target; lower max_voices, unpin something or shorten the song')
        return np.loadtxt(o, int, ndmin=2), [float(x) for x in r.stdout.split()]


RICHER = [dict(wave_points=32), dict(wave_points=32, max_voices=12, max_waves=8, max_drums=14, voice_merge=.003, wave_merge=.06), dict(wave_points=32, max_voices=16, max_waves=10, max_drums=18, voice_merge=.001, wave_merge=.03)]


def enrich(j, fn, tmp, say=print):
    """If every note already fits with room to spare, spend the room on better instruments."""
    setgain(j, j.S.score); r = j.enc(j.S.score)
    if r['bits'] > LIMIT - 240: return j
    if j.ref is None: return j
    say(f"every note fits with {r['spare_bytes']:.0f} bytes spare; trying richer instruments"); best, bs = j, similarity(j.ref, j.r24(j.pcm(j.S.score)))
    for x in RICHER:
        k = Job(fn, {**x, **j.cfg}, tmp, j); setgain(k, k.S.score); r = k.enc(k.S.score); s = similarity(k.ref, k.r24(k.pcm(k.S.score))); say(f"  {r['bits']}/{LIMIT} bits, similarity {s:.3f} (was {bs:.3f})")
        if r['bits'] <= LIMIT and s > bs + .002: best, bs = k, s
    return best


def coverage(j, score):
    S = j.S; on0, on1 = S.score > 1, score > 1; out = []
    for q, c in enumerate(S.chan):
        r = [x for x in j.R[q][on0[q]]]; role = max(set(r), key=r.count) if r else '-'; out.append(dict(channel=c + 1, role=role, notes=int(on0[q].sum()), kept=int(on1[q].sum())))
    return out


def bars(j, rows=24):
    """Text map of which channels play when."""
    S = j.S; e = np.linspace(0, j.time[-1], rows + 1); lines = []
    for q, c in enumerate(S.chan):
        s = ''
        for a, b in zip(e, e[1:]):
            w = (j.time[:-1] >= a) & (j.time[:-1] < b); k = (S.score[q, w] > 1).sum() / max(.01, b - a); s += ' .:*#'[min(4, int(np.ceil(k / 1.5)))]
        lines.append(f'  ch{c+1:>2} |{s}|')
    return lines


def inspect(a, cfg, tmp):
    j = Job(a.song, cfg, tmp); j.weights(); S = j.S
    print(f"{os.path.basename(a.song)}: {j.m.kind}, \"{j.m.title}\", {S.C} channels with notes, {j.time[-1]:.1f} s, {(S.score>1).sum()} notes, {S.T} rows")
    for w in dict.fromkeys(j.m.warnings): print('warning:', w)
    if j.ref is not None and not S.refok: print(f'warning: OpenMPT plays this file for {S.refdur:.0f} s; it may hold several tunes or use unusual timing')
    if j.sim_full is not None: print(f'synthesis ceiling: {j.sim_full:.2f} similarity to the original with every note kept')
    print('\ninstruments (share = part of total sound energy)')
    for x in sorted(S.instr, key=lambda x: -x['energy'])[:20]: print(f"  {x['ins']:>3} {x['kind']:<6} {x['energy']*100:5.1f}%  {x['notes']:>5} notes {x['pitches']:>3} pitches {x['dur']:6.2f}s  {x['name']}")
    if any(x['kind'] == 'swell' for x in S.instr): print('  swell = rising noise such as a reverse cymbal; left out because the synth can only play decaying noise')
    print('\nchannels'); ro = coverage(j, S.score)
    for x, b in zip(ro, bars(j)): print(f"{b} {x['role']:<8}{x['notes']:>5} notes")
    tot = {r: int(((j.R == r) & (S.score > 1)).sum()) for r in ('drums', 'bass', 'lead', 'harmony', 'echo')}; print('\nnotes by role:', tot)
    print('features: vibrato', S.vib, '| pitch slides', S.glide, '| arpeggios', S.arps)
    j.gain = 1e-3; r = j.enc(np.zeros_like(S.score)); room = (LIMIT - r['bits']) / 8; n = (S.score > 1).sum(); print(f"room for the score: about {room:.0f} bytes = {room*8/n:.2f} bits per note (about 1.3 is a dense song; above 3 nearly everything fits)")


def prune(j, score):
    """Drop voices, waves and drums the reduced score no longer uses; renumber the rest."""
    S = j.S; sc = score.copy(); n = sc > 1; ton = n & ((sc & 127) < 100); uv = sorted(set((sc[ton] >> 10).tolist())); ud = sorted(set((sc[n & ~ton] & 127).tolist())); S2 = Song2(); S2.__dict__.update(S.__dict__)
    uw = sorted({S.voices[v][0] for v in uv}); S2.waves = [S.waves[w] for w in uw]; S2.voices = [(uw.index(S.voices[v][0]), *S.voices[v][1:]) for v in uv]; S2.drums = [S.drums[d - 100] for d in ud]; S2.arps = any(v[2] != (0, 0) for v in S2.voices)
    out = sc.copy()
    for k, v in enumerate(uv): m = ton & (sc >> 10 == v); out[m] = (sc[m] & 1023) + 1024 * k
    for k, d in enumerate(ud): m = n & ~ton & ((sc & 127) == d); out[m] = (sc[m] & ~127) + 100 + k
    keep = [q for q in range(S.C) if (out[q] > 1).any()]; return S2, out[keep]


class Song2: pass


def setgain(j, score):
    j.gain = .25; x = abs(j.pcm(score)); j.gain = min(1., .25 * .95 / max(x.max(), 1e-6)); return x


def make(j, sec, warm=None, rounds=1, quiet=False):
    say = (lambda *a: None) if quiet else (lambda *a: print(*a, flush=True)); S = j.S; W, Pn = j.weights(); t0 = time.time(); full = setgain(j, S.score); fullx = j.r24(j.pcm(S.score)); fullb = bands(fullx); top = None
    base = j.enc(np.zeros_like(S.score)); room = (LIMIT - base['bits']) / 8 + base['music']; r = j.enc(S.score)
    if r['bits'] <= LIMIT: j.fit, j.thin = (S.score, r, [0, 0, (S.score > 1).sum(), (S.score > 1).sum()]), []; say(f"every note fits: {r['bits']}/{LIMIT} bits"); return j.fit
    say(f"loader {base['head']} + player {base['player']} bytes; {room:.0f} left for the score"); cur = warm if warm is not None and warm.shape == S.score.shape else S.score; ratio = .93; fit = None
    for rd in range(rounds + 1):
        res = None
        prev = None
        for k in range(5):
            cur, st = j.optimize(W, Pn, cur, room * .998 / ratio, (sec if rd == 0 else sec * .5) if k == 0 else max(6, sec * .15), 1 + rd * 10 + k); r = j.enc(cur); ratio = r['music'] / max(1, st[0]); say(f"  {r['bits']}/{LIMIT} bits, {int(st[2])} of {int(st[3])} notes, {time.time()-t0:.0f} s")
            if r['bits'] <= LIMIT: res = (cur, r, st)
            if r['bits'] <= LIMIT and (r['spare_bytes'] < 14 or (cur == S.score).all()): break
            if res is not None and prev is not None and (prev == cur).all(): break
            prev = cur.copy()
            if r['bits'] > LIMIT: ratio *= 1.002 + .002 * k
        if res is None: raise SystemExit('did not converge on a fit; rerun with more --seconds')
        x = j.r24(j.pcm(res[0])); b = bands(x); df = b - fullb; q = similarity(fullx, x) - .02 * float(np.maximum(0, -4 - df[:2])[fullb[:2] > fullb[:2].max(1, keepdims=True) - 24].mean())
        bad = [(i, z) for z in (0, 1) for i in range(df.shape[1]) if df[z, i] < -4 and fullb[z, i] > fullb[z].max() - 24]
        say(f'  quality {q:.3f}')
        if top is None or q > top[0]: top = (q, res, bad, df)
        if rd == rounds or not bad: break
        say('  thin spots, reweighting: ' + ', '.join(f"{i*4}s {'bass' if z == 0 else 'mid'}" for i, z in bad[:12]))
        for i, z in bad:
            w = (j.time[:-1] >= i * 4 - 1) & (j.time[:-1] < i * 4 + 5); M = (j.P > 1) & (j.P < 46) if z == 0 else (j.P >= 40) & (j.P < 100); W[M & w] *= 1.8
        back = np.zeros_like(cur, bool)      # offer the optimizer those spots back in full
        for i, z in bad: back[:, (j.time[:-1] >= i * 4) & (j.time[:-1] < i * 4 + 4)] = True
        cur = np.where(back, S.score, res[0])
    j.q, fit, bad, df = top; j.fit, j.thin = fit, [dict(sec=int(i * 4), band=('bass', 'mid')[z], db=round(float(df[z, i]), 1)) for i, z in bad]; return fit


def qr(j, prefix, scale=12):
    import segno; from segno import consts; from PIL import Image; import zxingcpp
    r = j.enc(j.fit[0], prefix); h = open(prefix + '.head').read(); d = open(prefix + '.digits').read()
    if not r['verified']: raise SystemExit('decoder check failed; do not ship this code')
    if r['bits'] > LIMIT: raise SystemExit('does not fit')
    q = segno.make([(h, consts.MODE_BYTE), (d, consts.MODE_NUMERIC)], error='l', boost_error=False, micro=False); q.save(prefix + '.png', scale=scale, border=8)     # twice the minimum quiet zone
    z = zxingcpp.read_barcodes(Image.open(prefix + '.png').convert('L')); r['scan_ok'] = bool(z) and z[0].text == h + d; r['version'] = q.version
    if not r['scan_ok']: raise SystemExit('the image did not read back correctly')
    open(prefix + '.uri', 'w').write(h + d); [os.remove(prefix + e) for e in ('.head', '.digits')]; return r


def mp3(j, score, fn):
    if not shutil.which('ffmpeg'): return None
    p = os.path.join(j.tmp, 'x.f32'); j.pcm(score).tofile(p); sh(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', '44100', '-ac', '1', '-i', p, '-b:a', '160k', fn]); return fn


def loud(j, score):
    """Windows where the result is much louder or quieter than the original."""
    if j.ref is None: return []
    x = j.r24(j.pcm(score)); n = min(len(x), len(j.ref)); a, b = bands(j.ref[:n])[2], bands(x[:n])[2]; d = b - a; d -= np.median(d); return [dict(sec=int(i * 4), db=round(float(v), 1)) for i, v in enumerate(d) if abs(v) > 5 and max(a[i], b[i] - np.median(b - a)) > a.max() - 22]


def build(a, cfg, tmp):
    t0 = time.time(); j = enrich(Job(a.song, cfg, tmp), a.song, tmp); warm = None
    if a.warm: z = np.load(a.warm); warm = z['score']
    make(j, a.seconds, warm, a.rounds); pre = a.out; os.makedirs(os.path.dirname(os.path.abspath(pre)), exist_ok=True); r = qr(j, pre); sc, _, st = j.fit; mp3(j, sc, pre + '-preview.mp3'); np.savez_compressed(pre + '.state.npz', score=sc)
    r.pop('song', None); rep = dict(song=os.path.basename(a.song), preset=cfg.get('preset', 'balanced'), seconds=round(float(j.time[-1]), 1), notes_kept=int(st[2]), notes_total=int(st[3]), **r, loudness_off=loud(j, sc), thin_spots=j.thin, channels=coverage(j, sc), build_seconds=round(time.time() - t0))
    if j.ref is not None: rep['similarity'] = round(similarity(j.ref, j.r24(j.pcm(sc))), 3); rep['similarity_all_notes'] = round(similarity(j.ref, j.r24(j.pcm(j.S.score))), 3)
    roles = {}
    for q in range(j.S.C):
        for t in np.nonzero(j.S.score[q] > 1)[0]: x = roles.setdefault(j.R[q, t], [0, 0]); x[0] += 1; x[1] += int(sc[q, t] > 1)
    rep['kept_by_role'] = {k: f'{v[1]}/{v[0]}' for k, v in roles.items()}; json.dump(rep, open(pre + '.report.json', 'w'), indent=1)
    print(json.dumps({k: v for k, v in rep.items() if k != 'channels'}, indent=1)); print('wrote', pre + '.png')


def compare(a, cfg, tmp):
    j = Job(a.song, cfg, tmp); os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    for p in a.presets.split(','):
        j.cfg = dict(cfg, preset=p); make(j, a.seconds, None, 0, True); sc, r, st = j.fit; f = f'{a.out}-{p}'; mp3(j, sc, f + '.mp3'); np.savez_compressed(f + '.state.npz', score=sc); s = f", similarity {similarity(j.ref, j.r24(j.pcm(sc))):.2f}" if j.ref is not None else ''
        print(f"{p}: {int(st[2])}/{int(st[3])} notes{s}; " + ', '.join(f"{k} {int(((sc>1)&(j.R==k)).sum())}/{int(((j.S.score>1)&(j.R==k)).sum())}" for k in ('drums', 'bass', 'lead', 'harmony', 'echo')), flush=True)


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument('cmd', choices=['inspect', 'build', 'compare']); p.add_argument('song'); p.add_argument('-o', '--out', default='out/song'); p.add_argument('--config'); p.add_argument('--preset', choices=list(PRESETS)); p.add_argument('--presets', default='balanced,melody,rhythm,lush')
    p.add_argument('--seconds', type=float, default=60); p.add_argument('--rounds', type=int, default=1); p.add_argument('--warm'); p.add_argument('--legacy', action='store_true'); a = p.parse_args(); cfg = json.load(open(a.config)) if a.config else {}
    if a.legacy: cfg['legacy'] = True
    if a.preset: cfg['preset'] = a.preset
    with tempfile.TemporaryDirectory() as t: globals()[a.cmd](a, cfg, t)
