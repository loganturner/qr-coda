// QR output for a code: head in byte mode, digits in numeric mode, error correction L (format SPEC 2a);
// PNG writer and a read-back check with ZXing (WebAssembly).
import QRCode from 'qrcode';
import { readBarcodes, prepareZXingModule } from 'zxing-wasm/reader';

let ready;     // in Node, load ZXing's wasm from node_modules instead of its default CDN
async function zxing() {
  if (ready) return ready;
  if (typeof process !== 'undefined' && process.versions?.node) {
    const { readFileSync } = await import('node:fs'), { createRequire } = await import('node:module');
    prepareZXingModule({ overrides: { wasmBinary: readFileSync(createRequire(import.meta.url).resolve('zxing-wasm/reader/zxing_reader.wasm')) }, fireImmediately: true });
  }
  return (ready = true);
}

export function matrix(head, digits) {
  const q = QRCode.create([{ data: head, mode: 'byte' }, { data: digits, mode: 'numeric' }], { errorCorrectionLevel: 'L' });
  return { size: q.modules.size, data: q.modules.data, version: q.version };
}

// RGBA image of the matrix, `scale` pixels a module, `border` modules of quiet zone (twice the minimum by default)
export function image(m, scale = 4, border = 8) {
  const n = (m.size + 2 * border) * scale, px = new Uint8ClampedArray(n * n * 4).fill(255);
  for (let y = 0; y < m.size; y++) for (let x = 0; x < m.size; x++) if (m.data[y * m.size + x])
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) { const i = (((y + border) * scale + dy) * n + (x + border) * scale + dx) * 4; px[i] = px[i + 1] = px[i + 2] = 0; }
  return { data: px, width: n, height: n };
}

export async function scans(head, digits, m = matrix(head, digits)) {
  await zxing(); const r = await readBarcodes(image(m, 4), { formats: ['QRCode'], tryHarder: true });
  return r.length > 0 && r[0].text === head + digits;
}

export async function png(file, head, digits, scale = 12) {
  await QRCode.toFile(file, [{ data: head, mode: 'byte' }, { data: digits, mode: 'numeric' }], { errorCorrectionLevel: 'L', scale, margin: 8 });
}
