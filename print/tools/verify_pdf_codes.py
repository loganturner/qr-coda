import json,sys
from PIL import Image
import zxingcpp
Image.MAX_IMAGE_PIXELS=None
exp=json.load(open(sys.argv[1]))
found={}
for f in sys.argv[2:]:
    im=Image.open(f)
    for r in zxingcpp.read_barcodes(im, formats=zxingcpp.BarcodeFormat.QRCode, is_pure=False):
        found[r.text]=f
ok=0
for k,v in exp.items():
    s = v in found
    ok+=s
    print(("OK  " if s else "MISS"),k)
print(ok,"/",len(exp))
