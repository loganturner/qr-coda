# QR Coda format, version 1 (draft 0.6)

Status: draft 0.6, 2026-12-18. Direction accepted by Logan (standalone only, data-only codecs, IEEE doubles, a tailored player on each card with settings also stored as data). Settings layout pinned in 6a, pending toolkit measurement; test vectors still to come; nothing frozen. "MUST", "SHOULD" and "MAY" are used as in RFC 2119.

## 0. What this spec covers

This spec is the contract between whoever makes a code and whoever plays one. It starts from **a text string pasted into a browser's address bar** and ends at **audio**. It does not care how the text got there.

| Concern | Owner | This spec says |
|---|---|---|
| Text in the address bar, its parts, and how several codes combine | Format (this spec) | Everything (sections 1, 2, 6) |
| What the page may use: language version, browser APIs, forbidden APIs | Format | Everything (section 3) |
| Metadata and what any player can learn without the page | Format | Everything (sections 4, 5) |
| Versioning and compatibility with other playback methods | Format | Everything (section 8) |
| Bit budget: what fits, and how much each part may use | Format | Everything (section 2a) |
| Compression model, synth algorithm, player code | Toolkit | Only the guarantees they must keep (section 4) |
| QR symbol, printing, getting the text from paper into a browser | Print decks | Nothing |
| Site, PWA, jukebox, native players | Their threads | Only what they may rely on |

## 1. The text

```
data:text/html,%3Cbody/onload='LOADER'id=N%3EDIGITS
```

- `LOADER`: JavaScript, percent-encoded. Every character outside `A-Z a-z 0-9 - . _ ~ : / ? @ ! $ & ( ) * + , ; = '` is written as `%XX`. It never contains `'`.
- `DIGITS`: one run of `0` to `9` (section 2).
- The whole text is printable ASCII with no spaces.

A reader recognizes a code by the prefix `data:text/html,%3Cbody/onload='`. The head ends at the first `'id=N%3E` after the prefix. The payload is the run of digits after that, up to the first character that is not a digit.

The exact loader text is not part of the contract. Readers MUST NOT depend on it beyond the prefix and the end marker.

## 2. Payload

| Field | Digits | Meaning |
|---|---|---|
| `V` | 1 | Envelope version. `1` for this spec |
| `C` | 2 | Codec ID. `01` = tracker grid synth |
| `F` | 1 | Flags. 1 = applet present. 2, 4 and 8 are reserved: writers set them to 0, and readers ignore them |
| `S` | 5 | Digit offset of the score stream from the start of the payload |
| `O` | 5 | Digit offset of the player stream |
| settings stream | 14 to `S` | Metadata, then settings (section 6a) |
| score stream | `S` to `O` | The notes (section 6a) |
| player stream | `O` onward | The page's player program, compressed |
| applet stream | after the player, if flagged | Optional visuals or game (section 3.4) |

Each stream is arithmetic-coded separately and decodes from its own digits. Readers with their own decoder for codec `C` (apps, the site, a jukebox) read the settings stream and then the score stream, and never touch the player. A library view reads only the settings stream. The embedded player is tailored to its song: it holds the song's settings as literals, reads only the score stream, and never needs the settings stream. The encoder MUST write the settings stream and the player's literals from the same song description, and the validator checks that they agree.

A reader that does not know `V` or `C` MUST NOT guess. It shows that the code needs a newer player.

## 2a. Bit budget

Every code MUST fit one QR version 40 symbol at error correction level L: 23,648 data bits. The text is encoded as two segments, the head (prefix through `%3E`) in byte mode and the digits in numeric mode:

```
bits = 20 + 8 x head_bytes + 18 + floor(digits / 3) x 10 + (0, 4 or 7 for 0, 1 or 2 leftover digits)
```

That is about 2,956 bytes of payload if the whole text were digits. The budget is set by the worst case on record, Katamari (20 channels, 4,284 rows, measured 2026-12-18):

