# Encoding and packaging guide (non-normative)

Suggestions for tools that make QR Coda cards, and the measurements behind them. The rules are in [`SPEC.md`](SPEC.md) (package) and [`bagatelle/BAGATELLE.md`](bagatelle/BAGATELLE.md) (codec). Nothing here is required.

## Playback output

A card's player can play the rendered buffer two ways. The choice belongs to the player; the payload is the same either way.

| | Web Audio (`AudioBufferSourceNode`) | Element (HTML audio element playing a 16-bit WAV from a blob URL) |
|---|---|---|
| Loops | Seamless, including back to a mid-song loop point | Whole song only |
| iOS lock screen | Play/pause, title, art | Also scrubbing and skip buttons |
| Cost | Baseline | About 80 to 130 bytes of player more |

Use Web Audio when the loop point is after the start (most game music); the package requires a seamless loop there. Use the element for songs that end or loop from the start, where scrubbing matters more (Logan, 2026-12-19). Don't jump back to a loop point on the element's `ended` event: it leaves about 0.5 s of silence and confuses the iOS display.

## Default page

For cards without an applet (Logan, 2026-12-19):

1. The title as a heading, with the artist and deck/card number below it.
2. Element output: the browser's native audio controls, added when rendering finishes. Their play button supplies the tap that browsers require, so render on load and show a short status until then (the toolkit uses an hourglass, written as the `\u231b` escape, which costs fewer bytes than a word).
3. Web Audio output: the same heading and one play/pause button. Set `navigator.audioSession.type = 'playback'` where it exists, so iOS plays with the silent switch on; the element plays through it already, so element pages can skip that line.
4. A `width=device-width` viewport meta tag, written from the player (inside the compressed player costs less than the uncompressed head). Don't use CSS `zoom`: on iOS it clips the native audio controls.

That is the plain default. With spare bytes, see below.

## Spare bytes and what a card can be (Logan, 2026-12-19)

- **Musical expressivity comes first.** Spend bytes on notes, voices and ornaments before anything else.
- **Then be creative with the page.** If a card has bytes left over, give it a page UI that complements the song: a visualizer, animated art, lyrics, liner notes, a toy. The player may carry this itself, or it may go in an applet; either way it must not change the sound (SPEC 3.3).
- **A card doesn't have to be "a song".** A package that meets the spec can be a video, a game, a utility, anything. It can show the QR Coda brand, and every supported player plays it as music from its settings and score streams, whatever the page does. The page itself must still offer plain play (SPEC 3.3): render the song unchanged on load and keep a visible control that plays it. A game can then remix or adapt the music during play from the same data, and the validator checks the plain render.

## Sounds like (Logan, 2026-12-20)

A card's player only has to sound like its song (SPEC 3.3), so it may round literals, use cheaper math, or drop steps nobody can hear. The validator compares the page's buffer with `ref/render.js` and warns, without failing the card, when:

- the length differs by more than 0.5 %;
- the envelope correlation (Pearson, RMS over 2,048-sample frames) is under 0.9;
- the overall level differs by more than 3 dB.

These numbers are a starting point, to be refined by listening. Pass them and still listen: a wrong pitch or a missing voice can hide inside a good envelope. Players outside the page (apps, hardware) are held to Bagatelle's renderer rules instead.

## Lock screen and Control Center on iOS (measured 2026-12-19)

Probe pages and Logan's results are in `tests/media-session/`.

- Set `navigator.mediaSession.metadata` with the title and artist: about 60 bytes of code plus the strings. Text and art show with either output.
- Cover art: an SVG `data:` URL with `width` and `height` set to 512, or iOS draws it small and blurs it. About 50 bytes of code plus the art's path data. A canvas PNG also works and costs about 20 bytes more.
- Don't spend bytes on `setPositionState`. With Web Audio, iOS offers no scrubbing and updates the display only when it is reopened or paused.
- Web Audio's `loopStart` does nothing unless `loopEnd` is also set.

## Fitting more notes

- The fixed cost on Katamari is about 1,820 bytes: head 578, player 1,150, settings 92. Everything else is score.
- No known coder fits the full Katamari score (paq8px reaches 4,145 bytes; the whole code holds about 2,956), so encoders drop notes. See `toolkit/research/size-survey/report.md`.
- Trimmed players, carrying only the ornaments a song uses, would save 0 to 60 bytes on typical songs (arpeggio 42, glide 35, interpolation 16, vibrato 16 on Katamari). Not worth a test matrix yet.
- Keep encoder runs deterministic, and re-encode with a harmless change when a decision lands within 1e-7 of a rounding boundary.

## Getting cards to people

- iOS: Camera shows "No usable data" for a `data:` code. Take a photo, long-press the code in Photos, copy, paste into Safari's address bar. Works offline. Print that instruction on the card.
- Chromium blocks `data:` navigations from links, `window.open` and redirects, so scanner apps' "Open" buttons likely fail. Pasting into the address bar is the route to test on Android.
- Playlists: a dedicated playlist card (codec `00`, a player and no song) or an app that takes codes one at a time. Joined URLs don't work (8,192-character limit).

## Worth testing

- iOS Lockdown Mode reportedly disables Web Audio. Element-output players that render into a plain `Float32Array` instead of `new AudioBuffer` might still play there.
- Render time on phones: a 12-minute, 32-channel card would take tens of seconds. Show progress, or render the first seconds first.
- Embedding cards in other pages needs `sandbox="allow-scripts"` and no strict CSP, because the loader uses inline `onload` and `eval`.
