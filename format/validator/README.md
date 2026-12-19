# QR Coda validator

Checks text against `../SPEC.md`. Plain ES2020 modules with no dependencies besides `../ref/` (decoder, renderer, loader), which must be served beside it; runs in Node 18+ and in browsers (the community site can import `validate.js` directly).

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

**Checks (package draft 0.7, Bagatelle 0.2):** reader normalization, prefix and canonical loader (SPEC 1, 3.2); 19-digit header, offsets, total length `E` and trailing digits (2); bit budget and player ceiling (2a); every stream decodes within Bagatelle's limits, and every range (BAGATELLE 2, 3, 5); metadata in NFC (SPEC 5); player rules: settings literals, forbidden APIs, output and loop rules, clamping (3.3, 3.4); card ID and song ID (7). In Node, `cli.mjs` also runs the card's player in a vm and requires its PCM to equal `ref/render.js` exactly (3.3); `--no-pcm` skips that.

Run the tests from `format/`: `node --test validator/validate.test.js`. Fixtures are in `fixtures/` (CC0).
