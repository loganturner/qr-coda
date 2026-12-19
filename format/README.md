# QR Coda format

Status: package draft 0.7 and Bagatelle 0.2 (beta), 2026-12-19. Split into three documents at Logan's request, with the fixes from the 2026-12-19 spec audit (`/mnt/project-files/format-audit/`).

| File | What |
|---|---|
| [SPEC.md](SPEC.md) | QR Coda package format: the pasted text, header, streams, metadata, identity, page rules, bit budget |
| [bagatelle/BAGATELLE.md](bagatelle/BAGATELLE.md) | Bagatelle, the music codec (ID `01`): settings, score, model, synth, limits |
| [GUIDE.md](GUIDE.md) | Non-normative encoding and packaging suggestions, with measurements |
| `ref/` | Reference decoder (`decode.js`), renderer (`render.js`), canonical loader (`loader.js`); plain ES2020 |
| `validator/` | Validator library and CLI (`node validator/cli.mjs card.txt`), unit tests, fixtures |
| `vectors/` | Test cards (started) |
| `tests/` | Browser paste tests and iOS Media Session probes |
| [PROPOSAL.md](PROPOSAL.md) | The first design, superseded |
