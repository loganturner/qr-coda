# QR Coda data format

Status: SPEC.md draft 0.1 (standalone profile only, per Logan 2026-12-18). No code yet.

Proposal: https://claude.ai/artifact/Hku8yxhJWyLAciNLMKbszo

Planned layout once agreed:

- `SPEC.md` normative spec (profiles, payload header, codecs, reference renderer)
- `ref/decode.js` reference decoder, plain portable JS (browsers, Node, JavaScriptCore)
- `schema/song.schema.json` JSON Schema for a decoded song
- `validate` CLI: PNG or scanned text in, report out
- `vectors/` frozen test codes with expected song and audio hashes
