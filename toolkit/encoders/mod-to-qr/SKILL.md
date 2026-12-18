---
name: mod-to-qr
description: Convert tracker modules (MOD, XM, S3M, IT) into a single self-playing QR code - a data URI holding a tiny JavaScript synth, the compressed score and play/pause and restart buttons, with no server or internet needed. Use whenever the user wants a mod file, tracker song or chiptune put into, squeezed into or encoded as a QR code, wants music that plays from a QR code, or wants to revise such a code (louder melody, keep the bass, different parts dropped, excerpt, other buttons). Not for QR codes that merely link to audio, and not for MP3, WAV or MIDI input.
---

# Mod to QR

The largest QR code (version 40-L) holds 2,953 bytes. `scripts/mod2qr.py` fits a whole song into it by replacing samples with small synthesized instruments, compressing the score with a custom predictor, and, when a song is still too big, dropping the notes that matter least. A build takes from 20 seconds to about 5 minutes. Many 4-channel modules fit with every note intact; dense 16-32 channel ones lose a third to a half of their notes, and *which* notes is a matter of taste. That is where the user comes in.

## Workflow

1. **Set up**: `sh scripts/setup.sh`. Node, g++ and Python are required. `openmpt123` and `ffmpeg` are optional, but without them there is no comparison with the original and no MP3 preview.
2. **Inspect**: `python3 scripts/mod2qr.py inspect song.xm` (10-30 s). It prints length, instruments, a map of which channel plays when, the role of each channel, and how much room the score has.
3. **Decide how much to ask.** Read the last line of `inspect`:
   - *Above about 3 bits per note*: nearly everything will fit. There is nothing to choose, so just build.
   - *Below that*: notes will be dropped. If the user asked for control, or is there to answer, offer the choices below. If they just want a QR code, build `balanced` and mention that the mix can be steered.
4. **Build**: `python3 scripts/mod2qr.py build song.xm -o out/name [--preset P] [--config c.json]`
5. **Read the report** (next section), fix what is fixable, then deliver.

Builds can exceed a shell timeout on slow machines. Run them in the background with output to a log, or set a timeout of several minutes.

## Choices worth offering

Ask about these in musical terms, not settings. One question with a few options is usually enough; people often know at once that they care about the bassline or a certain passage.

| What the user cares about | Setting |
|---|---|
| Overall character: balanced, melody first, rhythm first, or lush harmony and echoes | `--preset balanced\|melody\|rhythm\|lush` |
| A favorite passage, or one that matters less | `sections` |
| A part that must survive untouched | `pins` (costs other parts; use sparingly) |
| Parts they would happily lose | `drop_channels`, `channel_weights`, `instruments: {"22": "mute"}` |
| Whole song thinner, or an excerpt with every note | `start`, `end` |
| Simpler sound for more notes | `max_voices`, `max_drums`, `arps`, `vibrato`, `dynamics` |
| Button text, a title on the page, looping | `labels`, `title`, `loop` |

To let the user choose by ear, `compare` makes an MP3 per preset (a minute or so each): `python3 scripts/mod2qr.py compare song.xm -o out/name --presets balanced,melody,lush`. Send them labelled, then build the favorite. Add `--warm out/name-melody.state.npz` to start from the one they heard. Only offer this if the song does not fit whole, because otherwise the previews are identical.

Settings go in a JSON file. The full list with examples is in `references/settings.md`; read it before writing a config.

## Reading the report

`out/name.report.json` (also printed) tells you whether the result is good before anyone listens:

- `verified` and `scan_ok` must be true. The tool stops if they are not.
- `similarity` against `similarity_all_notes`: the first is this code versus the original, the second is the same synth with no notes dropped. A big gap means the notes were cut too hard; a low second number means the song relies on samples this synth cannot imitate (voices, loops, chord stabs). Say which it is. Typical values are 0.6-0.9, and 0.7 is a recognizable, pleasant rendition.
- `thin_spots`: times where bass or midrange dropped well below the full version. The build already reweights these once. If a listed spot matters, give it a section weight of 2 or run with `--rounds 2`.
- `loudness_off`: times that are clearly louder or quieter than the original. A lone positive value near a quiet intro is the classic too-loud note. Lower it with a `sections` or `instruments` tweak.
- `kept_by_role`: if `lead` fell much further than `drums`, try `--preset melody`.

You cannot hear the result, so tell the user what was measured, and treat their ears as the authority. When they say "the bit at 1:20 sounds empty", that maps directly to a section weight at 80 seconds.

## Delivering

Send `name.png` and `name-preview.mp3`. Tell the user how to open it, because the iPhone Camera app shows "No usable data found" for `data:` links:

- **iPhone**: a shortcut with *Scan QR or Barcode* followed by *Open URLs*. Or take a photo of the code, long-press it in Photos, copy, and paste into a new Safari tab.
- **Any device**: scan with an app that shows raw text, then paste it into a browser's address bar.
- Show the code large (5 inches or more) on a flat, bright screen. Most songs need the densest QR code there is, with the least error correction, so small prints will not scan.
- It takes a few seconds to load and shows a wall of digits or a blank page meanwhile.

Also say plainly what was lost: share of notes kept, and any instruments that were approximated badly.

## Limits

- Pitched samples become one repeating waveform with a decay; drums become shaped noise plus a tone. Speech, drum loops, chords in one sample and evolving pads come out wrong. Muting such an instrument often sounds better than imitating it.
- Rising noises such as reverse cymbals are left out (`inspect` lists them as `swell`), because the synth can only play decaying noise.
- Check the instrument list in `inspect` before building: an instrument marked `tonal` that is really noise plays as a jarring wrong note. Names like crash, snare or hat, and low pitch confidence, are the giveaway. Force it with `instruments: {"22": "drum"}` or `"mute"`.
- Panning, filters, portamento longer than a small slide, and FM instruments are not reproduced. Output is mono.
- `inspect` warns when OpenMPT disagrees about the length. That usually means the file holds several tunes; use `start` and `end` to pick one.

Output follows the QR Coda format v1 (codec 01, `toolkit/codec01/` in the qr-coda repository); `--legacy` writes the older single-stream container that `references/how-it-works.md` describes. If you need to change the encoder, player or optimizer, read `references/how-it-works.md` first. The encoder and the decoder share one model, and a change to only one of them breaks every code.
