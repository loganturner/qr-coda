#!/usr/bin/env python3
"""Builds the classical sampler deck: one US Letter sheet of twelve 2 x 3.375 in cards, 1-bit at 600 dpi.

    python3 build.py            # writes out/classical-sampler.pdf, out/cards/*.png, out/sheet-preview.png
    python3 build.py --verify   # also decodes every code back out of the PDF (needs pymupdf, zxing-cpp)

Card layout (print/PROPOSAL.md, "Card size target" and "Logan's direction"):
- White everywhere, black ink only. The code sits at the bottom in a 1016-dot (43 mm) box; its modules are
  a whole number of printer dots (7 where the version allows, else 6), so no module is resampled.
- The same unprinted margin (92 dots, 3.9 mm) runs around the card edge, between nameplate and code, and
  the code's own quiet zone (>= 4 modules) sits inside its box, so the nameplate never reaches it.
- Nameplate: composer and piece in a period typeface on the left; the composer's portrait on the right,
  facing left, dithered to 1 bit with error diffusion at 3 dots (200 dpi) per pixel.
- Strip under the nameplate: the no-setup scan steps, card number, and the format version (v0.6) so a
  pre-1.0 card is never mistaken for a release.
"""
import json, os, re, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps
import segno
from segno import consts
from dither import prepare, diffuse

HERE = os.path.dirname(os.path.abspath(__file__))
DPI = 600
W, H = 1200, 2025            # 2 x 3.375 in
M = 92                       # unprinted margin, dots
BOX = 1016                   # code box, dots (43 mm)
NP = H - 3 * M - BOX         # nameplate height: 733 dots
STRIP = 96                   # instruction strip at the bottom of the nameplate
PX = 3                       # dots per dithered portrait pixel
ART_H = 204 * PX             # 612
ART_W = 156 * PX             # 468
GAP = 44                     # between text and portrait
PAGE_W, PAGE_H = 5100, 6600  # US Letter at 600 dpi
COLS, ROWS = 4, 3
X0 = (PAGE_W - COLS * W) // 2
Y0 = (PAGE_H - ROWS * H) // 2

INSTR = ["To play offline: take a photo of the code, open the",
         "photo, long-press the code, Copy, paste into Safari."]


def font(card_font, size, wght=None, opsz=None):
    f = ImageFont.truetype(os.path.join(HERE, 'fonts', card_font), size)
    try:
        axes = f.get_variation_axes()
    except Exception:
        axes = []
    if axes:
        vals = []
        for a in axes:
            name = a.get('name', b'')
            name = name.decode() if isinstance(name, bytes) else str(name)
            if name.lower().startswith('weight') and wght: vals.append(wght)
            elif name.lower().startswith('optical') and opsz: vals.append(opsz)
            else: vals.append(a.get('default', a['minimum']))
        f.set_variation_by_axes(vals)
    return f


def missing_glyphs(path, text):
    from fontTools.ttLib import TTFont
    cmap = TTFont(os.path.join(HERE, 'fonts', path)).getBestCmap()
    return sorted({ch for ch in text if ch.strip() and ord(ch) not in cmap})


def wrap(draw, text, f, width, max_lines):
    words = text.split(' '); lines = []; cur = ''   # a no-break space (U+00A0) keeps words together
    for w_ in words:
        t = (cur + ' ' + w_).strip()
        if draw.textlength(t, font=f) <= width or not cur: cur = t
        else: lines.append(cur); cur = w_
    lines.append(cur)
    ok = len(lines) <= max_lines and all(draw.textlength(l, font=f) <= width for l in lines)
    return lines, ok


def fit(draw, text, card, width, max_lines, sizes):
    """Largest size that fits, but a size with fewer lines wins unless it is much smaller,
    and a line holding one short word (a widow) costs extra."""
    best = None
    for s in sizes:
        f = font(card['font'], s, card.get('wght'), card.get('opsz'))
        lines, ok = wrap(draw, text, f, width, max_lines)
        if not ok: continue
        widow = any(len(l) <= 2 for l in lines) if len(lines) > 1 else False
        score = s * 0.8 ** (len(lines) - 1) * (0.6 if widow else 1)
        if best is None or score > best[0]: best = (score, f, lines, s)
    if best is None: raise SystemExit(f"{card['id']}: '{text}' does not fit")
    return best[1:]


