// Stage: MIDI -> QR Coda code text at codes/<id>.uri (committed), through the toolkit's midi-to-qr
// encoder (toolkit/encoders/midi-to-qr, Python; owned by the toolkit). This stage only chooses its
// settings and records what it reports.
//
// card.encode.grid: "auto" (default), "beat" or "time". Auto picks the 10 ms time grid when more than
// 0.5% of notes miss a 4-rows-per-beat grid (grace notes, 32nds, tuplets), which midi2qr's own beat-grid
// choice would otherwise round. card.meta.title / card.meta.artist go into the code (ASCII, <= 64 chars);
// by default they are the card's title and composer with accents removed.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as midi from '../lib/midi.js';
import { REPO } from '../lib/deck.js';

export const ascii = s => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
  .replace(/\u00a0/g, ' ').replace(/[^\x20-\x7e]/g, '').slice(0, 64);

export default {
  name: 'encode', scope: 'card', version: 1, code: ['stages/encode.js'], keys: ['encode', 'meta', 'title', 'composer'],
  describe: 'MIDI to code text with toolkit midi-to-qr (codes/<id>.uri)',
  gaps() { return []; },
  inputs(card, ctx) { return [ctx.p('midi', card.id + '.mid'), path.join(REPO, 'toolkit/encoders/midi-to-qr/midi2qr.py'), path.join(REPO, 'toolkit/codec01/codec01.js')]; },
  outputs(card, ctx) { return [ctx.p('codes', card.id + '.uri')]; },
  async run(card, ctx) {
    const src = ctx.p('midi', card.id + '.mid'), e = card.encode || {};
    const cfg = { title: card.meta?.title || ascii(card.title), artist: card.meta?.artist || ascii(card.composer), ...(e.config || {}) };
    let grid = e.grid || 'auto';
    if (grid === 'auto') grid = midi.offGrid(midi.parse(fs.readFileSync(src)), 4) > 0.005 ? 'time' : 'beat';
    if (grid === 'time') Object.assign(cfg, { grid: 'time', row_ms: e.row_ms || 10 });
    const cfgFile = ctx.b('encode', card.id + '.config.json'); fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 1));
    const prefix = ctx.b('encode', card.id);
    try {
      execFileSync('python3', [path.join(REPO, 'toolkit/encoders/midi-to-qr/midi2qr.py'), 'build', src, '-o', prefix, '--config', cfgFile],
        { stdio: ['ignore', 'pipe', 'pipe'], timeout: 900000 });
    } catch (err) { throw new Error(`${card.id}: midi2qr failed\n${err.stderr?.toString().slice(-2000)}`); }
    const rep = JSON.parse(fs.readFileSync(prefix + '.report.json', 'utf8'));
    if (!rep.verified) throw new Error(`${card.id}: encoder could not verify its own decode`);
    fs.mkdirSync(ctx.p('codes'), { recursive: true });
    fs.copyFileSync(prefix + '.uri', ctx.p('codes', card.id + '.uri'));
    return { grid: rep.grid, notesKept: rep.notes_kept, notesTotal: rep.notes_total, seconds: rep.seconds, version: rep.version, spareBytes: rep.spare_bytes, title: cfg.title, artist: cfg.artist };
  },
};
