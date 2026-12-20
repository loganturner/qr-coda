# Bagatelle 0.2 (beta)

Bagatelle is a small music codec for songs that must fit in one QR code: a tracker-style grid of notes, a context-mixing model that compresses it, and a tiny wavetable-and-noise synth that renders it the same way on every player. Its codec ID in the QR Coda package is `01`.

Status: 0.2, 2026-12-19, beta. Anything here may change before 1.0, and cards made under 0.x may need re-encoding. At 1.0 the codec freezes for good.

The name means a short, unpretentious piece. Bagatelle owes its ideas to the tracker formats (MOD, XM, IT), to tiny-music work such as ZzFXM and 4klang, and to context-mixing compressors (PAQ). It does not try to replace any of them.

"MUST", "SHOULD" and "MAY" are used as in RFC 2119. The package (`../SPEC.md`) defines the text, header, bit coder, metadata block and page rules. This document defines what goes in the settings and score streams after the metadata block, and the sound.

## 1. Normative references

`../ref/decode.js` (`readSettings`, `readScore`, `checkSettings`, `checkScore`, `lengthSamples`) and `../ref/render.js` are normative for Bagatelle 0.2 at the commit that tags this version. The prose below explains them; where they differ, the code wins and the prose is a bug.

## 2. Settings

The settings follow the package metadata block in the settings stream and use the package's field coding (fixed width, most significant bit first, context `[width]`, mixer key 0.6).

