# QR Coda package format (draft 0.7)

Status: draft 0.7, 2026-12-19. Beta: layouts may still change, and cards made under a draft may need re-encoding. "MUST", "SHOULD" and "MAY" are used as in RFC 2119.

The format is in three documents:

| Document | Covers |
|---|---|
| This one, `SPEC.md` | The package: the text pasted into a browser, its header and streams, metadata, identity, the page's runtime rules, the bit budget, and what any future player may rely on |
| [`bagatelle/BAGATELLE.md`](bagatelle/BAGATELLE.md) | Bagatelle, the music codec (codec ID `01`): its settings, score, model, synth, limits and numerics |
| [`GUIDE.md`](GUIDE.md) | Non-normative suggestions for encoding and packaging: output choice, page layout, lock-screen features, measured costs |

Direction accepted by Logan: standalone only (every printed code works offline), data-only codecs, IEEE doubles, a tailored player on each card with the song also stored as data.

## 0. Scope

This spec starts from **a text string pasted into a browser's address bar** and ends at **a song a player can decode**. How the text got there (QR symbol, print, camera) is out of scope. Compression internals belong to each codec's document.

## 1. The text

```
data:text/html,%3Cbody/onload='LOADER'id=N%3EDIGITS
```

- `LOADER`: the page's loader (section 3.2), percent-encoded. Every character outside `A-Z a-z 0-9 - . _ ~ : / ? @ ! $ & ( ) * + , ; = '` is written as `%XX`. It never contains `'`.
- `DIGITS`: the payload, one run of `0` to `9` (section 2).
- Writers produce printable ASCII with no spaces, uppercase hex escapes and exactly the prefix and end marker below.

**Readers.** The prefix `data:text/html,%3Cbody/onload='` and the end marker `'id=N%3E` are frozen for every version. A reader MUST first remove tab, CR and LF characters (codes wrapped across lines), then find the prefix ignoring letter case. The head ends at the first end marker after the prefix, also matched ignoring case. The payload is the run of digits after that. Readers MUST NOT depend on the loader text.

## 2. Payload

| Field | Digits | Meaning |
|---|---|---|
| `V` | 1 | Package version: `1`. Changes only when this section's digit layout changes |
| `C` | 2 | Codec ID (section 8) |
| `F` | 1 | Contents: `0` song only, `1` song and applet. `2` to `9` reserved: readers treat them as `0` |
| `S` | 5 | Digit offset of the score stream |
| `O` | 5 | Digit offset of the player stream |
| `E` | 5 | Total payload length in digits, header included |
| settings stream | 19 to `S` | Metadata block (section 5), then the codec's settings |
| score stream | `S` to `O` | The notes, in the codec's format |
| player stream | `O` to `E` | The page's player program (section 3) |

The applet, when `F` is `1`, follows the player text inside the player stream (section 3.5). Offsets satisfy `19 < S < O < E` and `E <= 99999`. Digits after `E` are not part of the card: readers ignore them and validators report them.

Each stream is arithmetic-coded on its own with the package's bit coder (section 4) and decodes from its own digits, so a reader that has its own decoder for codec `C` reads the settings and score streams and never touches the player. A library view reads only the metadata block.

A reader that does not know `V` or `C` MUST NOT guess: it shows that the card needs a newer player. A reader that knows `C` MUST still show the metadata block of a card whose codec it cannot play.

## 2a. Bit budget

Every code MUST fit one QR version 40 symbol at error correction level L: 23,648 data bits. The head (prefix through end marker) is a byte-mode segment and the digits a numeric-mode segment:

```
bits = 20 + 8 x head_bytes + 18 + floor(digits / 3) x 10 + (0, 4 or 7 for 0, 1 or 2 leftover digits)
```

| Part | Ceiling | Measured on Katamari, the worst case (2026-12-18) |
|---|---|---|
| Head (loader) | 1,900 bytes for head and player stream together | 138 (two-stage loader, 2026-12-20; 578 before) |
| Payload header | 19 digits | 63 bits |
| Metadata block | 63 + 63 characters by construction | about 1 byte a character |
| Codec settings | none; counted as song data with the score | 92 bytes with metadata |
| Player stream | (within the 1,900 above) | 1,607, including the loader it carries |
| Score | everything else | about 1,125 bytes |

