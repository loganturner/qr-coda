# QR Coda community site proposal

Dec 18, 2026 · Logan Turner

> Decided since: version 1 is option A (static site, entries in the repo, pull-request submissions). Licensing policy, domain and seed entries are still open.

## Summary

Recommendation: start with a static site whose entries are JSON files in a public Git repository, submissions arrive as pull requests, and every code plays in a sandboxed iframe served from a second origin with network access blocked by CSP. It costs nothing to host, needs no backend or accounts to run, and moderation is just reviewing and merging. A web submission form with a database can replace the PR flow later without changing the entry model.

The site treats each code’s payload as an opaque string (the exact bytes in the QR code) plus metadata, so it keeps working whatever the sibling data-format thread decides. Once that format exists, a validator plugs in at submission time.

## Features

Version 1 covers browsing, playing and taking a code home; submissions and moderation ride on GitHub until volume justifies a custom flow.

| Feature | Version 1 | Later |
| --- | --- | --- |
| Gallery | Grid of cards with title, composer, arranger, tags, payload size and QR version; filter by tag and source format (MOD, XM, synth) | Search, collections, “decks” that map to the printing format |
| In-browser preview | Play button runs the payload inside a sandboxed iframe on the card’s detail page, exactly as a phone would after scanning | Optional pre-rendered audio clip so browsing does not run code; side-by-side with the original’s MP3 |
| QR image download | Generated client-side from the payload as SVG and PNG at version 40-L; a full-screen “show to scan” mode for phone-to-phone sharing | Print-ready card layout from the printing thread |
| Scan help | Per-device instructions (iPhone Shortcut for Scan QR then Open URLs; Android raw-text scanners) and an installable Shortcut link |  |
| Submissions | Pull request adding one JSON file; a CI check validates metadata, payload size (at most 2,953 bytes) and that the payload decodes | Web form: paste payload or upload a QR photo (decoded in the browser), stored in a pending queue |
| Moderation | Nothing is public until merged; a Report link opens a GitHub issue | Moderator dashboard, takedown log |
| Licensing and attribution | Required fields: original title, composer, source link, license, arranger, and a statement that the submitter has the right to share it | License filter in the gallery |

Licensing is the riskiest part. Most tracker modules on archives such as The Mod Archive carry no explicit license, and game soundtracks like Katamari are commercially copyrighted. A code is a derivative arrangement, so hosting it publicly needs either permission or a license that allows derivatives. I suggest accepting only own work, public domain, or Creative Commons licenses that permit derivatives at launch, with a takedown contact. Covers of copyrighted music would stay in private decks. I am fairly confident on the copyright picture for the US (about 80%), but this is not legal advice, and registering a DMCA agent with the Copyright Office is worth doing before accepting third-party uploads.

## What the user story adds

Logan’s story (find a card, scan it offline, browse the site, print a deck, later install an app) changes the gallery from a grid of listings into a wall of cards. These requirements come from it.

| Requirement | How the site handles it | Depends on |
| --- | --- | --- |
| Each entry looks like the top of its printed card | Gallery tiles render the card’s nameplate or cover art from the same template the printing thread uses, so site and print never drift apart | Print decks thread: card layout |
| QR code unfolds under the nameplate | Hover on desktop, tap on touch; the QR is drawn from the payload on demand and stays scannable from a second phone |  |
| Applets with motion graphics or small games | The sandbox iframe is sized like a card face and gets pointer and keyboard input; canvas and Web Audio work inside it | Format thread: whether a visual layer is part of the format |
| Media session and cover art | The host page sets lock-screen metadata (title, artist, artwork) from the entry and relays play and pause to the applet by postMessage. Whether a sandboxed iframe can drive the Media Session API itself needs testing; I expect not in Safari | Format thread: where artwork lives (a 2,953-byte code holds at most a tiny SVG or a procedural image) |
| Print a sheet of many cards | A “print” basket: pick cards, get a print-ready page of cut-out cards | Print decks thread: sheet layout |
| Combine codes into a playlist by hand | The site shows each code’s text with a copy button and explains joining them in Notes | Format thread: a payload must tolerate being concatenated, or a playlist wrapper must exist |
| Card leads to the site | Each card prints a short text URL for the site in its nameplate or instruction line, not a second QR, which phones might read instead of the song, so the entry page is the landing spot for a found card | Print decks thread |
| Later app or PWA | The site can itself become the PWA (offline cache, saved scans, playlists), which overlaps with the dedicated player thread | Player thread |

## Security model

