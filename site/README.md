# QR Coda community site

Static gallery of community QR music codes (deliverable 4). Proposal and decisions:
https://claude.ai/artifact/DbZJ5rr6bwMFbE5HBsEAom

Status: local prototype. Not hosted anywhere yet.

## Run it

```sh
cd site
npm install
npm run dev      # http://localhost:4321, drafts included
npm run build    # production build in dist/, drafts left out
```

## How it works

- **Entries** are JSON files in `src/content/entries/` (and `nonfree/entries/`, below), one per code, checked against the schema
  in `src/content.config.ts` at build time. `payload` is the exact text in the QR code and stays
  opaque, so the site does not depend on the data format yet.
- **Gallery tiles** (`src/components/Card.astro`) look like the top of a printed card; the QR
  unfolds on hover or tap. The nameplate is a placeholder until the print decks thread's shared
  card template exists. Cover colors come from a SHA-256 of the payload.
- **QR images** are generated at build time at error-correction level L. A payload that does not
  fit a version 40 code fails the build, which doubles as the submission check.
- **Playback**: the entry page loads `public/play/index.html` in an iframe and posts it the
  payload. That page renders the payload in a `srcdoc` iframe with `sandbox="allow-scripts"`. Its
  Content Security Policy is inherited, so the code can play sound and draw but cannot make
  network requests (tested: fetch is refused, origin is opaque). The host page sets Media Session
  metadata (title, artist, placeholder artwork).
- **Non-free entries** live in `nonfree/entries/`, which Git ignores. They and any entry marked
  `"draft": true` show in `npm run dev` only, never in a production build. Elysium and Katamari
  are kept there because they arrange third-party music.

## Before going public

- Serve `public/play/` from its own origin and build with
  `PUBLIC_PLAY_ORIGIN=https://play.example.org`. Same-origin playback is fine locally but gives no
  isolation from the site.
- Add a CI workflow at the repository root that runs `npm ci && npm run build` in `site/` on pull
  requests.
- Settle the licensing policy, domain and repository visibility.

## Submitting (planned)

Open a pull request that adds one JSON file to `src/content/entries/`. Required: `title`,
`original` (title, composer, license, ideally `source_url`), `arranger`, `rights_statement`, and
`payload`.
