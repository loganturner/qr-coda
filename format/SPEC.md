# QR Coda format, version 1 (draft 0.3)

Status: draft 0.3, 2026-12-18. Direction accepted by Logan (standalone only, data-only codecs, IEEE doubles, one fixed player per codec). Settings bit layout and test vectors still to come; nothing frozen. "MUST", "SHOULD" and "MAY" are used as in RFC 2119.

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
| `O` | 5 | Digit offset of the player stream from the start of the payload |
| song stream | 9 to `O` | The song: metadata, then settings, then the score (section 4) |
| player stream | `O` onward | The page's player program, compressed |
| applet stream | after the player, if flagged | Optional visuals or game (section 3.4) |

The song stream comes first and is self-contained, so a player with its own decoder for codec `C` never touches the player or applet streams.

A reader that does not know `V` or `C` MUST NOT guess. It shows that the code needs a newer player.

## 2a. Bit budget

Every code MUST fit one QR version 40 symbol at error correction level L: 23,648 data bits. The text is encoded as two segments, the head (prefix through `%3E`) in byte mode and the digits in numeric mode:

```
bits = 20 + 8 x head_bytes + 18 + floor(digits / 3) x 10 + (0, 4 or 7 for 0, 1 or 2 leftover digits)
```

That is about 2,956 bytes of payload if the whole text were digits. The budget is set by the worst case on record, Katamari (20 channels, 4,284 rows, measured 2026-12-18):

| Part | Measured | Ceiling | Notes |
|---|---|---|---|
| Head (loader) | 563 bytes | 600 bytes | Byte mode, 8 bits a character after percent-encoding |
| Payload header | 9 digits | 9 digits | 30 bits |
| Metadata | 0 | 64 bytes | Title and artist cost about 1 byte per character |
| Player stream | 1,040 bytes | 1,100 bytes | Must play every song of the codec, playlists included |
| Applet stream | 0 | Whatever is left | Never at the expense of notes unless the author chooses |
| Song settings and score | 1,342 bytes left | Everything else | Katamari's full score needs 4,387 bytes, so the toolkit drops notes |

The ceilings bound the fixed overhead so that every codec keeps at least about 1,180 bytes for the song in the worst case. A change to the loader or player that exceeds its ceiling needs a spec change. Songs smaller than Katamari simply have room to spare.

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
| Media Session (`navigator.mediaSession`) | Title, artist and cover art on the lock screen | To check on iOS with Web Audio playback |
| `<audio>` playing a WAV made in the page | Lock-screen controls where Web Audio gets none | To test |
| Canvas, `requestAnimationFrame` | Applets only | Universal |

### 3.4 Forbidden

- Any network use: `fetch`, XHR, WebSocket, or loading external scripts, images, fonts or styles. The code MUST play with no network.
- Storage: `localStorage`, IndexedDB and cookies. `data:` pages have opaque origins, where these fail or are not kept.
- Unseeded randomness or the clock affecting decoding or audio. The synth's noise MUST come from a seeded generator defined by the codec, so every player renders the same sound.
- Applet code MUST NOT be needed for the music. It runs only after the player has started, and readers other than the page MAY skip it.

## 4. Guarantees every codec keeps

These keep printed cards playable by future players: a Swift app, a C or microcontroller jukebox, the site.

1. **No code needed.** Everything about a song is data under its codec ID: notes, instruments, tempo and effects. The player text is the same for every song of a codec. A player that implements the codec decodes and renders any song of it without running the page's JavaScript.
2. **Rendering is an algorithm.** The codec defines the synth as a sample-by-sample computation producing mono PCM at 44,100 Hz, not as a Web Audio graph. The page plays that buffer through Web Audio.
3. **Metadata first.** Metadata is at the start of the song stream, so a library view or Media Session can read it without decoding the score.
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

When joined codes are opened as one URL, only the first loader runs. The later heads are percent-decoded into markup, and their digits end up in the page's body text. A version 1 loader SHOULD play every digit run in the body text in order. Playing the first only is acceptable. Whether Safari accepts such a long joined URL is untested.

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
- `validate` checks a text against sections 1 to 5 and 7: prefix, header, decodable song, metadata, and the forbidden-API list (static check of the player text).

## Note: trimmed players (not in v1)

Version 1 uses one fixed player per codec, carrying every module. A later codec MAY let a code carry only the modules its song uses, under these rules: score decoding, tonal voices, drums, tempo runs and the playback UI are always present. Only ornaments (arpeggio, vibrato, glide, wavetable interpolation) are optional, and a player missing one plays the note without the ornament, at the same pitch, timing and length. Measured on Katamari, all four ornaments cost 110 bytes together: arpeggio 42, glide 35, interpolation 16, vibrato 16. Typical MOD songs use some of them, so the expected saving is 0 to 60 bytes, not enough to justify a test-vector matrix in v1.

## Open items

- Whether Chrome opens a pasted `data:text/html` URL. Firefox explicitly allows typed and pasted ones. iOS Safari ran a pasted `data:text/html;base64` URL on 2026-12-17; the percent-encoded form is expected to behave the same.
- Lock-screen metadata on iOS for Web Audio playback.
- Byte cost of guarantees 1, 4 and 5 on real songs (toolkit).
