# Toolkit

Converts existing music into a single QR code that plays it. One song, one code.
Keeping every note is the top priority; when a song can't fit, the encoder says what it gave up.

## Layout

- `encoders/mod-to-qr/`: tracker modules (MOD, XM, S3M, IT). Also a Claude skill: zip this folder
  as `mod-to-qr.skill` to install it. `SKILL.md` is the usage guide, `references/how-it-works.md`
  the internals.
- `research/katamari/`: measurement kit for the hardest test song (fit every note in one code).
  `python3 measure.py ../../encoders/mod-to-qr ../../nonfree/test-songs/katamari.xm [--exact]`
- `nonfree/` (gitignored): third-party songs in `nonfree/test-songs/` and anything derived from them, such as `nonfree/katamari-score.npz`. Supply your own copies; nothing in a fresh clone depends on them.

## Current output

A `data:text/html,` URI: a byte-mode head holding a ~560-byte arithmetic-decoder loader, then the
player source and score as one long number in numeric mode. QR version 40-L, 23,648 bits.
This is mod-to-qr's own container; the shared data format is being designed separately, and
encoders will move to it once it settles.

## Setup

`sh encoders/mod-to-qr/scripts/setup.sh` (Python 3, numpy, scipy, segno, zxing-cpp, Pillow, Node, g++;
optional openmpt123 and ffmpeg).
