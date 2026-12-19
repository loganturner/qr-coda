# Agent instructions for QR Coda

QR Coda shares music as QR codes that play offline from the code alone. See `README.md` for the
deliverables. This file is the shared guide for any coding agent working here; `CLAUDE.md` is a
symlink to it.

## Layout and ownership

| Folder | Area |
|---|---|
| `toolkit/` | Encoders and compression research for existing music |
| `format/` | The shared data format spec |
| `print/` | Printable card decks and scan tests |
| `site/` | Community gallery and in-browser preview (Astro) |
| `player/` | Dedicated app or playback device (not started) |

Each area is worked on by its own agent session, often at the same time in this same checkout.

- Stay inside your area's folder. Ask before editing another area's files or shared root files
  (`README.md`, `AGENTS.md`, `.gitignore`, `LICENSE`).
- Each area's README holds its setup, status and conventions. Keep it current when you change
  how the area works.

## Languages

- Write code in JavaScript/TypeScript, or in a language compiled to WebAssembly. Most of our
  tooling will eventually run in a web browser.
- Normal exceptions: an irreplaceable library with no JS/WASM equivalent, bare-metal performance
  needs, or work whose point is to target a native platform. Keep such code behind a small
  interface (files in, files out) so it can be ported or swapped later.

## Non-free material (the repository is public)

- Third-party songs, and everything derived from them (scores, QR payloads, renders, previews,
  cover art, PDFs with real song data), go in a `nonfree/` directory inside your area, such as
  `toolkit/nonfree/`. Every `nonfree/` directory is gitignored.
- Code and docs may name non-free files by path and quote measurements from them. Scripts take
  the path as an argument or look in `nonfree/`, so others can supply their own copy.
- Whatever a fresh clone needs to build or run tests must be free: own work, public domain, or
  openly licensed with the license recorded next to the file.

## Committing

- Commit and push after each large chunk of work (a working feature, a finished experiment, a
  spec revision) unless you have been told otherwise. Small steps can wait for the next chunk.
- Other sessions share this working tree and index. Stage and commit only your own files, by
  path (`git add <paths>` and `git commit -- <paths>` or `git commit` after checking
  `git diff --cached --stat`). Never use `git add -A`, `git commit -a`, `git stash`,
  `git checkout -- .`, `git reset --hard` or `git clean` here, since they can sweep up or destroy
  another session's work.
- Before every commit, run `git status --ignored` and check that nothing non-free is staged.
- Pull with `git pull --rebase` before pushing if the push is rejected. Never force-push `main`.
- The GitHub repository uses SHA-256 object format. Clone it rather than running `git init`;
  a new local repo needs `git init --object-format=sha256`.
- Commit messages start with the area, as in `site: ...` or `toolkit: ...`.
