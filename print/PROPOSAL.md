# Printable QR music decks: proposal (draft, 2026-12-18)

Status: proposal only. Nothing is committed until Logan picks a direction and the
scan test (`qr-card-scan-test.pdf`, in project files) has results.

## Constraints that drive everything
- One song = one version-40 QR (177 x 177 modules), level L, ~2,953 bytes.
- QR spec quiet zone is 4 modules. The encoder's PNGs carry 8; in print, plain
  white card stock around the code counts as quiet zone.
- Total square needed = 185 modules (code + 4-module quiet zone each side).

## Module size (the key number)
| Module | Code width | Source / note | Confidence it scans casually on a recent iPhone |
|---|---|---|---|
| 0.254 mm (3 px @300 dpi, 6 dots @600) | 45.0 mm | fits a business card | ~50-70%, needs steady hand ~8-12 cm |
| 0.296 mm (7 dots @600) | 52.4 mm | | ~70-80% (guess) |
| 0.339 mm (4 px @300, 8 dots @600) | 60.0 mm | | ~80-90% (guess) |
| 0.396 mm | 70.1 mm | GS1 minimum X-dimension for retail POS scanning | high, but that rule is for cheap scanners at speed |
| 0.423 mm (5 px @300) | 74.9 mm | | high |

All confidences are geometry-based guesses; the scan test replaces them.
Macro lens (13 Pro+, all iPhone 16/17) helps close-focus; the 14/15 Pro main
camera can't focus closer than ~20 cm without it.

## Card size options
| Size | Short side | Max module, home 600 dpi | Max module, 300 dpi raster service (code inside ~3 mm safe area) |
|---|---|---|---|
| Business 3.5 x 2 in | 50.8 mm | 0.254 | 0.254 |
| Poker 2.5 x 3.5 in (63.5 x 88.9) | 63.5 mm | 0.339 (tight) / 0.296 comfortable | 0.254 (0.339 = 60 mm exceeds the 57.5 mm safe area) |
| Tarot 2.75 x 4.75 in (70 x 121) | 69.9 mm | 0.339 | 0.339 |
| Square 3.5 in (89 mm) | 88.9 mm | 0.423 | 0.423 |

Finding: consumer card printers (e.g. MakePlayingCards) take 300 dpi raster
uploads with ~3 mm bleed and ~3 mm safe area. That pipeline quantizes modules to
0.254 / 0.339 / 0.423 mm, and on poker size only 0.254 fits safely.

## Update after Logan's user story (2026-12-18)
- Users print letter sheets at home and cut cards out by hand or trimmer, so
  print-service limits matter less; hand-cut tolerance (~1 mm) matters more.
- One face holds everything: nameplate (cover art + title) on top, code below,
  one-line scan instructions. The nameplate doubles as the site thumbnail, and
  the code "unfolds" beneath it on the site.
- A card found in the wild must explain itself. Risk: iOS Camera has been
  reported to reject data: URIs, so the first scan may need a Shortcut install
  (internet once) or another scanner. Control B on the test sheet checks this.
  - No-setup path (Logan tested 2026-12-17): take a photo with Camera, open it in
    Photos, long-press the code, Copy, paste into a new Safari tab. Works with
    no Shortcut and no internet. Card instructions should print this as 4 tiny
    steps, with the Shortcut as the faster option for repeat use.
- Candidate formats (edge-to-edge grid, shared cut lines, crop marks):
  - A: poker 63.5 x 88.9 mm, 0.296 mm modules (7 dots @600), 9 per letter sheet,
    ~4 mm side margins, ~25 mm nameplate. Fits standard sleeves.
  - B: 66 x 100 mm, 0.339 mm modules (8 dots @600), 6 per letter sheet,
    ~3 mm side margins, ~30 mm nameplate. Non-standard size.
  - Poker at 0.339 mm is out: it leaves ~1.7 mm per side, too tight for hand cuts.

## Recommended direction (pending scan results)
- Card: tarot-ish tall card (70 x 120 mm) if 0.339 scans well and 0.254 doesn't;
  poker if 0.296 at home is enough and decks are home-printed. Poker sleeves,
  boxes and binders are the most standard, which matters for "collecting".
- Code on its own face, nothing else on it except a thin label strip; title,
  credits and scan instructions on the other face (or in the strip on tall cards).
