# Classical sampler deck

Twelve public domain pieces on one US Letter sheet of 2 x 3.375 in cards, black ink only. Every code
plays its piece offline in a browser and keeps every note of the score. The cards carry `v0.6`, the
format draft the codes were built against; they are pre-1.0 samples, not a release.

Printable sheet: `classical-sampler.pdf` (print at 100% / Actual Size, cut on the marks: 5 vertical
and 4 horizontal cuts). Sources and licenses: `CREDITS.md`.

| Card | Notes kept | Length | Timing grid | QR version | Module | Code width |
|---|---|---|---|---|---|---|
| Purcell, What Power Art Thou | 1400 / 1400 | 3:09 | beat | 32 | 7 dots (0.296 mm) | 43.0 mm |
| Bach, Prelude in C, BWV 846 | 549 / 549 | 2:20 | beat | 30 | 7 dots (0.296 mm) | 40.6 mm |
| Handel, La Réjouissance | 570 / 570 | 0:45 | beat | 32 | 7 dots (0.296 mm) | 43.0 mm |
| Mozart, Rondo alla Turca | 2700 / 2700 | 3:25 | 10 ms | 38 | 6 dots (0.254 mm) | 42.9 mm |
| Beethoven, Für Elise | 1041 / 1041 | 2:35 | 10 ms | 33 | 6 dots (0.254 mm) | 37.8 mm |
| Chopin, Prelude in E minor | 600 / 600 | 1:48 | 10 ms | 32 | 7 dots (0.296 mm) | 43.0 mm |
| Grieg, Åse's Death | 721 / 721 | 3:36 | beat | 32 | 7 dots (0.296 mm) | 43.0 mm |
| Tchaikovsky, Neapolitan Dance | 885 / 885 | 1:29 | beat | 31 | 7 dots (0.296 mm) | 41.8 mm |
| Satie, Gymnopédie No. 1 | 455 / 455 | 3:33 | beat | 31 | 7 dots (0.296 mm) | 41.8 mm |
| Sousa, The Stars and Stripes Forever | 2514 / 2514 | 3:31 | beat | 35 | 6 dots (0.254 mm) | 39.9 mm |
| Joplin, The Entertainer | 2621 / 2621 | 4:13 | beat | 35 | 6 dots (0.254 mm) | 39.9 mm |
| Debussy, Clair de lune | 1494 / 1494 | 4:53 | beat | 38 | 6 dots (0.254 mm) | 42.9 mm |

## Card layout

Follows `print/PROPOSAL.md` ("Card size target", "Logan's direction") and `format/SPEC.md` draft 0.6:

- 2 x 3.375 in, portrait, 4 x 3 on a Letter sheet with shared cut lines; crop marks only in the page
  margin.
- White everywhere, black only. The code is at the bottom, centered in a 43 mm box. Its modules are a
  whole number of 600 dpi printer dots: 7 (0.296 mm) where the version fits, else 6 (0.254 mm, the
  proposal's business-card size). Each code is the smallest QR version that holds it, so most get the
  larger module.
- One 3.9 mm unprinted margin runs around the card and between nameplate and code. The code's own quiet
  zone (13 to 25 modules, well over the 4 required) is inside its box, so the nameplate never reaches it.
- Nameplate: composer, piece, and catalogue/year in a period typeface on the left; the composer's
  portrait on the right, turned to face left (Bach, Mozart, Beethoven and Debussy are mirrored; Chopin
  and Joplin face front in every public domain image found). Portraits are 1-bit: background removed
  (rembg masks, committed as `portraits/*.mask.png`), CLAHE local contrast, highlights capped so faces
  keep an edge, then Atkinson error diffusion at 3 dots (200 dpi) per pixel. The pixel grid is finer
  than the code's modules on purpose: the module-sized-pixel suggestion was for chiptune art, and at
  0.3 mm a face is only about 60 pixels wide.
- Strip under the nameplate: the no-setup scan path (photo, Photos, long-press, Copy, paste into
  Safari), the card number, and the format version.
- No URL QR codes and no site link yet (no domain exists); the site can be added as printed text.

Typefaces, chosen for each composer's time and place: IM Fell English (Purcell, Fell types c. 1670s),
UnifrakturMaguntia (Bach, German Fraktur), Libre Caslon (Handel, London 1720s+), Libre Baskerville
(Mozart, 1757), Bodoni Moda (Beethoven, Bodoni 1798), GFS Didot (Chopin, Paris), Playfair Display
(Grieg), Old Standard (Tchaikovsky, late 19th-century Modern), Federo (Satie, Jugendstil), Rye (Sousa,
American wood type), Elsie (Joplin), Cormorant Garamond (Debussy, French Garamond revival).

## Rebuilding

    pip install numpy pillow segno opencv-python-headless fonttools img2pdf pymupdf zxing-cpp
    python3 build.py --verify      # out/classical-sampler.pdf, out/cards/*.png; decodes every code at 600 and 300 dpi

To regenerate the codes from the scores (only needed if the encoder or format changes):

1. Clone https://github.com/MutopiaProject/MutopiaProject (commit f0ea248 used), then for each line of
   `tools/pieces.txt`: `tools/build_mid.sh <checkout>/ftp <work> <name> <path> [unfold]`. LilyPond runs
   inside bubblewrap because it no longer has a safe mode.
2. Mozart, Satie and Debussy have no metronome mark in the source, so LilyPond defaults to 60 bpm:
   `tools/retempo.py in.mid out.mid <bpm>` with 126, 66 and 66.
3. `python3 ../../../toolkit/encoders/midi-to-qr/midi2qr.py build midi/<name>.mid -o <out>/<name> --config midi/<name>.config.json`,
   then copy `<name>.uri` into `codes/`. Mozart, Beethoven and Chopin use the 10 ms time grid in their
   config because grace notes, 32nds and sextuplets fall off a 4-rows-per-beat grid.
4. Check each with `format/validator` (`node cli.mjs codes/*.uri`); all twelve pass draft 0.6.
