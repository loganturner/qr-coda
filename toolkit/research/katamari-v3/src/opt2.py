# remove the lowest-value kept notes in growing batches (exact costs, parallel); optional forced adds
import numpy as np,json,sys,os,subprocess
from concurrent.futures import ThreadPoolExecutor
A=sys.argv[:];sys.argv=A[:3];exec(open('src/opt.py').read().split('keep=X0>1')[0]);sys.argv=A
keep0=X0>1
crash=note&((F&127)==108)
def run(N,addcrash,tag):
    k=keep0.copy()
    if addcrash: k|=crash
    v=np.where(k,val,np.inf);o=np.argsort(v,axis=None)[:N];k[np.unravel_index(o,k.shape)]=False
    r,_=cost(withoffs(k),tag);return N,addcrash,r['score_bytes']+0,r['est_spare'],k
Ns=[int(a) for a in sys.argv[3].split(',')]
with ThreadPoolExecutor(4) as ex:
    res=list(ex.map(lambda a:run(a[1][0],a[1][1],'p%d'%a[0]),enumerate([(N,c) for N in Ns for c in (0,1)])))
for N,c,sb,sp,k in res: print(N,'crash' if c else '', 'notes',k.sum(),'score',sb,'spare',sp,'value',round(val[k].sum(),1))
fit=[x for x in res if x[3]>=float(sys.argv[4])]
if fit:
    b=max(fit,key=lambda x:val[x[4]].sum());np.savez(OUT,score=withoffs(b[4]),keep=b[4]);print('chose',b[:4])
