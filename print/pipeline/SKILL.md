---
name: qr-coda-deck
description: Make or revise a printable QR Coda card deck with print/pipeline - choose pieces, sources, portraits, crops and typefaces (the judgment steps), then build and verify the PDF. Use when asked for a new deck, new cards, or changes to a deck's music, art or type.
---

# Making a QR Coda deck

The pipeline (`print/pipeline`, Node) does every mechanical step: score to MIDI, MIDI to code, validation,
portrait download, dithering, layout, PDF, decode check and credits. It stops wherever a choice needs
taste or research and lists it as a gap. Your job is to fill those gaps in `deck.json`, look at the review
sheets, and iterate.

## Loop

1. `node cli.js new ../decks/<deck> --name "<Deck name>" --format v0.6 --cards id1,id2,...` (or edit an existing deck.json).
   Every judgment field starts as `"?"`.
2. `node cli.js gaps ../decks/<deck>`: each line names the card, field and what to decide. Fill them in.
3. `node cli.js build ../decks/<deck>`: runs only what changed. A build stops with exit code 2 while gaps remain.
4. `node cli.js review ../decks/<deck>` and look at `build/review/masks.png`, `art.png`, `nameplates.png`, and
   `build/sheet-preview.png`. Fix crops, mirroring, masks, type; rebuild.
5. Done when `verify` passes and the review sheets look right. Commit deck.json, midi/, codes/, portraits/,
   provenance/, CREDITS.md and the PDF (build/ is ignored).

## The judgment calls

**Pieces (card text, `score`).** Public domain compositions only (published before 1931 for the US), and
note data that is itself free: Mutopia Project scores marked CC0 or Public Domain are the default
(`node cli.js find-score <ComposerDir>`, e.g. `SatieE`, lists titles, instruments and licenses; skip
CC-BY-SA unless the deck can carry attribution, skip entries with "no \midi block" unless you add one).
Aim for a range of eras, forms and instruments. Prefer pieces whose whole score fits: short pieces, or
ones with repeats. Check the encode stage's `notesKept/notesTotal`; if a piece drops notes, pick a shorter
movement or excerpt rather than ship a gutted code (keeping every note is the project's top priority).

**Tempo (`score.bpm`).** Set only when the source has no metronome mark (LilyPond then plays 60 per
quarter; the score stage's meta shows `tempos`). Choose what good recordings use; give the number per
quarter note even in compound meters.

**Repeats (`score.unfold`).** `true` plays repeats as written. Leave `false` only if the source already
unfolds them for MIDI (`\unfoldRepeats` in its midi score) or the code runs out of room.

**Portrait (`portrait.commons`).** A public domain painting, engraving or photograph of the composer on
Wikimedia Commons. `node cli.js find-portrait ../decks/<deck> <id> "Category:Portraits of <Name>"` makes a
numbered contact sheet. Prefer: a recognizable likeness, head large enough to crop, already turned toward
the viewer's left, plain background. The stage refuses anything not marked public domain.

**Facing (`portrait.mirror`).** The face must turn toward the text (viewer's left). Judge by where the nose
points relative to the midpoint of the eyes, or which cheek shows more: if the broader side of the face is
on the viewer's left, the sitter faces right, so mirror. Frontal faces stay as they are. Mirroring is fine
for art; the credits note it.

**Mask (`portrait.mask`).** `"auto"` removes the background (U²-Net, in-process; same models as rembg). Use `"none"` (oval vignette) when the
background is a dark painted field the sitter's clothes merge into; look at `masks.png` (background shows
light gray) and switch if the mask cut off hair, a face edge or kept the background. `maskModel: "u2net"` or
`"isnet-general-use"` sometimes does better on old prints. If the mask clips an ear or hair, add it back with
`maskAdd: [[cx, cy, rx, ry]]` (ellipses in source-image fractions). `"oval"` keeps the whole picture
inside a crisp oval frame, for painted portraits whose background can't be separated.

**Crop (`portrait.crop`).** `[left, top, right]` as fractions of the image; the bottom follows from the art
box's aspect. Pixels are one code module, so the art is only 66-78 pixels wide: frame the head closely
(face about half the width), with a little collar and air above the hair. If the head looks small in `art.png`, narrow left/right. Tone knobs if a face goes muddy:
`gamma` (below 1 lightens), `white` (highlight cap, default 0.86), `clahe` (local contrast, default 2),
`kernel` (`atkinson` default; `stucki`/`jarvis` for softer mid-tones), `contrast` (stretch percentiles,
default `[0.5, 99.5]`; `[2, 98]` helps faded photographs).

**Typeface (`type`).** From the composer's time and place, legible at 6-10 pt in black on a home printer.
Fonts live in `print/pipeline/fonts/<family>/` with their OFL.txt and an entry in `fonts/FONTS.json`
(add new ones from github.com/google/fonts the same way). Variable fonts take axes:
`{"file": "bodonimoda/BodoniModa[opsz,wght].ttf", "wght": 500, "opsz": 11}`. The card stage refuses a font
missing a glyph the text needs. In `nameplates.png`, check that names don't crowd the portrait and that
nothing is too thin to print.

**Text (`composer`, `title`, `note`).** As the piece is commonly known; Unicode is fine on the card (the code
gets an ASCII copy, overridable with `meta.title` / `meta.artist`). `note` holds catalogue number or parent
work and year. Use a no-break space (`\u00a0`) to keep words like "E minor" together.

## Rules that are not judgment calls

Every printed code works offline (no URL codes); every card shows the format version (`deck.format`, e.g.
"v0.6") while the spec is pre-1.0; codes must decode from the PDF (`verify`); third-party non-free material
never goes in a deck (use a `nonfree/` folder, which is gitignored).
