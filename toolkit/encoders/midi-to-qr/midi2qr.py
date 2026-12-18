#!/usr/bin/env python3
"""Turn a Standard MIDI File into one self-playing QR code (codec 01 of the QR Coda format).

  midi2qr.py inspect song.mid                         length, channels, note counts, timing grid, room
  midi2qr.py build song.mid -o out/name [--config c.json] [--seconds 60]

The score model, note selection and QR output are shared with mod-to-qr; only the front end differs:
MIDI notes are placed on a row grid, split into monophonic lanes, and played by a few General MIDI
instrument families (a wavetable plus a decay) and a fixed drum kit.

Config keys (all optional): start, end (seconds), grid ("beat" or "time"), row_ms (time grid),
title, artist, preset, weights, sections, pins, channel_weights (as mod-to-qr), drop_channels (MIDI channels, 1-16).
"""
import argparse, json, os, sys, tempfile, time
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
MOD = os.path.join(HERE, '..', 'mod-to-qr', 'scripts'); sys.path.insert(0, MOD)
CODEC = os.path.join(HERE, '..', '..', 'codec01', 'codec01.js')
import mod2qr, analyze
from mod2qr import sh, LIMIT, SR

import mido
# tolerate malformed key-signature meta events, common in old classical MIDI files
_ks = mido.midifiles.meta._META_SPECS[0x59]; _dec = _ks.decode
def _safe(msg, data):
    try: _dec(msg, data)
    except Exception: msg.key = 'C'
_ks.decode = _safe

PITCH0 = 19          # codec pitch = MIDI note - 19, so codec pitch 50 is A4 (MIDI 69) at tune 0

# ---- instruments
def wave(f, n=16):
    x = np.array([f(2 * np.pi * (k + .5) / n) for k in range(n)]); x = x / max(1e-9, abs(x).max()); return [int(v) for v in np.clip(np.round(4.5 + 4.5 * x), 0, 9)]

WAVES = {
    'sine': wave(np.sin),
    'piano': wave(lambda p: np.sin(p) + .45 * np.sin(2 * p) + .2 * np.sin(3 * p) + .1 * np.sin(4 * p)),
    'organ': wave(lambda p: np.sin(p) + .6 * np.sin(2 * p) + .4 * np.sin(4 * p)),
    'saw': wave(lambda p: ((p / np.pi + 1) % 2) - 1),
    'square': wave(lambda p: np.sign(np.sin(p))),
    'pulse': wave(lambda p: 1. if (p % (2 * np.pi)) < np.pi / 2 else -.6),
    'reed': wave(lambda p: np.sin(p) + .5 * np.sin(3 * p) + .3 * np.sin(5 * p)),
}
# GM program families (program // 8) -> (wave, decay digit, role)  role: 2 bass, 3 lead, 4 pad, 0 other
FAMILY = [('piano', 2, 0), ('sine', 3, 0), ('organ', 0, 4), ('piano', 3, 0), ('sine', 2, 2), ('saw', 0, 4), ('saw', 0, 4), ('saw', 0, 3),
          ('square', 0, 3), ('reed', 0, 3), ('reed', 0, 3), ('square', 0, 3), ('saw', 0, 4), ('pulse', 3, 0), ('pulse', 2, 0), ('sine', 4, 0)]

# drum kit: noise gain, filter, decay, tone gain, tone pitch (digits; see the codec's renderer)
KIT = {'kick': [2, 9, 6, 9, 4], 'snare': [8, 5, 6, 6, 9], 'clap': [8, 4, 7, 0, 0], 'hat': [6, 1, 9, 0, 0], 'openhat': [6, 1, 5, 0, 0],
       'cymbal': [6, 2, 1, 0, 0], 'ride': [5, 2, 3, 0, 0], 'tomlo': [3, 6, 5, 8, 6], 'tommid': [3, 6, 5, 8, 7], 'tomhi': [3, 6, 5, 8, 9], 'perc': [5, 3, 7, 0, 0]}
