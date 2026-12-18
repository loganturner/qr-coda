# QR Coda

Music shared as scannable QR codes that play offline, from the code alone. No server, no app
store, no network: scan a code and the song plays.

## Deliverables

| # | Deliverable | Folder | Status |
|---|---|---|---|
| 1 | Toolkit for encoding and compressing existing music | [`toolkit/`](toolkit/) | Working encoder for tracker modules (`mod-to-qr`), research notes |
| 2 | A validated data format that balances compatibility, flexibility and rich features across playback methods | [`format/`](format/) | Draft spec |
| 3 | A physical printing format for sharing and collecting decks of cards | [`print/`](print/) | Proposal and scan-test tools |
| 4 | A public site to collect and preview community-created codes | [`site/`](site/) | Local prototype (Astro) |
| 5 | A dedicated app or playback device for the best experience | `player/` | Not started |

Each folder has its own README with setup and status. Each area is developed in its own
thread; keep changes inside your area's folder, and coordinate before editing another's.

## Non-free material

The repository is public. Copyrighted music that we don't have the right to redistribute must
never be committed. That includes the songs themselves **and everything derived from them**:
extracted scores, encoded QR payloads, rendered audio, preview images, cover art, and test PDFs
that carry real song data.

The convention:

- Put such files in a directory named `nonfree/` inside your area, for example
  `toolkit/nonfree/test-songs/` or `site/nonfree/entries/`. Every `nonfree/` directory, at any
  depth, is gitignored.
- Code and docs may refer to non-free files by path and may quote measurements from them (sizes,
  note counts, bit rates). Scripts should take the path as an argument or read it from
  `nonfree/`, so they still run for anyone who supplies their own copy.
- Anything a fresh clone needs in order to build or run its tests must be free: your own work,
  public domain, or openly licensed (record the license next to the file).
- `.gitignore` also lists a few legacy non-free paths until they move into `nonfree/`.

Before committing, check with `git status --ignored` that nothing non-free is staged.

## License

Code and documentation in this repository are released under the [MIT License](LICENSE).
Third-party music is not part of the repository and keeps its own copyright.
