# Validator fixtures (own work, CC0)

- `test-tune.json` / `.uri`: a 64-row, two-channel tune. Valid; its player renders exactly the reference PCM.
- `unicode-names.json` / `.uri`: the same tune titled "Åse’s Death ♪" by "Dvořák (test, CC0)". Valid; names decode exactly.
- `features-0.2.json` / `.uri`: three channels with every flag on, per-voice vibrato depths 6 and 0, programs per channel (mode 2), GM drum keys 36/38/42, a mid-song loop (Web Audio output). Valid; PCM matches.
- `features-0.2-two-stage.uri`: the same song from toolkit codec01 09e9303, with the two-stage loader (138-byte stub in the head, the loader inside the player stream). Valid; the validator finds its player text through eval.
- `bad-tempo.json` / `.uri`: a tempo that falls below 1 sample per tick. Must be rejected. The toolkit encoder refuses this song; the `.uri` is made with its `--no-range-check` flag.

Encoded for package draft 0.7 and Bagatelle 0.2. Regenerate the valid ones with `node ../../../toolkit/codec01/codec01.js NAME.json /tmp/NAME && cat /tmp/NAME.head /tmp/NAME.digits > NAME.uri`. `gain` in song.json is a fraction (0.5 here).
