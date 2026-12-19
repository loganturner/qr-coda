# midi-to-qr

Standard MIDI files to one self-playing QR code, through `../../codec01`. JavaScript (Node 20+, or
a browser later); note selection, the optimizer and QR output are in `../../core`. Run `npm install` in
`toolkit/` first.

    node midi2qr.js inspect song.mid
    node midi2qr.js build song.mid -o out/name [--config c.json] [--seconds 60]

Writes `name.uri` (the code text), `name.png`, `name.player.js`, `name.report.json` and, with ffmpeg,
`name-preview.mp3`. As a module: `encodeMidi(bytes, cfg, {seconds, rounds, name, say})` returns
`{text, head, digits, player, report, preview()}`.

This replaced the Python `midi2qr.py` (2026-12-19). The port builds the same song cell for cell on the
test files, and codes that keep every note come out byte-identical. When notes must be dropped the
search is random and time-bounded, so results vary by a few percent between runs (Joplin's Maple Leaf
Rag: 847 of 2,473 notes kept vs 872 with the native build, in 122 s vs 187 s).

How a MIDI file becomes a score:

- **Timing.** Notes go on a beat grid (4 to 24 rows per beat, the coarsest that places them well). The
  tempo map becomes a few linear tempo ramps, loosened from 15 to 80 ms of drift until there are at most
  40, since each costs about 7 bytes. Files played in rather than sequenced use 20 ms rows instead.
- **Lanes.** Each MIDI channel is split into monophonic lanes, at most 32 in total. The sustain pedal
  lengthens notes; a decaying voice frees its lane after about 1.2 s.
- **Sound.** Each General MIDI family (program / 8) maps to a wavetable and a decay; drums use a fixed
  11-piece kit. Velocity, channel volume and expression become 8 levels of 3 dB.
- **Roles and programs** are written into the song stream as the format asks.

Config keys: `start`, `end` (seconds), `grid` (`beat` or `time`), `row_ms`, `timing_tolerance`,
`title`, `artist`, `output` (`element` or `webaudio`, see codec01's README), `drop_channels` (MIDI channels 1-16), and mod-to-qr's `preset`, `weights`,
`sections`, `pins`.

Instrument order breaks ties by decay (the Python version used set order, which varied by run).

Limits: no pitch bend, no reference rendering yet (so no similarity score), mono output.
