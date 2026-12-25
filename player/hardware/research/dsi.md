# Nintendo DSi as the floor device

Dec 24, 2026. Logan asked whether the DSi could be the floor device: work around its RAM, and close
the gap between a DSi synth and `format/ref/render.js`. He will test the camera on a real unit.

DSi in DSi mode: ARM946E-S at 133 MHz with no FPU, an ARM7 at 33 MHz, 16 MB of main RAM, two
640 x 480 Aptina MT9V113 cameras, and no Slot-2 for RAM expansion ([DSiBrew](https://www.dsibrew.org/wiki/Hardware)).
BlocksDS is the current homebrew SDK. Petit Computer mkII (DSiWare, 2012) read music programs from
its own QR codes with the DSi camera, but at what QR version is unknown.

## 1. RAM: an exact decoder in a compact layout

There is no memory mapping to lean on. The ARM946E-S has a protection unit, not an MMU, so there is
no demand paging. Random reads from the SD card cost about a millisecond, against tens of millions of
context lookups a card. So the decoder's whole context table must fit in RAM.

The table can be much smaller than the 24 MB the floor note assumes, and still exact.

- A context touched at most 3 times has a probability that is one of 15 fixed values (0.5, then 2,
  4 and 8 possibilities after one, two and three updates, computed with the same binary64 operations).
  It needs only its key and a few bits of history.
- Only contexts touched 4 or more times need their probability as a full 8-byte double.
- Keys are 64-bit hashes. With 2^20 buckets, the bucket index supplies 20 of the 64 bits, so a slot
  stores 44 bits of key and a 2-bit count, plus either the history bits or an index into a pool of
  doubles: about 9 bytes. A pool entry is 8 bytes.

Measured on the 18 draft 0.6 songs from the toolkit thread, decoded with that version's reference:

| Song | Score contexts | Touched 4+ times | Compact table |
|---|---|---|---|
| Liszt, Liebestraum | 967,339 | 56,897 | 9.6 MB |
| FF7, Aeris | 638,849 | 324,368 | 8.7 MB |
| Debussy, Arabesque | 719,937 | 32,548 | 7.1 MB |
| Doom 2, stage 1 | 548,042 | 62,358 | 5.7 MB |
| Katamari | 370,004 | 47,004 | 3.9 MB |
| Zelda | 31,354 | 5,807 | 0.3 MB |

(9-byte slots at 95% load, plus 8 bytes per pooled double. Packing slots into 7 bytes would cut
about 20%. The other 12 songs need 0.4 to 3.5 MB.)

That leaves the worst case the caps allow. A hostile or unlucky card could have all 1,048,576
contexts touched 4 or more times. That needs about 1,048,576 x (9 / 0.95 + 8) bytes, about 18 MB (16 MB with 7-byte slots),
and no real song comes close. A DSi homebrew should have about 13 to 14 MB free for the table, after
code, score buffers and audio. This is an estimate until it runs on a real unit.

So for the DSi to play every valid card, the context cap must come down to about **700,000 per
stream** (for example 720,896, which needs about 12.6 MB at worst). Of the 18 test songs, only Liszt
(967k) is over that, and Debussy's Arabesque (720k) is right at it. The toolkit thread
can measure what the lower cap costs them in notes.

## 2. Decoding speed

All binary64 math runs in software on the ARM9. Earlier measurement (`min-platform.md`): about
240 adds, 180 multiplies, 40 divides, 14 logs and 1 exp per decision. With ARM's hand-written
soft-float routines, I estimate 40,000 to 55,000 cycles a decision, so 0.3 to 0.4 ms at 133 MHz.
Precomputing `log` for the 15 fixed probabilities skips about 28% of the logs.

| Card | Decisions | Estimated decode on DSi |
|---|---|---|
| Zelda, Bach cello prelude | 8k to 9k | 3 s |
| Mozart K. 331, Duke Nukem | 39k to 46k | 12 to 18 s |
| Katamari, James Bond, Doom 2 | 157k to 189k | 50 to 75 s |
| Liszt | 277k | 85 to 110 s |
| FF7 Aeris | 796k | 4 to 5.5 min |
| Decision cap | 1,048,576 | 5 to 7 min |

Confidence: medium, within about 2x either way. Ways to soften it:

- Decode each card once, and save the decoded song (a few KB) to the SD card under its card ID.
  Replays then start at once.
- Show progress. The decoder knows its position, so it can draw a progress bar.
- A table-based `log` with fewer software multiplies, still within 1 ulp as the spec allows.
- A lower decision cap would bound the wait (250k would mean under 2 minutes), but it costs long
  songs. That's a separate choice from the context cap.

## 3. The synth

`render.js` is specified in binary64 with a binary32 buffer, and Bagatelle 6 allows renderers on
other math libraries to match "within the vectors' tolerance", which is not defined yet. Two results:

I tested 19 songs: the 11 classical sampler cards that parse under Bagatelle 0.2, the two 0.2 test
tunes, and 6 toolkit songs. (The sampler cards predate 0.2 and decode to the wrong notes, but they
are still fair synth inputs.)

**An exact C port** (`synth-c/synth.c exact`) matches `render.js` bit for bit on 14 of 19 songs. On
the other 5, 0.02 to 0.04% of samples differ by about 1e-15, from glibc's `pow`, `exp` and `sin`
against V8's. On the DSi this mode would be far too slow for real time.

**A fixed-point synth** (`synth-c/synth.c fixed`) is what the ARM9 can run per sample. It uses a
64-bit integer phase, Q15 wavetables, Q30 volume with a Q31 decay multiply, integer noise and
filter, and a table sine. Doubles are used only once per tick or note, where software floats are
affordable. Against `render.js`:

| Song set | SNR against the reference | Largest sample difference |
|---|---|---|
| 11 classical sampler cards | 83 to 86 dB | about 6e-5 |
| 0.2 test tunes | 80 and 90 dB | 3e-5 to 9e-4 |
| Songs with drums (Katamari, Doom 2, Duke Nukem, James Bond) | 68 to 73 dB | about 1e-3 |
| SMB, Zelda | 86 dB | 6e-5 |

For scale, 16-bit audio is about 96 dB. Two details mattered most:

- **The silence gate.** The reference stops a voice, and stops advancing its phase, once its volume
  drops under 1e-4. An integer volume crosses that threshold a tick early or late, which shifts the
  phase of every later note on that channel. That's inaudible, but it took two songs down to 10 to
  19 dB. The fix computes the reference's cutoff once per note, as a sample count.
- **A 64-bit phase.** A 32-bit phase drifts against the reference's double phase on long songs,
  which flips square-wave edges. That limited the test tune to 44 dB. A 64-bit phase brought it to
  90 dB.

Listening copies (40 s of Mozart and the 0.2 feature test, reference and fixed point) are in
`/mnt/project-files/player/dsi-synth/`.

**CPU.** Unoptimized, the fixed-point loop takes about 100 instructions per channel-sample on 32-bit
x86 (callgrind). A tuned ARM loop should take about 30 to 40 cycles. Real songs need 80k (Mozart) to
370k (James Bond, 32 channels) channel-samples a second, so about 2 to 11% of the ARM9. The cap case,
1.41M a second, needs 30 to 40%, so it should hold real time. Confidence: medium.

**Output.** Software rendering at 44.1 kHz into one hardware channel works: the DS sound timer gets
44,097 Hz, 0.1 cents flat. The DS mixer then resamples to its output rate, 32,768 Hz in DS mode, and
DSi mode may allow 47.6 kHz. How good that resampling sounds needs a real unit. A cheaper fallback
puts each voice on one of the DS's 16 hardware channels as a looped wavetable. That can't honor the
interpolation flag and steps the envelopes, so it would sound noticeably different.

## 4. What the spec would need for a DSi floor

1. **Lower the context cap** to about 700,000 per stream (Bagatelle 5), so the worst case fits about
   12 MB. Cost: the densest long songs, to be measured by the toolkit.
2. **Define the renderer tolerance** so a fixed-point synth like this one conforms. For example, at
   least 60 dB SNR against `render.js` on every vector. The silence gate must still follow the
   reference's 1e-4 rule exactly, because a gate that's off by a tick shows up as a phase difference.
3. **Optionally lower the decision cap**, if 5 to 7 minutes in the worst case is too long.
4. Update the floor note: about 12 MB of free RAM, with no FPU needed, but minutes to decode large
   cards on a 133 MHz soft-float CPU.

The camera remains the open question (see the earlier simulation: about 2.6 pixels per module at
best). Logan's test on a real unit decides it before any of this is worth changing in the spec.
