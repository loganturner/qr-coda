# Codec 01 reference encoder

Implements Bagatelle 0.2, codec 01 of the QR Coda package (`format/SPEC.md` draft 0.7 and
`format/bagatelle/BAGATELLE.md`):

- a 19-digit header `V C F S O E`
- a **settings stream** (metadata first, then every setting the renderer needs), digits 14 to `S`
- a **score stream**, digits `S` to `O`
- a **player stream** from `O`: this song's player text, with its settings written in as literals
- a loader in the URI head that reads `O`, decodes the player text and runs it

Each stream is its own arithmetic-coded run of digits. The browser player decodes only the score
stream; other players read the settings stream, then the score, and never run the page's code.

    node codec01.js song.json out/prefix        # writes prefix.head, prefix.digits, prefix.player.js; prints a JSON report
    node codec01.js song.json --pcm out.f32     # renders with the real player code (mono float32, 44.1 kHz)

`song.json` is what every front end (mod-to-qr, midi-to-qr) produces; the field list is at the top of
`codec01.js`. The report's `verified` is true only when all three streams decode back exactly: the
player text and score through the real loader and player, run as a browser would, and every settings
field through the loader's own decoder. `guard` is the closest any coding decision came to a rounding
boundary. The encoder keeps it at 1e-7 or more (package section 4) by re-encoding with a harmless change to
the stream that missed: gain one step lower (settings), channel order rotated (score) or a trailing `;`
(player).

The encoder also enforces what Bagatelle requires of a card. It checks every range in section 2 and
refuses a song outside them. It counts decoder contexts and binary decisions against the section 5 caps;
the shared core treats a song over a cap as not fitting, so the note search drops more notes. The page only has to sound like
the song (SPEC 3.3), so the player rounds tuning to 7 digits and gain to 3, and makes drum noise with a short LCG; its
PCM is close to `format/ref/render.js` but not identical. The settings and score streams stay exact. Metadata is NFC Unicode; the player text stays ASCII with `\u` escapes.
`--no-range-check` skips the range check, only for building must-reject test vectors.

Bagatelle 0.2 settings: a voice's optional 5th value is its vibrato depth digit (×0.055 semitones,
default 4, written only when the vibrato flag is set); `programs` with `programMode` 1 (per voice) or
2 (per channel, what midi-to-qr writes); `drumKeys` gives each drum a GM key (midi-to-qr uses each kit
drum's most common note). mod-to-qr writes neither yet.

## Playback output (SPEC 3.5)

The page plays the rendered buffer one of two ways, chosen per card (`output` in song.json):

- **element** (default when the song ends, or loops from the start): an HTML audio element playing a
  16-bit mono WAV of the buffer from a blob URL. iOS shows scrubbing and skip buttons on the lock screen.
  Costs about 80 bytes of compressed player over Web Audio.
- **webaudio** (default, and required, when the loop point is after 0): an `AudioBufferSourceNode` with
  `loopStart` and `loopEnd` both set, so the loop back to the loop point is seamless. No scrubbing on iOS.

Both set Media Session title and artist when the song has them, and neither sets position state. The
output is a property of the page only; the payload's song is the same either way.

The page follows SPEC 3.6: it shows "rendering", renders on load, then shows the title as a heading
with the artist and deck/card number below it. Element output adds the browser's own audio controls,
and Web Audio output adds one Play/Pause button. Zelda's player costs 912 B as element output, against
938 B with the old buttons and 856 B for the old Web Audio page. For phone-width layout the page adds a
`width=device-width` viewport meta tag (about 30 B). An earlier `zoom=4` on the body clipped iOS's native
audio controls.

## Fixed cost on Katamari (2026-12-18)

| | Bytes |
|---|---|
| Head (loader) | 578 |
| Player | 1,150 |
| Settings stream | 92 |
| Total, before any notes | 1,820 (the pre-format single-stream code: 1,603) |

A fully generic player, identical for every song, measured 1,370 bytes of player plus the same
settings (+430 over the pre-format code), which is why v1 uses tailored players.

Decodes and renders in Node and in headless Chrome. Not yet tested in Safari.
