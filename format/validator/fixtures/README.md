# Validator fixtures (own work, CC0)

- `test-tune.json` / `.uri`: a 64-row, two-channel tune. Valid; its player renders exactly the reference PCM.
- `unicode-names.json` / `.uri`: the same tune titled "Åse’s Death ♪" by "Dvořák (test, CC0)". Valid; names decode exactly.
- `bad-tempo.json` / `.uri`: a tempo that falls below 1 sample per tick. Must be rejected. The toolkit encoder refuses this song, so the `.uri` was made with a patched encoder.

Regenerate the valid ones with `node ../../../toolkit/codec01/codec01.js NAME.json /tmp/NAME && cat /tmp/NAME.head /tmp/NAME.digits > NAME.uri`. `gain` in song.json is a fraction (0.5 here).
