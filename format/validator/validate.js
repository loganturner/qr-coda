// QR Coda format validator. Checks text against SPEC.md (format v1).
// Plain ES2020 module with no dependencies; runs in browsers and in Node 18+.
// Usage: const report = await validate(text)  ->  { ok, codes: [...], errors: [...] }
// Each finding names the SPEC.md section it enforces.

import { decodePayload, LIMITS, HEADER_DIGITS, songText } from '../ref/decode.js';
import { HEAD } from '../ref/loader.js';
import { render } from '../ref/render.js';

export const SPEC_DRAFT = '0.7';
export const CODEC = 'Bagatelle 0.2';
export const PREFIX = "data:text/html,%3Cbody/onload='";
export const HEAD_END = "'id=N%3E";
export const LIMIT_BITS = 23648;             // QR version 40, level L (section 2a)
export const CEILING = { page: 1900 };   // head + player stream bytes (section 2a)
export const KNOWN = { versions: [1], codecs: [1] };
const URI_OK = /^[A-Za-z0-9\-._~:\/?@!$&()*+,;=']$/;

// QR bits for one code: byte-mode head then numeric-mode digits, version 40 (section 2a).
export function qrBits(headBytes, digits) {
  return 4 + 16 + 8 * headBytes + 4 + 14 + Math.floor(digits / 3) * 10 + [0, 4, 7][digits % 3];
}

// Find every code in any text, in order (section 6).
// Readers strip tab, CR and LF (wrapped codes) and match the prefix case-insensitively (section 1).
export function normalize(text) { return String(text).replace(/[\t\r\n]/g, ''); }
export function splitCodes(text) {
  const out = [], low = text.toLowerCase(), P = PREFIX.toLowerCase();
  let i = low.indexOf(P);
  while (i >= 0) {
    const next = low.indexOf(P, i + P.length);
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
export async function validateCode(chunk, opts = {}) {
  const errors = [], warnings = [], info = {};
  const end = chunk.toLowerCase().indexOf(HEAD_END.toLowerCase(), PREFIX.length);
  if (end < 0) { finding(errors, '1', 'head-end', `no ${HEAD_END} after the prefix`); return { errors, warnings, info }; }
  const head = chunk.slice(0, end + HEAD_END.length), loader = head.slice(PREFIX.length, end);
  for (let i = 0; i < loader.length; i++) {
    const ch = loader[i];
    if (ch === '%') {
      if (!/^%[0-9A-F]{2}$/i.test(loader.slice(i, i + 3))) { finding(errors, '1', 'loader-escape', `bad percent escape at loader position ${i}`); break; }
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
  if (digits.length < HEADER_DIGITS) { finding(errors, '2', 'no-header', `payload has ${digits.length} digits; the header alone needs ${HEADER_DIGITS}`); return { errors, warnings, info }; }
  const V = +digits[0], C = +digits.slice(1, 3), F = +digits[3], S = +digits.slice(4, 9), O = +digits.slice(9, 14), E = +digits.slice(14, 19);
  Object.assign(info, { version: V, codec: C, contents: F, scoreOffset: S, playerOffset: O, length: E });
  if (!KNOWN.versions.includes(V)) finding(errors, '2', 'version', `package version ${V} is unknown; a reader must say the code needs a newer player`);
  if (!KNOWN.codecs.includes(C)) finding(errors, '2', 'codec', `codec ${String(C).padStart(2, '0')} is unknown; a reader shows the metadata and says the code needs a newer player`);
  if (F > 1) finding(warnings, '2', 'contents', `contents value ${F} is reserved; readers treat it as 0`);
  if (!(HEADER_DIGITS < S && S < O && O < E && E <= digits.length)) finding(errors, '2', 'offsets', `offsets must satisfy 19 < S < O < E <= ${digits.length}; got S=${S}, O=${O}, E=${E}`);
  else {
    if (E < digits.length) finding(errors, '2', 'trailing-digits', `${digits.length - E} digits after the payload length E; they change nothing but the scan`);
    const toBytes = n => +(n * Math.log2(10) / 8).toFixed(1);
    info.settingsBytes = toBytes(S - HEADER_DIGITS); info.scoreBytes = toBytes(O - S); info.playerBytes = toBytes(E - O);
    info.pageBytes = +(head.length + info.playerBytes).toFixed(1);
    if (info.pageBytes > CEILING.page) finding(errors, '2a', 'page-ceiling', `head and player stream take ${info.pageBytes} bytes; the ceiling is ${CEILING.page}`);
  }
  // canonical loader (3.2)
  const n = /z\+\+%3C(\d+)/i.exec(loader);
  const canonical = !!n && PREFIX + loader + HEAD_END === HEAD(+n[1]), playerLength = canonical ? +n[1] : 0;
  info.loader = canonical ? 'reference' : 'custom';   // 3.2: the loader is the page's own business
  info.cardId = await sha256Hex(digits.slice(0, Math.min(E || digits.length, digits.length)));
  if (!errors.length && C === 1) {
    const song = decodeChecks(digits.slice(0, E), playerLength, errors, warnings, info);
    if (song) info.songId = await sha256Hex(songText(song.settings, song.score));
    if (song && opts.runPlayer) { let lt = loader; try { lt = decodeURIComponent(loader); } catch (e) { /* reported above */ } pageCheck(song, lt, opts.runPlayer, errors, warnings, info); }
  }
  return { errors, warnings, info };
}

// What a player text must not use (SPEC 3.4). A static scan, so it reports names, not proven calls.
const FORBIDDEN = [
  [/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|\bimport\s*\(|importScripts/, 'network'],
  [/https?:\/\//, 'network (URL)'],
  [/localStorage|sessionStorage|indexedDB|\.cookie\b|caches\./, 'storage'],
  [/Math\.random|crypto\.getRandomValues|Date\.now|new Date\b|performance\.now/, 'unseeded randomness or clock'],
];

// Codec 01 checks that need the streams decoded (SPEC 3.4-3.6, 5, 6a, 9a).
function decodeChecks(digits, playerLength, errors, warnings, info) {
  let r;
  try { r = decodePayload(digits, { playerLength }); r.digits = digits; }
  catch (e) {
    if (e.violations) for (const b of e.violations) finding(errors, 'B2', b.rule, b.message);
    else finding(errors, e.limit === 'decisions' || e.limit === 'entries' ? 'B5' : e.limit === 'metadata' ? '5' : 'B2', e.limit || 'decode', `streams do not decode: ${e.message}`);
    return null;
  }
  const { meta, settings: s, player } = r;
  info.decisions = r.decisions; info.maxEntries = Math.max(...Object.values(r.entries));
  info.title = meta.title; info.artist = meta.artist;
  info.channels = s.C; info.rows = s.T; info.lengthSeconds = +(r.lengthSamples / 44100).toFixed(2);
  info.notes = r.score.reduce((n, ch) => n + ch.filter(c => (c & 127) > 1).length, 0);
  // metadata (section 5)
  for (const k of ['title', 'artist']) if (meta[k] !== undefined && meta[k] !== meta[k].normalize('NFC')) finding(errors, '5', 'meta-nfc', `${k} is not in Unicode NFC`);
  for (const k of ['deck', 'card']) if (meta[k] > 999) finding(errors, '5', 'meta-range', `${k} number ${meta[k]} is over 999`);
  if (meta.title === undefined) finding(warnings, 'guide', 'no-title', 'no title: the lock screen and the default page will show none');
  if (s.roles.some(x => x > 4)) finding(warnings, 'B2', 'roles', 'channel role over 4; readers treat 5 to 7 as other');
  if (player) playerChecks(player, meta, s, errors, warnings, info);
  return r;
}

// Static checks on a player's text (SPEC 3.4, GUIDE). Names, not proven calls.
function playerChecks(player, meta, s, errors, warnings, info) {
  info.playerChars = player.length;
  if (meta.title && !player.includes(JSON.stringify(meta.title).slice(1, -1))) finding(warnings, 'guide', 'player-title', 'player does not show or announce the settings title');
  for (const [re, what] of FORBIDDEN) { const m = re.exec(player); if (m) finding(errors, '3.4', 'forbidden', `player uses ${what}: ${JSON.stringify(m[0])}`); }
  const element = /new Audio\b|createObjectURL/.test(player), midLoop = s.loop[0] && s.loop[1] > 0;
  info.output = element ? 'element' : 'webaudio';
  if (element && midLoop) finding(errors, '3.4', 'output', 'element output with a mid-song loop point; such songs must use Web Audio');
  if (/loopStart/.test(player) && !/loopEnd/.test(player)) finding(errors, '3.4', 'loop-end', 'loopStart without loopEnd loops the whole buffer');
  if (/setInt16/.test(player) && !/setInt16\([^;]*Math\.(max|min)/.test(player)) finding(errors, '3.4', 'clamp', 'samples reach setInt16 with no visible clamp to [-1, 1]; loud samples would wrap');
  if (/\bzoom\b/.test(player)) finding(warnings, 'guide', 'zoom', 'body zoom clips iOS native audio controls; use a width=device-width viewport meta');
  if (!/mediaSession/.test(player) && meta.title) finding(warnings, 'guide', 'media-session', 'player does not set Media Session metadata');
}

// Load the page with no input (opts.runPlayer) and report how its plain-play buffer compares with the reference
// render (SPEC 3.3). "Sounds like" is a listening standard; these measures only flag likely problems (GUIDE.md).
export function soundsLike(ref, b) {
  const F = 2048, env = x => { const e = []; for (let i = 0; i < x.length; i += F) { let s = 0; for (let k = i; k < Math.min(i + F, x.length); k++) s += x[k] * x[k]; e.push(Math.sqrt(s / F)); } return e; };
  const a = env(ref), c = env(b), n = Math.min(a.length, c.length);
  let ma = 0, mc = 0; for (let i = 0; i < n; i++) { ma += a[i]; mc += c[i]; } ma /= n; mc /= n;
  let sab = 0, saa = 0, scc = 0; for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (c[i] - mc); saa += (a[i] - ma) ** 2; scc += (c[i] - mc) ** 2; }
  const rms = x => Math.sqrt(x.reduce((t, v) => t + v * v, 0) / x.length);
  let exact = b.length === ref.length; if (exact) for (let i = 0; i < ref.length; i++) if (!Object.is(ref[i], b[i])) { exact = false; break; }
  return { exact, lengthRatio: b.length / ref.length, envelopeCorrelation: saa && scc ? sab / Math.sqrt(saa * scc) : (saa === scc ? 1 : 0), levelDb: 20 * Math.log10((rms(b) || 1e-12) / (rms(ref) || 1e-12)) };
}

function pageCheck(song, loaderText, runPlayer, errors, warnings, info) {
  let run;
  try { run = runPlayer(loaderText, song.digits); } catch (e) { finding(errors, '3.3', 'page-load', `page did not load: ${e.message}`); return; }
  for (const f of run.forbidden) finding(errors, '3.1', 'forbidden', `page used ${f}`);
  // A custom loader hides the player text. If the page reaches it through eval, scan what eval received.
  if (info.playerChars === undefined && runPlayer.evaluated) {
    let code = [];
    try { code = runPlayer.evaluated(loaderText, song.digits); } catch (e) { /* the capture run changes eval's scope; skip */ }
    if (code.length) { playerChecks(code.join('\n'), song.meta, song.settings, errors, warnings, info); info.playerText = 'from eval'; }
    else info.playerText = 'not seen (no static checks)';
  }
  if (!run.buffers.length) { finding(errors, '3.3', 'plain-play', 'the page renders no AudioBuffer on load, so it has no plain play'); return; }
  const ref = render(song.settings, song.score);
  const best = run.buffers.map(b => soundsLike(ref, b)).sort((x, y) => Math.abs(1 - x.lengthRatio) - Math.abs(1 - y.lengthRatio) || y.envelopeCorrelation - x.envelopeCorrelation)[0];
  info.soundsLike = best.exact ? 'identical to reference' : `envelope r=${best.envelopeCorrelation.toFixed(3)}, level ${best.levelDb.toFixed(1)} dB, length x${best.lengthRatio.toFixed(4)}`;
  if (Math.abs(best.lengthRatio - 1) > 0.005) finding(warnings, '3.3', 'sounds-like-length', `plain-play buffer is ${(best.lengthRatio * 100).toFixed(1)}% of the song's length`);
  if (best.envelopeCorrelation < 0.9) finding(warnings, '3.3', 'sounds-like-envelope', `loudness envelope correlates ${best.envelopeCorrelation.toFixed(3)} with the reference render; listen to check`);
  if (Math.abs(best.levelDb) > 3) finding(warnings, '3.3', 'sounds-like-level', `plain play is ${best.levelDb.toFixed(1)} dB from the reference render's level`);
}

// Validate any text: one code, or several pasted together.
export async function validate(text, opts = {}) {
  const errors = [], codes = [];
  if (typeof text !== 'string') text = String(text);
  if (/[\t\r\n]/.test(text.trim())) text = normalize(text);
  const parts = splitCodes(text);
  if (!parts.length) {
    finding(errors, '1', 'no-prefix', `no QR Coda code found; codes start with ${PREFIX}`);
    if (/^data:text\/html[;,]/.test(text.trim())) finding(errors, '1', 'pre-v1', 'this looks like a data: URI in an older or different layout (for example a pre-v1 mod-to-qr code)');
  }
  if (parts.length && text.slice(0, parts[0].start).trim()) finding(errors, '6', 'leading-text', 'text before the first code is ignored by players');
  for (const p of parts) codes.push({ start: p.start, ...(await validateCode(p.text, opts)) });
  const ok = !errors.length && codes.every(c => !c.errors.length);
  return { ok, spec: SPEC_DRAFT, codes, errors };
}
