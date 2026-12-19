// QR matrix for a QR Coda code: the head in byte mode and the digits in numeric mode (format SPEC 2a),
// error correction L, smallest version that holds it.
import QRCode from 'qrcode';

export function splitCode(text) {
  const m = /^(data:text\/html,.*?%3E)(\d+)$/.exec(text.trim());
  if (!m) throw new Error('not a QR Coda code (expected data:text/html,...%3E followed by digits)');
  return { head: m[1], digits: m[2] };
}

export function qrMatrix(text) {
  const { head, digits } = splitCode(text);
  const q = QRCode.create([{ data: head, mode: 'byte' }, { data: digits, mode: 'numeric' }], { errorCorrectionLevel: 'L' });
  return { size: q.modules.size, data: q.modules.data, version: q.version };   // data: Uint8Array, 1 = dark
}
