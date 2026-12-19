# QR Coda validator

Checks text against `../SPEC.md`. Plain ES2020 module with no dependencies; runs in Node 18+ and in browsers (the community site can import `validate.js` directly).

```
node cli.mjs code.txt            # one or more files; exits 1 on any error
pbpaste | node cli.mjs           # or stdin
node --test                      # unit tests
```

```js
import { validate } from './validate.js';
const report = await validate(text);   // { ok, spec, codes: [{ errors, warnings, info }], errors }
```

Every finding names the spec section it enforces. Input is text as pasted into a browser address bar; reading a QR image is out of scope (the site can use any QR decoder first).

**Checked now:** prefix and head (section 1), loader percent-encoding, payload header: envelope, codec, reserved flags, stream offsets (section 2), bit budget and head, settings and player ceilings (section 2a), splitting pasted playlists (section 6), card ID (section 7).

**Not yet:** decoding the song and player streams. Metadata, settings ranges, the forbidden-API scan of the player text and the section 4 guarantees need the codec-01 reference decoder, which follows the toolkit's emitter.
