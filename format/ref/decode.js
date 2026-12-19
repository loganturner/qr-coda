// QR Coda codec 01 reference decoder (SPEC.md sections 2, 6a and 9a). Plain ES2020, no eval, no dependencies.
// Stops with an error the moment a card breaks a range or a 9a cap; it never hangs on hostile input.
// Reads the settings and score streams of a payload without running any of the card's code.
//   decodePayload(digits[, {playerLength}]) -> { header, meta, settings, score, lengthSamples, player? }

const P = { lr: 0.01, lim: 3, ad: 1.1, w0: 0.2, eps: 0.005 };   // codec 01 model constants (frozen with the codec)

// One arithmetic-decoding stream. Must match the loader's B() operation for operation (SPEC 5/6a):
// contexts and mixer weights live in one map keyed by JavaScript array-to-string conversion.
// `budget` (optional, shared by a payload's streams) counts binary decisions and throws once it runs out.
export const LIMITS = { entries: 1048576, decisions: 1048576 };   // SPEC 9a
export function Stream(D, start, budget) {
  const M = new Map(); let v = 0, r = 1, p = start;
  const get = (k, f) => {
    const s = String(k); let o = M.get(s);
    if (o === undefined) { M.set(s, o = f()); if (budget && M.size > LIMITS.entries) throw Object.assign(Error(`a stream needs more than ${LIMITS.entries} contexts (SPEC 9a)`), { limit: 'entries' }); }
    return o;
  };
  this.B = (c, j, u) => {
    if (budget && ++budget.decisions > budget.max) throw Object.assign(Error(`more than ${budget.max} binary decisions (SPEC 9a)`), { limit: 'decisions' });
    if (p > D.length + 6) throw Object.assign(Error('stream ran past the end of the digits'), { limit: 'overrun' });
    let d = 0;
    const cs = c.map((a0, i) => { const a = get([i, j, a0], () => ({ p: 0.5, n: 0 })), w = get([i, u, a.n], () => ({ p: P.w0 })), x = Math.log(a.p / (1 - a.p)); d += x * w.p; return [a, w, x]; });
    for (; r < 1e5; r *= 10) v = v * 10 + +D[p++];
    const h = 1 / (1 + Math.exp(-d)), k = ~~((r - 2) * h) + 1, b = v < k;
    if (b) r = k; else { v -= k; r -= k; }
    for (const [a, w, x] of cs) { w.p += (b - h) * x * P.lr; a.p += (b * 0.99 + P.eps - a.p) / (a.n + P.ad); a.n += a.n < P.lim; }
    return b;
  };
  this.pos = () => p;
  this.entries = () => M.size;
}

// ---- settings stream: fixed-width fields, context (width, prefix), mixer key 0.6
function readSettings(st) {
  const f = w => { let y = 1; while (y < 2 ** w) y += y + st.B([w], y, 0.6); return y - 2 ** w; };
  const str = () => { let s = ''; for (let n = f(6); n--;) s += String.fromCharCode(f(7)); return s; };
  const meta = {}, has = f(4);
  if (has & 8) meta.title = str();
  if (has & 4) meta.artist = str();
  if (has & 2) meta.deck = f(10);
  if (has & 1) meta.card = f(10);
  const s = { C: f(5) + 1, T: f(16), runs: [] };
  for (let n = f(8); n--;) { const rows = f(16), ticks = f(5), d = f(20), e = f(16); s.runs.push([rows, ticks, d, e >= 2 ** 15 ? e - 2 ** 16 : e]); }
  s.loop = [f(1), f(16)]; s.gain = f(10); const tu = f(12); s.tune = tu >= 2048 ? tu - 4096 : tu;
  const fl = f(5); s.flags = { w32: !!(fl & 16), interp: !!(fl & 8), vib: !!(fl & 4), glide: !!(fl & 2), arps: !!(fl & 1) };
  const N = s.flags.w32 ? 32 : 16;
  s.waves = []; for (let n = f(4); n--;) { const w = []; for (let i = 0; i < N; i++) w.push(f(4)); s.waves.push(w); }
  s.voices = []; for (let n = f(5); n--;) { const v = [f(4), f(4)]; if (s.flags.arps) v.push(f(6), f(6)); s.voices.push(v); }
  s.drums = []; for (let n = f(5); n--;) s.drums.push([f(4), f(4), f(4), f(4), f(4)]);
  s.roles = []; for (let q = 0; q < s.C; q++) s.roles.push(f(3));
  s.programs = null; if (f(1)) { s.programs = []; for (let i = 0; i < s.voices.length; i++) s.programs.push(f(7)); }
  return { meta, settings: s };
}

// ---- score stream: the same contexts as the player's decoding loop
function readScore(st, C, T, nVoices) {
  let Q = 8; while (Q < 8 * nVoices) Q *= 2;
  const S = [];
  for (let q = 0; q < C; q++) {
    const e = [], l = []; S[q] = e; let o = 0, w = 0, A = 0; const u = S[q - 1] || e;
    for (let t = 0; t < T; t++) {
      const g = t - o;
      const X = [e.slice(-16), [l.slice(-3), g], [l.slice(-6), g], l.slice(-16), [e[t - 256], e[t - 128]], [u[t], l.slice(-1)], [g, w, t & 15], e.slice(-24), [l.slice(-8), g], [u[t], u[t - 1], u[t + 1]], [q, t >> 6], [u[t], g], [l.slice(-1), g], [e[t - 64], e[t - 65]]];
      let y = 0;
      if (st.B(X, 0, e[t - 1] > 0 ? 0.1 : 0.2)) {
        for (y = 1; y < 128;) y += y + st.B(X, y, 0.3);
        l.push(y -= 128); w = g; o = t;
        if (y > 1) { for (X[0] = A, A = 1; A < Q;) A += A + st.B(X, -A, 0.5); y += (A -= Q) * 128; }
      }
      e[t] = y;
    }
  }
  return S;
}

