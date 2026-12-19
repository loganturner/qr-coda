// Shared encoder core: price every note by role, pick the notes that fit one QR code, encode and check.
// Port of the front-end-independent half of toolkit/encoders/mod-to-qr/scripts/mod2qr.py.
//
// A front end gives a job: {cfg, S: {score, C, T, dur (samples per row), voices [[wave, decay, ...]], waves,
// drums, chan}, time (seconds at each row edge, T + 1), gain, song(score, extra) -> codec 01 song object}.
import { createRequire } from 'node:module';
import { optimize } from './optimize.js';
import { r24, bands, similarity } from './dsp.js';
const codec = createRequire(import.meta.url)('../codec01/codec01.js');

export const LIMIT = 23648, SR = 44100;
export const DEC = Array.from({ length: 10 }, (_, d) => .3 * 2 ** d);          // decay digit -> 1/s; must match the player
export const PRESETS = {           // how much a note of each role is worth when there is not room for everything
  balanced: { drums: .7, bass: 2.1, lead: 1.35, harmony: 1.0, echo: .6 },
  melody: { drums: .6, bass: 1.3, lead: 2.2, harmony: .8, echo: .4 },
  rhythm: { drums: 1.8, bass: 1.8, lead: 1.0, harmony: .7, echo: .4 },
  lush: { drums: .7, bass: 1.1, lead: 1.2, harmony: 1.6, echo: 1.0 } };

export const zeros = (C, T) => Array.from({ length: C }, () => new Int32Array(T));
const anyNote = sc => sc.some(r => r.some(v => v > 1));
const countNotes = sc => sc.reduce((a, r) => a + r.reduce((b, v) => b + (v > 1), 0), 0);
const same = (a, b) => a.length === b.length && a.every((r, q) => r.every((v, t) => v === b[q][t]));

// codec 01 encode of a song object, with the report keys midi2qr.py/mod2qr.py used
export function encodeSong(J, withVerify = false) {
  const r = codec.encode(J), song = +(r.settings_bytes + r.score_bytes).toFixed(1);
  const rep = { bits: r.bits, limit: r.limit, spare_bytes: r.spare_bytes, head: r.head, player: r.player_bytes, settings: r.settings_bytes, score: r.score_bytes, song, music: song, digits: r.D.length, guard: +r.guard.toExponential(2), contexts: r.entries, decisions: r.decisions, over_cap: r.over_cap, verified: null };
  if (r.over_cap.length) rep.bits = Math.max(rep.bits, LIMIT + 1);     // over the decoder caps counts as not fitting, so the search drops notes
  if (withVerify) rep.verified = codec.verify(r.D, r.J, r.pl, r.fl);
  return { rep, r };
}
export const renderSong = J => codec.render(codec.encode(J));

// Drop voices, waves and drums the reduced score no longer uses; renumber the rest. Returns [S2, score2, keep, usedVoices].
export function prune(S, score) {
  const uv = new Set(), ud = new Set();
  for (const r of score) for (const y of r) if (y > 1) { if ((y & 127) < 100) uv.add(y >> 10); else ud.add(y & 127); }
  const UV = [...uv].sort((a, b) => a - b), UD = [...ud].sort((a, b) => a - b), uw = [...new Set(UV.map(v => S.voices[v][0]))].sort((a, b) => a - b);
  const S2 = { ...S, waves: uw.map(w => S.waves[w]), voices: UV.map(v => [uw.indexOf(S.voices[v][0]), ...S.voices[v].slice(1)]), drums: UD.map(d => S.drums[d - 100]) };
  S2.arps = S2.voices.some(v => v[2] && (v[2][0] || v[2][1]));
  if (S.drumKeys) S2.drumKeys = UD.map(d => S.drumKeys[d - 100]);
  const vi = new Map(UV.map((v, k) => [v, k])), di = new Map(UD.map((d, k) => [d, k])), keep = [], out = [];
  score.forEach((r, q) => {
    const o = Int32Array.from(r, y => y <= 1 ? y : (y & 127) < 100 ? (y & 1023) + 1024 * vi.get(y >> 10) : (y & ~127) + 100 + di.get(y & 127));
    if (o.some(v => v > 1)) { keep.push(q); out.push(o); }
  });
  return [S2, out, keep, UV];
}

