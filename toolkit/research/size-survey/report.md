# Song data in one QR code: demoscene methods, WebKit native routes, and the data-or-code question

Research for the v1 format decision. Date: 2026-12-18. Test song: Katamari (20-channel XM, 4:36, 13,381 notes).

Labels used below: **[M]** measured here (scripts in `scripts/`). **[L]** taken from a published source (cited). **[E]** my estimate. Confidence ratings are on the key claims.

Note on paths: the brief's `/home/user/work` is `/root/work` on this machine. `/home/user/work/research` is a symlink to `/root/work/research`.

## 1. Main finding

**No known entropy coder brings Katamari's full score anywhere near the 1,342 B that is left.** The strongest general-purpose context-mixing compressor I could run (paq8px v218, level 9) needs **4,135 B** (2.47 bits per note) for a simple event serialization. That is only 11% better than the current coder's 4,651 B, and still **3.1× over budget**. cmix did worse on this small input. Deflate, Brotli, xz and the image codecs did much worse. Confidence: high that a better *generic* coder cannot close the gap.

Two structural shortcuts did not help either:
- **Pattern/order-list deduplication**, with transposition, done before strong CM, made the result *larger*.
- **Removing all ~5,400 "echo" notes** saved only about 16% on the estimator.

The tiny sizes in the demoscene come from music **composed for the format**. Section 2 gives the evidence. None of the sources I found shows an existing dense song being carried faithfully.

So for Katamari the choice of data or code is not what decides whether it fits. What decides it is whether the song is re-described at the level of the composition (chords, arpeggios, delay effects), or loses notes. The data-or-code choice should be made on portability and safety. On those grounds I recommend **pure data under a frozen codec for the music, with an optional script layer for visuals that is never needed to play the music** (section 5).

## 2. Demoscene and size-coded music

### How the formats store notes [L]

