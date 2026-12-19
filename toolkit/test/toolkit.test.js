import test from 'node:test';
import assert from 'node:assert';
import { encodeMidi, fitRuns } from '../encoders/midi-to-qr/midi2qr.js';
import { r24, bands, similarity } from '../core/dsp.js';
import { runWasi } from '../core/wasi.js';

// a tiny MIDI file: one track, C major scale, quarter notes at 120 bpm
function scale() {
  const ev = [];
  for (const n of [60, 62, 64, 65, 67, 69, 71, 72]) ev.push(0, 0x90, n, 100, 96, 0x80, n, 0);     // delta, on, delta 96, off
  const trk = [0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20, ...ev, 0, 0xff, 0x2f, 0];
  return Uint8Array.from([...Buffer.from('MThd'), 0, 0, 0, 6, 0, 0, 0, 1, 0, 96, ...Buffer.from('MTrk'), 0, 0, 0, trk.length, ...trk]);
}

test('a short MIDI file encodes, verifies and scans', async () => {
  const r = await encodeMidi(scale(), { title: 'Scale' }, { seconds: 2 });
  assert.equal(r.report.notes_kept, 8); assert.equal(r.report.notes_total, 8);
  assert.ok(r.report.verified && r.report.scan_ok);
  assert.ok(r.text.startsWith('data:text/html,') && /^\d+$/.test(r.digits));
});

test('tempo runs reproduce a steady tempo exactly', () => {
  const runs = fitRuns(new Float64Array(100).fill(5512.5), 2);
  assert.equal(runs.length, 1); assert.deepEqual(runs[0], [100, 2, 2756.25, 0]);
});

test('similarity of a signal with itself is 1, band levels are finite', () => {
  const x = new Float32Array(44100 * 5).map((_, i) => Math.sin(i / 10) * (i % 4410 < 2000));
  const y = r24(x); assert.ok(Math.abs(similarity(y, y) - 1) < 1e-9);
  for (const b of bands(y)) for (const v of b) assert.ok(Number.isFinite(v));
});

test('optimizer wasm runs on the in-memory WASI host', async () => {
  const fs = await import('node:fs'); const m = await WebAssembly.compile(fs.readFileSync(new URL('../core/optimize.wasm', import.meta.url)));
  const r = runWasi(m, ['optimize'], {}); assert.notEqual(r.code, undefined);
});
