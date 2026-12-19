# Toolkit

Converts existing music into a single QR code that plays it. One song, one code.
Keeping every note is the top priority; when a song can't fit, the encoder says what it gave up.

## Layout

- `codec01/`: reference encoder for codec 01 of the format spec (song stream, player, loader, decode check).
- `core/` (JS): the front-end-independent encoder: note roles and weights, the size-targeted note optimizer
  (`optimize.cpp`, compiled to `optimize.wasm` and run through a small in-memory WASI host, one search per
  core), quality checks (resampling, band levels, log-mel similarity) and QR output with a ZXing read-back.
- `encoders/midi-to-qr/` (JS): Standard MIDI files, on `core/` and codec01.
- `pipeline/` (JS): the music stages of the deck pipeline (`score`, `encode`, `validate`), in the stage
  shape of `print/pipeline`, whose `cli.js` imports them.
- `encoders/mod-to-qr/`: tracker modules (MOD, XM, S3M, IT). Also a Claude skill: copy `codec01/codec01.js`
  into its `scripts/`, then zip the folder as `mod-to-qr.skill` to install it. `SKILL.md` is the usage guide, `references/how-it-works.md`
  the internals.
- `research/katamari/`: measurement kit for the hardest test song (fit every note in one code).
  `python3 measure.py ../../encoders/mod-to-qr ../../nonfree/test-songs/katamari.xm [--exact]`
- `nonfree/` (gitignored): third-party songs in `nonfree/test-songs/` and anything derived from them, such as `nonfree/katamari-score.npz`. Supply your own copies; nothing in a fresh clone depends on them.

## Output

Every encoder writes QR Coda format v1, codec 01 (`../format/SPEC.md`), through `codec01/`: a
`data:text/html,` URI whose head is a small loader and whose digits hold a settings stream, a score
stream and the song's own player. QR version 40-L, 23,648 bits. `mod2qr.py --legacy` still writes the
pre-format single-stream container.

## Setup

JS parts (core, midi-to-qr, pipeline): Node 20+, then `npm install` here; `npm test` runs the tests.
Optional ffmpeg for MP3 previews. `core/build-wasm.sh` rebuilds `optimize.wasm` with wasi-sdk; the built
file is committed, so nothing else is needed.

mod-to-qr is still Python until its tracker parser is ported: `sh encoders/mod-to-qr/scripts/setup.sh`
(Python 3, numpy, scipy, segno, zxing-cpp, Pillow, Node, g++; optional openmpt123 and ffmpeg). Its
`scripts/optimize.cpp` is a copy of `core/optimize.cpp`; edit the core one and copy it over.
