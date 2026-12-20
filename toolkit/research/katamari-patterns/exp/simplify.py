#!/usr/bin/env python3
"""Lossy score simplifications, no codec change: python3 exp/simplify.py in.json out.json [lev] [voice] [nooff] [levN]
lev: every note takes its channel's most common level (per voice or drum).  levN: levels quantized to N steps apart (lev2: 1,3,5,7).
voice: every tonal note takes its channel's most common voice.  nooff: remove note offs after plucked voices (decay >= 4)."""
import json, sys, collections
J = json.load(open(sys.argv[1])); ops = sys.argv[3:]; dec = [v[1] for v in J['voices']]
for q, row in enumerate(J['score']):
    ton = [c for c in row if 1 < (c & 127) < 100]
    if 'voice' in ops and ton:
        v = collections.Counter(c >> 10 for c in ton).most_common(1)[0][0]; row[:] = [c if not 1 < (c & 127) < 100 else (c & 1023) | v << 10 for c in row]
    if 'lev' in ops:
        key = lambda c: (c >> 10, 0) if (c & 127) < 100 else (-1, c & 127); m = collections.defaultdict(collections.Counter)
        for c in row:
            if (c & 127) > 1: m[key(c)][c >> 7 & 7] += 1
        row[:] = [c if (c & 127) < 2 else (c & ~896) | m[key(c)].most_common(1)[0][0] << 7 for c in row]
    for o in ops:
        if o.startswith('lev') and o[3:]:
            N = int(o[3:]); row[:] = [c if (c & 127) < 2 else (c & ~896) | min(7, ((c >> 7 & 7) // N) * N + N - 1) << 7 for c in row]
    if 'nooff' in ops:
        last = 0
        for t, c in enumerate(row):
            if (c & 127) == 1 and last and dec[last >> 10] >= 4: row[t] = 0
            elif c: last = c if 1 < (c & 127) < 100 else 0
json.dump(J, open(sys.argv[2], 'w'))
