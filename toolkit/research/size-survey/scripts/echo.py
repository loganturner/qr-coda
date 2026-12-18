import sys, numpy as np
s=np.load(sys.argv[1])['score'].astype(np.int64); C,T=s.shape; y=s&127; pit=(y>=2)&(y<100)
echo=np.zeros_like(pit)
for q in range(C):
    for t in np.nonzero(pit[q])[0]:
        for d in range(1,9):
            if t-d<0: break
            o=[r for r in range(C) if r!=q and pit[r,t-d] and y[r,t-d]==y[q,t]]
            if o: echo[q,t]=True; break
print('echo notes',echo.sum(),'of pitched',pit.sum())
# per-channel echo fraction
fr=[(q,int(echo[q].sum()),int(pit[q].sum())) for q in range(C)]
print(fr)
s2=s.copy(); s2[echo]=0
np.savez(sys.argv[2],score=s2)
# strict: drop whole channels that are >=80% echoes
ch=[q for q,e,p in fr if p and e/p>=0.8]; s3=s.copy(); s3[ch]=0; print('echo-dominant channels',ch,'notes in them',int((s[ch]>1).sum()))
np.savez(sys.argv[3],score=s3)
