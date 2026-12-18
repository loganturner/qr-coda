# Codec 01 reference encoder

Implements codec 01 of the QR Coda format (`format/SPEC.md`, draft 0.6):

- a 14-digit header `V C F S O`
- a **settings stream** (metadata first, then every setting the renderer needs), digits 14 to `S`
- a **score stream**, digits `S` to `O`
- a **player stream** from `O`: this song's player text, with its settings written in as literals
- a loader in the URI head that reads `O`, decodes the player text and runs it

Each stream is its own arithmetic-coded run of digits. The browser player decodes only the score
stream; other players read the settings stream, then the score, and never run the page's code.

    node codec01.js song.json out/prefix        # writes prefix.head, prefix.digits, prefix.player.js; prints a JSON report
    node codec01.js song.json --pcm out.f32     # renders with the real player code (mono float32, 44.1 kHz)

`song.json` is what every front end (mod-to-qr, midi-to-qr) produces; the field list is at the top of
`codec01.js`. The report's `verified` is true only when all three streams decode back exactly: the
player text and score through the real loader and player, run as a browser would, and every settings
field through the loader's own decoder. `guard` is the closest any coding decision came to a rounding
boundary (SPEC section 9); anything under 1e-9 should be re-encoded.

## Fixed cost on Katamari (2026-12-18)

| | Bytes |
|---|---|
| Head (loader) | 578 |
| Player | 1,150 |
| Settings stream | 92 |
| Total, before any notes | 1,820 (the pre-format single-stream code: 1,603) |

A fully generic player, identical for every song, measured 1,370 bytes of player plus the same
settings (+430 over the pre-format code), which is why v1 uses tailored players.

Decodes and renders in Node and in headless Chrome. Not yet tested in Safari.
