"""Reversed-QR scan test sheet: same 12 version x card combos as qr-card-scan-test.pdf,
but each card outline is filled black and the codes are light-on-dark."""
import random, sys
import segno
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch, mm

OUT = sys.argv[1]
DPI = 600
CAP = {40: 2953, 35: 2303, 30: 1732, 25: 1273}  # level L byte capacity
CARDS = [  # name, w, h (in), corner radius (in), label
    ("Business", 2.0, 3.5, 0.0, "3.5 x 2 in"),
    ("Credit", 2.125, 3.375, 0.125, "3.37 x 2.125 in"),
    ("Playing", 2.5, 3.5, 0.125, "3.5 x 2.5 in (poker)"),
]
DOTS = {  # version -> dots per module for each card (same as original sheet)
    40: (6, 6, 8), 35: (7, 7, 9), 30: (8, 8, 10), 25: (9, 10, 12),
}
PAGES = [(40, 35), (30, 25)]
QZ = 4  # quiet zone modules required inside the black card


def payload(label, n):
    head, tail = f"OK {label} reversed ", " END"
    rnd = random.Random(label)
    alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .,-"
    body = "".join(rnd.choice(alphabet) for _ in range(n - len(head) - len(tail)))
    return head + body + tail


def make_qr(text, version):
    q = segno.make_qr(text, error="l", version=version, mode="byte", boost_error=False)
    assert q.version == version, (q.version, version)
    return q


def draw_qr_reversed(c, q, x, y, mod):
    """Draw dark modules as white (paper) on an already-black ground. x,y = bottom-left."""
    m = q.matrix
    n = len(m)
    p = c.beginPath()
    for r in range(n):
        row = m[r]
        cidx = 0
        while cidx < n:
            if row[cidx] & 1:
                start = cidx
                while cidx < n and row[cidx] & 1:
                    cidx += 1
                p.rect(x + start * mod, y + (n - 1 - r) * mod, (cidx - start) * mod, mod)
            else:
                cidx += 1
    c.setFillGray(1)
    c.drawPath(p, fill=1, stroke=0)


def checkbox(c, x, y, s, label):
    c.setStrokeGray(1)
    c.setLineWidth(0.6)
    c.rect(x, y, s, s, fill=0, stroke=1)
    c.setFont("Helvetica", 6.5)
    c.drawString(x + s + 3, y + 1, label)


def card(c, x, y_top, ver, idx, payloads):
    name, w, h, rad, size_label = CARDS[idx]
    W, H = w * inch, h * inch
    y = y_top - H
    c.setFillGray(0)
    if rad:
        c.roundRect(x, y, W, H, rad * inch, fill=1, stroke=0)
    else:
        c.rect(x, y, W, H, fill=1, stroke=0)
    dots = DOTS[ver][idx]
    mod = dots / DPI * inch
    label = f"v{ver} {name}"
    text = payload(label, CAP[ver])
    payloads[label] = text
    q = make_qr(text, ver)
    n = len(q.matrix)
    side = n * mod
    margin = (W - side) / 2
    assert margin >= QZ * mod, (label, margin / mod)
    # snap to 600 dpi grid
    g = inch / DPI
    qx = round((x + margin) / g) * g
    qy = round((y_top - margin - side) / g) * g
    draw_qr_reversed(c, q, qx, qy, mod)
    c.setFillGray(1)
    cx = x + W / 2
    ty = qy - 18
    c.setFont("Helvetica-Bold", 12)
    c.drawCentredString(cx, ty, f"v{ver}  {name}")
    c.setFont("Helvetica", 6.5)
    for i, line in enumerate([size_label,
                              f"{mod / mm:.3f} mm modules ({dots} dots)",
                              f"code {side / mm:.1f} mm, {CAP[ver]:,} bytes"]):
        c.drawCentredString(cx, ty - 10 - i * 8, line)
    checkbox(c, x + 12, ty - 44, 7, "Camera")
    checkbox(c, x + W / 2 + 2, ty - 44, 7, "Code Scanner")