| System | Note storage | Packed by | Published size figures |
|---|---|---|---|
| **4klang** (4k intros) | Fixed-length patterns (16 steps typical), one note per instrument per step, a "hold" value for long notes, a pattern-index list per instrument. Chords need extra instruments. The author tried a V2-style delta stream and found it "bigger in most cases". | Crinkler (CM) | "kevinspacy", about 2:30: **pattern data 230 B**, instruments 250 B, synth code 730 B, total 1,320 B ([bitfellas Zine 14](http://zine.bitfellas.org/article.php?zine=14&id=35)) |
| 4klang, typical use | same | Crinkler | Synth plus song 2,000–2,500 B; song alone about 1,400–1,500 B ([pouët 4K music guidelines](https://www.pouet.net/topic.php?which=8671)). Ergon: synth plus music 1,461 B of a 4,070 B exe ([xoofx](https://xoofx.github.io/blog/2010/08/25/making-of-ergon-4k-pc-intro)) |
| **Sointu** (4klang successor, also targets WASM) | Tracks, patterns and patch in YAML; pattern length need not be a power of 2 | Crinkler | Synth about 600 B (386 compressed), "a few hundred bytes" for patch and pattern data ([github.com/vsariola/sointu](https://github.com/vsariola/sointu)) |
| **ZzFXM** (js13k) | MOD-like: patterns × channels × note values, plus a sequence of pattern indices. Note and attenuation merged into one number (`5.5` = E-1 at 50%). One instrument per channel. No effects. | gzip/zip, sometimes RegPack or Roadroller | Player under 500 B gzipped. Demo songs under 1 KB, some under 500 B. Format changes saved 20–25% after gzip ([keithclark.co.uk](https://keithclark.co.uk/articles/zzfxm/)) |
| **Sonant / SoundBox / pl_synth** (js13k) | Per-track: instrument, 32-row patterns with at most one note per row, and a sequence list of pattern indices | CompressionStream + base64 in a URL, or zip | Compressed song URL 300–1,200 chars; WASM synth about 2 KB ([phoboslab](https://phoboslab.org/log/2025/01/synth)) |
| **Bytebeat** | No score at all: one formula `f(t)` | n/a | Tens of bytes, but cannot carry an existing song |
| Oidos, Clinkster, 64klang | Renoise/VST-based, pattern plus sequence; details not verified | Crinkler or Squishy | unknown |

### Common techniques [L]
- Patterns plus per-track order lists, so repetition is explicit.
- One note per track per step, giving a fixed grid that compresses well.
- Quantized timing ("MIDI recording quantized to 1/16"; Zine 14).
- Few instruments, with effects (delay, reverb) supplying richness instead of notes.
- A CM packer (Crinkler, Roadroller) on top.

The pouët thread is explicit that small size comes from composition choices: "use few notes", chords from a single instrument, ambient over dense.

### Comparison in common units

| | Bytes per minute | Bits per note | Source |
|---|---|---|---|
| Katamari, current coder | 1,011 | 2.78 | [M] (brief) |
| Katamari, paq8px -9 | 899 | 2.47 | [M] |
| Katamari, budget left | 292 | 0.80 | brief |
| 4klang "kevinspacy" pattern data | ~92 | unknown (note count not given) | [L] |
| ZzFXM demo songs (2–3 min target) | ~170–500 | unknown | [L], [E] for the per-minute figure |

Katamari plays about 2,900 notes per minute. The demo songs above almost certainly play far fewer. I found no published per-note figures and no demoscene example of compressing a pre-existing dense song (confidence: medium; absence of evidence). **Conclusion: demoscene numbers are not evidence that Katamari can fit.**

## 3. Browser-native help in WebKit / iOS Safari (late 2026)

| Feature | Safari status | Usable here? |
|---|---|---|
| DecompressionStream gzip / deflate / deflate-raw | Supported since 16.4 | Yes, but weaker than the current CM (see [M] table below). Confidence: high |
| DecompressionStream **"brotli"** | **Supported since Safari 18.4** (iOS 18.4): "Added support for Brotli to Compression Streams" ([Safari 18.4 notes](https://developer.apple.com/documentation/safari-release-notes/safari-18_4-release-notes.md); [caniuse](https://caniuse.com/mdn-api_compressionstream_compressionstream_brotli)). Chrome: no. Firefox 147+: yes | Works on iPhone. Still loses to the CM on the score. Confidence: high |
| DecompressionStream "zstd" | No browser supports it ([caniuse](https://caniuse.com/mdn-api_decompressionstream_decompressionstream_zstd)) | No |
| WebCodecs AudioDecoder | Safari 26.0+ ([Safari 26 notes](https://developer.apple.com/documentation/safari-release-notes/safari-26-release-notes.md); [caniuse](https://caniuse.com/mdn-api_audiodecoder)). Ogg Opus/Vorbis playback since 18.4. AAC, HE-AAC and xHE-AAC are supported on Apple platforms (xHE-AAC since iOS 13, [Wikipedia](https://en.wikipedia.org/wiki/Unified_Speech_and_Audio_Coding)) | **Hopeless** (arithmetic below) |
| Web MIDI, General MIDI or SoundFont synthesis | Web MIDI unsupported in every Safari ([caniuse](https://caniuse.com/midi)). No built-in web GM synth exists | No |
| Image decoders (PNG, WebP, AVIF, JPEG XL partial since 17) via canvas `getImageData` | All available. Pixel exactness after colour management is a risk (unknown) | **No**: see [M] below |
| SVG SMIL, CSS animations | SMIL supported since Safari 6, Baseline "widely available" ([web-features](https://web-platform-dx.github.io/web-features-explorer/features/smil-svg-animations)) | Yes: motion SVG needs **no** JS for declarative animation. JS is only needed for interactive or generative visuals |

### Why audio codecs are hopeless [E, simple arithmetic]
- The budget for the whole score is about 1,342 B, or 10,700 bits, over 276 s. That is **39 bits per second**.
- The lowest practical codec rates:
  - Opus: 6 kbps, 154× too much. 276 s at 6 kbps is 207 KB.
  - xHE-AAC/USAC: 12 kbps per the Android encoder spec ([Android](https://developer.android.com/media/platform/xhe-aac-encoding)), 300× too much.
  - Codec2 at 450 bps: speech only, not native, and still 11× too much.
- No waveform codec can work. Even a whole v40 QR (23.6 kbit) holds under 4 s of 6 kbps Opus.

### Native decompressors and image codecs on Katamari [M]

Raw-deflate figures have no zlib header. Brotli is quality 11. Image figures are lossless at the strongest settings.

| Score serialization | Raw | deflate-9 | zopfli | brotli-11 | xz/LZMA2 | paq8px -9 | cmix |
|---|---|---|---|---|---|---|---|
| Per-channel events (row gap, note, attribute) | 46,831 | 9,970 | 9,505 | 8,172 | 7,881 | **4,145** | 4,714 |
| Events split into gap, note and attribute streams, notes as intervals | 46,791 | 6,435 | **5,788** | 5,810 | 5,832 | 4,778 | – |
| Cell planes (note and attribute grids) | 171,360 | 9,221 | 8,099 | 7,890 | 7,589 | 5,098 | – |
| Row-major events | 49,627 | 16,626 | 15,845 | 13,423 | 13,568 | 5,544 | – |
| Pitch + timing only | 31,192 | 5,343 | 5,094 | 4,860 | 4,784 | 3,276 | 3,691 |
| Timing only | 15,639 | 1,855 | 1,730 | 1,726 | 1,748 | 1,479 | – |

Image codecs on the cell planes: WebP lossless 8,624, PNG 14,271, AVIF and JPEG XL much worse.

Comparison with the current CM (real encoder): full 4,651, pitch + timing 3,625, timing 1,708.

**The best route through DecompressionStream is about 5,800 B, 25% worse than the current coder. Image decoders are worse still.** Confidence: high, for these serializations. A cleverer serialization could narrow the gap, but deflate-family coders have no answer to CM on this kind of data.

paq8px sizes include a header of about 10 B (an empty file compresses to 10 B).

### Packing the player text [M]

The player text is 1,775 chars.

| Method | Payload | Decoder | QR cost, all in |
|---|---|---|---|
| Current CM (numeric mode) | 1,040 B | 563 B loader, which also decodes the score | **1,603 B** for loader + player |
| Roadroller 2.1 `-O2` | 1,371 chars at 6 bits = 1,028 B of information | 616 chars | 2,509 B in byte mode after percent-encoding (payload 1,769, decoder 740). Even re-coded into numeric mode, the payload is about 1,032 B, and the score still needs the existing loader. **No gain, a loss of 600–900 B.** Roadroller also allocates about 150 MB by default. `-OO` did not finish in 15 min and was stopped. |
| Brotli-11 (native) | 1,079 B | ~150–200 B of glue: digits → bytes → DecompressionStream → eval [E] | If the CM score decoder moved inside the Brotli'd player, the total would be about 1,550–1,650 B [E]. **A wash (±50 B)**, and it adds async start-up code and an iOS 18.4 minimum |
| zopfli / deflate | 1,153 / 1,164 B | glue as above | worse |
| paq8px -8 | 972 B | not deployable | lower bound only |

## 4. More measurements on Katamari [M]

- **Pattern/order-list deduplication.** Blocks of 8–64 rows that exactly repeat an earlier block (any channel, any transposition of the pitched notes) were replaced by references; the rest was stored as literal events. Result with paq8px:

  | Block size | Total |
  |---|---|
  | 8 rows | 5,967 B |
  | 16 rows | 5,427 B |
  | 32 rows | 4,929 B |
  | 64 rows | 4,554 B (relative references 4,504 B) |

  All are worse than 4,145 B for plain events. Taking repeats out of the stream removes context that CM was already using. **Explicit patterns are not free gains on top of a good CM.** Confidence: medium (I tried simple reference codings only).
- **Echo notes.** About 5,419 pitched notes repeat a pitch that another channel played 1–8 rows earlier (looser than the brief's 4,106). Deleting all of them lowered the estimator (`measure.py`) from 5,540 to 4,635: 16%, for 40% of the notes. The timing cost *rose* from 935 to 1,224, because the remaining notes are less regular. Echoes are already cheap, about 1.3 bits each. An "echo/delay" model, as data or as a synth delay effect, could save at most about 700–900 B real [E]. That is useful, but nowhere near 3,300 B.
- **Strongest CM.** paq8px -9: 4,145 B. paq8px -8 with LSTM: 4,150 B. cmix v21: 4,714 B (tuned for large text, weak on 47 KB). zpaq was skipped (weaker than paq8px).

## 5. Data or code

### Which compression ideas need per-song code?

| Idea | Expressible as data under a fixed codec? | Notes |
|---|---|---|
| Pattern or phrase tables with transposition, order lists | **Yes.** This is what every tracker and 4klang does | Measured: no gain over CM for Katamari |
| Grammars (Sequitur, Re-Pair) | **Yes**: a rule table is data. The decoder is about 100–200 B of JS | Same family as patterns; expect a similar outcome [E] |
| Stronger CM models (more contexts, an echo/match model, chord contexts) | **Yes**, if the model is part of the frozen spec. Model parameters can be data | Potential about 10–20% (paq8px gap plus echo) [E]. Each model change is a codec version |
| Chord or arpeggio symbols, delay or echo as a synth effect | **Yes**: declarative events ("chord Cm7 voicing 3", "delay 3 rows −6 dB → ch 14") | Probably the only route to large savings on dense songs. Unmeasured; needs a re-transcription tool, possibly lossy in a strict sense |
| Generative or procedural music (algorithmic melodies, bytebeat) | Only through a VM or expression language | Useful for original pieces composed for the format. Little use for carrying existing songs |
| Custom synth per song | Mostly data: a parametric synth with patches, as in 4klang and ZzFX | Truly novel DSP needs code |
| Visuals, motion SVG | SMIL or CSS needs no JS. Interactive or generative visuals need JS | Can be a separate layer |

### What each choice costs a low-CPU, non-JS player [E]

- **Pure data, fixed CM codec.** Decode work is about 13k notes × ~10 bits × 14 contexts, a few million operations: trivial on a 100–200 MHz MCU. The catch is RAM. The JS keys contexts by string in an unbounded Map. A C port needs a spec'd fixed hash table (for example 14 × 4–16k entries × 2–4 B, which is 0.1–1 MB) plus the score. That is fine on an ESP32-S3 with PSRAM and tight on small MCUs.
- **Exactness risk.** Today's coder uses `Math.exp` and `Math.log` and relies on range tricks to tolerate last-digit differences between engines. **A frozen cross-language codec should use integer or fixed-point arithmetic** (as Roadroller, lpaq and Crinkler do) so that Swift, C and JS decode bit-identically. Confidence: high that this matters. Whether the current float scheme ever actually diverges is unknown.
- **Rendering.** The web player renders 12.2 M samples into a 48 MB Float32 buffer up front. Device players must stream (render per block), and the spec should allow that.
- **Per-song JS.** A non-browser player needs an embedded JS engine (QuickJS: about 200–400 KB of flash, several hundred KB of RAM or more) plus Web Audio–like shims. That rules out small MCUs and makes behaviour engine-dependent. Fixing those players later is also a security liability, because cards found in the wild run arbitrary code.
- **Tiny bytecode VM** (integer-only, fixed memory, step limit). A C interpreter is about 200–400 lines and is portable and sandboxed. But the JS interpreter must also ride in every QR (about 200–400 B compressed [E]). On a song that does not fit even with ideal entropy coding, that space is not available.

### Middle grounds
1. **Frozen data codec + optional script layer (recommended).** The music (score and synth patches) is fully specified by data that any player can decode. A separate, optional segment may hold JS or SVG for visuals or interactivity. Browsers run it; Swift and MCU players ignore it. The cost is a segment marker of a few bytes, and the web player still carries its own decoder text (as now).
2. **Declarative event extensions.** Add chord, arpeggio and delay event types to the data model, versioned. This captures most of the hoped-for "lower-entropy description" without code.
3. **Bytecode VM in a later version (v2)**, if generative pieces become a real community demand. Reserve a version or segment number for it now.

## 6. Recommendations

1. **v1: music as pure data under a frozen, versioned codec with integer arithmetic.** Allow an optional, non-essential script or SVG layer for visuals only. Use SMIL or CSS for motion SVG where possible: it needs no JS. Confidence: medium-high. This is a judgment call, supported by the facts that code gave no measured compression advantage here and has clear portability costs.
2. **Tell the owner plainly:** under any known coder, Katamari with every note does not fit one v40 code. The best measured is 4.1 KB against 1.3 KB of room. Options:
   - drop or merge notes (the current optimizer);
   - re-describe the song with chord and delay constructs (untested, could be large);
   - relax the one-code rule.
3. **Leave native routes aside, with one possible exception.** Brotli DecompressionStream (iOS 18.4+) is roughly break-even for the player text. Audio codecs are hopeless by two orders of magnitude, and image decoders lose to deflate-class performance. Revisit only if a cheap win appears in real Safari testing.
4. **Next experiments for the compression thread**, cheapest first:
   - add an echo/delay context and an "any-channel" match context to the CM, aiming to recover the ~500 B paq8px gap;
   - prototype chord and delay events and measure them with `measure.py`;
   - port the decoder to fixed point and check that the size cost stays under ~2%.

## Files
- Scripts: `scripts/`: `serialize.py`, `ser2.py`, `gp.py`, `img.py`, `ptext.py`, `blockref.py`, `blockref2.py`, `echo.py`, `rrsplit.js`, `rrqr.js`
- Outputs: `scripts/ser/` (serializations), `scripts/pq/` (paq8px and cmix outputs), `scripts/kat-rr-O2.js` (Roadroller output)
- Tools built: `/root/work/research/dl/paq/paq8px/b/paq8px`, `/root/work/research/dl/cmix/cmix/cmix`, `/root/work/research/dl/rr` (roadroller), `/root/work/research/dl/pip` (zopfli, brotli, imagecodecs)