Every payload is arbitrary HTML and JavaScript written by a stranger, so the site must never run it in its own origin. The plan has three layers.

1. **Separate origin.** Previews load from a second host (for example a play subdomain) that holds no cookies, accounts or storage worth stealing.
2. **Sandbox and CSP.** That host serves one small page with a header like `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; media-src data: blob:`. It receives the payload by postMessage and renders it into a `srcdoc` iframe with `sandbox="allow-scripts"`, which inherits the CSP. The code can make sound but cannot fetch, beacon, open popups, submit forms or navigate the top page. A side benefit: a code that plays here provably works offline.
3. **Review.** Moderators still listen before merging, because a sandbox cannot catch a page that imitates a login screen for people who scan it on their phones outside the site.

Once the data format exists, the strongest check is structural: the validator accepts a payload only if its player matches a known, reviewed player version and only the score differs. That turns code review into data validation.

The draft data format ([format draft](https://claude.ai/artifact/Hku8yxhJWyLAciNLMKbszo), not yet approved) makes this simpler. A code holds a player stream and a separate payload; the player text is identical for every song of a codec version, so its hash is an allowlistable player ID. The site can decode the music with the reference decoder and play it in its own trusted player, with title, artist and cover art (derived from the card ID) feeding Media Session directly. Only optional applet code, such as motion graphics or games, would need the sandbox. Playlists need no wrapper: a player extracts every payload from pasted text by its prefix.

Browsers block top-level navigation to `data:` URLs from web pages (Chrome since 2017; I am confident for Chrome and Firefox, less sure about every Safari version), so the site cannot offer a plain “open this code” link. The in-page sandbox and the QR image are the two ways to play.

## Hosting options

Option A is the recommended start; option B is the natural upgrade and reuses the same static front end.

| Option | Submissions | Cost | Setup effort | Trade-offs |
| --- | --- | --- | --- | --- |
| A. Static site on GitHub Pages or Cloudflare Pages, entries in the repo | Pull request or GitHub issue form | $0 plus an optional domain (about $10 to $15 a year) | Low: a day or two to a working gallery | Submitters need a GitHub account; every entry is public in Git history |
| B. Cloudflare Pages plus Workers and D1 | Web form into a pending queue; moderator page | $0 on free tiers at hobby scale | Medium: auth for moderators, spam control | More code to own; free-tier limits change |
| C. Vercel or Netlify plus Supabase | Web form with Supabase auth and Postgres | $0 to start, about $25 a month at the first paid tier | Medium | Two vendors; more than this project needs now |

Free-tier figures are from memory as of mid-2026 and approximate. Both Pages hosts make the second, sandboxed origin easy: a second project on its own subdomain.

## Stack and entry model

Proposed stack: Astro building a fully static site, with entries as a content collection checked by a schema at build time. Small client scripts handle playback and QR work; no front-end framework is needed.

- **QR generation:** Nayuki’s qrcodegen (MIT), which handles version 40 at error-correction level L and outputs SVG.
- **QR decoding** (for the later upload-a-photo flow): zxing-wasm, which I expect to read dense version 40 codes better than jsQR. That is a guess to test with the existing PNGs.
- **CI:** a GitHub Action that runs the schema check, byte count and, later, the format validator on each pull request.
- **Workspace:** `~/git/qr-coda/site/`, with the sandbox page in `site/play/`.

Each entry is one file. The payload stays opaque, so the site does not depend on the data format.

```json
{
  "id": "elysium",
  "title": "Elysium",
  "original": { "title": "Elysium", "composer": "Jester", "source_url": "https://...", "license": "CC-BY-NC-SA-4.0" },
  "arranger": "logan",
  "encoder": { "name": "mod-to-qr", "version": "1.1" },
  "format": null,
  "tags": ["mod", "chiptune"],
  "notes_kept": 0.87,
  "payload": "data:text/html;base64,...",
  "preview_audio": "elysium-preview.opus"
}
```

The composer and license above are placeholders for illustration, not checked facts. `format` stays null until the data-format thread names versions; then the validator keys off it.

## Open questions and next steps

- [ ] Hosting and submission model: option A (static, pull requests) or option B (web form and database) for version 1
- [ ] Licensing policy at launch: permissive and own work only, or also covers of copyrighted music
- [ ] Domain name, and whether the site’s GitHub repository can be public
- [ ] Which existing codes seed the gallery (Elysium, Katamari, the synth demo), given the licensing answer

After those answers: scaffold the Astro site and sandbox page locally in `site/`, seed it with two or three entries, and preview it on your Mac before anything goes public.
