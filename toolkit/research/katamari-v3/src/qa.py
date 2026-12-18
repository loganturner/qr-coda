# QA: QR image + scan, wrong-note check, kept by role vs v1.1, similarity, loudness
import sys,json,os,subprocess,numpy as np,pickle
sys.path.insert(0,'/root/work/kv3/skill/scripts');import mod2qr
from scipy.signal import resample_poly
out='out/katamari-v3';rep={}
h=open(out+'.head').read();d=open(out+'.digits').read()
import segno;from segno import consts;from PIL import Image;import zxingcpp
q=segno.make([(h,consts.MODE_BYTE),(d,consts.MODE_NUMERIC)],error='l',boost_error=False,micro=False);q.save(out+'.png',scale=12,border=8)
z=zxingcpp.read_barcodes(Image.open(out+'.png').convert('L'));txt=z[0].text if z else '';rep['qr_version']=q.version;rep['scan_ok']=txt==h+d
open('/tmp/scanned.uri','w').write(txt)
# scores
X=np.array(json.load(open('score-v3.json'))['S']);mp=np.load('maps.npz');F=mp['F'];V11=mp['v11'];full=np.load('kat/katamari-score.npz')['score']
R=np.load('weights.npz')['R']
ref=pickle.load(open('ref.pkl','rb'))
def wrong(S):
    n=S>1;ok=n&(F==S) # same cell value as the mapped complete score -> same pitch / same drum
    okp=n&(F>1)&((F&127)==(S&127))
    return int((n&~okp).sum())
rep['wrong_notes_v3']=wrong(X);rep['wrong_notes_v11']=wrong(V11)
# swell instruments never played: swell notes are not in F at all; check that no note sits where only a swell starts
sw=[(n['c'],n['t']) for n in ref['notes'] if n['kind']=='swell'];rep['notes_on_swell_cells_v3']=int(sum(X[c,t]>1 and F[c,t]<=1 for c,t in sw))
rep['notes_v3']=int((X>1).sum());rep['notes_v11']=int((V11>1).sum());rep['notes_complete']=int((full>1).sum())
roles={}
for r in ('drums','bass','lead','harmony','echo'):
    m=(full>1)&(R==r);roles[r]=dict(complete=int(m.sum()),v11=int((m&(V11>1)).sum()),v3=int((m&(X>1)).sum()))
rep['kept_by_role']=roles
# audio
refa=np.load('ref24.npy')
def a24(f): return resample_poly(np.fromfile(f,'f4').astype(float),80,147)
x3=a24(out+'.f32');x1=a24('v11/v11.f32')
rep['similarity_v3']=round(mod2qr.similarity(refa,x3),4);rep['similarity_v11']=round(mod2qr.similarity(refa,x1),4)
def loud(x):
    n=min(len(x),len(refa));a,b=mod2qr.bands(refa[:n])[2],mod2qr.bands(x[:n])[2];dd=b-a;dd-=np.median(dd)
    return [dict(sec=int(i*4),db=round(float(v),1)) for i,v in enumerate(dd) if abs(v)>3 and a[i]>a.max()-22]
rep['loudness_off_3db_v3']=loud(x3);rep['loudness_off_3db_v11']=loud(x1)
# 3:40-3:55
w=(np.load('weights.npz')['time'][:-1]>=220)&(np.load('weights.npz')['time'][:-1]<235)
rep['notes_220_235s']=dict(complete=int((full[:,w]>1).sum()),v11=int((V11[:,w]>1).sum()),v3=int((X[:,w]>1).sum()))
json.dump(rep,open('out/qa.json','w'),indent=1);print(json.dumps(rep,indent=1))
