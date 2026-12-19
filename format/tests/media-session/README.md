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

## Round 1 results (Logan, iPhone, 2026-12-19)

- 0: play/pause only. 1: title and artist shown (Control Center and lock screen).
- 2: SVG art shown but blurry (rasterized small, then scaled). 3: canvas PNG art crisp.
- 4: Web Audio + position state: time and bar advance to 0:08 and stop there while the song loops; scrubbing not offered.
- 5: HTML audio element: art, time, scrubbing and ±10 s skip buttons all native; after a seek the bar sometimes lags the heard position. 6 (no loop): seeks are heard at once, but the time keeps counting until paused, then corrects. 7 (data: WAV): time resets only every second loop.

## Round 2 (`gen2.py`, `sheet2.png`): Web Audio timeline

| Test | Change | JS bytes |
|---|---|---|
| 8-position-order | handlers and `playbackState` before the first `setPositionState` | 782 |
| 9-position-resync | 8 + re-send position every second (bar should wrap at each loop) | 801 |
| 10-position-skips | 9 + seekbackward/seekforward handlers | 969 |
| 11-position-introloop | 9 with loopStart = 2 s (intro, then loop) | 827 |

The test song plays C D E F G A B C, one note per second, so the heard position is easy to read.

## Round 2b result (Logan, 2026-12-19)

2b (SVG with width/height 512) and 2c (+ crispEdges) both show crisp art and look the same. Sized SVG art costs +235 B over test 1 (vs +256 B for canvas PNG); crispEdges is not needed for axis-aligned shapes.

## Round 2 results (Logan, 2026-12-19)

- 8: same as 4 (time stops at 0:08, no scrubbing). Changing the setup order doesn't matter.
- 9: the display only takes the re-sent position when Control Center is reopened or on pause.
- 10: no skip buttons appear; only pause reliably snaps the display.
- 11: test bug. `loopStart` without `loopEnd` loops the whole buffer (Web Audio ignores it while loopEnd is 0), so the audio looped 0-8 s while the display assumed 2-8 s.
- Conclusion: iOS doesn't offer scrubbing or skip buttons for a Web Audio-only session, and shows position updates only when the display is reopened.

## Round 3 (`gen3.py`, `sheet3.png`): hybrids, intro loop 0:02-0:08

| Test | Change | JS bytes |
|---|---|---|
| 12-stream-hybrid | Web Audio routed into an audio element through a MediaStream; own position and seek handlers | 923 |
| 13-elem-introloop | audio element from WAV; on `ended`, jump back to 0:02 | 578 |
| 14-elem-introloop-sync | 13 + own seekto handler; position re-sent after each seek and loop | 742 |
| 15-webaudio-introloop-fixed | test 11 with `loopEnd` set | 839 |

## Round 3 results (Logan, 2026-12-19)

- 12 (MediaStream hybrid): like 10. Audio loops to 0:02 correctly and the display snaps right on pause. Still no scrubbing.
- 13 (element, jump back on `ended`): scrub and skip act at once and the display catches up on pause. About 0.5 s of silence at each loop, and every second loop the bar fills only to 0:02.
- 14 (13 + own seekto handler): skip buttons disappear; the bar always fills to 0:08 and resets.
- 15 (Web Audio, loop fixed): like 12.
- Outcome: SPEC section 3.5. Metadata + sized SVG art with Web Audio; no position state in v1; scrubbing left to the app.
