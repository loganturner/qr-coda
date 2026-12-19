# player

Dedicated app or playback device for QR Coda cards (deliverable 5).

Status: on hold. The PWA and DIY jukebox come after the data format. Until then, this area only
checks that format v1 does not limit future players; those guarantees live in
`format/SPEC.md`, section 4.

- `PROPOSAL.md`: options compared (native iOS, PWA, hardware jukebox) and the planned order.
- `hardware/`: the hardware deck player (deliverable 6). `hardware/PROPOSAL.md` compares cheap chip platforms;
  `hardware/research/decoder-c/` is an exact C port of the codec 01 decoder.
