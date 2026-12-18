import sys; sys.path.insert(0,'/root/work/research/dl/pip')
import numpy as np, imagecodecs as ic
s=np.load(sys.argv[1])['score'].astype(np.int64); y=(s&127).astype(np.uint8); a=(s>>7).astype(np.uint8)
ev=np.frombuffer(open(sys.argv[2],'rb').read(),np.uint8)
imgs={'cells 40x4284 gray (note rows+attr rows)':np.concatenate([y,a]),
      'cells as RGB (R=note,G=attr) 20x4284':np.stack([y,a,np.zeros_like(y)],-1),
      'events C as gray 1 row':ev[None,:]}
w=ev.size//3*3; imgs['events C as RGB (delta,note,attr)']=ev[:w].reshape(1,-1,3)
for k,im in imgs.items():
    r={}
    try: r['webp-lossless']=len(ic.webp_encode(im if im.ndim==3 else np.stack([im]*3,-1),level=100,lossless=True,method=6))
    except Exception as e: r['webp']=str(e)[:40]
    try: r['jxl-lossless-e9']=len(ic.jpegxl_encode(im,lossless=True,effort=9))
    except Exception as e: r['jxl']=str(e)[:60]
    try: r['avif-lossless']=len(ic.avif_encode(im if im.ndim==3 else np.stack([im]*3,-1),level=100,speed=0,numthreads=4) )
    except Exception as e: r['avif']=str(e)[:60]
    try: r['png']=len(ic.png_encode(im,level=9))
    except Exception as e: r['png']=str(e)[:40]
    print(k,im.shape,r)
