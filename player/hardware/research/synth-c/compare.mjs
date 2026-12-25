// Compares renders with the reference: node compare.mjs ref.f32 other.f32 ...
// Prints the share of identical samples, SNR (signal over difference energy) and the largest difference.
import fs from 'fs';
const load = f => { const b = fs.readFileSync(f); return new Float32Array(b.buffer, b.byteOffset, b.length / 4); };
const [ref, ...rest] = process.argv.slice(2), r = load(ref);
for (const f of rest) {
  const x = load(f); if (x.length !== r.length) { console.log(f, 'length differs', x.length, r.length); continue; }
  let se = 0, sr = 0, same = 0, mx = 0;
  for (let i = 0; i < r.length; i++) { const e = x[i] - r[i]; se += e * e; sr += r[i] * r[i]; same += e === 0; mx = Math.max(mx, Math.abs(e)); }
  console.log(`${f}: identical ${(100 * same / r.length).toFixed(2)}%, SNR ${se ? (10 * Math.log10(sr / se)).toFixed(1) + ' dB' : 'exact'}, max difference ${mx.toExponential(2)}`);
}