GMDRUM = {35: 'kick', 36: 'kick', 37: 'perc', 38: 'snare', 40: 'snare', 39: 'clap', 42: 'hat', 44: 'hat', 46: 'openhat', 49: 'cymbal', 52: 'cymbal', 55: 'cymbal', 57: 'cymbal',
          51: 'ride', 53: 'ride', 59: 'ride', 41: 'tomlo', 43: 'tomlo', 45: 'tommid', 47: 'tommid', 48: 'tomhi', 50: 'tomhi'}


def notes_of(fn, cfg):
    """All notes as dicts with start/end ticks and seconds, pitch, velocity gain, channel, program."""
    m = mido.MidiFile(fn, clip=True); tpb = m.ticks_per_beat
    ev = []
    for tr in m.tracks:
        t = 0
        for msg in tr: t += msg.time; ev.append((t, msg))
    ev.sort(key=lambda e: e[0])
    tempo = 500000; sec = 0.; last = 0; tmap = [(0, 0., tempo)]
    prog = [0] * 16; vol = [100] * 16; expr = [127] * 16; sus = [False] * 16; held = {}; pend = {c: [] for c in range(16)}; out = []
    def stamp(t): return sec + (t - last) * tempo / 1e6 / tpb
    def close(n, t): n['t1'] = t; n['s1'] = stamp(t); out.append(n)
    for t, msg in ev:
        if msg.type == 'set_tempo': sec = stamp(t); last = t; tempo = msg.tempo; tmap.append((t, sec, tempo)); continue
        if not hasattr(msg, 'channel'): continue
        c = msg.channel
        if msg.type == 'program_change': prog[c] = msg.program
        elif msg.type == 'control_change':
            if msg.control == 7: vol[c] = msg.value
            elif msg.control == 11: expr[c] = msg.value
            elif msg.control == 64:
                on = msg.value >= 64
                if sus[c] and not on:
                    for n in pend[c]: close(n, t)
                    pend[c] = []
                sus[c] = on
        elif msg.type == 'note_on' and msg.velocity > 0:
            k = (c, msg.note)
            if k in held: close(held.pop(k), t)
            g = (msg.velocity / 127) ** 2 * (vol[c] / 127) ** 2 * (expr[c] / 127) ** 2
            held[k] = dict(t0=t, s0=stamp(t), pitch=msg.note, gain=g, ch=c, prog=prog[c])
        elif msg.type in ('note_off', 'note_on'):
            n = held.pop((c, msg.note), None)
            if n is None: continue
            if sus[c] and c != 9: pend[c].append(n)
            else: close(n, t)
    end = max([e[0] for e in ev] + [0])
    for n in list(held.values()) + [n for c in pend for n in pend[c]]: close(n, end)
    out = [n for n in out if n['ch'] + 1 not in cfg.get('drop_channels', [])]
    if cfg.get('start') or cfg.get('end'):
        a, b = cfg.get('start', 0), cfg.get('end', 1e9); out = [n for n in out if a <= n['s0'] < b]
    return m, tpb, tmap, sorted(out, key=lambda n: (n['t0'], n['ch'], n['pitch']))


class Song: pass


def fit_runs(dur, k, tol=.02):
    """Row lengths -> [rows, ticks, samples per tick, change per row] runs, each a linear ramp, keeping the
    accumulated timing error under tol seconds. Rubato tempo maps need far fewer runs than exact steps."""
    T = len(dur); out = []; t = 0; drift = 0.; lim = tol * SR
    def ok(a, b):
        i = np.arange(b - a); y = dur[a:b]
        sl, c = np.polyfit(i, y, 1) if b - a > 2 else (0., y.mean())
        return abs(np.cumsum(sl * i + c - y)).max() <= lim and abs(sl / k) < 127 and c / k < 4000, sl, c
    while t < T:
        lo, hi = t + 1, t + 2
        while hi <= T and ok(t, hi)[0]: lo = hi; hi = t + 2 * (hi - t)
        hi = min(hi, T + 1)
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if ok(t, mid)[0]: lo = mid
            else: hi = mid
        e = lo; _, sl, c = ok(t, e); n = e - t
        want = dur[t:e].sum() + drift; sq = round(sl / k * 256) / 256 if n > 2 else 0.; q = round(((want / k) - sq * n * (n - 1) / 2) / n * 256) / 256
        drift = want - sum(k * (q + sq * i) for i in range(n)); out.append([n, k, float(q), float(sq)]); t = e
    return out


