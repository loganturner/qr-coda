#!/usr/bin/env python3
"""Measure what it costs to keep every note of a module.

  measure.py <skill folder> <module> [--exact]      cost breakdown of the full score
  measure.py <skill folder> <module> --score s.npz  same, for your own score ('score' array, same cell format)
  --as-skill    drop very quiet notes first, as the skill does; by default all notes are kept
  --export f    save the score as an .npz

cost.cpp is the same context-mixing model as the skill's optimize.cpp, split by what each bit describes. It is an estimate;
--exact also runs the real encoder (encode.js), which is the number that counts.
"""
import sys, os, subprocess, argparse, tempfile
import numpy as np
p = argparse.ArgumentParser(); p.add_argument('skill'); p.add_argument('song'); p.add_argument('--score'); p.add_argument('--exact', action='store_true'); p.add_argument('--export'); p.add_argument('--as-skill', action='store_true'); a = p.parse_args()
sys.path.insert(0, os.path.join(a.skill, 'scripts')); import analyze
if not a.as_skill:      # the skill skips notes about 25 dB below the loudest before compressing; keep them here
    f = analyze.__file__; src = open(f).read(); old = 'thr = gref * 2 ** -4.2'
    if old not in src: sys.exit('analyze.py has changed: find the quiet-note threshold and update measure.py')
    exec(compile(src.replace(old, 'thr = 0'), f, 'exec'), analyze.__dict__)
import mod2qr, modparse
here = os.path.dirname(os.path.abspath(__file__)); tmp = tempfile.mkdtemp(); exe = tmp + '/cost'
subprocess.run(['g++', '-O3', '-march=native', '-ffast-math', '-w', '-o', exe, here + '/cost.cpp'], check=True)

def cost(s):
    open(tmp + '/in', 'w').write(f'{s.shape[1]} {s.shape[0]} 7\n' + '\n'.join(' '.join(map(str, r)) for r in s)); return subprocess.run([exe, tmp + '/in'], capture_output=True, text=True).stdout.strip()

def coarse(s, rows=64):
    """One voice and volume per channel per block, kept separate for drums and pitched notes."""
    o = s.copy(); n = s > 1; y = s & 127
    for q in range(len(s)):
        for k in range(0, s.shape[1], rows):
            w = np.where(n[q, k:k + rows])[0] + k
            for d in (False, True):
                z = w[(y[q, w] > 99) == d]
                if len(z): o[q, z] = y[q, z] + 128 * np.bincount(s[q, z] >> 7).argmax()
    return o

if __name__ == '__main__':
    j = mod2qr.Job(a.song, {'interpolate': True}, tmp); S = j.S; s = (np.load(a.score)['score'] if a.score else S.score).astype(int)
    if a.export: np.savez_compressed(a.export, score=S.score, channels=np.array(S.chan) + 1, row_seconds=S.dur / 44100)
    for nm, x in (('full score', s), ('one attribute per 64 rows', coarse(s))):
        print(f'{nm}: {(x > 1).sum()} notes; estimate: {cost(x)}')
        if a.exact: r = j.enc(x, raw=True); print(f"  real encoder: loader {r['head']} + player {r['player']} + score {r['music']} bytes = {r['bits']} bits of {r['limit']}")
