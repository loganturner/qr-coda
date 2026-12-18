import sys,zlib,lzma,glob,os
sys.path.insert(0,'/root/work/research/dl/pip')
import zopfli.zlib as zz, brotli, zopfli

for f in sorted(glob.glob(sys.argv[1]+'/*.bin')):
    b=open(f,'rb').read()
    co=zlib.compressobj(9,zlib.DEFLATED,-15,9); z=co.compress(b)+co.flush()
    zp=zz.compress(b,numiterations=200)[2:-4]
    br=brotli.compress(b,quality=11,lgwin=24)
    x=lzma.compress(b,format=lzma.FORMAT_RAW,filters=[{'id':lzma.FILTER_LZMA2,'preset':9|lzma.PRESET_EXTREME}])
    print(f"{os.path.basename(f):32s} raw {len(b):7d} deflate9 {len(z):6d} zopfli {len(zp):6d} brotli11 {len(br):6d} lzma-raw {len(x):6d}")
