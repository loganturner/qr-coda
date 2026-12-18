# roles/weights on the complete score + reference audio (24 kHz) for quality checks
import sys,os,pickle,tempfile,numpy as np
sys.path.insert(0,'/root/work/kv3/skill/scripts'); import analyze
src=open(analyze.__file__).read().replace('thr = gref * 2 ** -4.2','thr = 0'); exec(compile(src,analyze.__file__,'exec'),analyze.__dict__)
import mod2qr
j=mod2qr.Job('/root/work/tk/test-songs/katamari.xm',{'interpolate':True,'sections':[{'from':220,'to':236,'weight':2}]},tempfile.mkdtemp())
W,Pn=j.weights()
np.save('ref24.npy',j.ref); np.savez('weights.npz',W=W,R=j.R.astype(str),time=j.time,score=j.S.score)
print('ok',W.shape,len(j.ref)/24000)
