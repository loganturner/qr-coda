# Validator fixtures (own work, CC0)

- `test-tune.json` / `.uri`: a 64-row, two-channel tune. Valid; its player renders exactly the reference PCM.
- `bad-tempo.json` / `.uri`: the same with a tempo that falls below 1 sample per tick. Must be rejected.

Encoded for package draft 0.7 with a patched copy of `toolkit/codec01/codec01.js` (see `../../vectors/README.md`); regenerate with the toolkit's encoder once it emits draft 0.7. `gain` in song.json is a fraction (0.5 here).
