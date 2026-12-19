"""Background mask for a portrait (white = sitter), with rembg. The pipeline's only Python step besides
the toolkit encoder; skipped whenever the mask file already exists.

    python3 -I mask.py portrait.jpg portrait.mask.png [model]     # model: u2net_human_seg (default), u2net, isnet-general-use
"""
import sys
from PIL import Image
from rembg import remove, new_session

src, dst = sys.argv[1], sys.argv[2]
model = sys.argv[3] if len(sys.argv) > 3 else 'u2net_human_seg'
remove(Image.open(src).convert('RGB'), session=new_session(model), only_mask=True).save(dst)
print('wrote', dst)
