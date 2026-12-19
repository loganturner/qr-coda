# QR Coda validator

Checks text against `../SPEC.md`. Plain ES2020 modules with no dependencies besides `../ref/decode.js` (the codec 01 reference decoder), which must be served beside it; runs in Node 18+ and in browsers (the community site can import `validate.js` directly).

```
node cli.mjs code.txt            # one or more files; exits 1 on any error
pbpaste | node cli.mjs           # or stdin
node --test validator/validate.test.js   # unit tests (from format/)
```

```js
import { validate } from './validate.js';
const report = await validate(text);   // { ok, spec, codes: [{ errors, warnings, info }], errors }
```

Every finding names the spec section it enforces. Input is text as pasted into a browser address bar; reading a QR image is out of scope (the site can use any QR decoder first).

**Checked now:** prefix and head (section 1), loader percent-encoding, payload header: envelope, codec, reserved flags, stream offsets (section 2), bit budget and head, settings and player ceilings (section 2a), splitting pasted playlists (section 6), card ID (section 7).

**Decoded checks (codec 01):** every stream decodes; SPEC 9a caps on contexts per stream and binary decisions; metadata ASCII and ranges (section 5); tempo runs cover the score, loop row, roles, voice waves (6a); player literals agree with the settings stream (section 4); static scan of the player text for network, storage and clock/random use (3.4); element output with a mid-song loop, `loopStart` without `loopEnd` (3.5); missing title or Media Session, body zoom (3.5, 3.6); WAV writing without a clamp (9a). Decoding Katamari-sized codes takes a few seconds.

**Not yet:** rendering and PCM hashes against test vectors (section 9).

`fixtures/test-tune.uri` is a free (CC0) code used by the tests.
