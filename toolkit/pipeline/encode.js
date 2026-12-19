// Stage: MIDI -> QR Coda code text at codes/<id>.uri (committed), with the toolkit's midi-to-qr encoder
// (toolkit/encoders/midi-to-qr/midi2qr.js), in process. Owned by the toolkit; print/pipeline imports it.
//
// card.encode.grid: "auto" (default), "beat" or "time". Auto picks the 10 ms time grid when more than
// 0.5% of notes miss a 4-rows-per-beat grid (grace notes, 32nds, tuplets), which midi2qr's own beat-grid
// choice would otherwise round. card.encode.seconds: note-search time (default 60). card.encode.config:
// extra midi-to-qr config keys. card.meta.title / card.meta.artist go into the code (ASCII, <= 63 chars);
// by default they are the card's title and composer with accents removed.
import fs from 'node:fs';
import path from 'node:path';
import * as midi from './lib/midi.js';
import { here, DIR } from './lib/paths.js';
import { encodeMidi } from '../encoders/midi-to-qr/midi2qr.js';

export const ascii = s => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
  .replace(/\u00a0/g, ' ').replace(/[^\x20-\x7e]/g, '').slice(0, 63);

const ENCODER = ['encoders/midi-to-qr/midi2qr.js', 'encoders/midi-to-qr/midi.js', 'core/select.js', 'core/optimize.js', 'core/optimize.wasm', 'core/dsp.js', 'core/qr.js', 'codec01/codec01.js']
  .map(f => path.join(path.dirname(DIR), f));

export default {
  name: 'encode', scope: 'card', version: 2, code: here('encode.js', 'lib/midi.js'), keys: ['encode', 'meta', 'title', 'composer'],
  describe: 'MIDI to code text with toolkit midi-to-qr (codes/<id>.uri)',
  gaps() { return []; },
  inputs(card, ctx) { return [ctx.p('midi', card.id + '.mid'), ...ENCODER]; },
  outputs(card, ctx) { return [ctx.p('codes', card.id + '.uri')]; },
  async run(card, ctx) {
    const src = ctx.p('midi', card.id + '.mid'), e = card.encode || {}, buf = fs.readFileSync(src);
    const cfg = { title: card.meta?.title || ascii(card.title), artist: card.meta?.artist || ascii(card.composer), ...(e.config || {}) };
    let grid = e.grid || 'auto';
    if (grid === 'auto') grid = midi.offGrid(midi.parse(buf), 4) > 0.005 ? 'time' : 'beat';
    if (grid === 'time') Object.assign(cfg, { grid: 'time', row_ms: e.row_ms || 10 });
    fs.mkdirSync(ctx.b('encode'), { recursive: true }); const log = [];
    let res;
    try { res = await encodeMidi(buf, cfg, { seconds: e.seconds || 60, name: card.id + '.mid', say: (...a) => log.push(a.join(' ')) }); }
    catch (err) { throw new Error(`${card.id}: midi-to-qr failed: ${err.message}\n${log.slice(-6).join('\n')}`); }
    fs.writeFileSync(ctx.b('encode', card.id + '.report.json'), JSON.stringify(res.report, null, 1));
    fs.writeFileSync(ctx.b('encode', card.id + '.log'), log.join('\n') + '\n');
    const rep = res.report;
    fs.mkdirSync(ctx.p('codes'), { recursive: true });
    fs.writeFileSync(ctx.p('codes', card.id + '.uri'), res.text);
    return { grid: rep.grid, notesKept: rep.notes_kept, notesTotal: rep.notes_total, seconds: rep.seconds, version: rep.version, spareBytes: rep.spare_bytes, title: cfg.title, artist: cfg.artist };
  },
};
