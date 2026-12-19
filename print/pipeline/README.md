# Deck pipeline

Builds a printable QR Coda deck from music sources and portraits to a verified PDF. Node (ESM), one
module per stage, cached so only what changed rebuilds. Judgment calls (which pieces, portraits, crops,
typefaces) are gaps in `deck.json` that an agent fills by following `SKILL.md`.

    cd print/pipeline && npm install
    node cli.js stages                    # list stages
    node cli.js gaps ../decks/classical-sampler
    node cli.js build ../decks/classical-sampler [--stage art,card] [--card satie] [--force]
    node cli.js review ../decks/classical-sampler

## Stages

| Stage | In | Out | Notes |
|---|---|---|---|
| `score` | Mutopia .ly or a MIDI file | `midi/<id>.mid` | LilyPond in bubblewrap; `unfold`, `bpm` |
| `encode` | MIDI | `codes/<id>.uri` | `toolkit/encoders/midi-to-qr` in process; grid auto-picked from MIDI timing |
| `validate` | code | - | `format/validator` + `format/ref` metadata read-back |
| `portrait` | Commons title or file | `portraits/<id>.jpg`, `.mask.png` | Commons thumbnails only; mask via `lib/mask.js` (rembg's U²-Net models on onnxruntime-web, WebAssembly) |
| `art` | portrait | `build/art/<id>.png` | CLAHE, unsharp, Atkinson (or other) error diffusion, in JS |
| `card` | code, art, font | `build/cards/<id>.png` | layout module (`layouts/`) |
| `sheet` | cards | `<deck>.pdf`, `build/sheet-preview.png` | 1-bit 600 dpi image per page, exact size |
| `verify` | PDF | - | MuPDF + ZXing (both WebAssembly) decode every code at 600 and 300 dpi |
| `credits` | `provenance/` | `CREDITS.md` | |

A stage is a module exporting `{ name, scope: 'card'|'deck', keys, code, gaps(card), inputs(card, ctx),
outputs(card, ctx), run(card, ctx) }`. `keys` are the deck.json fields it depends on, `code` the pipeline
files whose edits should rebuild it; `runCached` (lib/deck.js) skips a stage when those, its input files
and its outputs are unchanged. To change a step, edit or replace its module; to add one, write a module
and put it in `STAGES` in `cli.js`.

Layouts are separate (`layouts/index.js`): a card layout (size, margins, nameplate, code box) and a sheet
(page, grid, crop marks). A deck picks them by name, so a new card size is a new module, not an edit.

## Deck folder

    deck.json        cards and every decision (the only file you edit by hand)
    midi/ codes/     generated, committed (codes are what gets printed)
    portraits/       source images and masks, committed (public domain)
    provenance/      where each source came from and its license, committed
    CREDITS.md       generated
    <deck>.pdf       generated, committed
    build/           everything else; gitignored

## Requirements

Node 20+ and `npm install` (qrcode, fontkit, resvg, pdf-lib, sharp, mupdf, zxing-wasm, onnxruntime-web). External tools,
only for the stages that need them: `lilypond` + `convert-ly` + `bwrap` (score, from Mutopia), `git`
(Mutopia checkout, cached in `~/.cache/qr-coda/mutopia` or `$MUTOPIA_DIR`). The music stages need
`npm install` in `toolkit/` too.

Portrait masks (only when a card has `mask: "auto"` and no committed mask) download the model once, about
175 MB, from rembg's GitHub release into `$QRCODA_MODELS`, else `$U2NET_HOME`, else `~/.u2net` (rembg's
cache, so an existing download is reused). The file is checked against a pinned SHA-256. Masks match
rembg's within about 1 gray level on average (edges differ slightly from resampling); ~5 s each.

The music stages (`score`, `encode`, `validate`) are owned by the toolkit and live in `toolkit/pipeline/`;
`cli.js` imports them from there.