The head and the player stream share one ceiling, since how the page splits its own code between them is up to the encoder (3.2). The ceilings keep at least about 920 bytes for song data in the worst case. A page over its ceiling needs a spec change.

## 3. The page

When the text is opened, the page MUST play the song offline from the text alone.

### 3.1 Page profile 1

The page profile is what the page's JavaScript may use. It is not recorded in the payload, and players that do not run the page ignore it.

- Language: ECMAScript 2021 (Safari 14.1, Chrome 85, Firefox 79 or later). The loader uses `??=`.
- Required: `AudioBuffer` constructor; `AudioContext` and `AudioBufferSourceNode`, or `HTMLAudioElement`, `Blob` and `URL.createObjectURL` (see `GUIDE.md` on the two outputs); `document.body`, `innerText`, `innerHTML`, and `eval` of the decoded player text.
- Optional, feature-detected: `navigator.audioSession`, Media Session, Canvas and `requestAnimationFrame` (applets).
- Forbidden: any network use (`fetch`, XHR, WebSocket, external scripts, images, fonts, styles); storage (`localStorage`, IndexedDB, cookies); unseeded randomness or the clock affecting decoding or audio.
- Playback starts only from a tap or click.

### 3.2 Loader

The loader is the page's own code: it reads the payload from the element `N` and starts the player. Its text, and how the player stream is coded, are up to the encoder; readers never depend on either. `ref/loader.js` is the loader today's encoder uses.

### 3.3 Player

The player is the page's code, tailored to its song. It is not a Bagatelle player in any conformance sense (Logan, 2026-12-20): it only has to sound like the song. How it gets there is its own business (Logan, 2026-12-20): it MAY ignore the settings stream and assume or carry its own settings, and its synth MAY take any shortcut, as long as the music sounds the same. The settings and score streams stay the song's data for every other reader (section 2), so the encoder MUST still write them exactly as the codec specifies, whatever the page reads.

- **Plain play.** Whatever else the page does (a game, a video, a utility), it MUST offer plain play: on load, with no input, it renders the song into an `AudioBuffer` that sounds like the codec's reference render of the decoded settings and score, with the same length and loop point, and it gives the listener a visible control that plays that buffer unchanged. Pages MAY play other audio as well, such as a game adapting the music during play, but plain play must stay one tap away. "Sounds like" is a listening standard, to be refined over time; validators that can run JavaScript load the page with no input, report how close its buffers come to the reference render (`GUIDE.md` has the current measures), and fail a page that renders no buffer at all.
- It MUST NOT use anything the page profile forbids.

### 3.4 Output

The rendered samples are clamped to [-1, 1] before output. A player that converts to integers (a 16-bit WAV, a DAC) clamps first, then scales by 32767 and truncates toward zero; it MUST NOT wrap. Web Audio clamps at the destination, which matches. A song whose loop point is after its first sample MUST loop seamlessly to it (Web Audio `loopStart` and `loopEnd`, both set).

### 3.5 Applets

An applet is optional code for visuals or a small game. It runs only after the player has started, and the music MUST NOT depend on it. Readers other than the page MAY skip it. Its layout inside the player stream is reserved for a later draft.

## 4. Bit coder

Every stream uses one binary arithmetic coder with a context-mixing model. It is defined by `B` in `ref/decode.js` (`Stream`), which is normative, and summarized here:

