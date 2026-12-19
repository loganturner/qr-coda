# Fitting every Katamari note in a QR code

Dec 18, 2026 · @Logan Turner

## Problem

Find a way to keep all 13,381 playable notes of one 4:36 tracker song in a self-playing QR code. Today they need 4,651 bytes, and one code has room for 1,348.

The song is a 20-channel XM module, `43a1e972-sample_mod_audio.xm`, called Katamari here. The `mod-to-qr` skill already converts it, but only by dropping more than half of its notes. The owner has judged that a step down and now wants every note kept, even if that takes cleverer compression.

The result must be a single QR code. Splitting the song over two codes is not acceptable to the owner.

|  | Score bytes | Bits per note |
| --- | --- | --- |
| Complete score today | 4,651 | 2.78 |
| Room in one code today | 1,348 | 0.81 |
| Room if loader and player shrank by a third | about 1,880 | 1.12 |

The score must become 2.5 to 3.5 times smaller, so no single trick will do. Expect to combine better prediction, smaller code, and controlled simplification of everything except the notes themselves.

It may not be possible. Encoding only *when* notes start and stop, with no pitches, already takes 1,708 bytes under the current model. If exact notes cannot fit, the useful answer is how close one code can get, what has to give, and why.

**“Every note” means** every note-on in the module except a reverse cymbal’s 21, which the synth cannot play. That leaves 13,372 of 13,393, plus 9 cells that restate a held note to follow a volume change. Twelve of the 13,372 are silent in the original (volume 0) and can be dropped freely.

## Byte budget

The largest QR code (version 40, error correction L) holds 23,648 bits, or 2,956 bytes including segment headers. The score gets what the code around it leaves.

| Part | Bytes | Notes |
| --- | --- | --- |
| Loader | 563 | Plain JavaScript in the URI, about 8 bits per character. Each bracket, brace, quote or angle bracket costs 3 bytes because it must be percent-encoded |
| Player | 1,040 | Compressed source, about 0.6 bytes per character. Includes 8 voices, 3 waveforms and 10 drums for this song |
| Score | 1,348 | What is left |

Everything after the loader is a string of decimal digits in QR numeric mode, which is 99.7% efficient. There is nothing left to gain in the container itself.

Error correction is already at its lowest level, and no larger standard QR code exists.

Loader and player together take 1,603 bytes, more than the score gets. Any new decoder logic is paid for here, so a saving only counts after subtracting the code that decodes it.

## The song

Most of the song is dense chords and echoes, which is why it is hard and also where structure might be found. These figures describe the complete score, all 13,381 notes.

| Property | Value |
| --- | --- |
| Grid | 20 channels × 4,284 rows; slow sections are subdivided so that rows line up |
| Notes | 9,313 pitched, 4,068 drum hits, 2,195 note-offs |
| Pitch | 70 distinct values across 86 semitones; 5.05 bits per note with no context, 4.17 as intervals |
| Chords | 83% of pitched notes start on a row where at least 3 start together |
| Echoes | 4,106 pitched notes repeat a pitch that another channel played 1–8 rows earlier, at the same or higher volume |
| Volume and instrument | 43 combinations, 3.96 bits per note with no context; 60% of all changes are in channels 2 and 5 |
| Patterns | 39 patterns in the module, each played once, so the file itself exposes no repeats |
| Density | 209 notes in the first 46 s, then 700 to 2,050 per 23 s |

Exact repetition is limited. This is the share of notes that sit in a block already seen earlier in the song:

| Block length | Same channel, exact | Any channel, exact | Any channel, transposed |
| --- | --- | --- | --- |
| 16 rows | 49% | 56% | 65% |
| 32 rows | 44% | 51% | 57% |
| 64 rows | 40% | 45% | 49% |
| 128 rows | 28% | 30% | 32% |

The last column allows one transposition per block, on 16-row boundaries. Near-repeats, where a few notes differ, were not measured and may be the larger opportunity.

The skill’s main steps hide about 1,550 of these notes. `analyze.py` discards notes roughly 25 dB below the loudest before compression starts (`thr = gref * 2 ** -4.2`), leaving 11,836. Set `thr = 0` to work on the full problem; the supplied `measure.py` does this.

## Where the bytes go

Pitches cost the most, followed by volume and instrument settings, then timing. This split comes from the C++ estimator, which totals 5,540 bytes against 4,651 for the real encoder. Use it for proportions only.

| What the bits describe | Estimated bytes | Share |
| --- | --- | --- |
| Pitch of pitched notes | 2,422 | 44% |
| Volume and instrument (the “attribute”) | 1,291 | 23% |
| Row has an event | 935 | 17% |
| Row has no event | 568 | 10% |
| Note-offs | 222 | 4% |
| Which drum | 101 | 2% |

Simplifying the score shows how far each kind of detail can take you. These sizes are from the real encoder, with all 13,381 notes kept:

| Version of the score | Score bytes |
| --- | --- |
| Full | 4,651 |
| Volumes kept, one instrument | 4,346 |
| Instruments kept, one volume | 4,157 |
| One volume and instrument per channel per 64 rows | 3,929 |
| Pitch and timing only | 3,625 |
| One volume and instrument per 64 rows, no note-offs | 3,340 |
| Timing only: hits and note-offs, every pitch equal | 1,708 |

Even pitch and timing alone are 2.7 times the one-code budget. So simplifying attributes is necessary but nowhere near sufficient: pitch and timing must also shrink a great deal.

## What has been tried

The current coder predicts each bit from 14 contexts mixed logistically, with one adaptive probability per context. The skill’s `references/how-it-works.md` describes it. For comparison, xz needs 8,662 bytes for the same score.

**Helped**