| Part | Measured | Ceiling | Notes |
|---|---|---|---|
| Head (loader) | 578 bytes | 650 bytes | Byte mode, 8 bits a character after percent-encoding; reads the header |
| Payload header | 14 digits | 14 digits | 47 bits |
| Settings stream | 92 bytes | 128 bytes | Metadata (title and artist about 1 byte per character), then settings |
| Player stream | 1,150 bytes | 1,250 bytes | Tailored to the song; reads only the score stream |
| Applet stream | 0 | Whatever is left | Never at the expense of notes unless the author chooses |
| Score stream | about 1,125 bytes left | Everything else | Katamari's full score needs 4,387 bytes, so the toolkit drops notes |

The ceilings bound the fixed overhead so that every codec keeps at least about 920 bytes for the score in the worst case. A change to the loader or player that exceeds its ceiling needs a spec change. Songs smaller than Katamari simply have room to spare.

## 3. The page

When the text is opened, the page MUST play the song offline, from the text alone.

### 3.1 Language

ECMAScript 2021: Safari 14, Chrome 85 and Firefox 79 or later. The current loader uses `??=`, which needs ES2021. Writers MUST NOT use features newer than the version named here. Raising it is a new envelope version.

### 3.2 Required APIs

- `AudioContext`, the `AudioBuffer` constructor and `AudioBufferSourceNode`. All three have worked in every major browser since April 2021.
- `document.body`, `innerText` and `innerHTML`, and `eval` of the decoded player text.
- Playback starts only from a tap or click, because browsers block autoplay.

### 3.3 Optional APIs

Pages MUST feature-detect these and work without them.

| API | Use | Support |
|---|---|---|
| `navigator.audioSession.type = "playback"` | Play with the iPhone ringer switch on silent | Safari and iOS 16.4+, Firefox 165+, not Chrome |
| Media Session metadata (`MediaMetadata`) | Title, artist and cover art in Control Center and on the lock screen | Works on iOS with Web Audio playback (section 3.5) |
| Media Session position state | Elapsed time and length | Shown on iOS but goes stale; not recommended (section 3.5) |
| `HTMLAudioElement`, `Blob`, `URL.createObjectURL` | Element playback of a WAV made in the page: scrubbing and skip buttons on iOS | Universal; only for songs with no mid-song loop point (section 3.5) |
| Canvas, `requestAnimationFrame` | Applets only | Universal |

### 3.4 Forbidden

- Any network use: `fetch`, XHR, WebSocket, or loading external scripts, images, fonts or styles. The code MUST play with no network.
- Storage: `localStorage`, IndexedDB and cookies. `data:` pages have opaque origins, where these fail or are not kept.
- Unseeded randomness or the clock affecting decoding or audio. The synth's noise MUST come from a seeded generator defined by the codec, so every player renders the same sound.
- Applet code MUST NOT be needed for the music. It runs only after the player has started, and readers other than the page MAY skip it.

### 3.5 Lock screen and Control Center on iOS (measured 2026-12-19)

Logan tested probe pages on an iPhone; the pages and results are in `tests/media-session/`.

- Players SHOULD set `navigator.mediaSession.metadata` with the title and artist from section 5 when present. With Web Audio playback this shows the text and art and keeps the system play/pause button. Cost: about 60 B of code plus the strings.
- Cover art, when a player draws it, SHOULD be an SVG `data:` URL with explicit `width` and `height` (512). Without them iOS draws it small and blurs it. About 50 B of code plus the art's own path data; a canvas PNG works too but costs about 20 B more.
- With Web Audio only, iOS offers no scrubbing and no skip buttons, and `setPositionState` updates only show when the panel is reopened or the song paused. Players SHOULD NOT spend bytes on position state.
- Players MAY play through either output, chosen per card by the encoder:
  - **Web Audio** (`AudioBufferSourceNode`): seamless loops, including a loop back to a mid-song loop point. No scrubbing on iOS. Players MUST use it when the song's loop point is after 0, as most game music has.
  - **Element** (an HTML audio element playing a 16-bit mono WAV of the rendered buffer, from a blob URL): native scrubbing and skip buttons on iOS, for about 130 B more code. It can only loop the whole song. iOS's time display can lag after a seek until pause, which is cosmetic. Players SHOULD use it for songs that end or loop from the start, where scrubbing matters more than a seamless loop.
  - Both play the same rendered samples (section 4). The WAV only rounds them to 16 bits. Which output a card uses is a property of its player, not of the payload, so other players (app, jukebox) ignore it.
