# Minimum hardware for codec 01: what cheaper chips would cost

Dec 19, 2026. Logan asked whether there are low-loss ways to let cheaper chips (8 MB of RAM, no
double-precision hardware) play every card. Once format v1.0 ships, every future player must decode
codec 01, so whatever codec 01 needs is the floor for all hardware, for good.

Inputs: the 30 codes at hand (12 classical sampler cards, 17 MIDI test codes and Katamari from the
toolkit thread). Liszt's Liebestraum and FF7's Aeris theme are the worst cases.

## 1. What codec 01 needs today, exactly

- **RAM: about 24 MB for the decoder in the worst case.** SPEC 9a allows up to 1,048,576 contexts
  per stream. A tight exact layout stores each context as a 64-bit key hash, an 8-byte double and a
  2-bit count, about 16 bytes, in a hash table at 75% load: about 21 MB, plus the score and buffers.
  Streams decode one after another, so the settings stream's table is freed before the score's.
  The largest real song so far, Liszt, needs about 15 to 20 MB.
- **Math: IEEE doubles, and log and exp within about an ulp.** I tested how much slack there is.
  The C port, with every `log` and `exp` result randomly nudged up or down by one ulp (two thirds of
  calls), still decodes all 30 songs identically. The closest any decision came to a rounding boundary
  was 2.8e-8 (Debussy's Arabesque), well clear of the 1e-9 guard. A software double library with
  fdlibm's `log` and `exp` (Berkeley SoftFloat 3e plus openlibm, built for 32-bit x86) also decoded
  exactly. So any correct double implementation works, in hardware or software.
- **Work: up to 1,048,576 decisions** (SPEC 9a cap), each touching 14 contexts. Each decision costs
  about 240 double adds, 180 multiplies, 40 divides, 14 logs and one exp (counted on real songs).

## 2. Speed without double-precision hardware

On the generic C software-float library, the math alone is about 110,000 instructions per decision
(measured with callgrind on Zelda: 938M instructions for 8,433 decisions). Hand-tuned assembly
libraries are perhaps 2 to 3 times faster (an estimate). On a 240 MHz ESP32-S3, that is roughly:

| Card | Decisions | Generic soft float | Tuned soft float (estimate) |
|---|---|---|---|
| Small (Zelda, Bach) | about 9k | 4 s | 2 s |
| Typical classical card | 30k to 200k | 15 to 90 s | 5 to 40 s |
| Worst allowed (cap) | 1,048,576 | about 8 min | about 3 min |

The ESP32-P4 runs at 400 MHz, so it is about 1.7 times faster than that. A chip with hardware
doubles (any Cortex-A, or RISC-V with the D extension) does each operation in a few cycles. There
the C port's key formatting dominates, and a typical card should decode in a second or two
(an estimate, from x86 timings).

Confidence: high that soft-float chips take tens of seconds per typical card. The exact figure
depends on the library, within a factor of about 3.

## 3. Ways to fit 8 MB, measured

I replayed every song's decisions through alternative context models and compared ideal code length
with codec 01's (`model-variants/sim.mjs`). "Big songs" are the 15 with more than 200k contexts.

| Variant (a codec change unless noted) | Decoder RAM | Bits, all songs | Big songs, mean | Worst song | JS loader cost |
|---|---|---|---|---|---|
| Codec 01 as is | about 24 MB worst | 0 | 0 | 0 | 0 |
| Store each probability as float32 | about 18 MB worst | 0.00% | 0.00% | 0.00% | about 15 B |
| LRU cap, 262,144 entries | about 9 MB | +0.19% | +0.30% | +3.0% (FF7) | 60 B, but about 15 times slower in V8 |
| LRU cap, 131,072 | about 4.5 MB | +0.45% | +0.74% | +4.3% (FF7) | same |
| LRU cap, 65,536 | about 2.3 MB | +1.5% | +1.9% | +15.8% (Duke) | same |
| FIFO cap, 65,536 | about 2 MB | +2.5% | +3.4% | +17% (Duke) | about 45 B |
| Clear all at 262,144 | about 6 MB | +1.5% | +2.6% | +13.5% (FF7) | about 25 B |
| Clear all at 524,288 | about 12 MB | +0.27% | +0.47% | +6.4% (FF7) | about 25 B |
| Hashed table, 2^18 slots, buckets of 4 | about 1.8 MB | +0.28% | +0.47% | +4.4% (FF7) | about 150 to 170 B |
| Hashed table, 2^17 slots | about 0.9 MB | +1.3% | +2.2% | +18% (FF7) | same |
| Lower context cap only (encoder rule, no codec change) | 384k for 8 MB | 0 for most songs | | Long songs lose rows or channels | 0 |

Loader bytes are estimates of the extra JavaScript in the card's head, which is stored at 8 bits a
character. On Katamari, where the score gets about 1,125 bytes, 150 bytes is about 13% of the notes.
The LRU timing is measured: a Map-based LRU took 50 s on the Mozart card in Node, against 3 s for
codec 01, so a fast LRU in JavaScript needs a hand-built linked list and more bytes.

Float32 probabilities cost nothing in bits on any song (to two decimals), but they only take the
worst case from about 24 to 18 MB. That is not enough for 8 MB.

Every way to reach 8 MB either costs about 10% or more of the notes on the hardest cards (bytes in
the loader), or cuts long songs (a lower cap). Either way, soft-float chips would still take tens of
seconds per card.

## 4. What the cheap chips with more RAM cost now

| Board | Chip | RAM | Double FPU | Camera | Price |
|---|---|---|---|---|---|
| Milk-V Duo 256M | Sophgo SG2002 (Cortex-A53 or RISC-V C906) | 256 MB in package | Yes | 4-lane MIPI CSI | $7.99 |
| Luckfox Pico Mini | Rockchip RV1103 (Cortex-A7) | 64 MB in package | Yes | 2-lane MIPI CSI | about $10 to $14 |
| Raspberry Pi Zero 2 W | BCM2710A1 (Cortex-A53) | 512 MB | Yes | CSI (Pi cameras) | about $15 |
| Waveshare ESP32-S3-CAM-OV5640 | ESP32-S3 | 8 MB PSRAM | No | OV5640 included, amp and speaker | about $17 to $22 |
| Waveshare ESP32-P4-NANO | ESP32-P4 | 32 MB in package | No | MIPI CSI | from $19 |

The bare RV1103G1 chip lists at about $7.45 for one at LCSC. Chips with 64 to 256 MB in the package
cost about the same as an ESP32-S3 board, so the higher floor does not cost much money.

## Conclusion

Minimum target: **24 MB of free RAM for the decoder and a hardware double-precision FPU**. That
means a Cortex-A or RV64GC class chip, such as the Milk-V Duo, the Luckfox Pico or any Raspberry Pi.
The ESP32-P4 meets the RAM floor, but it is slow (tens of seconds a card). 8 MB microcontrollers are
not supported.

This needs no change to codec 01, so it costs no notes. Lowering the floor to 8 MB would cost the
hardest cards about 10% of their notes, or cut long songs, to save only a few dollars, and those
chips would still be slow. A future codec could target small chips with integer math. Old codec 01
cards would still need a capable player.
