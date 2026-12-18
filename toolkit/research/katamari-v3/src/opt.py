# Greedy re-selection of notes under the real coder's per-cell costs.  python3 opt.py PLAYER out.npz [rounds] [margin]
import numpy as np,json,subprocess,sys,os
PLAYER=sys.argv[1];OUT=sys.argv[2];ROUNDS=int(sys.argv[3]) if len(sys.argv)>3 else 8;MARGIN=float(sys.argv[4]) if len(sys.argv)>4 else 3
z=np.load('maps.npz');F=z['F'];X0=z['v11fixed'];V11=z['v11'];w=np.load('weights.npz');W=w['W'];tm=w['time']
C,T=F.shape;note=F>1;lev=(F>>7)&7;amp=np.where(note,2.0**(-lev/2),0)
k=np.ones(7);dens=np.convolve(amp.sum(0),k,'same')
val=W*amp/np.sqrt(dens+.3)
val[X0>1]*=1.6                                     # inertia: v1.1's owner-approved choices
offok=(F==1)|(V11==1)
def withoffs(keep):
    x=np.where(keep,F,0)
    for q in range(C):
        live=False;newn=False
        for t in range(T):
            if keep[q,t]: live=True;newn=X0[q,t]<=1
            elif F[q,t]>1: newn=False
            elif live and ((X0[q,t]==1) or (F[q,t]==1 and newn)): x[q,t]=1;live=False
    return x
def cost(x,tag):
    p=f'/tmp/opt_{tag}.json';json.dump(dict(S=x.tolist()),open(p,'w'))
    r=subprocess.run(['node','src/build.js',p,f'/tmp/opt_{tag}','--cost'],capture_output=True,text=True,env=dict(os.environ,PLAYER=PLAYER))
    if r.returncode: sys.exit(r.stderr)
    return json.loads(r.stdout),np.array(json.load(open(f'/tmp/opt_{tag}.cells.json')))
keep=X0>1
r0,_=cost(withoffs(keep),'x');target=(r0['score_bytes']+r0['est_spare']-MARGIN)*8
print('start',r0,'target score bytes',target/8,flush=True)
best=None;B=int(sys.argv[5]) if len(sys.argv)>5 else 120
x=withoffs(keep);rx,cx=cost(x,'x');tv=val[keep].sum()
for rd in range(ROUNDS):
    y=withoffs(note);ry,cy=cost(y,'y') if rd%3==0 else (ry,cy)
    over=rx['score_bytes']*8-target
    rem=np.where(cx>2.5,val/np.maximum(cx-2,.1),np.inf);rem[~keep]=np.inf;add=val/(1.5*cy+.3);add[keep|~note]=-1
    ao=np.argsort(-add,axis=None)[:B if over<0 else 0];ro=np.argsort(rem,axis=None)
    new=keep.copy();aq=np.unravel_index(ao,keep.shape);new[aq]=True
    need=over+1.5*cy[aq].sum()+8;cum=np.cumsum(np.maximum(cx.ravel()[ro]-2,0));nr=np.searchsorted(cum,max(0,need))+1 if need>0 else 0
    rq=np.unravel_index(ro[:nr],keep.shape);new[rq]=False
    x2=withoffs(new);r2,c2=cost(x2,'x');tv2=val[new].sum();fits=r2['score_bytes']*8<=target
    acc=(fits and (tv2>tv or rx['score_bytes']*8>target)) or (not fits and rx['score_bytes']*8>target and r2['score_bytes']<rx['score_bytes'])
    print(f'round {rd}: +{len(ao)} -{nr} -> notes {new.sum()} score {r2["score_bytes"]} fits {fits} value {tv2:.1f} (was {tv:.1f}) {"ACCEPT" if acc else "reject"}',flush=True)
    if acc: keep,rx,cx,tv=new,r2,c2,tv2
    else: B=max(10,B//2)
    if fits and acc and (best is None or tv>best[0]): best=(tv,keep.copy(),rx)
np.savez(OUT,score=withoffs(best[1]),keep=best[1]);print('best',best[1].sum(),best[2])