def qr_matrix(uri):
    head, digits = re.match(r"(.*?%3E)(\d+)$", uri.strip()).groups()
    q = segno.make([(head, consts.MODE_BYTE), (digits, consts.MODE_NUMERIC)], error='l', boost_error=False, micro=False)
    return np.array([[bool(v) for v in row] for row in q.matrix]), q.version


def portrait(card):
    im = Image.open(os.path.join(HERE, 'portraits', card['id'] + '.jpg')).convert('RGB')
    mpath = os.path.join(HERE, 'portraits', card['id'] + '.mask.png')
    mk = Image.open(mpath).convert('L') if card.get('mask', True) and os.path.exists(mpath) else None
    w, h = im.size; x0, y0, x1 = card['crop']
    cw = (x1 - x0) * w; ch = cw * ART_H / ART_W
    box = (int(x0 * w), int(y0 * h), int(x1 * w), int(y0 * h + ch))
    im = im.crop(box)
    if mk: mk = mk.crop(box)
    if card.get('mirror'):
        im = ImageOps.mirror(im); mk = ImageOps.mirror(mk) if mk else None
    pw, ph = ART_W // PX, ART_H // PX
    yy, xx = np.mgrid[0:ph, 0:pw]
    fade = np.clip((yy / ph - 0.78) / 0.22, 0, 1) ** 1.4                       # dissolve the bust into the card
    if mk is None:                                                               # painted background: oval vignette
        r = np.sqrt(((xx / pw - 0.5) / 0.52) ** 2 + ((yy / ph - 0.42) / 0.6) ** 2)
        fade = np.maximum(fade, np.clip((r - 0.62) / 0.38, 0, 1) ** 1.2)
    a = prepare(im, (pw, ph), mask=mk, gamma=card.get('gamma', 1.0), fade=fade)
    bits = diffuse(a, card.get('kernel', 'atkinson'))
    return np.kron(bits, np.ones((PX, PX), bool))