def control(c, x, y, title, text, note, payloads):
    q = segno.make_qr(text, error="m")
    mod = 3 / DPI * inch * 4  # 12 dots
    n = len(q.matrix)
    pad = QZ * mod
    side = n * mod + 2 * pad
    c.setFillGray(0)
    c.rect(x, y, side, side, fill=1, stroke=0)
    draw_qr_reversed(c, q, x + pad, y + pad, mod)
    c.setFillGray(0)
    c.setFont("Helvetica-Bold", 9)
    c.drawString(x + side + 6, y + side - 12, title)
    c.setFont("Helvetica", 7)
    c.drawString(x + side + 6, y + side - 22, text if len(text) < 30 else text[:28] + "...")
    for i, line in enumerate(note):
        c.drawString(x, y - 10 - i * 8, line)
    payloads[title] = text


def page(c, vers, pno, payloads):
    PW, PH = letter
    c.setFillGray(0)
    c.setFont("Helvetica-Bold", 15)
    c.drawString(0.75 * inch, PH - 0.7 * inch,
                 f"Reversed QR scan test, page {pno} of 2: versions {vers[0]} and {vers[1]}")
    c.setFont("Helvetica", 7.5)
    c.drawString(0.75 * inch, PH - 0.88 * inch,
                 'Print at 100% / Actual Size (no "fit to page"), 600 dpi or better, black only, matte paper. Check the ruler below first.')
    c.drawString(0.75 * inch, PH - 1.0 * inch,
                 'Light-on-dark codes (black card, white modules). Level L, filled to capacity, 600 dpi grid. A good read starts with "OK" + its label and ends with "END".')
    gap = (7.0 - sum(cw for _, cw, _, _, _ in CARDS)) / 2
    for row, ver in enumerate(vers):
        y_top = PH - 1.2 * inch - row * 3.65 * inch
        x = 0.75 * inch
        for idx in range(3):
            card(c, x, y_top, ver, idx, payloads)
            x += (CARDS[idx][1] + gap) * inch
    # ruler
    rx, ry = 0.75 * inch, 1.45 * inch
    c.setFillGray(0)
    c.setFont("Helvetica-Bold", 7.5)
    c.drawString(rx, ry + 14, "Ruler: must measure exactly 2 in / 50.8 mm")
    c.setStrokeGray(0)
    c.setLineWidth(0.6)
    c.line(rx, ry, rx + 2 * inch, ry)
    for i in range(9):
        t = 8 if i % 4 == 0 else 4
        c.line(rx + i * 0.25 * inch, ry, rx + i * 0.25 * inch, ry + t)
    c.setFont("Helvetica", 6.5)
    for i in range(3):
        c.drawCentredString(rx + i * inch, ry - 8, f"{i} in")
    for i, lab in enumerate(["Best distance:", "iPhone / iOS:", "Printer / dpi:"]):
        yy = ry - 26 - i * 16
        c.drawString(rx, yy, lab)
        c.line(rx + 60, yy - 2, rx + 200, yy - 2)
    control(c, 3.75 * inch, 0.95 * inch, "Control A (reversed)", "OK control A reversed plain text END",
            ["Easy reversed code. If this fails,", "the scanner rejects light-on-dark."], payloads)
    control(c, 5.9 * inch, 0.95 * inch, "Control B (reversed)",
            "data:text/html,<h1>OK control B reversed END</h1>",
            ["Easy reversed data: URI. Tests the", "URI type, not density."], payloads)
    c.showPage()


def main():
    c = canvas.Canvas(OUT, pagesize=letter)
    c.setTitle("Reversed QR version x card size scan test")
    payloads = {}
    for i, vers in enumerate(PAGES, 1):
        page(c, vers, i, payloads)
    c.save()
    import json
    json.dump(payloads, open(OUT + ".json", "w"))


main()
