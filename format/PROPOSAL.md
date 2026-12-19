# QR Coda data format: design proposal

Dec 18, 2026 · @Logan Turner

## Summary

One payload format, carried in two kinds of QR code: a **standalone** code that brings its own player (today’s behavior), and a **linked** code that carries only the music and opens in a QR Coda player. The same music bytes go in both, so every tool, the site and the app read one format.

- Today 55% of a v40 code is spent on the loader and the player, not on notes (measured below).
- A linked code roughly doubles the room for notes, from about 1,340 to about 2,900 bytes.
- Even so, Katamari with every note needs about 4,390 bytes with the current model. One linked v40 code holds about two thirds of that, so keeping every note of the densest songs also needs a stronger model in the app.

**Decisions for Logan**

1. Decided 2026-12-18: every printed code must work offline, so printed codes use the standalone profile only. The linked profile is left out of version 1.
2. Freeze each codec version and keep its floating-point math. It decodes bit for bit on V8 and JavaScriptCore, and integer math would cost about 12% of the room for notes.
3. Move song settings (instruments, tempo, sizes) out of player source code into the coded data, so a player never needs to run code from a card.

## Where the bytes go today

The current mod-to-qr encoder spends 1,600 of a v40 code’s 2,956 bytes before the first note. Measured with the skill’s own encoder on the Katamari XM from the research kit:

| Part | Bytes | Share of v40 | What it is |
| --- | --- | --- | --- |
| Loader (byte mode) | 563 | 19% | `data:text/html` head with the arithmetic decoder in plain, percent-encoded JS |
| Player (compressed) | 1,040 | 35% | Score decoder, synth and buttons, with this song’s instruments and tempo written into the code |
| Room for the score | 1,342 | 45% | What is left for notes |
| Katamari, every note | 4,387 | 148% | The full score through the same model (quiet notes the skill already drops are not counted) |

A linked code drops the first two rows, leaving about 2,900 bytes for the score after a short prefix and header. That is about 2.2 times today’s room, but still 66% of what full Katamari needs.

## Layers

*Diagram: Two kinds of code carry one payload, read by every player (format layers · 2 profiles, 1 payload, 3 players)*

Each layer can change without the ones below it. A player identifies the profile from the prefix, reads the 4-digit header, picks the frozen decoder for that codec, and gets the same decoded song whichever profile carried it.

## Profiles

**Decided: printed codes are standalone, and version 1 specifies only that profile.** The linked profile below is kept for reference, for a possible later screen- or app-only use.

Both profiles put the payload’s digits in a QR numeric segment (3 digits per 10 bits) after a short byte-mode prefix. Only the prefix differs, and it doubles as the magic that tells a player which kind of code it scanned.

|  | Standalone | Linked |
| --- | --- | --- |
| QR text | `data:text/html,<loader>` + player stream + payload | `https://<domain>/p#` + payload |
| Room for the score in v40 | about 1,340 bytes | about 2,900 bytes |
| Opens from | Any browser; on iPhone needs the Scan QR + Open URLs shortcut | iPhone Camera directly; the app via universal link, or the web player |
| Needs installed or cached software | No | QR Coda app, or the web player cached once for offline use |
| Instruments | Inline synthesized only | Inline, plus built-in sample banks by bank ID and version |
| Survives if QR Coda disappears | Yes, fully | Only where the app or a saved web player remains |

The payload sits after `#`, so it never reaches a server even when the web player is opened online. A standalone code holds two separately terminated arithmetic streams, player first, with the payload’s starting digit written in the head (2 to 4 bytes). A native player can then skip the embedded player without running it.

A linked code that uses only inline instruments can be rebuilt as a standalone code, losing only the notes that no longer fit. One that uses a sample bank or stereo cannot, so the toolkit should label those app-only.

Unverified: whether the iPhone Camera app hands a 7,000-character https URL to Safari or an app intact. I’d put it near 60%; one test print settles it.

## What the user story asks of the format

A stranger’s first play has no app and no internet, so printed cards default to the standalone profile. Linked codes are for people who already have the app or web player.

