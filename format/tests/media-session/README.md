# Media Session probes (iOS lock screen / Control Center)

Each `.url` file is one self-contained `data:text/html` page; the `.png` beside it is its QR code, and `sheet.png` shows them all. Tap **Play**, then open Control Center or lock the phone.

| Test | What it adds | JS bytes | URL chars |
|---|---|---|---|
| 0-webaudio-bare | control: Web Audio loop, no metadata | 311 | 411 |
| 1-webaudio-meta | title / artist / album | 417 | 537 |
| 2-webaudio-meta-svgart | + artwork as a nested SVG data: URL | 627 | 799 |
| 3-webaudio-meta-pngart | + artwork drawn on a 512 px canvas, `toDataURL()` | 673 | 805 |
| 4-webaudio-position | metadata + `setPositionState` + seekto/play/pause handlers | 743 | 871 |
| 5-audioelem-blob | plays through `<audio>` from a WAV blob URL (loop) + metadata + PNG art | 800 | 942 |
| 6-audioelem-blob-noloop | as 5, no loop | 791 | 933 |
| 7-audioelem-datawav | as 5, but a base64 `data:audio/wav` URL instead of a blob | 881 | 1025 |

What to note for each: title/artist/album shown? artwork shown (small and expanded player)? elapsed/remaining time? does the scrubber move, and does dragging it seek? does play/pause still work?

Regenerate with `python3 gen.py <out-dir>` (needs `qrcode` and `pillow`, and `node` for a syntax check).