def card_image(card, number, total, fmt):
    img = Image.new('L', (W, H), 255); d = ImageDraw.Draw(img)
    # code
    uri = open(os.path.join(HERE, 'codes', card['id'] + '.uri')).read().strip()
    mat, ver = qr_matrix(uri)
    n = mat.shape[0]; dots = min(7, BOX // n); size = n * dots
    qx = M + (BOX - size) // 2; qy = H - M - BOX + (BOX - size) // 2
    arr = np.array(img)
    arr[qy:qy + size, qx:qx + size] = np.where(np.kron(mat, np.ones((dots, dots), bool)), 0, 255)
    # portrait, right-aligned in the nameplate
    p = portrait(card); ax = M + BOX - ART_W; ay = M
    arr[ay:ay + ART_H, ax:ax + ART_W] = np.where(p, 0, 255)
    img = Image.fromarray(arr); d = ImageDraw.Draw(img)
    # text block, left
    tw = BOX - ART_W - GAP
    for txt in (card['composer'], card['title'], card['note']):
        miss = missing_glyphs(card['font'], txt)
        if miss: raise SystemExit(f"{card['id']}: font lacks {miss}")
    for scale in np.arange(1.0, 0.5, -0.04):
        fc, lc, sc = fit(d, card['composer'], card, tw, 3, range(int(96 * scale), 36, -2))
        ft, lt, st = fit(d, card['title'], card, tw, 3, range(int(min(sc, 84 * scale)), 32, -2))
        fn, ln, sn = fit(d, card['note'], card, tw, 2, range(min(46, st), 28, -1))
        blocks = [(fc, lc, sc * 1.08), ('rule', None, 34), (ft, lt, st * 1.12), ('gap', None, 14), (fn, ln, sn * 1.15)]
        total_h = sum(len(l) * lh if l else lh for _, l, lh in blocks)
        if total_h <= ART_H - 10: break
    y = M + max(0, (ART_H - total_h) / 2)
    for f, lines, lh in blocks:
        if f == 'rule':
            ry = int(y + lh / 2); d.rectangle([M, ry - 2, M + min(tw, 140), ry + 1], fill=0); y += lh; continue
        if f == 'gap': y += lh; continue
        for line in lines:
            d.text((M, y + lh * 0.82), line.replace('\u00a0', ' '), font=f, fill=0, anchor='ls'); y += lh
    # instruction strip
    sf = font('sourcesans3/SourceSans3[wght].ttf', 37, 500)
    sy = M + NP - STRIP
    for i, line in enumerate(INSTR):
        d.text((M, sy + 38 + i * 44), line, font=sf, fill=0, anchor='ls')
    bf = font('sourcesans3/SourceSans3[wght].ttf', 37, 700)
    d.text((M + BOX, sy + 38), f'{number}/{total}', font=sf, fill=0, anchor='rs')
    d.text((M + BOX, sy + 82), fmt, font=bf, fill=0, anchor='rs')
    out = np.array(img) >= 128
    return Image.fromarray(np.where(out, 255, 0).astype(np.uint8)), dict(version=ver, module_dots=dots, code_mm=round(size / DPI * 25.4, 1),
                                                                     quiet_modules=round(((BOX - size) / 2 + M) / dots, 1))


def sheet(cards, fmt, name):
    page = Image.new('L', (PAGE_W, PAGE_H), 255); d = ImageDraw.Draw(page)
    for i, im in enumerate(cards):
        page.paste(im, (X0 + (i % COLS) * W, Y0 + (i // COLS) * H))
    # crop marks in the page margin only, so nothing lands on a card
    for c in range(COLS + 1):
        x = X0 + c * W
        d.rectangle([x - 1, Y0 - 90, x + 1, Y0 - 30], fill=0); d.rectangle([x - 1, Y0 + ROWS * H + 30, x + 1, Y0 + ROWS * H + 90], fill=0)
    for r in range(ROWS + 1):
        y = Y0 + r * H
        d.rectangle([X0 - 90, y - 1, X0 - 30, y + 1], fill=0); d.rectangle([X0 + COLS * W + 30, y - 1, X0 + COLS * W + 90, y + 1], fill=0)
    hf = font('sourcesans3/SourceSans3[wght].ttf', 40, 500)
    d.text((PAGE_W // 2, Y0 - 120), f'QR Coda · {name} · format {fmt} (pre-release draft) · print at 100% / Actual Size on US Letter, cut on the marks',
           font=hf, fill=0, anchor='ms')
    return Image.fromarray(np.where(np.array(page) >= 128, 255, 0).astype(np.uint8)).convert('1')


def main():
    deck = json.load(open(os.path.join(HERE, 'deck.json')))
    out = os.path.join(HERE, 'out'); os.makedirs(os.path.join(out, 'cards'), exist_ok=True)
    imgs, info = [], {}
    for i, c in enumerate(deck['cards'], 1):
        im, meta = card_image(c, i, len(deck['cards']), deck['format'])
        im.convert('1').save(os.path.join(out, 'cards', f"{i:02d}-{c['id']}.png"), dpi=(DPI, DPI))
        imgs.append(im); info[c['id']] = meta; print(c['id'], meta)
    pg = sheet(imgs, deck['format'], deck['name'])
    png = os.path.join(out, 'sheet.png'); pg.save(png, dpi=(DPI, DPI))
    pg.convert('L').resize((PAGE_W // 4, PAGE_H // 4), Image.LANCZOS).save(os.path.join(out, 'sheet-preview.png'))
    import img2pdf
    pdf = os.path.join(out, 'classical-sampler.pdf')
    with open(pdf, 'wb') as fh:
        fh.write(img2pdf.convert(png, layout_fun=img2pdf.get_fixed_dpi_layout_fun((DPI, DPI))))
    os.remove(png)
    json.dump(info, open(os.path.join(out, 'layout.json'), 'w'), indent=1)
    print('wrote', pdf)
    if '--verify' in sys.argv: verify(pdf, deck)


def verify(pdf, deck):
    """Rasterize the PDF and decode each card's code; compare with the .uri text."""
    import fitz, zxingcpp
    doc = fitz.open(pdf); ok = True
    for dpi in (600, 300):
        pix = doc[0].get_pixmap(dpi=dpi, colorspace=fitz.csGRAY)
        page = Image.frombytes('L', (pix.width, pix.height), pix.samples); s = dpi / DPI
        for i, c in enumerate(deck['cards']):
            x = X0 + (i % COLS) * W; y = Y0 + (i // COLS) * H
            crop = page.crop((int(x * s), int((y + H - M - BOX - M) * s), int((x + W) * s), int((y + H) * s)))
            want = open(os.path.join(HERE, 'codes', c['id'] + '.uri')).read().strip()
            got = zxingcpp.read_barcodes(crop)
            good = bool(got) and got[0].text == want
            ok &= good; print(f"verify {dpi} dpi {c['id']:12s} {'OK' if good else 'FAIL'}")
    print('all codes decode' if ok else 'SOME CODES FAILED'); sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
