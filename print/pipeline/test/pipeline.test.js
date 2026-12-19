import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import * as midi from '../../../toolkit/pipeline/lib/midi.js';
import { splitCode, qrMatrix } from '../lib/qr.js';
import { diffuse } from '../lib/dither.js';
import { ascii } from '../../../toolkit/pipeline/encode.js';

const deck = new URL('../../decks/classical-sampler/', import.meta.url);

test('MIDI round trip keeps notes and sets tempo', () => {
  const m = midi.parse(fs.readFileSync(new URL('midi/satie.mid', deck)));
  const n = midi.noteStarts(m).length;
  const m2 = midi.parse(midi.serialize(midi.setTempo(m, 90)));
  assert.equal(midi.noteStarts(m2).length, n);
  assert.deepEqual(midi.tempos(m2).map(Math.round), [90]);
});

test('code splits into head and digits and fits a QR symbol', () => {
  const t = fs.readFileSync(new URL('codes/bach.uri', deck), 'utf8');
  const { head, digits } = splitCode(t);
  assert.ok(head.endsWith('%3E') && /^\d+$/.test(digits));
  const q = qrMatrix(t); assert.equal(q.size, 17 + 4 * q.version);
});

test('error diffusion preserves mean tone', () => {
  const w = 64, h = 64, g = new Float64Array(w * h).fill(0.3);
  const ink = diffuse(g, w, h, 'floyd'); const dark = ink.reduce((a, b) => a + b, 0) / ink.length;
  assert.ok(Math.abs(dark - 0.7) < 0.03, `dark fraction ${dark}`);
});

test('metadata is ASCII', () => { assert.equal(ascii('Åse’s Death'), "Ase's Death"); assert.equal(ascii('Für\u00a0Elise'), 'Fur Elise'); });
