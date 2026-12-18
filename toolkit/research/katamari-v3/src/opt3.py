# cost of restoring each channel completely (or by role) on top of v11fixed
import numpy as np,json,sys,os,subprocess
from concurrent.futures import ThreadPoolExecutor
A=sys.argv[:];sys.argv=A[:3];exec(open('src/opt.py').read().split('keep=X0>1')[0]);sys.argv=A
keep0=X0>1;R=np.load('weights.npz')['R']
base,_=cost(withoffs(keep0),'b0')
def run(i):
    tag,m=jobs[i];k=keep0|(note&m);r,_=cost(withoffs(k),'c%d'%i);return tag,int((k&~keep0).sum()),round(r['score_bytes']-base['score_bytes'],1),round(val[k&~keep0].sum(),1)
jobs=[('ch%d'%q,np.arange(C)[:,None]==q) for q in range(C)]
jobs+=[(r,R==r) for r in ('bass','lead','harmony','echo','drums')]
with ThreadPoolExecutor(4) as ex:
    for tag,n,db,v in ex.map(run,range(len(jobs))): print(tag,'add',n,'bytes',db,'bits/note',round(db*8/max(n,1),2),'value',v,flush=True)
