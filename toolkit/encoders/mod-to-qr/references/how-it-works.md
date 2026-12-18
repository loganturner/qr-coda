# How it works

## Container
`data:text/html,<body onload='LOADER' id=N>DIGITS`. The URI goes into the QR code as two segments: the head in byte mode, the digits in numeric mode, which packs 3 digits into 10 bits (99.7% efficient, against 75% for base64). Capacity is 23,648 bits. The loader (about 560 bytes) is an arithmetic decoder written in plain JavaScript, percent-encoded so that strict URL parsers accept it. It decodes the player's source text, `eval`s it, and the player decodes the score with the same function, `B`.

`N` is the body element's id: inside `<body onload>` the name `body` is not in scope.

## Compression
Binary context mixing: each bit is predicted from 14 contexts (recent rows, last notes and gaps, rows 64/128/256 back, the previous channel), mixed in the logistic domain. The same context list appears in three places and must match: `dec` in `encode.js` (runs in the browser), the feeder in `encode.js` (runs `dec` itself), and `model()` in `optimize.cpp`, which only estimates sizes. The arithmetic range is kept between 1e5 and 1e6 on purpose: it makes results insensitive to last-digit differences in `Math.exp` and `Math.log` between browser engines.

The browser keys contexts by string (no collisions). The C++ estimate uses a hash table, so `mod2qr.py` calibrates the ratio between estimated and real size and repeats until the code fits.

## Score
One grid of cells per channel. A cell is 0, off, or pitch + 128 x attribute, with attribute = voice x 8 + level in 3 dB steps. Pitches of all samples are normalized to one tuning. Notes played the same way must get *identical* attributes: earlier versions fitted each note separately, and the tiny differences cost about 6% of the space on a dense song.

## Player
It renders the whole song into one mono AudioBuffer before showing the buttons, so playback is only play/suspend. The tick clock is fractional. Rounding ticks to whole samples drifted by 80 ms over four minutes, and comparing against a reference rendered at a low sample rate has the same trap (OpenMPT rounds ticks too, hence the 192 kHz reference).

Text cost matters: player source costs about 0.6 bytes per character, so every feature is included only when a song uses it.

## Optimizer
Loss per row = audible amplitude removed or wrongly added, divided by how much is sounding nearby, raised to 1.5 so that hollowing out one moment is worse than thinning several. Same-pitch and octave doubles in other channels give partial credit. Weights come from roles, channels and sections.

Speed comes from pricing edits with the per-cell bit costs of one model pass (about 0.1 s) instead of re-encoding for each edit. It learns how far each kind of edit falls short of its estimated saving, and corrects for it. Schedule: up to three independent descents to the target, then small restore-and-recut cycles from the best.

Tried on one dense song without benefit: reordering channels, much slower descents.

## Testing a change
Build two or three different songs, and check that `verified` is true and that `similarity` does not fall. If a WebKit browser is available, load the `.uri` there as well as well as in Chrome: iPhones use WebKit, and the node check does not cover page scoping or audio.