def grid(notes, tpb, tmap, cfg):
    """Row index of every note start and end, and the length of each row in samples."""
    mode = cfg.get('grid') or 'beat'; t0 = min(n['s0'] for n in notes)
    if mode == 'beat':
        best = None
        for div in (4, 6, 8, 12, 16, 24):       # rows per beat; prefer the coarsest that places notes well
            tpr = tpb / div; err = np.mean([abs(n['t0'] / tpr - round(n['t0'] / tpr)) for n in notes[:4000]])
            if best is None or err < best[1] - .02: best = (div, err)
            if err < .04: break
        if best[1] > .12 and not cfg.get('grid'): return grid(notes, tpb, tmap, dict(cfg, grid='time'))     # played in, not sequenced
        div = best[0]; tpr = tpb / div; r0 = int(round(min(n['t0'] for n in notes) / tpr))
        for n in notes: n['r0'] = int(round(n['t0'] / tpr)) - r0; n['r1'] = max(n['r0'] + 1, int(round(n['t1'] / tpr)) - r0)
        T = max(n['r1'] for n in notes) + 1
        # seconds per row from the tempo map
        ticks = (np.arange(T + 1) + r0) * tpr; tm = np.array([x[0] for x in tmap]); idx = np.searchsorted(tm, ticks, 'right') - 1
        sec = np.array([tmap[i][1] for i in idx]) + (ticks - tm[idx]) * np.array([tmap[i][2] for i in idx]) / 1e6 / tpb
        dur = np.diff(sec) * SR; info = f'beat grid, {div} rows per beat'
    else:
        rs = cfg.get('row_ms', 20) / 1000
        for n in notes: n['r0'] = int(round((n['s0'] - t0) / rs)); n['r1'] = max(n['r0'] + 1, int(round((n['s1'] - t0) / rs)))
        T = max(n['r1'] for n in notes) + 1; dur = np.full(T, rs * SR); info = f'time grid, {rs*1000:.0f} ms rows'
    return T, dur, info


