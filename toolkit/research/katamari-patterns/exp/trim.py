#!/usr/bin/env python3
"""Crude fit: python3 exp/trim.py song.json out.json CH [codec]  - empties the costliest 64-row blocks of coded channel CH until the card fits."""
import json, subprocess, sys, os
H = os.path.dirname(os.path.abspath(__file__)) + '/..'; src, out, ch = sys.argv[1], sys.argv[2], int(sys.argv[3]); codec = sys.argv[4:5]
J = json.load(open(src))
while True:
    json.dump(J, open(out, 'w')); r = json.loads(subprocess.run(['node', H + '/cost.cjs', out] + codec, capture_output=True, text=True).stdout)
    print(r['spare_bytes'], r['score'], r['notes'], file=sys.stderr)
    if r['fits']: break
    cm = json.loads(subprocess.run(['node', H + '/costmap.cjs', out, out + '.cm'] + codec, capture_output=True, text=True).stdout); c = json.load(open(out + '.cm'))['cell'][ch]
    row = J['score'][ch]; blocks = sorted(((sum(c[i:i + 64]) / max(1, sum(1 for x in row[i:i + 64] if x)), i) for i in range(0, len(row), 64) if any(row[i:i + 64])), reverse=True)
    for _, i in blocks[:max(1, int(-r['spare_bytes'] / 25))]: row[i:i + 64] = [0] * len(row[i:i + 64])
print(json.dumps(r))
