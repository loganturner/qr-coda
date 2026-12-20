# Brief: find the patterns that let Katamari sound whole in one QR code

2026-12-19 · for a fresh research agent (Fable) · owner: Logan, via the toolkit thread

## Goal

Find general codec features for the next Bagatelle version (0.3, still beta) that let **Katamari sound essentially
like the full song** from one QR code. Logan judges by ear. He cares how it sounds, not whether every note in the
module survives literally. His own example: "It's obvious by ear that a lot of the repeated notes are artifacts of
whatever the original composition tool was, trying to imitate echoes." That kind of musical insight is the point of
this study. Find what the song *is*: delays, doublings, chord shapes, arpeggios, repeated phrases with
variations, transpositions, swing or humanization noise, drum loops with fills. Then find which compact
descriptions reproduce it.

Your deliverable is evidence and a recommendation, not a shipped codec. Write `REPORT.md` next to this brief.

## The gap, measured with the tools below

| | Bytes |
|---|---|
| Whole QR (40-L, numeric) | 2,956 (23,648 bits) |
| Fixed today: loader head 578 + player ~1,286 + settings ~109 | ~1,972 |
| **Score must fit in** | **~944** |
| Score with every note, today's model | 4,387 (2.97 bits/note, 11,836 notes) |
| Same, removing all 2,586 notes mod-to-qr tags "echo" | 4,270 (only −117 B) |
| paq8px −9 on a plain event serialization (earlier survey) | 4,145 |

So the score must get about **4.6× smaller**. Note what the echo row says: today's model already predicts echo
notes almost for free. Deleting notes the model can predict saves little. The bits are in the notes it *can't*
predict.

Per channel (`costmap-full.json`): ch14 (lead) 709 B, ch15 395, ch12 327, ch7 (bass) 319, ch16 275. By decision:
the "is there an event here" bit 1,355 B, pitch/drum value 2,165 B, voice + level 869 B. Start from there.

Before you assume a trick is new, read:
- `toolkit/research/size-survey/report.md`. Pattern/order-list dedup made things *worse*, because it takes context away
  from the model. Generic compressors top out near 4.1 KB. Chord, arpeggio and delay events were flagged as the one
  open route and never tested.
- `toolkit/research/katamari/BRIEF.md` (older brief, all-notes framing).
- `toolkit/research/katamari-v3/REPORT.md` (a lossy hand-tuned build).
- `toolkit/nonfree/katamari-patterns/earlier/*.mp3`. v1.1 is the lossy version Logan rates highly, at about 95%
  good musical choices.

## Rules a feature must follow

- **General, not Katamari-specific.** A feature is part of a frozen codec that every future card and every player
  (browser, app, hardware) implements. Song-specific *data* is fine: a delay time, a phrase length, a chord table in the
  settings. Song-specific *code* is not.
- **Data only.** Every player must be able to decode it without running page JavaScript. Use deterministic binary64
  math with no hidden state. Seeded noise is OK.
- **Pay as you go.** A card carries only the player code for the features it uses. The player text is itself
  compressed (about 0.6 bytes per character), and `cost.cjs` counts it exactly when you implement the feature in your
  codec copy.
- **Hardware floor.** ≤1,048,576 model entries per stream and ≤1,048,576 binary decisions (cost.cjs reports
  `over_cap`). About 24 MB of RAM. Rendering must be real-time on a Cortex-A class CPU (≈1.4 M channel-samples/s at the caps).
- Read `format/bagatelle/BAGATELLE.md` (codec, about 100 lines) and `format/SPEC.md` sections 3–4 for what is frozen and
  why. The renderer must stay sample-exact between players, so describe new synth behavior precisely enough that a C
  port matches.

## Workspace and tools (everything already runs; no setup)

Code: `toolkit/research/katamari-patterns/`. Data (non-free, gitignored): `toolkit/nonfree/katamari-patterns/`, called `$D`.

