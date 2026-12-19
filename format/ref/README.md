# Reference code (package draft 0.7, Bagatelle 0.1)

Plain ES2020 modules, no dependencies, no `eval`.

- `decode.js`: reads the header, metadata block, Bagatelle settings and score (and optionally the player text) without running the card's code. Stops with an error at any range violation or limit (BAGATELLE.md 5). `decodePayload(digits)`.
- `render.js`: the Bagatelle synth. `render(settings, score)` returns the song as a binary32 buffer. On 2026-12-19 it matched the card player's own render bit for bit on 64 random songs covering every flag, once the player used exact literals.
- `loader.js`: the canonical loader text (SPEC.md 3.2).
- `crosscheck.mjs`: compares `decode.js`'s score with the score the card's own player decodes (`node crosscheck.mjs card.uri ...`).
