# Dedicated QR music player: options

Dec 18, 2026. Status: on hold. Logan put the PWA and jukebox behind the format work; format v1 choices that affect players are in format/SPEC.md section 4.

## Why a dedicated player

Today every code carries its own player: a \~560-byte arithmetic-decoder loader plus the synth source, out of 2,953 bytes in a version 40-L code. I have not measured the synth source per song; my estimate is that loader plus synth take 1 to 1.5 KB, so roughly a third to half of each code. A player that ships the synth itself frees that space for notes. On dense songs like Katamari, that is the difference between dropping a third of the notes and dropping few or none.

A dedicated player can also do things a data: URI page cannot:

- Better instruments: a built-in sample bank (sampled drums, pads, voices) referenced by ID, instead of one waveform with a decay. Stereo and panning.
- Real scanning: no Shortcuts workaround, and tuned for dense version 40 codes.
- A collection: a library of scanned songs, decks, playlists, gapless play.

## Options

|  | Native iOS app | PWA | Hardware device |
| --- | --- | --- | --- |
| Scanning | Vision / VisionKit, strongest on dense codes; raw payload bytes available (`payloadData`, iOS 17+) | No BarcodeDetector in Safari; needs a WASM decoder on camera frames, weaker on version 40 | Pi camera + zbar/quirc; ESP32 cameras are marginal for 177-module codes |
| Opening from Camera app | Universal link opens the app directly | Opens a Safari tab, not the installed PWA | n/a: hold card under it |
| Audio | AVAudioEngine, background play, lock screen and Now Playing, AirPlay | Web Audio; background play when locked is unreliable on iOS | I2S DAC + speaker |
| Library | SwiftData + iCloud sync | IndexedDB; home-screen apps are exempt from Safari’s 7-day eviction | Local storage, no UI beyond buttons |
| Platforms | iPhone, iPad, Mac (same SwiftUI target) | Everything with a browser | One box |
| Cost / friction | $99/yr developer account, App Review | None; instant updates | BOM about $40 to $80 plus enclosure; hardware iteration |
| Code reuse | Run the shared JS decoder and synth in JavaScriptCore | Same JS core, shared with the community site | Port decoder to C, or run it on a Pi with Node |
| Effort to a good v1 | Medium | Low | High |

Confidence on the platform facts: high for Vision and AVAudioEngine; about 70% that Safari still lacks BarcodeDetector by the time we ship (WebKit bug is open); medium on the iOS PWA background-audio and Camera-handoff limits.

## Recommendation

Build the player in two pieces on one shared JavaScript core: an installable PWA that grows out of the community site, and a DIY party jukebox. A native iOS app is a later upgrade, not the first build.

Logan’s user story sets the priorities:

- Cards must play with nothing installed, so self-contained codes stay the primary format. The player adds convenience (saved scans, smooth playlists, sharing); it is not what makes a card work. That weakens the case for lean player-only codes.
- The person reaches the player through the community site, which already needs the decoder, synth, Media Session integration and cover art. A PWA is that same site saved to the Home Screen, so most of its code is shared.
- The jukebox is explicitly wanted: people at a party drop their own cards into a queue.

The shared core is the decoder and synth in plain portable JS. The encoder and decoder share a predictive model, and any divergence breaks every code, so one implementation runs everywhere: the site, the PWA, the jukebox, and later a native app through JavaScriptCore.

### Phase 1: PWA player

- Library of saved scans, with cover art and metadata from the code.
- Playlists: build from saved cards, reorder, loop, gapless playback. Accept a pasted blob of several codes (from Notes, as in the story) and split it into tracks.
- In-app scanning with a WASM QR decoder. Main risk: dense version 40 codes at phone-camera resolution. I will test this early on real printed cards before committing.
- Media Session API for lock-screen title, art and controls.

### Phase 2: DIY jukebox

- Raspberry Pi Zero 2 W or Pi 4, Pi Camera Module 3 pointed down at a tray, small I2S amp and speaker. Rough parts cost $60 to $100 (estimate, prices not checked yet).
- Drop a card on the tray: it scans, chimes, and joins the queue. Buttons for skip and pause; optional phone view of the queue on the local network.
- Runs the same JS core under Node or a headless browser.
- Deliverable is build instructions plus an image or install script, not a product.

### Later: native iOS app

Worth building if PWA scanning proves weak on dense codes, or if background playback and Camera-app handoff matter enough. It would wrap the same JS core.

## What this needs from the data format

These go to the data format thread as player requirements.

1. A short magic prefix and a version byte, so the player can tell a QR Coda code from any other code and pick the right decoder.
2. The score bitstream independent of its wrapper, so the same bytes can sit in a self-contained data: URI or in a lean player-only code.
3. Format v1 is standalone data: URIs only, so every printed code works offline with nothing installed (Logan’s decision). The player reads the score out of those same codes.
4. Decoders frozen per version, and the player keeps every past version, so old cards keep playing.
5. Instruments referenced by bank ID and version, so the lean profile can use the app’s sample bank.
6. Small optional metadata: title, artist or source credit, deck and card number.
7. Pasted codes split cleanly into a playlist: find each data:text/html prefix and take the digit run after the loader’s closing %3E.
8. A content hash or ID for de-duplicating the library.

## Open questions for Logan

- Whether PWA plus jukebox first, native iOS later, is the right order.
- None beyond the order of work: lean and linked codes are out for v1.
- Whether a domain for https-wrapped codes and universal links is on the table.
