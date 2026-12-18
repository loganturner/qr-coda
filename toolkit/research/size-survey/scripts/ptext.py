import sys,zlib,lzma
sys.path.insert(0,'/root/work/research/dl/pip'); import brotli, zopfli.zlib as zz
for f in sys.argv[1:]:
    b=open(f,'rb').read(); co=zlib.compressobj(9,8,-15,9); z=co.compress(b)+co.flush()
    print(f, len(b), 'deflate9',len(z),'zopfli',len(zz.compress(b,numiterations=500))-6,'brotli11',len(brotli.compress(b,quality=11)),'lzma',len(lzma.compress(b,format=lzma.FORMAT_RAW,filters=[{'id':lzma.FILTER_LZMA2,'preset':9}])))