// Role of every note (drums, bass, lead, harmony, echo) and its weight; pins from cfg.
export function weights(j) {
  const { S, cfg: c } = j, pr = { ...PRESETS[c.preset || 'balanced'], ...(c.weights || {}) }, { C, T } = S, tm = j.time;
  const P = zeros(C, T), A = Array.from({ length: C }, () => new Float64Array(T)), R = Array.from({ length: C }, () => new Array(T).fill(''));
  for (let q = 0; q < C; q++) {
    let s = 0, a = 0, on = 0, dec = 0;
    for (let t = 0; t < T; t++) {
      const y = S.score[q][t];
      if (y === 1) s = 0;
      else if (y) { s = y & 127; a = 2 ** (-((y >> 7) & 7) / 2); dec = s < 100 ? DEC[S.voices[y >> 10][1]] : 8; on = t; }
      P[q][t] = s; A[q][t] = s ? a * Math.exp(-dec * (tm[t] - tm[on])) : 0;
    }
  }
  for (let t = 0; t < T; t++) {
    const ton = [];
    for (let q = 0; q < C; q++) if (P[q][t] > 1 && P[q][t] < 100 && A[q][t] > .03) ton.push([P[q][t], q]);
    for (let q = 0; q < C; q++) { if (P[q][t] >= 100) R[q][t] = 'drums'; else if (P[q][t]) R[q][t] = 'harmony'; }
    if (ton.length) {
      let [y, q] = ton.reduce((m, x) => x[0] < m[0] || (x[0] === m[0] && x[1] < m[1]) ? x : m);
      if (y < 46) R[q][t] = 'bass';
      const hi = ton.filter(([, q]) => R[q][t] !== 'bass').map(([y, q]) => [A[q][t] * (1 + .01 * y), q]);
      if (hi.length) R[hi.reduce((m, x) => x[0] > m[0] || (x[0] === m[0] && x[1] > m[1]) ? x : m)[1]][t] = 'lead';
    }
  }
  const on = (q, t) => S.score[q][t] > 1, lvl = (q, t) => (S.score[q][t] >> 7) & 7;
  for (let q = 0; q < C; q++) {     // quieter repeat of a note another channel just played
    let ech = false;
    for (let t = 0; t < T; t++) {
      if (on(q, t) && P[q][t] < 100) {
        const l = lvl(q, t); ech = false;
        for (let k = 1; k < Math.min(9, t + 1) && !ech; k++) for (let d = 0; d < C; d++) if (d !== q && on(d, t - k) && P[d][t - k] === P[q][t] && lvl(d, t - k) < l) { ech = true; break; }
      }
      if (ech && P[q][t] && R[q][t] !== 'bass') R[q][t] = 'echo';
    }
  }
  const W = Array.from({ length: C }, () => new Float64Array(T).fill(1));
  for (let q = 0; q < C; q++) for (let t = 0; t < T; t++) if (R[q][t] in pr) W[q][t] = pr[R[q][t]];
  for (const [k, v] of Object.entries(c.channel_weights || {})) { const q = S.chan.indexOf(+k - 1); if (q >= 0) W[q] = W[q].map(x => x * v); }
  const span = (a, b) => t => tm[t] >= a && tm[t] < b, end = tm[T];
  for (const s of c.sections || []) { const w = span(s.from, s.to); for (let t = 0; t < T; t++) if (w(t)) for (let q = 0; q < C; q++) W[q][t] *= s.weight ?? 1.5; }
  for (let t = 0; t < T; t++) if (tm[t] < 8 || tm[t] > end - 8) for (let q = 0; q < C; q++) W[q][t] *= 1.25;     // openings and endings are exposed
  const Pn = zeros(C, T);
  for (const s of c.pins || []) {
    const chans = ('channel' in s ? [s.channel] : S.chan.map(k => k + 1)).map(x => S.chan.indexOf(x - 1)).filter(q => q >= 0), w = span(s.from || 0, s.to ?? 1e9);
    for (const q of chans) for (let t = 0; t < T; t++) if (w(t)) Pn[q][t] = 1;
  }
  j.R = R; j.P = P; return [W, Pn];
}

export function setgain(j, score) {
  j.gain = .25; const x = j.pcm(score); let m = 1e-6; for (const v of x) m = Math.max(m, Math.abs(v)); j.gain = Math.min(1, .25 * .95 / m); return x;
}

