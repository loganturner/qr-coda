#!/usr/bin/env python3
"""Export a tracker module into plain files for pattern research (run once per song).

  python3 export.py song.xm OUTDIR

Writes into OUTDIR:
  song-full.json   Bagatelle song.json with every note the mod-to-qr front end extracts (input to cost.py / render.py)
  grid.npz         score C x T int cells, roles C x T (drums/bass/lead/harmony/echo, mod-to-qr's guesses), row start times (s)
  cells.tsv        one line per non-empty cell: ch row time pitch(name) voice level role
  xm.json          the original module, unrolled in play order: per order, per row, per channel (note, ins, vol, fx)
  ref.wav          the original song rendered by libopenmpt (mono 24 kHz), cut to the same span
  full.wav         Bagatelle render of song-full.json (mono 24 kHz)
"""
import json, os, sys, tempfile
import numpy as np
from scipy.io import wavfile
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '../../encoders/mod-to-qr/scripts'))
import mod2qr, modparse

NAMES = 'C C# D D# E F F# G G# A A# B'.split()
def pname(p): m = p - 50 + 69; return NAMES[m % 12] + str(m // 12 - 1)     # Bagatelle pitch 50 = A4 at the song's tuning

fn, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True); tmp = tempfile.mkdtemp()
j = mod2qr.Job(fn, {}, tmp); S = j.S; mod2qr.setgain(j, S.score); j.weights()
ro = j.roles(S.score); song = j.song01(S.score, ro); song['meta'] = {'title': 'Katamari (research)'}
json.dump(song, open(f'{out}/song-full.json', 'w'))
np.savez_compressed(f'{out}/grid.npz', score=S.score, roles=j.R.astype(str), time=j.time, chan=np.array(S.chan))
with open(f'{out}/cells.tsv', 'w') as f:
    f.write('ch\trow\ttime\tpitch\tvoice\tlevel\trole\n')
    for q in range(S.C):
        for t in range(S.T):
            c = int(S.score[q, t])
            if not c: continue
            n = c & 127; p = 'off' if n == 1 else f'drum{n-100}' if n >= 100 else f'{n}:{pname(n)}'
            f.write(f'{q}\t{t}\t{j.time[t]:.4f}\t{p}\t{c>>10 if 1<n<100 else ""}\t{c>>7&7}\t{j.R[q,t]}\n')
m = j.m; rows = []
for w in S.Wall: rows.append(w)
xm = dict(title=m.title, channels=m.channels, order=m.order, speed=m.speed, tempo=m.tempo,
          instruments={str(k): v.name for k, v in m.instruments.items()},
          patterns={str(k): [[[c[0], c[1], c[2], [list(x) for x in c[3]]] for c in row] for row in p] for k, p in m.patterns.items()},
          bagatelle_channel_of_xm_channel={int(x): i for i, x in enumerate(S.chan)},
          note='cell = (note, instrument, volume, effects); note: 0 none, >0 MIDI-like (60 = C5 rate), -1 key off, -2 cut; volume -1 none else 0..64')
json.dump(xm, open(f'{out}/xm.json', 'w'), default=lambda o: o.item() if hasattr(o, 'item') else str(o))
if j.ref is not None: wavfile.write(f'{out}/ref.wav', 24000, (j.ref / max(1e-9, abs(j.ref).max()) * .9).astype('f4'))
full = j.r24(j.pcm(S.score)); wavfile.write(f'{out}/full.wav', 24000, full.astype('f4'))
print(json.dumps(dict(C=S.C, T=S.T, notes=int((S.score > 1).sum()), seconds=float(j.time[-1]), similarity_full_vs_ref=mod2qr.similarity(j.ref, full) if j.ref is not None else None)))