def build_song(fn, cfg):
    m, tpb, tmap, notes = notes_of(fn, cfg)
    if not notes: raise SystemExit('no notes found')
    S = Song(); T, S.dur, S.gridinfo = grid(notes, tpb, tmap, cfg); S.T = T
    # instruments
    fam = lambda n: FAMILY[n['prog'] // 8]
    vkeys = sorted({(fam(n)[0], fam(n)[1]) for n in notes if n['ch'] != 9}, key=lambda k: list(WAVES).index(k[0]))
    wl = sorted({k[0] for k in vkeys}, key=list(WAVES).index); S.waves = [WAVES[w] for w in wl]; S.N = 16
    S.voices = [(wl.index(w), d, (0, 0)) for w, d in vkeys]; S.programs = []
    for w, d in vkeys:
        ps = [n['prog'] for n in notes if n['ch'] != 9 and fam(n)[:2] == (w, d)]; S.programs.append(max(set(ps), key=ps.count))
    dk = sorted({GMDRUM.get(n['pitch'], 'perc') for n in notes if n['ch'] == 9}, key=list(KIT).index); S.drums = [KIT[k] for k in dk]
    gmax = max(n['gain'] for n in notes)
    for n in notes:
        if n['ch'] == 9: n['cell0'] = 100 + dk.index(GMDRUM.get(n['pitch'], 'perc')); n['voice'] = 0
        else:
            p = min(99, max(2, n['pitch'] - PITCH0)); n['cell0'] = p; n['voice'] = vkeys.index(fam(n)[:2])
        db = -10 * np.log10(max(n['gain'], 1e-9) / gmax); n['level'] = int(min(7, round(db / 3)))
    # monophonic lanes per MIDI channel
    lanes = []; rowsec = S.dur.mean() / SR; cap = max(2, int(1.2 / rowsec))
    for c in range(16):
        busy = []
        for n in [n for n in notes if n['ch'] == c]:
            k = next((i for i, e in enumerate(busy) if e <= n['r0']), None)
            if k is None: busy.append(0); k = len(busy) - 1; lanes.append((c, k))
            busy[k] = n['r0'] + 1 if c == 9 else n['r1'] if FAMILY[n['prog'] // 8][1] == 0 else min(n['r1'], n['r0'] + cap); n['lane'] = lanes.index((c, k))
    if len(lanes) > 32:      # keep the 32 busiest lanes
        cnt = np.bincount([n['lane'] for n in notes], minlength=len(lanes)); keep = sorted(np.argsort(-cnt)[:32]); notes = [n for n in notes if n['lane'] in keep]
        for n in notes: n['lane'] = keep.index(n['lane'])
        lanes = [lanes[k] for k in keep]
    C = len(lanes); A = np.zeros((C, T), int)
    for n in sorted(notes, key=lambda n: n['r0']):
        q = n['lane']; A[q, n['r0']] = n['cell0'] + 128 * (n['voice'] * 8 + n['level'])
        if n['ch'] != 9 and n['r1'] < T and A[q, n['r1']] == 0: A[q, n['r1']] = 1
    for q in range(C):       # an off right before the lane's next note adds nothing
        on = np.nonzero(A[q] > 1)[0]
        for t in np.nonzero(A[q] == 1)[0]:
            nxt = on[on > t]
            if len(nxt) and nxt[0] - t <= 1: A[q, t] = 0
    S.score = A; S.C = C; S.chan = list(range(C)); S.lanes = lanes; S.ticks = np.full(T, int(min(31, max(1, np.ceil(S.dur.max() / 3500)))))     # samples per tick must stay under 4,096
    S.roles = []
    for c, k in lanes:
        ps = [n for n in notes if lanes[n['lane']] == (c, k)]
        if c == 9: S.roles.append(1); continue
        med = np.median([n['pitch'] for n in ps]) if ps else 60; r = FAMILY[ps[0]['prog'] // 8][2] if ps else 0
        S.roles.append(2 if med < 48 else r)
    S.vib = S.glide = S.arps = False; S.tune = 0; S.instr = []; S.notes = len(notes); S.length = float(S.dur.sum() / SR)
    S.title = cfg.get('title') or os.path.splitext(os.path.basename(fn))[0].replace('_', ' ')[:63]
    return S


class MidiJob(mod2qr.Job):
    def __init__(j, fn, cfg, tmp, ref=None):
        j.cfg, j.tmp, j.exe = cfg, tmp, mod2qr.need(); S = j.S = build_song(fn, cfg)
        k = int(S.ticks[0]); tol = cfg.get('timing_tolerance')
        if tol: j.runs = fit_runs(S.dur, k, tol)
        else:       # loosen timing until the tempo map is cheap: each run costs about 7 bytes
            for tol in (.015, .025, .04, .06, .08):
                j.runs = fit_runs(S.dur, k, tol)
                if len(j.runs) <= 40: break
        if len(j.runs) > 255: raise SystemExit('tempo map too complex; try "grid": "time"')
        S.gridinfo += f', {len(j.runs)} tempo runs within {tol*1000:.0f} ms'; j.gain = .25; j.ref = None; j.interp = True; j.sim_full = None
        j.time = np.concatenate([[0], np.cumsum(S.dur)]) / SR

    def song(j, score):
        S = j.S; c = j.cfg; keep = [q for q in range(score.shape[0])]
        roles = getattr(S, 'roles2', S.roles)
        return dict(meta={k: v for k, v in (('title', c.get('title', S.title)), ('artist', c.get('artist'))) if v}, score=[[int(v) for v in r] for r in score],
                    runs=[[int(n), int(k), float(d), float(e)] for n, k, d, e in j.runs], loop=[1, 0], gain=float(j.gain), tune=0,
                    flags=dict(w32=False, interp=True, vib=False, glide=False, arps=False), waves=S.waves, voices=[[int(v[0]), int(v[1]), 0, 0] for v in S.voices] or [[0, 0, 0, 0]],
                    drums=S.drums, roles=roles[:len(score)] if len(roles) >= len(score) else roles + [0] * (len(score) - len(roles)),
                    programs=getattr(S, 'programs2', S.programs) or None)

    def enc(j, score, *a, raw=False):
        if not raw and (score > 1).any():
            S0 = j.S; S2, sc = mod2qr.prune(j, score)
            keep = [q for q in range(S0.C) if (score[q] > 1).any()]
            uv = sorted(set((score[(score > 1) & ((score & 127) < 100)] >> 10).tolist())); S2.roles2 = [S0.roles[q] for q in keep]; S2.programs2 = [S0.programs[v] for v in uv]
            j.S = S2
            try: return j.enc(sc, *a, raw=True)
            finally: j.S = S0
        p = os.path.join(j.tmp, 'm%d.json' % os.getpid()); json.dump(j.song(score), open(p, 'w'))
        r = json.loads(sh(['node', '--max-old-space-size=6000', CODEC, p, *a]).stdout); r['music'] = r['song']; return r

    def pcm(j, score):
        p = os.path.join(j.tmp, 'mp.json'); json.dump(j.song(score), open(p, 'w')); sh(['node', CODEC, p, '--pcm', p + '.f32']); return np.fromfile(p + '.f32', 'f4')


def inspect(a, cfg, tmp):
    j = MidiJob(a.song, cfg, tmp); S = j.S
    print(f"{os.path.basename(a.song)}: {S.notes} notes, {S.length:.1f} s, {S.gridinfo}, {S.T} rows, {S.C} lanes")
    by = {}
    for (c, k) in S.lanes: by[c] = by.get(c, 0) + 1
    print('lanes per MIDI channel:', ', '.join(f'ch{c+1}:{n}' for c, n in sorted(by.items())))
    print('instrument families:', ', '.join(f'{list(WAVES)[[*WAVES.values()].index(S.waves[v[0]])]}/decay {v[1]}' for v in S.voices), '| drums:', len(S.drums))
    j.gain = 1e-3; r = j.enc(np.zeros_like(S.score)); room = (LIMIT - r['bits']) / 8; n = (S.score > 1).sum()
    full = j.enc(S.score); print(f"every note: {full['bits']}/{LIMIT} bits ({'fits' if full['bits'] <= LIMIT else 'does not fit'}); room for the score about {room:.0f} bytes = {room*8/n:.2f} bits per note")


def build(a, cfg, tmp):
    t0 = time.time(); j = MidiJob(a.song, cfg, tmp)
    mod2qr.make(j, a.seconds, None, a.rounds); pre = a.out; os.makedirs(os.path.dirname(os.path.abspath(pre)), exist_ok=True)
    r = mod2qr.qr(j, pre); sc, _, st = j.fit; mod2qr.mp3(j, sc, pre + '-preview.mp3')
    rep = dict(file=os.path.basename(a.song), seconds=round(j.S.length, 1), grid=j.S.gridinfo, notes_kept=int(st[2]), notes_total=int(st[3]), **r, thin_spots=j.thin, build_seconds=round(time.time() - t0))
    json.dump(rep, open(pre + '.report.json', 'w'), indent=1); print(json.dumps(rep, indent=1)); print('wrote', pre + '.png')


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument('cmd', choices=['inspect', 'build']); p.add_argument('song'); p.add_argument('-o', '--out', default='out/song')
    p.add_argument('--config'); p.add_argument('--preset'); p.add_argument('--seconds', type=float, default=60); p.add_argument('--rounds', type=int, default=1); a = p.parse_args()
    cfg = json.load(open(a.config)) if a.config else {}
    if a.preset: cfg['preset'] = a.preset
    with tempfile.TemporaryDirectory() as t: globals()[a.cmd](a, cfg, t)
