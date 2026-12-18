import sys, numpy as np, os
s=np.load(sys.argv[1])['score'].astype(np.int64); out=sys.argv[2]; os.makedirs(out,exist_ok=True)
C,T=s.shape; print(C,T,(s>1).sum(),(s==1).sum(),(s&127>=100).sum()-0)
y=s&127; at=s>>7
def w(n,b): open(f'{out}/{n}','wb').write(bytes(b)); print(n,len(b))
# A: channel-major cells, two planes (note byte, attr byte)
w('A_cellplanes.bin', np.concatenate([y.ravel(),at.ravel()]).astype(np.uint8).tobytes())
# B: row-major cells interleaved (note,attr) per cell
w('B_rowmajor.bin', np.stack([y.T,at.T],-1).ravel().astype(np.uint8).tobytes())
# C: event list per channel: delta-rows (varint-ish byte), note, attr ; channel terminator
ev=[];evp=[];evt=[]
for q in range(C):
    last=-1
    for t in np.nonzero(s[q])[0]:
        d=t-last-1; last=t
        while d>=255: ev.append(255); evt.append(255); d-=255
        ev+= [d,int(y[q,t]),int(at[q,t])]; evp+=[d,int(y[q,t])]; evt.append(d)
    ev+=[255,0,0]; evp+=[255,0]; evt.append(254)
w('C_events.bin', ev); w('D_events_pitch_time.bin', evp); w('E_events_time.bin', evt)
# F: event streams separated: all deltas, then all notes, then all attrs
d=[];n=[];a=[]
for q in range(C):
    last=-1
    for t in np.nonzero(s[q])[0]:
        dd=t-last-1; last=t
        while dd>=255: d.append(255); dd-=255
        d.append(dd); n.append(int(y[q,t])); a.append(int(at[q,t]))
    d.append(254)
w('F_events_split.bin', d+n+a)
# G: pitch as interval from previous pitched note in channel (mod 256), split streams
n2=[];prev={}
for q in range(C):
    p=None
    for t in np.nonzero(s[q])[0]:
        v=int(y[q,t])
        if 2<=v<100:
            n2.append(v-p+100 if p is not None else v); p=v
        else: n2.append(v+100 if v>=100 else 1)
w('G_events_split_interval.bin', d+n2+a)
