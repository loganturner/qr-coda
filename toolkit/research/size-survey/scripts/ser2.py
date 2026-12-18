import sys, numpy as np
s=np.load(sys.argv[1])['score'].astype(np.int64); C,T=s.shape; y=s&127; at=s>>7; out=[]
last=-1
for t in range(T):
    qs=np.nonzero(s[:,t])[0]
    if not len(qs): continue
    d=t-last-1; last=t
    while d>=250: out.append(250); d-=250
    out.append(d)
    for q in qs: out+=[200+int(q),int(y[q,t]),int(at[q,t])]
open(sys.argv[2],'wb').write(bytes(out)); print(len(out))
