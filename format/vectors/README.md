# Test vectors (started 2026-12-19)

Free cards (own work, CC0) for decoders and validators. More are needed before 1.0: cards at every Bagatelle limit, Unicode metadata, every flag combination, and cards that must be rejected.

| File | What it tests | Expected |
|---|---|---|
| `large-15x65535` | 15 channels x 65,535 rows, one note each: near the `C x T` cap, 983k decisions | valid; the reference validator takes about 11 s |
| `../validator/fixtures/test-tune` | small two-channel song, element output | valid; player PCM equals `ref/render.js` |
| `../validator/fixtures/bad-tempo` | samples per tick falls below 1 | invalid (Bagatelle 2, tempo); rejected before the score is decoded |

`large-15x65535` was made with a patched copy of the toolkit encoder before it emitted draft 0.7; the C port (PR 7) decodes it identically (474,719 score contexts).
