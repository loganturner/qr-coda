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

**Checks (package draft 0.7, Bagatelle 0.2):** reader normalization and prefix (SPEC 1); whether the loader is the reference one or the card's own (informative, 3.2); 19-digit header, offsets, total length `E` and trailing digits (2); bit budget and the combined head-plus-player ceiling (2a); every stream decodes within Bagatelle's limits, and every range (BAGATELLE 2, 3, 5); metadata in NFC (SPEC 5); when the player text can be read (reference loader), a static scan for forbidden APIs and the output, loop and clamping rules (3.3, 3.4); card ID and song ID (7).

**Page check (Node, `cli.mjs`):** runs the card's own loader and player in a vm, with forbidden APIs trapped. Errors: the page uses a forbidden API at load, or renders no buffer (plain play, 3.3). The player only has to sound like the song, so the rendered buffer is compared with `ref/render.js` by length, envelope correlation and level, and differences are warnings (thresholds in GUIDE "Sounds like"). When the loader is the card's own, a second run wraps `eval` and runs the static player checks on the code it received (`info.playerText`); a page that evals inside a function may defeat this, and is then reported as not seen. `--no-page` skips the page check.

Run the tests from `format/`: `node --test validator/validate.test.js`. Fixtures are in `fixtures/` (CC0).