- Decimal range coder: `r` kept between 10^5 and 10^6, refilled one digit at a time. For each bit, `h = 1 / (1 + exp(-d))`, `k = trunc((r - 2) x h) + 1`; the bit is 1 when `v < k`.
- `d` is the sum, over the given contexts, of `logit(p) x w`. Each context has a probability `p` (starts 0.5) and a count `n` (0 to 3); each (input, mixer key, count) has a weight `w` (starts 0.2). After the bit: `w += (bit - h) x logit(p) x 0.01`, `p += (0.99 x bit + 0.005 - p) / (n + 1.1)`, then `n` grows to at most 3.
- Contexts and weights live in one map per stream. Keys are JavaScript's array-to-string conversion of `[input index, context, value]` and `[input index, mixer key, n]`: elements joined with commas, `undefined` as an empty string, nested arrays flattened. Decoders in other languages MUST reproduce those strings exactly, or compare keys by a hash of at least 64 bits.
- Numerics: IEEE 754 binary64 for every operation, in the reference order. No fused multiply-add contraction, no x87 extended precision, no fast-math reassociation. `log` and `exp` MUST be within 1 ulp; correctly rounded implementations (such as CORE-MATH) are recommended for native decoders.
- Encoders MUST keep every decision at least 1e-7 from a rounding boundary of `(r - 2) x h`, re-encoding with a harmless change if not. Measured drift from 1-ulp library differences reaches 2e-8, so this margin makes the decoded bits independent of the platform.

**Field coding.** Fixed fields (the metadata block, and codec settings that choose to) are unsigned integers sent most significant bit first, each bit with the single context `[width]`, value-so-far `y` as the context argument, and mixer key 0.6, exactly as `readSettings` does.

## 5. Metadata block

The settings stream starts with this block, for every codec, so any reader can show any card's name.

| Field | Bits | Meaning |
|---|---|---|
| present | 4 | One bit each, high to low: title, artist, deck, card |
| title, artist | 6, then 7 per unit | Length 0 to 63 units. A unit is 32 to 126 (that ASCII character) or 127 followed by 21 bits (one Unicode scalar value). Other values are invalid |
| deck, card | 10 each | 0 to 999 |
| extension | 1, then records | See below |

Titles and artists MUST be in Unicode NFC and contain no control characters. Pages show them with their own escaping.

**Extension records.** A 1-bit flag; when it is 1, a 4-bit record count follows, then each record as an 8-bit tag, an 8-bit byte length and that many bytes. Readers skip tags they don't know. Tags 1 to 127 are for the package registry (none assigned yet; candidates are composer, year, license and palette), 128 to 255 for experiments. Codecs end their settings with the same extension mechanism for codec-specific hints.

A page that sets Media Session metadata uses the title and artist from here. Cover art drawn by a site or app MUST depend only on the payload.

## 6. Several codes in one text

A player given any text, such as codes pasted one after another into a note, MUST find every prefix in order and play the cards as a playlist. Any characters may separate codes. Joining codes into one URL is not supported: browsers cut pasted URLs at 8,192 characters, and one card is about 6,600.

## 7. Identity

- **Card ID**: lowercase hex SHA-256 of the first `E` payload digits.
- **Song ID**: lowercase hex SHA-256 of the codec's canonical song text (for Bagatelle, `bagatelle/BAGATELLE.md` section 9). It ignores metadata, the player and the coding, so re-encodes, player fixes and new titles keep it. Playlists and libraries SHOULD key on the song ID and show the card ID only to tell printings apart.

## 8. Versions and registry

- `V`: `1` this layout. `0` is invalid. `9` is reserved for "an extended version number follows".
- `C`: `00` no song (for example a playlist card carrying only a player); `01` Bagatelle; `02` to `89` future codecs; `90` to `98` experimental, which public tools MAY refuse; `99` reserved for "an extended codec ID follows".
- A codec's decoder and synth never change after its 1.0 release. Before that (Bagatelle 0.x), cards are beta cards and may need re-encoding.
- Unknown extension tags and reserved `F` values are ignored. A change that older readers can't safely ignore needs a new codec ID or package version.

## 9. Conformance

- `validator/`: checks a text against this spec and the codec's document, including decoding the song streams within the codec's limits and, in Node, loading the page to report how its plain-play buffer compares with the reference render.
- `ref/`: reference decoder (`decode.js`) and renderer (`render.js`), normative where these documents say so; `loader.js`, the loader today's encoder uses (informative).
- `vectors/` (to come before 1.0): free cards with their card IDs, song IDs and PCM hashes, including cards at each codec limit and cards that MUST be rejected.

## Open items

- Whether Android Chrome, Samsung Internet and Firefox for Android open a pasted `data:text/html` URL. iOS Safari does (2026-12-17). A "no" would force a package change, so test before 1.0.
- Applet layout inside the player stream (3.5).
- Test vectors.
