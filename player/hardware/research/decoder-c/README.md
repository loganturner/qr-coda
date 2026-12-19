# Codec 01 decoder in C (experiment)

A C port of `format/ref/decode.js` (settings and score streams), to check that a non-JS decoder can
match the reference exactly and to measure how much state it needs. See `../../PROPOSAL.md`.

    gcc -O2 -o dec dec.c -lm
    node crosscheck.mjs ../../../../print/decks/classical-sampler/codes/*.uri   # prints same/DIFF per code

Result on 2026-12-19 (x86, glibc libm, Node 22): identical scores on all 32 codes tried, the 12
classical sampler cards here plus 20 non-free codes from the toolkit thread.

Contexts are stored as 64-bit FNV-1a hashes of their JavaScript array-to-string keys (SPEC 6a) in an
open-addressing table of 2^21 slots. The key strings are built with snprintf, which is slow; a device
build would hash key parts directly.
