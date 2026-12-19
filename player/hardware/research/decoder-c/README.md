# Bagatelle decoder in C (experiment)

A C port of `format/ref/decode.js`: the package header and metadata (SPEC draft 0.7) and the
Bagatelle 0.2 settings and score streams (`format/bagatelle/BAGATELLE.md`). It checks that a non-JS
decoder can match the reference exactly, and measures how much state it needs. See `../../PROPOSAL.md`
and `../min-platform.md`.

    gcc -O2 -ffp-contract=off -o dec dec.c -lm
    node crosscheck.mjs ../../../../format/vectors/*.uri ../../../../format/validator/fixtures/*.uri

`crosscheck` passes when the C port prints the same score as the reference, or both reject the card.
On 2026-12-19 it passed on all three 0.7 test cards: `test-tune`, `large-15x65535` (4.6 s here, 11 s
for the reference) and `bad-tempo` (rejected). Before the 0.7 layout it matched the reference on 32
draft 0.6 codes: the classical sampler cards and 20 non-free codes from the toolkit thread. Those
codes no longer decode, because their header is 14 digits.

Build with `-ffp-contract=off`, because fused multiply-add changes the rounding of some model
operations. The 2026-12-19 spec audit found GCC fusing four of them under `-march=haswell`. Never use
`-ffast-math` or x87 extended precision.

Like the reference, it stops with exit code 2 the moment a card breaks a rule:
- A stream needs more than 1,048,576 contexts, or the settings and score need more than 1,048,576
  decisions in all (BAGATELLE 5). This port doesn't decode the player stream.
- A stream reads more than 6 digits past the end of the payload.
- Metadata holds a control character or an invalid Unicode scalar.
- A setting is out of range: C x T, tempo, length, loop, waves, voices, drums or gain. These are checked
  before the score is decoded.
- A score cell names a voice or drum that isn't in the settings.

Contexts are stored as 64-bit FNV-1a hashes of their JavaScript array-to-string keys, in an
open-addressing table of 2^21 slots. That is twice the cap, so a probe always finds a free slot.
The key strings are built with snprintf, which is slow; a device build would hash the key parts directly.

Bagatelle 0.2 (2026-12-19) added vibrato depth per voice, a programs mode and GM drum keys. The
port reads them, but the test cards were still in the 0.1 layout when it was updated, and they don't
use those fields, so the new fields are untested until the fixtures are regenerated.
