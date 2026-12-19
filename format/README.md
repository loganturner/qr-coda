# QR Coda data format

Status: SPEC.md draft 0.6. Direction accepted by Logan on 2026-12-18. Validator checks structure, header and bit budget; the reference decoder is in progress.

Proposal: [PROPOSAL.md](PROPOSAL.md) (superseded first design; SPEC.md is current)

Planned layout once agreed:

- `SPEC.md` normative spec (profiles, payload header, codecs, reference renderer)
- `ref/decode.js` reference decoder, plain portable JS (browsers, Node, JavaScriptCore)
- `schema/song.schema.json` JSON Schema for a decoded song
- `validate` CLI: PNG or scanned text in, report out
- `vectors/` frozen test codes with expected song and audio hashes
