# Reference decoder (codec 01)

`decode.js` reads a payload's settings and score streams (SPEC.md sections 2 and 6a) in plain ES2020, without running any of the card's code. `decodePayload(digits)` returns the header, metadata, settings, score and song length in samples; pass `{playerLength}` to also decode the player text.

`crosscheck.mjs` compares the reference score with the score the card's own player decodes. On 2026-12-19 it matched exactly for the toolkit's Katamari, Zelda and Duke Nukem codes (those codes are not in the repo; keep test songs under a nonfree/ folder).

Not yet wired into the validator.