// Song length in samples: sequential tick-by-tick sum, floored, plus 9 (SPEC 6a).
export function lengthSamples(runs) {
  let E = 0;
  for (const [n, k, d0, e] of runs) for (let i = 0, d = d0 / 256; i < n; i++, d += e / 256) for (let z = k; z--;) E += d;
  return Math.floor(E) + 9;
}

// Codec 01 ranges (SPEC 6a). Returns a list of violations; any violation makes the card invalid.
export const MAX_LENGTH = 2 ** 25;   // samples, about 12.7 minutes
export function checkSettings(s) {
  const bad = [], v = (rule, msg) => bad.push({ rule, message: msg });
  if (s.C * s.T > LIMITS.decisions) v('size', `C x T = ${s.C * s.T} cells; at most ${LIMITS.decisions}`);
  if (s.T < 1) v('rows', 'the score has no rows');
  const rows = s.runs.reduce((a, x) => a + x[0], 0);
  if (!s.runs.length || rows !== s.T) v('runs', `tempo runs cover ${rows} rows; the score has ${s.T}`);
  for (const [n, , d0, e] of s.runs) {   // samples per tick on every row in [1, 4096)
    const first = d0 / 256, last = (d0 + (n - 1) * e) / 256;
    if (n && (Math.min(first, last) < 1 || Math.max(first, last) >= 4096)) { v('tempo', `samples per tick leaves [1, 4096) in a run (${first} to ${last})`); break; }
  }
  if (!bad.length) { const L = lengthSamples(s.runs); if (L > MAX_LENGTH) v('length', `${L} samples; at most ${MAX_LENGTH}`); }
  if (s.loop[0] ? s.loop[1] >= s.T : s.loop[1] !== 0) v('loop', `loop row ${s.loop[1]} is invalid`);
  if (s.waves.length > 10) v('waves', `${s.waves.length} waves; at most 10`);
  if (s.waves.some(w => w.some(x => x > 9))) v('wave-digit', 'a wave point is over 9');
  if (s.voices.length > 16) v('voices', `${s.voices.length} voices; at most 16`);
  if (s.voices.some(x => x[0] >= s.waves.length)) v('voice-wave', 'a voice names a wave that is not in the settings');
  if (s.voices.some(x => x[1] > 9)) v('voice-decay', 'a voice decay is over 9');
  if (s.voices.some(x => x.slice(2).some(a => a > 35))) v('voice-arp', 'an arpeggio step is over 35');
  if (s.drums.length > 28) v('drums', `${s.drums.length} drums; at most 28`);
  if (s.drums.some(d => d.some(x => x > 9))) v('drum-digit', 'a drum digit is over 9');
  if (s.programs && s.programs.length !== s.voices.length) v('programs', 'program count differs from voice count');
  return bad;
}

// Score cell rules (SPEC 6a): 0 nothing, 1 note off, 2-99 a pitch on voice (c >> 10), 100-127 drum (n - 100).
export function checkScore(score, s) {
  for (let q = 0; q < score.length; q++) for (let t = 0; t < score[q].length; t++) {
    const c = score[q][t], n = c & 127;
    if (n >= 2 && n <= 99 && (c >> 10) >= s.voices.length) return [{ rule: 'cell-voice', message: `channel ${q} row ${t}: voice ${c >> 10} is not in the settings` }];
    if (n >= 100 && n - 100 >= s.drums.length) return [{ rule: 'cell-drum', message: `channel ${q} row ${t}: drum ${n - 100} is not in the settings` }];
  }
  return [];
}

// Player text (7 bits a character, order-3 contexts). Its length is not in the payload; pass it if known.
export function readPlayer(D, O, n, budget) {
  const st = new Stream(D, O, budget); let s = '';
  for (let z = 0; z < n; z++) { let j = 1; while (j < 128) j += j + st.B([1, 2, 3, 0].map(i => i && s.slice(-i)), j); s += String.fromCharCode(j - 128); }
  readPlayer.entries = st.entries();
  return s;
}

// opts: playerLength (decode the player text too), budget: false to switch off the SPEC 9a decision cap.
// Returns entries per stream (SPEC 9a cap) and the decision count alongside the song.
export function decodePayload(D, opts = {}) {
  if (!/^[0-9]{14,}$/.test(D)) throw Error('payload must be at least 14 digits');
  const header = { V: +D[0], C: +D.slice(1, 3), F: +D[3], S: +D.slice(4, 9), O: +D.slice(9, 14) };
  if (header.V !== 1 || header.C !== 1) throw Error(`envelope ${header.V}, codec ${header.C} not supported by this decoder`);
  const budget = opts.budget === false ? null : { decisions: 0, max: LIMITS.decisions };
  const s1 = new Stream(D, 14, budget), { meta, settings } = readSettings(s1);
  const bad = checkSettings(settings);   // reject before allocating or decoding the score
  if (bad.length) throw Object.assign(Error(bad.map(b => b.message).join('; ')), { limit: 'settings', violations: bad });
  const s2 = new Stream(D, header.S, budget), score = readScore(s2, settings.C, settings.T, settings.voices.length);
  const badScore = checkScore(score, settings);
  if (badScore.length) throw Object.assign(Error(badScore[0].message), { limit: 'score', violations: badScore });
  const out = { header, meta, settings, score, lengthSamples: lengthSamples(settings.runs), entries: { settings: s1.entries(), score: s2.entries() } };
  if (opts.playerLength) { out.player = readPlayer(D, header.O, opts.playerLength, budget); out.entries.player = readPlayer.entries; }
  if (budget) out.decisions = budget.decisions;
  return out;
}