| File in `$D` | What |
|---|---|
| `song-full.json` | The song as Bagatelle input, every extracted note. Field list at the top of `toolkit/codec01/codec01.js` |
| `grid.npz` | `score` (20 × 4,284 int cells), `roles` (mod-to-qr's guesses: drums/bass/lead/harmony/echo), `time` (row start s), `chan` |
| `cells.tsv` | One line per non-empty cell: ch, row, time, pitch name, voice, level, role. Good for grep/awk/pandas |
| `xm.json` | The original module's patterns in order (note, instrument, volume, effects per cell), instrument names |
| `katamari.xm` | The module itself |
| `ref.wav/.mp3` | The original rendered by libopenmpt (24 kHz mono) |
| `full.wav/.mp3` | Bagatelle render of `song-full.json`, the honest target for score changes |
| `costmap-full.json` | Bits per cell, split into event/value/attr, per channel |

Cell encoding: `c & 127` is 0 (nothing, sound continues), 1 (note off), 2–99 (pitch, 50 = A4), or 100+ (drum).
`c >> 7 & 7` is the level (each step −3 dB). `c >> 10` is the voice.

| Tool | Use | Time |
|---|---|---|
| `node cost.cjs song.json [codec.cjs]` | Exact size with the real encoder: `fits`, `spare_bytes`, score/player bytes | ~5 s |
| `node costmap.cjs song.json out.json [codec.cjs]` | Per-cell bits (where the cost is) | ~5 s |
| `node render.cjs song.json out.wav [codec.cjs]` | Render with the real player code | ~3 s |
| `python3 compare.py ref.wav test.wav [--mp3 x.mp3]` | Log-mel similarity overall and the worst 4 s windows. Calibration: full vs original 0.800 (synth ceiling); full vs full minus all echo notes 0.955 | ~2 s |
| `python3 example_drop_role.py $D echo out.json` | Worked example of editing the grid and writing a song.json | <1 s |
| `export.py` | Already run. Rebuilds `$D` from a module | ~1 min |

**To prototype a codec feature,** copy `toolkit/codec01/codec01.js` to `exp/codec-NAME.cjs` and pass that path to the
tools. In `makePlayer`, `dec` is the score model (its 14 contexts) and `ren` is the synth. The encoder runs the player's
own decode text, so a model change in `dec` is priced automatically. New settings go in `fields()` and `normalize()`.
Do not edit `toolkit/codec01/codec01.js` itself.

Similarity is a rough proxy. It can't hear that a delay effect replacing echo notes is "the same". Check musically
and spot-check windows. For your final candidates, write mp3s so Logan can listen.

## How to spend effort (credits are real money: be frugal)

1. **Analyze before you build (about a third of the effort).** Find the song's structure: which channels are delayed,
   transposed or doubled copies of others, and how exactly; repeated sections and their variations; chord and arpeggio
   shapes; drum loop structure. For each finding, estimate what it would save with `costmap.cjs`: the bits of the cells
   it would make predictable or remove. Rank features by estimated bytes saved per byte of player code.
2. **Checkpoint.** If no combination credibly reaches ~2.5× (to about 1,750 B), stop there. Write what you found, the
   best achievable size, and what fraction of the song (by your musical judgment and by similarity) fits. That's
   still valuable.
3. **Prototype the top 1–3 features** in a codec copy, with exact `cost.cjs` numbers and similarity against `full.wav`.
   Report how close the song gets to fitting. If it doesn't fit, report the best lossy fit using those features,
   e.g. dropping notes the feature makes redundant.

Don't build tooling for its own sake, don't re-run the generic-compressor survey, and don't start a full encoder
search/optimizer. The toolkit owns that once a feature is chosen. Four CPU cores, no GPU, no network needed.

## Report contents

- The song's structure as you found it, in musical terms, with evidence (channels, rows, intervals).
- Each candidate feature: what it is, its exact data and synth/model semantics, player bytes, bytes saved on Katamari,
  whether it helps songs in general (say which kinds), hardware cost, and risk.
- The best result: size, fit or not, similarity, mp3 paths, and your own judgment of what is lost.
- A recommendation for Bagatelle 0.3, and your confidence.

Housekeeping: write only in `toolkit/research/katamari-patterns/` (free code and the report; name non-free files by
path, never copy song data into it) and `toolkit/nonfree/katamari-patterns/` (anything derived from the song). Don't
commit or push. The toolkit thread reviews and commits. Don't start subagents.
