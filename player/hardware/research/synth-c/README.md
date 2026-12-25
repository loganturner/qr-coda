# Bagatelle renderer in C (research)

Two renderers for Bagatelle 0.2 songs, used in `../dsi.md` to see how close a DSi-class CPU (no FPU)
can get to `format/ref/render.js`.

- `synth exact`: a line-by-line binary64 port of `render.js`.
- `synth fixed`: integer per-sample math (64-bit phase, Q15 wavetables, Q30 volume, integer noise and
  filter, table sine), with doubles only once per tick or note.

```sh
gcc -O2 -ffp-contract=off -o synth synth.c -lm
node song.mjs card.uri /tmp/song            # writes /tmp/song.txt and /tmp/song.ref.f32 (render.js)
./synth exact /tmp/song.txt /tmp/song.exact.f32
./synth fixed /tmp/song.txt /tmp/song.fixed.f32
node compare.mjs /tmp/song.ref.f32 /tmp/song.exact.f32 /tmp/song.fixed.f32
```

`song.mjs` reads cards in the package 0.7 / Bagatelle 0.2 layout. Output is mono float32 at 44,100 Hz.
Rendered songs are derivatives of the card, so keep renders of non-free cards out of the repository.
