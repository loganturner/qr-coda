import sys, os, json, tempfile
sys.path.insert(0, sys.argv[1]); import mod2qr
tmp = tempfile.mkdtemp(); j = mod2qr.Job(sys.argv[2], {}, tmp)
S0 = j.S; j.S, sc = mod2qr.prune(j, j.S.score)
d = j.json(sc); json.dump(d, open(sys.argv[3], 'w'))
print({k: (v if not isinstance(v, list) or len(str(v)) < 200 else f'list len {len(v)}') for k, v in d.items() if k != 'S'})
print('voices', len(d['voices']), 'drums', len(d['drums']), 'waves', len(d['waves']), 'chan', len(d['S']), 'rows', d['T'])