| Story moment | What the format needs | Cost |
| --- | --- | --- |
| Stranger scans a found card, plays offline | Standalone profile as the card default | None beyond today |
| Hand-made playlist pasted in Notes | Each payload is one digit run behind a known prefix. A player takes any text, pulls out every payload in order and plays them in sequence | Every standalone player must be able to play any song of its codec, so song settings must live in the data and the player can’t drop unused features. Unmeasured, likely 50 to 150 bytes |
| Lock screen controls and cover art | Title and artist in metadata. Cover art drawn by the player from the card ID or a few palette bytes, not stored as an image | Title and artist about 1 byte per character. Art from the card ID costs nothing |
| Motion graphics or tiny games | An optional applet section of compressed JS, after the score. The site and web player run it sandboxed. The app may skip it, and the music never depends on it | Whatever the applet takes from notes |
| Site nameplate | Same metadata and art, decoded by the reference decoder | None |
| App and jukebox save scans | Card ID = SHA-256 of the payload digits | None |

Two things need a test on an iPhone. First, iOS shows lock-screen controls for an audio element but may not for Web Audio, so the player would render to a WAV blob and play it through an audio element. Second, it’s unknown whether Safari accepts several codes pasted into the address bar as one long URL. If it doesn’t, the playlist path goes through a Shortcut that scans several cards in a row.

## Versioning and determinism

A printed card can never be updated, so every codec version is frozen the day it ships and every player keeps every past decoder.

- **Payload header**: 4 plain digits before the arithmetic stream (about 13 bits): envelope version (1 digit), codec ID (2 digits), reserved (1 digit). A player rejects a codec it does not know instead of guessing.
- **Codec registry**: codec 1 is today’s tracker grid model (MOD, XM, S3M, IT). IDs are reserved for later families, such as a MIDI-style event list with General MIDI instruments, so other kinds of music get their own model rather than squeezing into the grid.
- **Inside the codec stream**: song settings (channel and row counts, tempo runs, waveforms, voices, drums or bank references), then optional metadata (title, artist or credit, deck and card number, each behind a flag bit), then the score. Today the settings are written into the player’s source code; moving them into the data lets the standalone player be one identical program per codec version.
- **Bit-exact decoding**: keep the current floating-point model and test it on every engine instead of switching to integer math. Measured on full Katamari (13,077 digits): Node (V8) and Bun (JavaScriptCore) produced identical digits, and both verified the decode. An integer-only model compressed the same, 4,382 vs 4,387 bytes, but its loader came out 160 to 200 bytes larger, about 12% of the room for notes. The coder already keeps its range between 1e5 and 1e6. With that range, a last-bit difference in `Math.exp` or `Math.log` flips a decision only on an astronomically rare coincidence. The spec will require IEEE doubles, and the test vectors run on V8, JavaScriptCore and SpiderMonkey.
- **Rendering**: decoding the score is exact; rendering audio is not. The spec defines a reference renderer, and a player passes if its output matches the reference within a similarity threshold. The app may render better (sample banks, smoother interpolation) but never changes notes or timing.
- **Identity**: a card’s ID is the SHA-256 of its payload digits, computed by players and the site, so it costs no space.

## Validation

“Validated” means any code can be checked by a tool, not by ear. All of it lives in `~/git/qr-coda/format/`.

| Piece | Path | Checks |
| --- | --- | --- |
| Spec | `SPEC.md` | The normative text: profiles, header, each codec, the reference renderer |
| Reference decoder | `ref/decode.js` | Plain portable JS (no BigInt, no newer syntax), so browsers, Node and JavaScriptCore run the same file |
| Song schema | `schema/song.schema.json` | JSON Schema for a decoded song: settings, metadata, score grid |
| Validator | `validate` CLI | Takes a PNG, a scanned string or a file; reports profile, header, decode, schema, size, QR version and error correction, and a readback scan |
| Test vectors | `vectors/` | Frozen codes (Elysium, Katamari, the synth demo) with the expected song hash and reference audio hash |

The vectors run under Node and a WebKit engine on every change. The toolkit’s encoder must pass the validator before it ships a code, and the site and app run the same decoder file.

## Open questions and next steps

- Which domain the linked prefix uses. Each character costs a byte on every card forever, so short matters.
- How to win back room for notes inside standalone codes: a smaller integer loader, a shared player trimmed to essentials, a better score model.
- Whether the densest songs get a stronger, app-only model as a second codec. It could plausibly close part of the gap to full Katamari, but I have no measurement yet.

Next, once the direction is agreed:

1. Print a test v40 code holding a long https URL, to check the iPhone Camera handoff.
2. Port codec 1 to integer math and measure the size change on three songs.
3. Write `SPEC.md`, the reference decoder and the first test vectors, then hand the toolkit an emit target for both profiles.