// Search for the best-sounding score under the QR limit. Returns [score, report, stats].
export async function make(j, sec, { warm = null, rounds = 1, say = (...a) => console.log(...a) } = {}) {
  const S = j.S, [W, Pn] = weights(j), t0 = Date.now(); setgain(j, S.score);
  const fullx = r24(j.pcm(S.score)), fullb = bands(fullx); let top = null;
  const base = j.enc(zeros(S.C, S.T)), room = (LIMIT - base.bits) / 8 + base.music, r0 = j.enc(S.score), n0 = countNotes(S.score);
  const voices = (S.voices.length ? S.voices : [[0, 0]]).map(v => { const w = S.waves[v[0]]; return [DEC[v[1]], w ? Math.sqrt(w.reduce((a, x) => a + (x / 4.5 - 1) ** 2, 0) / w.length) / .577 : 1]; });
  if (r0.bits <= LIMIT) { j.fit = [S.score, r0, [0, 0, n0, n0]]; j.thin = []; say(`every note fits: ${r0.bits}/${LIMIT} bits`); return j.fit; }
  say(`loader ${base.head} + player ${base.player} bytes; ${room.toFixed(0)} left for the score`);
  let cur = warm && warm.length === S.C ? warm : S.score, ratio = .93;
  const opt = (start, target, s, seed) => optimize({ T: S.T, C: S.C, voices, dur: S.dur.map(d => d / SR), score: S.score, start, W, Pn }, target, s, seed);
  for (let rd = 0; rd <= rounds; rd++) {
    let res = null, prev = null;
    for (let k = 0; k < 5; k++) {
      const o = await opt(cur, room * .998 / ratio, k === 0 ? (rd === 0 ? sec : sec * .5) : Math.max(6, sec * .15), 1 + rd * 10 + k);
      cur = o.score; const st = o.stats, r = j.enc(cur); ratio = r.music / Math.max(1, st[0]);
      say(`  ${r.bits}/${LIMIT} bits, ${st[2]} of ${st[3]} notes, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      if (r.bits <= LIMIT) res = [cur, r, st];
      if (r.bits <= LIMIT && (r.spare_bytes < 14 || same(cur, S.score))) break;
      if (res && prev && same(prev, cur)) break;
      prev = cur.map(x => x.slice());
      if (r.bits > LIMIT) ratio *= 1.002 + .002 * k;
    }
    if (!res) throw new Error('did not converge on a fit; rerun with more seconds');
    const x = r24(j.pcm(res[0])), b = bands(x), df = b.map((r, z) => r.map((v, i) => v - fullb[z][i]));
    let pen = 0, pn = 0;
    for (let z = 0; z < 2; z++) { const mx = Math.max(...fullb[z]); for (let i = 0; i < df[z].length; i++) if (fullb[z][i] > mx - 24) { pen += Math.max(0, -4 - df[z][i]); pn++; } }
    const q = similarity(fullx, x) - .02 * (pn ? pen / pn : NaN);
    const bad = []; for (const z of [0, 1]) { const mx = Math.max(...fullb[z]); for (let i = 0; i < df[z].length; i++) if (df[z][i] < -4 && fullb[z][i] > mx - 24) bad.push([i, z]); }
    say(`  quality ${q.toFixed(3)}`);
    if (!top || q > top[0]) top = [q, res, bad, df];
    if (rd === rounds || !bad.length) break;
    say('  thin spots, reweighting: ' + bad.slice(0, 12).map(([i, z]) => `${i * 4}s ${z ? 'mid' : 'bass'}`).join(', '));
    const tm = j.time;
    for (const [i, z] of bad) for (let t = 0; t < S.T; t++) if (tm[t] >= i * 4 - 1 && tm[t] < i * 4 + 5) for (let qq = 0; qq < S.C; qq++) { const p = j.P[qq][t]; if (z === 0 ? p > 1 && p < 46 : p >= 40 && p < 100) W[qq][t] *= 1.8; }
    cur = res[0].map((r, qq) => Int32Array.from(r, (v, t) => bad.some(([i]) => tm[t] >= i * 4 && tm[t] < i * 4 + 4) ? S.score[qq][t] : v));      // offer those spots back in full
  }
  const [q, fit, bad, df] = top; j.q = q; j.fit = fit; j.thin = bad.map(([i, z]) => ({ sec: i * 4, band: z ? 'mid' : 'bass', db: +df[z][i].toFixed(1) })); return fit;
}

export { r24, bands, similarity };
