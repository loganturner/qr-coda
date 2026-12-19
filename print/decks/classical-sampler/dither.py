"""1-bit error-diffusion dithering for nameplate portraits.

Pipeline: grayscale -> local contrast (unsharp mask) -> tone curve -> resample to the pixel grid
-> serpentine error diffusion. Kernels: Floyd-Steinberg, Jarvis-Judice-Ninke, Stucki, Atkinson.
Atkinson drops a quarter of the error, which keeps highlights clean and shadows open at low
resolution (the classic 1-bit Macintosh look); Stucki keeps more mid-tone detail.
"""
import numpy as np
from PIL import Image, ImageFilter, ImageOps

KERNELS = {
    'floyd': (16, [(1, 0, 7), (-1, 1, 3), (0, 1, 5), (1, 1, 1)]),
    'jarvis': (48, [(1, 0, 7), (2, 0, 5), (-2, 1, 3), (-1, 1, 5), (0, 1, 7), (1, 1, 5), (2, 1, 3),
                    (-2, 2, 1), (-1, 2, 3), (0, 2, 5), (1, 2, 3), (2, 2, 1)]),
    'stucki': (42, [(1, 0, 8), (2, 0, 4), (-2, 1, 2), (-1, 1, 4), (0, 1, 8), (1, 1, 4), (2, 1, 2),
                    (-2, 2, 1), (-1, 2, 2), (0, 2, 4), (1, 2, 2), (2, 2, 1)]),
    'atkinson': (8, [(1, 0, 1), (2, 0, 1), (-1, 1, 1), (0, 1, 1), (1, 1, 1), (0, 2, 1)]),
}


def diffuse(gray, kernel='atkinson'):
    """gray: float array 0 (black) .. 1 (white). Returns bool array, True = black ink."""
    div, taps = KERNELS[kernel]
    h, w = gray.shape; pad = 2
    a = np.pad(gray.astype(np.float64), pad, constant_values=1.0)
    out = np.zeros((h, w), bool)
    for y in range(h):
        rev = y % 2 == 1
        xs = range(w - 1, -1, -1) if rev else range(w)
        for x in xs:
            old = a[y + pad, x + pad]; new = 1.0 if old >= 0.5 else 0.0
            out[y, x] = new == 0.0; err = (old - new) / div
            for dx, dy, wgt in taps:
                a[y + pad + dy, x + pad + (-dx if rev else dx)] += err * wgt
    return out


def prepare(img, size, mask=None, gamma=0.8, white=0.86, clahe=2.0, contrast=(0.5, 99.5), sharpen=0.8, fade=None):
    """Tone-map a cropped portrait for 1-bit output.
    img: PIL image; size: (w, h) output pixels; mask: optional PIL 'L' foreground mask, same crop
    (background goes to white); fade: optional float array (h, w), 1 = fade to white.
    Returns float array 0 (black) .. 1 (white)."""
    import cv2
    g = np.asarray(ImageOps.grayscale(img))
    if clahe:
        tiles = max(2, round(min(g.shape) / 160))
        g = cv2.createCLAHE(clipLimit=clahe, tileGridSize=(tiles, tiles)).apply(g)
    g = Image.fromarray(g)
    g = g.filter(ImageFilter.UnsharpMask(radius=max(2, g.width // 80), percent=int(sharpen * 100), threshold=1))
    g = g.resize(size, Image.LANCZOS)
    a = np.asarray(g, np.float64) / 255
    m = None
    if mask is not None:
        m = np.asarray(mask.convert('L').resize(size, Image.LANCZOS), np.float64) / 255
        sel = a[m > 0.5] if (m > 0.5).any() else a.ravel()
    else:
        sel = a.ravel()
    lo, hi = np.percentile(sel, contrast)
    a = np.clip((a - lo) / max(hi - lo, 1e-6), 0, 1) ** gamma
    if m is not None: a = (a * white) * m + (1 - m)   # cap foreground highlights so faces keep an edge
    else: a = a * white
    if fade is not None: a = a + (1 - a) * fade
    return a