- Stock: smooth matte/uncoated white, black only. Avoid linen/embossed finishes
  (texture is close to module size) and glossy laminate/penny sleeves (glare).
  Matte sleeves only. (Confidence ~70%; test it.)

## Card layout (info face)
- Song title, artist/composer, arranger/encoder, source + license.
- Deck name, card number "3 / 12", format version, short checksum/ID.
- Scan instructions: one line + small QR to a help page or Shortcut install.
- Duration, genre/era, playback notes (e.g. "drops 2 drum notes").

## Deck organization
- A deck = an album or curated set; 8-20 song cards plus:
  - Title card: deck name, curator, track list, site URL as printed text only.
  - Instructions card: how to scan, with an easy small QR that is itself an
    offline data: URI (e.g. a short jingle) to practice the scan path.
- Rule (Logan, 2026-12-18): every printed code works offline. No URL-only QR
  codes anywhere on a card; links are printed text.
- Cards numbered within a deck; deck ID shared with the site so a printed deck
  can be previewed or reprinted.
- Output: a print-ready PDF per deck in two flavors: home (letter sheet, 600 dpi
  aligned, crop marks, duplex-registered back) and service (per-card PNGs at the
  printer's dpi with bleed).

## Open questions for Logan
1. Scan test results: which cards read, with which iPhone, at what distance?
2. Home printing, print-on-demand service, or both?
3. Is a non-standard card size acceptable, or is poker size a requirement?

## Look and feel (Logan, site thread, 2026-12-18)
- Theme: textured letterpress, pastel colors, "looks like physical cards". On the
  site the code sits under a folded bottom edge and unfolds in 3D on hover.
- Metadata probably not printed on the card; it lives on the site.
- Print implications:
  - Pastel color and simulated paper texture only in the nameplate. The code area
    stays flat black on plain white, with no texture, tint or gradient in the
    quiet zone. (Contrast loss at 0.3 mm modules is a real risk; ~80% confidence.)
  - The scan instructions line stays on the card, because a card found in the
    wild has to explain itself.
  - Option to test: a physical fold (tent/flap card), where the nameplate flap
    folds down over the code, mirroring the site's unfold animation.

## Logan's direction (2026-12-18, 3:31 PM CT)
- Site adapts to the print card; print leads.
- Size: hoping business-card width (50.8 mm) works; poker (63.5 mm) at most.
- Nameplate art MUST (tentative):
  1. Display the song name or an abbreviation.
  2. Not encroach on the data QR code's margin.
  3. Be legible printed in black ink on a home printer.
  4. Match the code's background color (white everywhere or black everywhere).
- Nameplate art SHOULD (recommended, not required):
  1. Chiptune-type songs: 1-bit or few-bit palette, pixels equal to module size.
  2. Leave a non-printed margin equal to the one around the code.
- Notes from Claude:
  - Black-everywhere means a reversed (light-on-dark) QR. Whether iOS reads
    reversed v40 codes is unverified; home printers also spread black ink into
    0.25 mm white modules. Needs its own scan test before it's allowed.
  - At 0.254 mm, one-module pixels make a 5x7 font only 1.8 mm tall. Suggest
    "pixels an integer multiple of the module size" so names stay legible.

## Card size target (Logan, 2026-12-18, 3:37 PM CT)
- Max is credit card (2.125 x 3.375 in); target the area shared with a business
  card (2 x 3.5 in): 2 x 3.375 in. iOS reads reversed codes (Logan confirmed),
  so black-everywhere stays allowed pending tests/qr-card-scan-test-reversed.pdf.
- v40 at 0.254 mm (6 dots @600): code 45.0 mm, ~2.9 mm white/black either side.
- Letter sheet, cards abutting (shared cut lines), portrait 4 x 3 = 12 cards:
  - Exact 2 x 3.375 in: 5 vertical + 4 horizontal = 9 cuts.
  - Fast-cut option for white cards: 2.125 in pitch fills 8.5 in exactly, grid
    flush to top edge -> 3 + 3 = 6 cuts, cards come out credit-card size with
    the same 2 x 3.375 design centered. Needs code >= printer's unprintable
    margin (~4.2 mm typical) from the paper edge: 4.5 mm here, tight.
  - Black cards can't use paper edges (printers don't print to edge): 9 cuts.
  - Landscape 2 x 5 = 10 cards also takes 9 cuts, so portrait wins.
