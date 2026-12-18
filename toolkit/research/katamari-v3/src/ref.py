# Build reference data from the original XM: every note with channel, row (grid), pitch (normalized), instrument kind, arp
import sys,os,pickle,numpy as np
sys.path.insert(0,'/root/work/kv3/skill/scripts'); import analyze, modparse
src=open(analyze.__file__).read().replace('thr = gref * 2 ** -4.2','thr = 0')
exec(compile(src,analyze.__file__,'exec'),analyze.__dict__)
m=modparse.load('/root/work/tk/test-songs/katamari.xm'); S=analyze.build(m,{'interpolate':True})
out=[]
for n in S.allnotes:
    k=S.kinds[n['key']]; semi=50+12*np.log2(n['rate']/analyze.period(n['smp'])[0]/analyze.REF)-S.tune if k=='tonal' else None
    out.append(dict(c=n['c'],t=int(S.pos[n['t']]),ins=n['ins'],kind=k,mute=n['mute'],y=n.get('y'),semi=semi,arp=n['arp'],rows=sorted(set(int(S.pos[r]) for r in n['rows'])),gain=n.get('gain'),seq=np.array(n['seq']).max() if len(n['seq']) else 0))
pickle.dump(dict(notes=out,score=S.score,chan=S.chan,dur=S.dur,pos=S.pos,tune=S.tune,instr=S.instr),open('ref.pkl','wb'))
print(len(out),S.score.shape,(S.score>1).sum(), np.array_equal(S.score,np.load('kat/katamari-score.npz')['score']))
