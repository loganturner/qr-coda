# Validator fixtures

`test-tune.json` is a 64-row, two-channel tune written for these tests (own work, CC0). `test-tune.uri` is that tune encoded with `toolkit/codec01/codec01.js` (2026-12-19, element output):

    node ../../../toolkit/codec01/codec01.js test-tune.json out/test-tune && cat out/test-tune.head out/test-tune.digits > test-tune.uri
