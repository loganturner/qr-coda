# Settings (`--config file.json`)

Every key is optional. Times are in seconds of the song. Channels are numbered from 1, as printed by `inspect`.

```json
{
  "preset": "melody",
  "weights": {"bass": 1.6, "echo": 0.3},
  "sections": [{"from": 60, "to": 75, "weight": 2}, {"from": 200, "to": 230, "weight": 0.6}],
  "pins": [{"channel": 7, "from": 120, "to": 140}],
  "channel_weights": {"14": 1.8, "19": 0.4},
  "drop_channels": [20],
  "instruments": {"22": "mute", "14": "drum"},
  "title": "Space Debris",
  "labels": ["Play", "Again"]
}
```

## What gets kept

| Key | Default | Meaning |
|---|---|---|
| `preset` | `balanced` | Starting weights per role: `balanced`, `melody`, `rhythm`, `lush` |
| `weights` | from preset | Override a role: `drums`, `bass`, `lead`, `harmony`, `echo`. 1 is neutral, 2 is strongly protected, 0.5 is expendable |
| `sections` | none | Multiply the importance of a time range (1.5 if `weight` is left out) |
| `channel_weights` | none | Multiply the importance of a channel |
| `pins` | none | Never alter these notes. Leave out `channel` to pin everything in the range. Too many pins and the song cannot fit |
| `drop_channels` | none | Remove channels before anything else |
| `instruments` | automatic | Per instrument number: `mute`, or force `drum` or `tonal` when `inspect` guessed wrong. Rising noises (`swell`) are muted unless forced to `drum` |
| `start`, `end` | whole song | Use only this part. A shorter excerpt keeps more notes |

Roles are assigned note by note: *bass* is the lowest low-pitched voice, *lead* the most prominent remaining one, *echo* a quieter repeat of a note another channel just played, and *harmony* the rest. A channel can change role during the song.

## How it sounds

| Key | Default | Meaning |
|---|---|---|
| `max_voices` | 8 | Distinct pitched sounds, 16 at most. Fewer saves bytes for notes |
| `max_waves` | 5 | Distinct waveforms, 10 at most |
| `max_drums` | 10 | Distinct drum sounds, 27 at most |
| `wave_points` | automatic | 16 or 32 points per waveform; 32 is brighter |
| `interpolate` | automatic | `false` gives a buzzier, stepped wavetable; `true` a smoother one |
| `arps` | automatic | Fast arpeggio effects: `true`, `false` or `"auto"` |
| `vibrato`, `glide` | automatic | Vibrato on held notes, short pitch slides |
| `dynamics` | `true` | Follow swells on long notes. Turn off to save bytes |
| `regrid` | `true` | Subdivide slow-speed sections to line up with fast ones. Try `false` if a song with odd speed changes compresses badly |

When every note already fits, the build tries richer instruments on its own and keeps them if they measure better. Values set by the user are left alone.

## The page

| Key | Default | Meaning |
|---|---|---|
| `title` | none | Text above the buttons (plain ASCII; each character costs about half a byte) |
| `labels` | `["Play/Pause", "Restart"]` | Button text |
| `loop` | `true` | Repeat at the end |

## Command options

`--seconds N` sets optimizer time per pass (60; 15 is fine for drafts, beyond 120 rarely helps). `--rounds N` sets how many times thin spots are reweighted (1). `--warm file.state.npz` starts from an earlier result; it only works if the settings that shape sound are the same.