| Field | Bits | Range (MUST) | Meaning |
|---|---|---|---|
| `C` | 5 | 1 to 32 (stored minus 1) | Channels |
| `T` | 16 | 1 to 65,535 | Rows |
| runs | 8, then 16 + 5 + 20 + 16 each | at least 1 run; rows sum to `T` | Tempo runs: rows, ticks per row (0 to 31), samples per tick (units of 2^-8), signed change per row (units of 2^-8) |
| loop | 1 + 16 | on: start row < `T`; off: start 0 | Loop flag and start row |
| `gain` | 10 | 1 to 1,023 | Output gain x 1,024 |
| tune | 12 | -2,048 to 2,047 (two's complement) | Base pitch offset in cents |
| flags | 5 | | 32-point waves (else 16), interpolation, vibrato, glide, arpeggios |
| waves | 4, then 4 per point | at most 10 waves; points 0 to 9 | Wavetables |
| voices | 5, then 4 + 4 (+ 6 + 6 with arpeggios) (+ 4 with vibrato) | at most 16; wave < wave count; decay 0 to 9; steps 0 to 35; vibrato 0 to 9 | Tonal voices: wave, decay, arpeggio steps, vibrato depth |
| drums | 5, then 5 x 4 | at most 28; digits 0 to 9 | Noise gain, filter, decay, tone gain, tone pitch |
| roles | 3 per channel | writers 0 to 4; readers treat 5 to 7 as 0 | 0 other, 1 drum, 2 bass, 3 lead, 4 pad |
| programs | 2, then 7 per voice or per channel | mode 0 to 2 | Mode 0 none, 1 one General MIDI program per voice, 2 one per channel (drum channels' values are ignored). A hint for players with sampled instruments |
| drum keys | 1 (+ 7 per drum) | | General MIDI percussion key per drum (for example 36 bass drum, 38 snare, 42 closed hi-hat), a hint |
| extension | 1, then records | | As in the package metadata block. Records are hints for richer players and MUST NOT change the render |

**Tempo.** Row `t`'s samples per tick come from its run: the run's starting value, plus the change added once per row by repeated binary64 addition. Every row's samples per tick MUST be in [1, 4,096).

**Length.** The song lasts `floor(sum) + 9` samples, where `sum` adds each row's samples per tick once per tick, in order, in binary64. It MUST be at most 2^25 samples (about 12.7 minutes). The loop point, when the loop flag is on, is `floor` of that sum taken just before the loop row.

## 3. Score

The score stream holds `C x T` cells, channel by channel. A cell is:

| Value of `c & 127` | Meaning | Rule |
|---|---|---|
| 0 | Nothing; the current sound continues | |
| 1 | Note off | |
| 2 to 99 | Pitch on voice `c >> 10`, level `c >> 7 & 7` | voice < voice count |
| 100 to 127 | Drum `n - 100`, level `c >> 7 & 7` | drum < drum count |

Pitch 50 plays at the base pitch `440 x 2^(tune/1200)` Hz; each step is a semitone. Each level step is 3 dB quieter.

**Model.** For each channel `q` and row `t`, the decoder keeps the channel's cells `e`, the list of its non-empty values `l`, the row of the last non-empty cell `o`, the gap before it `w`, the previous attribute `A`, and the previous channel's cells `u` (channel 0 uses its own). The 14 contexts, the mixer keys (0.1 or 0.2 for the "any event" bit, 0.3 for the value bits, 0.5 for the attribute bits) and the attribute width `Q` (the smallest power of 2 at least 8 x voices, minimum 8) are as in `readScore`.

## 4. Synth

The synth is `render.js`. In outline:

- The output is one binary32 buffer of the song's length. Channels render in order, and each adds its samples into the buffer, rounding each sum to binary32.
- Each channel keeps its own state, reset at the channel's start: position, current note, phase, volume, decay, glide offset, the row of the last note change, and the noise generator.
- On a non-empty cell, volume becomes `gain / 1024 x 2^(-level/2)`. A pitch selects its voice's wave, decay `exp(-0.3 x 2^decay / 44100)` per sample, and arpeggio steps. A drum selects its noise gain, one-pole noise filter, decay `exp(-(6 x decay + 2) / 44100)` and a sine tone that falls with the square root of time.
- Each row has its ticks. At each tick the pitch is recomputed from the note, glide (a slide of up to 2 semitones from the previous note, one semitone a tick, when notes are under 3 rows apart), arpeggio (cycling 0, step 1, step 2 by tick) and vibrato (the voice's depth digit x 0.055 semitones, at about 7.6 Hz, after the note's first two rows; digit 4 is the 0.1 song-wide depth of 0.22). The tick's sample count is the whole part of the running sample position minus the samples already written.
- A channel is silent while its note is 0 or 1, or its volume is under 10^-4; it still advances.
- Noise is xorshift32 (shifts 13, 17, 5), seeded with 2,463,534,242 at each channel's start, mapped to `x / 2^31 - 1`, one draw per drum sample.

The synth is causal: a player can render it sample by sample into a small buffer, and no step looks at the whole song.

## 5. Limits

These let a small device decode any valid card and let every reader reject a hostile one cheaply.

- Each stream MUST create at most 1,048,576 map entries (contexts plus weights), and the settings and score streams together MUST need at most 1,048,576 binary decisions. Decoders MUST count both as they go and stop with "card exceeds limits" the moment either is crossed.
- `C x T` MUST be at most 1,048,576. Decoders check this, the tempo range and the length cap right after the settings, before decoding the score or allocating.
- Any violation of a MUST in sections 2, 3 or 5 makes the card invalid: a player plays nothing and never hangs.
- Informative: the worst measured cases are 1,013,713 score contexts (Liszt, Liebestraum) and 796k decisions (FF7, Aeris). A player needs about 24 MB of free RAM and a hardware double-precision FPU (Cortex-A or RV64GC class; 8 MB microcontrollers are not supported). A C port matched `decode.js` on 32 cards, also with every `log` and `exp` perturbed by 1 ulp and with SoftFloat plus fdlibm. At the caps a renderer must sustain about 1.41 million channel-samples a second for real-time play.

## 6. Numerics

The package's bit coder rules apply (binary64, no FMA, `log` and `exp` within 1 ulp, the encoder's 1e-7 margin). The synth uses binary64 for its state and binary32 for the buffer. Its `sin`, `exp`, `sqrt` and `2^x` results can differ in the last bit between libraries, so PCM conformance is exact against the reference only on the same library; other players conform within a tolerance set by the vectors.

## 7. Encoder duties

- Refuse or shrink a song that breaks a range or limit.
- Keep the 1e-7 coding margin.


## 7a. Who conforms

A Bagatelle decoder (an app, a jukebox, the site, a hardware player) conforms when it decodes every valid card's settings and score exactly and rejects invalid ones as section 5 says. A Bagatelle renderer conforms when it reproduces `render.js`, exactly on the same math library and within the vectors' tolerance elsewhere. The JavaScript player inside a card's page is neither: it only has to sound like the song (package spec 3.3).

## 8. Changes

**0.2** (Logan, 2026-12-19): vibrato depth per voice instead of one song-wide depth, so bass and pads can stay steady; programs per voice or per channel; General MIDI drum keys. Costs a few bytes of settings and nothing in the score.

**0.1**, from codec "01" in SPEC draft 0.6:

ranges are now MUSTs, decoders stop at the limits, the length cap and tempo range are new, the settings end with an extension flag, the metadata block moved to the package (with Unicode), and the synth is defined by `render.js`.

## 9. Song ID

The canonical song text is `JSON.stringify([C, T, runs, loop, gain, tune, flags, waves, voices, drums, roles, programMode, programs, drumKeys, score])`, with every value as decoded (integers, `flags` as its 5-bit integer, `programs` and `drumKeys` as `null` when absent, `score` as `C` arrays of `T` integers). The package's song ID is its SHA-256.
