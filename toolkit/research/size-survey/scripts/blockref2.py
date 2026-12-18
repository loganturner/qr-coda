# Replace 16/64-row blocks that repeat an earlier block (exact, or with pitched notes transposed) by references; write literal+ref streams.
import sys, numpy as np
s=np.load(sys.argv[1])['score'].astype(np.int64); B=int(sys.argv[2]); out=sys.argv[3]; C,T=s.shape
nb=(T+B-1)//B; pad=np.zeros((C,nb*B),np.int64); pad[:,:T]=s
blocks=pad.reshape(C,nb,B)
def key(b, k):
    y=b&127; a=b>>7; pit=(y>=2)&(y<100); y2=np.where(pit,y-k,y); return (a*128+y2).tobytes()
seen={}; order=[]; refs=0; lit=0; toks=[]; litev=[]
stats={'empty':0,'ref':0,'lit':0}
for q in range(C):
    for j in range(nb):
        b=blocks[q,j]
        if not b.any(): toks+= [0]; stats['empty']+=1; continue
        y=b&127; pit=(y>=2)&(y<100); found=None
        cands=[0] if not pit.any() else range(-24,25)
        mn=y[pit].min() if pit.any() else 0
        for k in cands:
            # normalize: key with lowest pitch moved to 50
            pass
        nk=key(b, (mn-50) if pit.any() else 0)
        if nk in seen:
            src,smn=seen[nk]; tr=(mn-smn) if pit.any() else 0
            sq,sj=divmod(src,nb); toks+=[1, q-sq, (j-sj+128)&255, tr+128]; stats['ref']+=1
        else:
            seen[nk]=(q*nb+j, mn); toks+=[2]; stats['lit']+=1
            last=-1
            for t in np.nonzero(b)[0]:
                litev+=[t-last-1,int(y[t]),int(b[t]>>7)]; last=t
            litev+=[255]
open(out+'.toks','wb').write(bytes(toks)); open(out+'.lit','wb').write(bytes(litev))
open(out+'.all','wb').write(bytes(toks+litev))
print(B,stats,'toks',len(toks),'lit',len(litev))
