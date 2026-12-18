# Map the complete score into v1.1's attribute/drum space; fix v1.1's notes that are not in the original.
import numpy as np,json
from collections import Counter,defaultdict
s=np.load('kat/katamari-score.npz')['score'].astype(int);v=np.array(json.load(open('v11/v11.score.json'))).astype(int)
P=s&127;Q=v&127;sd=(s>1)&(P>99);vd=(v>1)&(Q>99)
dmap=Counter(zip(P[sd&vd].tolist(),Q[sd&vd].tolist()));DM={}
for (a,b),n in dmap.most_common():
    if a not in DM and b not in DM.values(): DM[a]=b
DM[108]=108
print('drum map',DM,'full drums',Counter(P[sd].tolist()))
valid=lambda: None
same=(v>1)&(s>1)&(((P<100)&(Q==P))|((P>99)&(Q>99)&(np.vectorize(lambda a:DM.get(a,-1))(P)==Q)))
cm=defaultdict(Counter);fm=defaultdict(Counter);vm=defaultdict(Counter);lo=defaultdict(list)
for q,t in np.argwhere(same):
    fa=s[q,t]>>7;va=v[q,t]>>7;dr=P[q,t]>99
    cm[(q,fa,dr)][va]+=1;fm[(fa,dr)][va]+=1;vm[(fa>>3,dr)][va>>3]+=1;lo[(q,dr)].append((va&7)-(fa&7))
def attr(q,fa,dr):
    if (q,fa,dr) in cm: return cm[(q,fa,dr)].most_common(1)[0][0]
    vv=vm[(fa>>3,dr)].most_common(1)[0][0] if (fa>>3,dr) in vm else (0 if dr else 0)
    off=int(np.median(lo[(q,dr)])) if lo[(q,dr)] else 0
    return vv*8+int(np.clip((fa&7)+off,0,7))
F=np.zeros_like(s)
for q,t in np.argwhere(s>0):
    if s[q,t]==1: F[q,t]=1; continue
    if same[q,t]: F[q,t]=v[q,t]; continue
    dr=P[q,t]>99
    if dr and P[q,t] not in DM: continue   # drum the v1.1 kit has no sound for
    F[q,t]=(DM[P[q,t]] if dr else P[q,t])+128*attr(q,s[q,t]>>7,dr)
print('F notes',(F>1).sum(),'dropped unmapped drums',((s>1)&(F<=1)).sum())
# v1.1 fixed: notes not in F's same cell value-pitch -> replace with F's cell (original pitch) if F has a note there, else remove
bad=(v>1)&~same
print('v1.1 notes not in original:',bad.sum(),'tonal',(bad&(Q<100)).sum(),'drum',(bad&(Q>99)).sum())
vf=v.copy()
for q,t in np.argwhere(bad): vf[q,t]=F[q,t] if F[q,t]>1 else 0
# offs that silence nothing
def clean(x):
    x=x.copy()
    for q in range(len(x)):
        live=False
        for t in np.nonzero(x[q])[0]:
            if x[q,t]==1:
                if not live: x[q,t]=0
                live=False
            else: live=True
    return x
vf=clean(vf)
print('v11fixed notes',(vf>1).sum(),'offs',(vf==1).sum(),'subset of F:',bool(((vf>1)<=(F==vf)).all()))
json.dump(F.tolist(),open('F.json','w'));json.dump(vf.tolist(),open('v11fixed.json','w'))
np.savez('maps.npz',F=F,v11=v,v11fixed=vf,bad=bad)
