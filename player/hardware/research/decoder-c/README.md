# Codec 01 decoder in C (experiment)

A C port of `format/ref/decode.js` (settings and score streams), to check that a non-JS decoder can
match the reference exactly and to measure how much state it needs. See `../../PROPOSAL.md`.

    gcc -O2 -ffp-contract=off -o dec dec.c -lm
    node crosscheck.mjs ../../../../print/decks/classical-sampler/codes/*.uri   # prints same/DIFF per code

Result on 2026-12-19 (x86, glibc libm, Node 22): identical scores on all 32 codes tried, the 12
classical sampler cards here plus 20 non-free codes from the toolkit thread.

Contexts are stored as 64-bit FNV-1a hashes of their JavaScript array-to-string keys (SPEC 6a) in an
open-addressing table of 2^21 slots. The key strings are built with snprintf, which is slow; a device
build would hash key parts directly.

Build with `-ffp-contract=off`: fused multiply-add changes the rounding of some model operations
(the 2026-12-19 spec audit found GCC fusing four of them under `-march=haswell`). Never use
`-ffast-math` or x87 extended precision.

It enforces the SPEC 9a caps as it decodes: it rejects a payload (exit code 2) at the first context
past 1,048,576 in a stream, at the first decision past 1,048,576, or when a stream reads more than 6
digits past the end, as `format/ref/decode.js` does. Without the context check, a hostile card can
fill the table (the audit built one with 4.15M contexts under the decision cap). The decision count
covers the settings and score streams only, because this port doesn't decode the player stream.