- **Context mixing** in place of deflate, for both the player text and the score.
- **Decimal digits in numeric mode** in place of base64: 99.7% efficient, up from 75%.
- **Searching for contexts** with the real encoder: saved 137 bytes on a reduced, roughly 1,600-byte score.
- **Giving notes played the same way identical attributes:** saved about 6%.

**Did not help**

- **Reordering channels:** a 7-minute random search found nothing better than the original order. It was run on a reduced score.
- **Removing doubles and echoes** to regenerate them by rule: saved only about 10%, because the coder already predicts most of them.
- **6 dB volume steps** in place of 3 dB: saved about 5%.
- **Adding contexts of 4 or more characters** to the player text model.

**Never tried**

- Anything that understands music: transposition, intervals, chords, scale, or phrases with small edits.
- Standard refinements of context mixing: two adaptation rates, a second mixing layer, a final correction stage (SSE/APM), run or match models, or state that records how reliable a context has been.
- Re-tuning for the complete score. Contexts, learning rate, counter limit and priors were all tuned on scores that had already lost a third to a half of their notes. This is the cheapest first experiment.

## Constraints

**Fixed**

- **One self-contained code.** A `data:text/html` URI with no network, no storage and no second scan. Decoder, player and score all count toward 23,648 bits.
- **The whole song,** 4:36, with Play/Pause and Restart buttons. Keeping the full length is an assumption; the owner has not discussed cutting it.
- **No wrong notes.** The owner rejected an earlier version partly because of a cymbal that played as a held tone. A missing quiet note is better than a wrong audible one.
- **iPhone Safari.** It is opened by a shortcut (Scan QR or Barcode, then Open URLs) or by pasting the text into the address bar. Codes with 6,288-character URIs have worked this way.
- **Same result in every browser engine.** `Math.exp` and `Math.log` can differ in the last digit, and one wrong bit ruins the rest of the song. The current decoder keeps its arithmetic range between 1e5 and 1e6 so that such differences do not matter.
- **Reasonable loading time.** A few seconds on the owner’s iPhone is fine. Heavier models are affordable, but ten times the work is not.

**Flexible**

- Volumes, instrument variety, waveforms, vibrato, slides and exact note lengths may all be simplified. The owner has not said which to give up first.
- `DecompressionStream` is available (Safari 16.4 or later). Features that need a secure context, such as `AudioWorklet`, should be assumed missing.
- The score format, the model and the player may all be replaced. Nothing needs to stay compatible.

## Research questions

In priority order. The expected savings are guesses, not measurements.

1. **How small can pitch and timing get, ignoring decoder size?** Run the score through the strongest general compressors available (the paq8 and cmix families) and an unrestricted custom model. If even those stay far above 1,880 bytes, exact notes in one code are ruled out in practice, and the effort should move to question 5.
2. **How much does a better mixer save?** Start by re-tuning on the complete score. Then try two adaptation rates, a final correction stage, mixer weights chosen by context, and match models. Each takes few characters of JavaScript. Guess: 10–20%.
3. **How much does musical structure save?** Candidates: pitch predicted as an interval from the previous note or from another channel, chord and scale contexts, transposed repeats, and repeats with edits. Both explicit phrase-copy commands and extra contexts for the mixer are worth comparing. Guess: 10–20% of pitch cost.
4. **How small can the code get?** Loader and player take 1,603 bytes. Can the loader be shorter, the player simpler, or the instruments cheaper? Every byte saved goes straight to the score.
5. **What is the best way to lose something other than notes?** Design this so that each simplification is chosen by its bytes saved against its audible harm. Options: attributes per phrase instead of per note, note lengths by rule, quantized timing, echoes and doubles rebuilt by rule, or chords reduced to a symbol plus a voicing.
6. **Should the score be generated rather than coded?** For example, a small program or grammar that writes most of the song, with corrections coded on top.

Possible starting points, from general knowledge and not checked for this document: the lpaq and paq8 compressors, the Roadroller and RegPack JavaScript packers, the Crinkler executable packer, grammar compressors such as Sequitur and Re-Pair, and the SIATEC and COSIATEC algorithms for finding repeated and transposed patterns in music.

## Measuring and reporting

`katamari-research-kit.zip` comes with this document. It holds the module, the complete score as `katamari-score.npz`, and `measure.py`, which reproduces the numbers above:

```bash
sh mod-to-qr/scripts/setup.sh
python3 measure.py mod-to-qr 43a1e972-sample_mod_audio.xm --exact
python3 measure.py mod-to-qr 43a1e972-sample_mod_audio.xm --score mine.npz --exact
```

- `score` is a channels × rows array. A cell is 0 for nothing, 1 for note-off, or pitch + 128 × attribute. Pitches 2–99 are notes and 100 and up are drums. The attribute is voice × 8 + volume level in 3 dB steps, with 0 loudest.
- The C++ estimate overstates this score by about 19%, probably because of hash collisions. Only the real encoder’s figure counts.
- Use the skill version that lists reverse cymbals as `swell`. Older copies classify some instruments differently and will not match these figures.
- To render audio, use the skill’s `encode.js --pcm`. Spectrogram similarity is a weak guide: it once rated a version with jarring wrong notes as acceptable. Check for wrong notes directly against the score.

**Please hand back:**

1. A verdict on one code with every note: feasible, infeasible or open, with the evidence and a confidence level.
2. A ranked list of techniques. For each, give the measured saving on the complete score, the added decoder bytes, and the net.
3. A recommended design with a byte budget that adds up to 23,648 bits or less.
4. If notes must be simplified or lost, exactly which ones, and what the listener would hear.
5. Any code used, so that the results can be reproduced.

State which savings were measured together. Gains from overlapping ideas do not add up, and that is the easiest way to be wrong here.
