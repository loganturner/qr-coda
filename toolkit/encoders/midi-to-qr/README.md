# midi-to-qr

Standard MIDI files to one self-playing QR code, through `../../codec01`. Note selection, the
optimizer and QR output are shared with `../mod-to-qr`, so set that up first (`scripts/setup.sh`),
plus `pip install mido`.

    python3 midi2qr.py inspect song.mid
    python3 midi2qr.py build song.mid -o out/name [--config c.json] [--seconds 60]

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
`title`, `artist`, `drop_channels` (MIDI channels 1-16), and mod-to-qr's `preset`, `weights`,
`sections`, `pins`.

Limits: no pitch bend, no reference rendering yet (so no similarity score), mono output.
