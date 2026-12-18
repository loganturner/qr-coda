import numpy as np,json,subprocess,os,sys
from concurrent.futures import ThreadPoolExecutor
X=np.array(json.load(open('/tmp/fix_rr.json'))['S']);cx=np.array(json.load(open('/tmp/fix_rr.cells.json')))
w=np.load('weights.npz');W=w['W'];lev=(X>>7)&7;val=W*2.0**(-lev/2)
n=X>1;score=np.where(n,(cx-2)/(val+1e-3),-1e9);o=np.argsort(-score,axis=None)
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
def run(k):
    x=X.copy();x[np.unravel_index(o[:k],X.shape)]=0;x=clean(x);p=f'/tmp/trim{k}.json';json.dump(dict(S=x.tolist()),open(p,'w'))
    r=json.loads(subprocess.run(['node','src/build.js',p,f'/tmp/trim{k}','--cost'],capture_output=True,text=True,env=dict(os.environ,PLAYER='./playerA.js')).stdout)
    return k,r['score_bytes'],r['est_spare'],int((x>1).sum())
with ThreadPoolExecutor(4) as ex:
    for r in ex.map(run,[int(a) for a in sys.argv[1].split(',')]): print(r,flush=True)
