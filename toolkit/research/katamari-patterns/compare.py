#!/usr/bin/env python3
"""How close a render sounds to a reference, by log-mel spectrogram correlation (mod-to-qr's similarity measure).

  python3 compare.py ref.wav test.wav [--win 4] [--worst 8] [--mp3 out.mp3]

Prints overall similarity (1.0 = identical spectrogram up to gain) and the worst windows by time, with low/mid/all band
level differences in dB. Compare against BOTH ref.wav (the original, ceiling about 0.80 because of the synth) and
full.wav (Bagatelle with every note, the honest target for a score change). --mp3 writes a listening copy for Logan.
"""
import argparse, os, subprocess, sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../encoders/mod-to-qr/scripts'))
import mod2qr

def load(p):
    r, a = wavfile.read(p); a = a.astype(float)
    if a.ndim > 1: a = a.mean(1)
    if r == 44100: a = resample_poly(a, 80, 147)
    elif r != 24000: raise SystemExit(f'{p}: need 24 or 44.1 kHz')
    return a

ap = argparse.ArgumentParser(); ap.add_argument('ref'); ap.add_argument('test'); ap.add_argument('--win', type=float, default=4); ap.add_argument('--worst', type=int, default=8); ap.add_argument('--mp3')
a = ap.parse_args(); R, X = load(a.ref), load(a.test); n = min(len(R), len(X)); R, X = R[:n], X[:n]
print(f'overall similarity {mod2qr.similarity(R, X):.4f}')
w = int(a.win * 24000); rows = []
for i in range(0, n - w + 1, w):
    s = mod2qr.similarity(R[i:i + w], X[i:i + w]) if (R[i:i + w] ** 2).mean() > 1e-8 else 1.
    d = mod2qr.bands(X[i:i + w], a.win) - mod2qr.bands(R[i:i + w], a.win); rows.append((s, i / 24000, d[:, 0]))
for s, t, d in sorted(rows)[:a.worst]: print(f'  {t:6.1f}-{t + a.win:5.1f} s  similarity {s:.3f}  level diff low {d[0]:+.1f} mid {d[1]:+.1f} all {d[2]:+.1f} dB')
if a.mp3:
    y = X / max(1e-9, abs(X).max()) * .9; p = a.mp3 + '.f32'; y.astype('f4').tofile(p)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', '24000', '-ac', '1', '-i', p, '-b:a', '128k', a.mp3], check=True); os.remove(p)