- Jumping back to a loop point on the element's `ended` event leaves about 0.5 s of silence and confuses the iOS display, so players MUST NOT do that.
- Web Audio note: `loopStart` has no effect unless `loopEnd` is also set (non-zero). Players that honor the song's loop point MUST set both.

### 3.6 Default page layout

A card with no applet SHOULD use this page (Logan, 2026-12-19):

1. The song title as a heading, with the artist and any deck/card number below it (section 5).
2. For element output (3.5), the browser's native audio player: an audio element with `controls`, added to the page once the song is rendered. Its own play button supplies the tap that browsers require, so the page needs no Play/Pause/Restart buttons of its own. Players SHOULD render on load and show short status text (such as "rendering") until the element is ready.
3. For Web Audio output, the same heading, plus a play/pause button, since Web Audio has no native control.

Pages SHOULD NOT add other UI or styling unless the card carries an applet. One exception: pages SHOULD add a viewport meta tag with `width=device-width` from the player (for example via `document.head.innerHTML`, inside the compressed player rather than the uncompressed head), so phones show readable text and full-size native controls. CSS `zoom` on the body is not allowed: on iOS Safari it clips the native audio controls to a small box (Logan's iPhone, 2026-12-19).

## 4. Guarantees every codec keeps

These keep printed cards playable by future players: a Swift app, a C or microcontroller jukebox, the site.

1. **No code needed.** Everything about a song is data under its codec ID, in the settings and score streams: notes, instruments, tempo and effects. A player that implements the codec decodes and renders any song of it without running the page's JavaScript. The embedded player may be tailored to its song (decided 2026-12-18), but it MUST NOT do anything the settings stream doesn't describe.
2. **Rendering is an algorithm.** The codec defines the synth as a sample-by-sample computation producing mono PCM at 44,100 Hz, not as a Web Audio graph. The page plays that buffer through Web Audio.
3. **Metadata first.** Metadata is at the start of the settings stream, so a library view or Media Session can read it without decoding the score.
4. **Length and loop stated.** The settings give the length in samples and the loop start (0 = whole song, or none). A queue can schedule songs without rendering them.
5. **Instrument hints.** Every channel carries a role: drum, bass, lead, pad or other. Pitched voices MAY also carry a General MIDI program number, which is approximate because one voice can stand for several original instruments. A richer player can use these hints to swap in sampled instruments. On Katamari, the roles cost about 5 bytes, and General MIDI programs about 16 more.
6. **Frozen.** A codec ID's decoder and synth never change after a code using it is published. Changes get a new ID.

## 5. Metadata

| Field | Type | Required |
|---|---|---|
| Title | ASCII, at most 64 characters | No |
| Artist or credit | ASCII, at most 64 characters | No |
| Deck number, card number | Integers 0 to 999 | No |
| Channel roles, voice programs | Section 4 | Roles yes, programs no |

A page that sets Media Session metadata uses title and artist from here. Cover art is drawn from the card ID (section 7), optionally with a few palette bytes in a later codec. The art algorithm belongs to the site, but it MUST depend only on the payload.

## 6. Several codes in one text

A player given any text, such as codes pasted one after another into a note, MUST find every occurrence of the prefix in order and play the payloads as a playlist. Any characters may separate codes.

Joining codes into one URL is not supported. A test on 2026-12-18 showed a browser cutting a pasted URL at 8,192 characters, and one code is about 6,600. Each page plays only its own code. Playlists come from players that accept pasted or scanned codes one at a time, such as a dedicated playlist card carrying a generic codec-01 player and no song. Those players read each code's settings and score streams, so they need nothing extra from song cards.

## 6a. Codec 01 settings and score streams

The order and meaning of every field are part of the contract, because other players read them. The toolkit may propose cheaper bit coding before the codec is frozen.

**Coding.** Each field is a fixed-width unsigned integer, most significant bit first. Each bit goes through the stream's model with the context (field width, bits of this field so far). Its mixer-weight key MUST NOT collide with any context key; the reference uses 0.6. A list field is its count, then its items. Signed values use two's complement in their width.

**Context keys.** The model names each context by JavaScript's array-to-string conversion: elements are joined with commas, `undefined` becomes an empty string, and nested arrays flatten. A decoder in another language MUST reproduce these strings exactly.

**1. Metadata.** This is the start of the settings stream, so it can be read without the score.

| Field | Bits | Meaning |
|---|---|---|
| present | 4 | One bit each: title, artist, deck, card |
| title, artist | 6 + 7 per character | Length 0 to 63, then ASCII |
| deck, card | 10 each | 0 to 999 |

**2. Settings** (rest of the settings stream)

| Field | Bits | Meaning |
|---|---|---|
| `C` | 5 | Channels minus 1 (1 to 32) |
| `T` | 16 | Rows (1 to 65,535) |
| runs | 8, then 16 + 5 + 20 + 16 each | Count, then per run: rows, ticks per row, samples per tick in units of 2^-8, and per-row change in samples per tick in signed units of 2^-8 |
| loop | 1 + 16 | Loop on, and the start row (0 = whole song) |
| `gain` | 10 | Output gain x 1024 |
| tune | 12 | Signed offset of the base pitch in cents. `f0 = 440 x 2^(tune/1200) / 44,100`, with the codec's fixed reference pitch |
| flags | 5 | 32-point waves (else 16), interpolation, vibrato, glide, arpeggios |
| waves | 4, then 4 per point | Count (0 to 15), then each wave's points as digits 0 to 9 |
| voices | 5, then 4 + 4 (+ 6 + 6 if arpeggios) | Count (0 to 16), then per voice: wave, decay digit, and two arpeggio steps (0 to 35) |
| drums | 5, then 5 x 4 | Count (0 to 27), then per drum: noise gain, filter, decay, tone gain, tone pitch (digits 0 to 9) |
| roles | 3 per channel | 0 other, 1 drum, 2 bass, 3 lead, 4 pad |
| programs | 1 (+ 7 per voice) | General MIDI program per voice, if the flag is set |

The song length in samples is not stored. It is the floor of the sequential, tick-by-tick sum of samples per tick over all runs, plus 9. That is how the renderer accumulates; a closed-form product can differ in the last bit. A queue computes it without rendering.

**3. Score** (the score stream). The score is unchanged from today's encoder: per channel, `T` cells of 0 (nothing), 1 (note off), or `pitch + 128 x (voice x 8 + level)`.

**Noise.** All noise comes from xorshift32 (shifts 13, 17, 5), reseeded with 2,463,534,242 at the start of each channel, so channels can render independently. The renderer takes one draw per drum output sample of that channel, in order, and maps the unsigned 32-bit state `x` to `x / 2^31 - 1`. `Math.random` MUST NOT be used.

## 7. Identity

The card ID is the lowercase hex SHA-256 of the payload digits, header included. It costs no space and identifies a song across scans, the site, playlists and saved libraries.

## 8. Compatibility

- Readers keep every decoder they ever supported.
- Reserved flag bits are ignored. A new feature that older readers can't safely ignore needs a new codec ID.
- A new envelope version is needed only to change sections 1 to 3.

## 9. Conformance

- `vectors/`: codes with the expected decoded song hash and rendered PCM hash. A decoder conforms if it reproduces every song hash. A renderer conforms if it reproduces the PCM hash, or matches within the validator's tolerance when it intentionally renders better.
- Encoders MUST use IEEE 754 doubles and SHOULD guard against engine differences: if any coding decision `(r - 2) x h` lands within 1e-9 of an integer, change something harmless and re-encode.
- The reference decoder runs on V8, JavaScriptCore and SpiderMonkey. Measured on 2026-12-18: full Katamari encoded to identical digits on V8 and JavaScriptCore.
- `validate` checks a text against sections 1 to 7 and 9a: prefix, header, bit budget, decodable streams within the 9a caps, metadata, settings, player-versus-settings agreement, output rules, and the forbidden-API list (static check of the player text).

## 9a. Limits and numerics for non-JS players (codec 01)

Added 2026-12-19 at the request of the hardware player thread (C port of the decoder, PR 6), so a small device can play any conforming card.

1. **Decoder state and work caps.** Each stream (settings, score, player) MUST create at most 1,048,576 distinct contexts (map entries: contexts plus mixer weights), and a payload MUST need at most 1,048,576 binary decisions in all. Encoders MUST check both and refuse or shrink a song that exceeds them; the validator checks them by decoding. Measured worst cases on the test songs: 967k score contexts (Liszt, Liebestraum), 796k decisions (FF7, Aeris). The cap lets a 32 MB device decode any card; a lower cap for 8 MB microcontrollers would cost notes and is not taken without measurements.
2. **Numerics.** Decoders MUST use IEEE 754 binary64 for every model and coder operation, in the order the reference decoder uses, and `log` and `exp` accurate to within 1 ulp (as V8, JavaScriptCore, SpiderMonkey and glibc are). Results may differ in the last bit between libraries; the encoder's 1e-9 boundary guard (section 9) makes the decoded bits independent of that. Test vectors MUST include free songs at least as large as the worst cases in item 1.
3. **Streaming render.** The synth MUST be causal and computable sample by sample: each output sample depends only on the settings, the score and earlier synth state. Channels are summed in channel order (0 first), since floating-point addition order changes the bits. No whole-buffer pass (normalization, look-ahead limiting, reversal) is allowed, so a player can render into a small ring buffer.
4. **Clipping.** The mixed sample is clamped to [-1, 1] before output. A player that converts to integers (the element output's 16-bit WAV, a DAC) MUST clamp first and then scale by 32767 and truncate toward zero; it MUST NOT wrap. Web Audio clamps at the destination, which matches.

**Player floor (informative, Logan 2026-12-19).** Codec 01 stays as specified. A player needs about 24 MB of free RAM for the decoder and a hardware double-precision FPU (Cortex-A or RV64GC class); 8 MB microcontrollers are not supported. Evidence (hardware thread, `player/hardware/research/min-platform.md`): a C port matches `ref/decode.js` on 32 codes; with every `log`/`exp` randomly perturbed by 1 ulp, 30 songs still decoded identically, the closest coding decision being 2.8e-8 from a rounding boundary; a Berkeley SoftFloat + fdlibm build also decodes exactly.

## Note: trimmed players (not in v1)

Version 1 uses one fixed player per codec, carrying every module. A later codec MAY let a code carry only the modules its song uses, under these rules: score decoding, tonal voices, drums, tempo runs and the playback UI are always present. Only ornaments (arpeggio, vibrato, glide, wavetable interpolation) are optional, and a player missing one plays the note without the ornament, at the same pitch, timing and length. Measured on Katamari, all four ornaments cost 110 bytes together: arpeggio 42, glide 35, interpolation 16, vibrato 16. Typical MOD songs use some of them, so the expected saving is 0 to 60 bytes, not enough to justify a test-vector matrix in v1.

## Open items

- Whether Chrome opens a pasted `data:text/html` URL. Firefox explicitly allows typed and pasted ones. iOS Safari ran a pasted `data:text/html;base64` URL on 2026-12-17; the percent-encoded form is expected to behave the same.
- Fixed cost on Katamari after the split (toolkit, 2026-12-18): head 578 B, player 1,150 B, settings 92 B, 1,820 B in all, 217 B more than the pre-v1 code.
