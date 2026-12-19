# Hardware deck player: platform proposal

Dec 19, 2026. Status: proposal, nothing bought or built. Deliverable 6: a cheap box that scans a
printed QR Coda card and plays it offline. The app/PWA is a separate deliverable.

## What the box has to do

1. **Scan** a version 40-L code printed at 0.254 mm modules (about 47 mm square with quiet zone,
   on a 2 x 3.375 in card). A phone takes about 10 s on these (print thread's test, 2026-12-19).
   A box can do better because it controls distance, focus and light: a fixed tray or slot, a
   fixed-focus lens set for that distance, and an LED ring. About 4 pixels per module needs about
   750 px across the code, so a 2 to 5 MP sensor is plenty.
2. **Decode** the settings and score streams exactly as `format/ref/decode.js` does. One wrong
   bit garbles the rest of the song, so this part must match bit for bit, in IEEE doubles.
3. **Render** the codec 01 synth to mono 44.1 kHz. This part need not be bit-exact (SPEC 9 allows
   a renderer within tolerance), so it can use 32-bit floats and lookup tables.
4. **Play** through a small amp and speaker, with play/pause and skip buttons. A queue of
   scanned cards is cheap to add once one card plays.

The page's own JavaScript is never run: SPEC section 4 already guarantees that everything is data.

## Measured on 32 real codes (2026-12-19)

I ported the codec 01 decoder to C (`research/decoder-c/`, about 80 lines). It reproduces the
reference decoder's score exactly on all 32 codes I have: Katamari, Duke and Zelda, the 17 MIDI test
codes and the 12 classical sampler cards. That was with glibc's `log` and `exp` on x86, against V8.

| | Typical card | Worst case seen | Which song |
|---|---|---|---|
| Model contexts created (score stream) | 50k to 360k | 967k | Liszt, Liebestraum (23 ch, 11,719 rows) |
| Bit decodes | 10k to 200k | 796k | FF7 Aeris (32 ch, 22,565 rows, about 20 min) |
| `Math.log` calls | 0.1M to 2.8M | 11.1M | FF7 Aeris |
| Decode time, reference JS in Node (x86) | 0.1 to 3 s | 11.8 s | FF7 Aeris |
| Decode time, C port (x86, untuned) | 0.07 to 1 s | 4.0 s | FF7 Aeris |
| JS heap while decoding (Node) | 77 to 90 MB | 193 MB | Liszt |

Most contexts are seen once (Liszt: 867k of 967k), but a decoder can't know that ahead of time, so
it keeps them all. In C, a 64-bit key plus the double and a count is 17 bytes, about 25 to 30 MB for
Liszt in a hash table; a tighter layout that stores the double only for contexts seen 3 or more times
gets that to about 15 to 17 MB. The score itself is small (stored as note events).

What this means:

- **Embedded JavaScript on a microcontroller is out.** The reference decoder needs up to about
  200 MB of JS heap. Engines that fit an MCU (XS, Espruino, QuickJS on a big MCU) would run out of
  memory on large songs and be very slow. A C port is small and now proven exact.
- **Memory decides the chip, not CPU.** Anything with 32 MB or more of RAM can decode every code I
  have seen. 8 MB (ESP32-S3 with PSRAM, RP2350 with PSRAM) can't, unless the format caps contexts.
- **Double precision matters for speed.** Chips with a hardware double FPU (any Cortex-A) will
  decode a typical card in roughly a second or two. Chips with only single precision (all
  Espressif cores, Cortex-M33 without RP2350's coprocessor) must emulate doubles in software. My
  estimate, not measured: 2 to 15 s for a typical card on a 400 MHz ESP32-P4, and over a minute for
  FF7.

## Options

Prices are list prices found 2026-12-19, for one unit.

| | A. Linux camera SoC | B. ESP32-P4 microcontroller | C. Raspberry Pi Zero 2 W | D. Small MCU + scanner module |
|---|---|---|---|---|
| Example | Luckfox Pico Mini (Rockchip RV1103, 64 MB) or Pico Pro/Max (RV1106, 128/256 MB) | Waveshare ESP32-P4-NANO (32 MB PSRAM in package) | Pi Zero 2 W (512 MB) + Camera Module 3 | RP2350 or ESP32-S3 + UART QR scanner (GM65 class, Waveshare module E) |
| Board | about $10 to $14 (Mini), $38 (Max) | from $19 | about $15 | $5 to $10 |
| Camera | SC3336 3 MP, MIPI CSI, under $10 | MIPI CSI camera, about $10 to $15 | Camera Module 3, about $25 | scanner module about $15 to $30, decodes itself |
| Double FPU | Yes (Cortex-A7, 1.2 GHz) | No (single only) | Yes (Cortex-A53) | No (RP2350 has a double coprocessor) |
| RAM for decode | Enough on all | Enough, tight on Liszt-size songs | Plenty | Not enough without a format cap |
| QR v40 decoding | quirc or zbar on Linux; camera ISP | quirc (Espressif component) on PSRAM frames, slower | zbar, proven | Unknown: modules rarely state version 40 or 2,900-byte output support |
| Audio | RV1106 has a built-in audio codec; otherwise an I2S amp ($3 to $6) | Waveshare board has a speaker header | I2S amp | I2S amp |
| Boot to ready | a few seconds (Linux) | under a second | 10 to 20 s | under a second |
| Parts cost, rough | $25 to $35 | $35 to $45 | $50 to $60 | $30 to $50 |
| Main risk | Rockchip SDK is rough; small community | Decode speed with soft doubles | Cost, boot time | v40 support unknown, RAM |

Confidence: high on the RAM and FPU facts and on option C working; medium on prices; low on how
well the cheap scanner modules handle version 40 (no datasheet I found states it).

## Recommendation

**Prototype on option A, a Luckfox Pico (RV1103 or RV1106) with the SC3336 camera, running a C port
of the decoder and synth.** It is the cheapest box that has both enough RAM and a hardware double
FPU, and its camera pipeline (MIPI CSI with an ISP) is built for this. Keep the C core behind a
small interface (digits in, PCM out) so it can move to an ESP32-P4 later if instant-on and battery
life matter more than decode speed.

**Runs on boards people already own.** The core is plain C with only libm, behind digits in and
PCM out. Around it, every Linux board uses the same pieces: quirc or zbar for the QR, V4L2 for the
camera, ALSA for sound. So one program builds for a Raspberry Pi (any model from the Zero 2 W up), the
Luckfox, or a laptop with a USB webcam. Only the camera setup differs (libcamera on Pi Camera modules,
Rockchip's own on the Luckfox; a USB webcam works the same everywhere). A Pi can also run the reference
JavaScript decoder in Node, as a cross-check. The ESP32-P4 is the one target that would need its own
camera and audio code; the core still compiles there.

So the order is: develop and test on a Pi or laptop with a USB webcam, which costs nothing for most
hobbyists, then make the cheap build on the Luckfox.

Plan, each step small:

1. Finish the C core: decoder (done, exact) plus the codec 01 synth in floats, checked against
   the reference renderer's PCM within tolerance. All in this repo, no hardware needed.
2. Benchmark the C decoder under emulation for ARMv7 and RISC-V soft-float, to replace my speed
   estimates with numbers before buying anything.
3. With your go-ahead, buy one Luckfox Pico board and camera (about $25 total) and test scanning
   the classical sampler cards in a fixed tray.
4. Then the enclosure: a slot the card drops into, LED light, two buttons, a speaker.

## Minimum target platform

Research in `research/min-platform.md` (2026-12-19). Every future player must decode codec 01 once
v1.0 ships, so codec 01's needs are the permanent floor: **about 24 MB of free RAM for the decoder
and a hardware double-precision FPU** (Cortex-A or RV64GC class: Milk-V Duo 256M at $8, Luckfox Pico,
any Raspberry Pi). The ESP32-P4 meets the RAM floor but takes tens of seconds a card. Fitting 8 MB
microcontrollers would cost the hardest cards about 10% of their notes, or cut long songs, and those
chips would still be slow, so I recommend not supporting them.

## What the format and toolkit need to guarantee

Sent to the format and toolkit threads on 2026-12-19. The format thread adopted all four in SPEC
section 9a (commit c12e371): at most 1,048,576 contexts per stream (mixer weights included) and
1,048,576 binary decisions per payload, binary64 with `log`/`exp` within 1 ulp, a causal synth summed
channel 0 first, and clamping to -1..1. Every code measured so far fits the caps (Liszt 967k
contexts). A lower cap for 8 MB chips is open if I measure what it costs in notes.

1. **A cap on decoder state and work**, checked by the encoder: at most N contexts per stream and
   at most M bit decodes, so a device knows how much RAM it needs. This also helps phones, where
   FF7 takes about 12 s and Liszt about 200 MB of heap.
2. **The math the decoder may rely on**: IEEE doubles plus `log` and `exp` within an ulp or so, with
   the encoder's 1e-9 guard. Test vectors should include large songs.
3. **Streaming render**: the synth stays causal and per-sample, summing channels in channel order,
   with no pass over the whole buffer (such as normalization), so a device renders as it plays.
4. **Clipping defined**: the page's WAV output writes `b[i] * 32767` with `setInt16`, which wraps
   around on samples beyond full scale instead of clipping. The spec should say samples are clamped
   to -1..1, and the toolkit should check whether any song exceeds it.
