#!/usr/bin/env python3
"""Worked example of a score edit: remove every note of one role, write a new song.json.

  python3 example_drop_role.py OUTDIR echo /tmp/no-echo.json && node cost.cjs /tmp/no-echo.json
Cells: c & 127 = 0 nothing, 1 note off, 2-99 pitch, 100+ drum; c >> 7 & 7 = level (each step -3 dB); c >> 10 = voice.
Removing a note's onset leaves the previous note sounding, so a removed note becomes a note off when a note was playing.
"""
import json, sys
import numpy as np
d, role, out = sys.argv[1:4]; g = np.load(f'{d}/grid.npz'); S = g['score'].copy(); R = g['roles']; J = json.load(open(f'{d}/song-full.json'))
hit = (R == role) & ((S & 127) > 1); S[hit] = 1; n = int(hit.sum())
for q in range(S.shape[0]):     # collapse note offs that follow nothing or another note off
    last = 1
    for t in range(S.shape[1]):
        if S[q, t] == 1 and last == 1: S[q, t] = 0
        if S[q, t]: last = S[q, t] & 127
J['score'] = S.tolist(); json.dump(J, open(out, 'w')); print(f'removed {n} {role} notes')
