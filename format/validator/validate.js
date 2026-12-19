// QR Coda format validator. Checks text against SPEC.md (format v1).
// Plain ES2020 module with no dependencies; runs in browsers and in Node 18+.
// Usage: const report = await validate(text)  ->  { ok, codes: [...], errors: [...] }
// Each finding names the SPEC.md section it enforces.

export const SPEC_DRAFT = '0.6';
export const PREFIX = "data:text/html,%3Cbody/onload='";
export const HEAD_END = "'id=N%3E";
export const LIMIT_BITS = 23648;             // QR version 40, level L (section 2a)
export const CEILING = { head: 650, player: 1250, settings: 128 };   // bytes (section 2a)
export const KNOWN = { envelopes: [1], codecs: [1] };
const URI_OK = /^[A-Za-z0-9\-._~:\/?@!$&()*+,;=']$/;

// QR bits for one code: byte-mode head then numeric-mode digits, version 40 (section 2a).
export function qrBits(headBytes, digits) {
  return 4 + 16 + 8 * headBytes + 4 + 14 + Math.floor(digits / 3) * 10 + [0, 4, 7][digits % 3];
}

// Find every code in any text, in order (section 6).
export function splitCodes(text) {
  const out = [];
  let i = text.indexOf(PREFIX);
  while (i >= 0) {
    const next = text.indexOf(PREFIX, i + PREFIX.length);
    out.push({ start: i, text: text.slice(i, next < 0 ? text.length : next) });
    i = next;
  }
  return out;
}

const finding = (list, section, rule, message) => list.push({ section, rule, message });

async function sha256Hex(s) {
  const c = globalThis.crypto && globalThis.crypto.subtle;
  if (!c) return null;
  const h = await c.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(h), b => b.toString(16).padStart(2, '0')).join('');
}

// Validate one code. `chunk` starts with PREFIX; whatever follows its digit run is the separator.
export async function validateCode(chunk) {
  const errors = [], warnings = [], info = {};
  const end = chunk.indexOf(HEAD_END, PREFIX.length);
  if (end < 0) { finding(errors, '1', 'head-end', `no ${HEAD_END} after the prefix`); return { errors, warnings, info }; }
  const head = chunk.slice(0, end + HEAD_END.length), loader = head.slice(PREFIX.length, end);
  for (let i = 0; i < loader.length; i++) {
    const ch = loader[i];
    if (ch === '%') {
      if (!/^%[0-9A-F]{2}$/.test(loader.slice(i, i + 3))) { finding(errors, '1', 'loader-escape', `bad percent escape at loader position ${i}`); break; }
      i += 2;
    } else if (ch === "'") { finding(errors, '1', 'loader-quote', `unescaped ' at loader position ${i}`); break; }
    else if (!URI_OK.test(ch)) { finding(errors, '1', 'loader-char', `character ${JSON.stringify(ch)} must be percent-encoded (loader position ${i})`); break; }
  }
  const rest = chunk.slice(head.length), m = /^[0-9]*/.exec(rest), digits = m[0];
  const trailer = rest.slice(digits.length);
  if (trailer.trim() && !/^\s*$/.test(trailer)) finding(warnings, '6', 'trailing-text', `${trailer.trim().length} characters after the digits are not part of this code`);
  info.headBytes = head.length; info.digits = digits.length;
  info.bits = qrBits(head.length, digits.length); info.spareBits = LIMIT_BITS - info.bits;
  if (info.bits > LIMIT_BITS) finding(errors, '2a', 'too-big', `needs ${info.bits} bits; one v40-L code holds ${LIMIT_BITS}`);
  if (head.length > CEILING.head) finding(errors, '2a', 'head-ceiling', `head is ${head.length} bytes; the ceiling is ${CEILING.head}`);
  if (digits.length < 14) { finding(errors, '2', 'no-header', `payload has ${digits.length} digits; the header alone needs 14`); return { errors, warnings, info }; }
  const V = +digits[0], C = +digits.slice(1, 3), F = +digits[3], S = +digits.slice(4, 9), O = +digits.slice(9, 14);
  Object.assign(info, { envelope: V, codec: C, flags: F, scoreOffset: S, playerOffset: O, applet: !!(F & 1) });
  if (!KNOWN.envelopes.includes(V)) finding(errors, '2', 'envelope', `envelope version ${V} is unknown; a reader must say the code needs a newer player`);
  if (!KNOWN.codecs.includes(C)) finding(errors, '2', 'codec', `codec ${String(C).padStart(2, '0')} is unknown`);
  if (F & 14) finding(errors, '2', 'reserved-flags', `reserved flag bits set (F=${F}); writers must set them to 0`);
  if (!(14 < S && S < O && O < digits.length)) finding(errors, '2', 'offsets', `stream offsets must satisfy 14 < S < O < ${digits.length}; got S=${S}, O=${O}`);
  else {
    const toBytes = n => +(n * Math.log2(10) / 8).toFixed(1);
    info.settingsBytes = toBytes(S - 14); info.scoreBytes = toBytes(O - S); info.playerBytes = toBytes(digits.length - O);
    if (info.settingsBytes > CEILING.settings) finding(errors, '2a', 'settings-ceiling', `settings stream is ${info.settingsBytes} bytes; the ceiling is ${CEILING.settings}`);
    if (info.playerBytes > CEILING.player) finding(errors, '2a', 'player-ceiling', `player and applet streams take ${info.playerBytes} bytes; the player ceiling is ${CEILING.player}`);
  }
  info.cardId = await sha256Hex(digits);
  finding(warnings, '4-5', 'not-decoded', 'streams not decoded yet: metadata, settings ranges, settings-versus-player agreement, forbidden-API and guarantee checks wait for the codec-01 reference decoder');
  return { errors, warnings, info };
}

// Validate any text: one code, or several pasted together.
export async function validate(text) {
  const errors = [], codes = [];
  if (typeof text !== 'string') text = String(text);
  const parts = splitCodes(text);
  if (!parts.length) {
    finding(errors, '1', 'no-prefix', `no QR Coda code found; codes start with ${PREFIX}`);
    if (/^data:text\/html[;,]/.test(text.trim())) finding(errors, '1', 'pre-v1', 'this looks like a data: URI in an older or different layout (for example a pre-v1 mod-to-qr code)');
  }
  if (parts.length && text.slice(0, parts[0].start).trim()) finding(errors, '6', 'leading-text', 'text before the first code is ignored by players');
  for (const p of parts) codes.push({ start: p.start, ...(await validateCode(p.text)) });
  const ok = !errors.length && codes.every(c => !c.errors.length);
  return { ok, spec: SPEC_DRAFT, codes, errors };
}
