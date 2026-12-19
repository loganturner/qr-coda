#!/usr/bin/env node
// Turn a Standard MIDI File into one self-playing QR code (codec 01 of the QR Coda format).
//
//   node midi2qr.js inspect song.mid                        length, channels, note counts, timing grid, room
//   node midi2qr.js build song.mid -o out/name [--config c.json] [--seconds 60] [--rounds 1]
//
// As a module: encodeMidi(bytes, cfg, {seconds, rounds, say}) -> {text, head, digits, report, preview}.
//
// MIDI notes are placed on a row grid, split into monophonic lanes, and played by a few General MIDI
// instrument families (a wavetable plus a decay) and a fixed drum kit; the shared core (toolkit/core)
// picks the notes that fit.
//
// Config keys (all optional): start, end (seconds), grid ("beat" or "time"), row_ms (time grid),
// timing_tolerance (seconds), title, artist, output ("element" or "webaudio"; default by loop point), preset, weights, sections, pins, channel_weights,
// drop_channels (MIDI channels, 1-16).
import { readMidi } from './midi.js';
import { LIMIT, SR, zeros, prune, make, encodeSong, renderSong } from '../../core/select.js';
import * as QR from '../../core/qr.js';

const PITCH0 = 19;          // codec pitch = MIDI note - 19, so codec pitch 50 is A4 (MIDI 69) at tune 0
const rint = x => { const r = Math.round(x); return Math.abs(x % 1) === .5 && r % 2 ? r - 1 : r; };   // round half to even, as Python
const median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };

// ---- instruments
function wave(f, n = 16) {
  const x = Array.from({ length: n }, (_, k) => f(2 * Math.PI * (k + .5) / n)), m = Math.max(1e-9, ...x.map(Math.abs));
  return x.map(v => Math.min(9, Math.max(0, rint(4.5 + 4.5 * v / m))));
}
const S_ = Math.sin;
export const WAVES = {
  sine: wave(S_),
  piano: wave(p => S_(p) + .45 * S_(2 * p) + .2 * S_(3 * p) + .1 * S_(4 * p)),
  organ: wave(p => S_(p) + .6 * S_(2 * p) + .4 * S_(4 * p)),
  saw: wave(p => (((p / Math.PI + 1) % 2) + 2) % 2 - 1),
  square: wave(p => Math.sign(S_(p))),
  pulse: wave(p => (p % (2 * Math.PI)) < Math.PI / 2 ? 1 : -.6),
  reed: wave(p => S_(p) + .5 * S_(3 * p) + .3 * S_(5 * p)),
};
const WN = Object.keys(WAVES);
// GM program families (program // 8) -> [wave, decay digit, role]  role: 2 bass, 3 lead, 4 pad, 0 other
const FAMILY = [['piano', 2, 0], ['sine', 3, 0], ['organ', 0, 4], ['piano', 3, 0], ['sine', 2, 2], ['saw', 0, 4], ['saw', 0, 4], ['saw', 0, 3],
  ['square', 0, 3], ['reed', 0, 3], ['reed', 0, 3], ['square', 0, 3], ['saw', 0, 4], ['pulse', 3, 0], ['pulse', 2, 0], ['sine', 4, 0]];
// drum kit: noise gain, filter, decay, tone gain, tone pitch (digits; see the codec's renderer)
const KIT = { kick: [2, 9, 6, 9, 4], snare: [8, 5, 6, 6, 9], clap: [8, 4, 7, 0, 0], hat: [6, 1, 9, 0, 0], openhat: [6, 1, 5, 0, 0],
  cymbal: [6, 2, 1, 0, 0], ride: [5, 2, 3, 0, 0], tomlo: [3, 6, 5, 8, 6], tommid: [3, 6, 5, 8, 7], tomhi: [3, 6, 5, 8, 9], perc: [5, 3, 7, 0, 0] };
const KN = Object.keys(KIT);
const GMDRUM = { 35: 'kick', 36: 'kick', 37: 'perc', 38: 'snare', 40: 'snare', 39: 'clap', 42: 'hat', 44: 'hat', 46: 'openhat', 49: 'cymbal', 52: 'cymbal', 55: 'cymbal', 57: 'cymbal',
  51: 'ride', 53: 'ride', 59: 'ride', 41: 'tomlo', 43: 'tomlo', 45: 'tommid', 47: 'tommid', 48: 'tomhi', 50: 'tomhi' };
const fam = n => FAMILY[n.prog >> 3], drum = n => GMDRUM[n.pitch] || 'perc';

// All notes with start/end ticks and seconds, pitch, gain from velocity, volume and expression, channel, program.
export function notesOf(buf, cfg) {
  const { division: tpb, events } = readMidi(buf);
  let tempo = 500000, sec = 0, last = 0; const tmap = [[0, 0, tempo]];
  const prog = new Array(16).fill(0), vol = new Array(16).fill(100), expr = new Array(16).fill(127), sus = new Array(16).fill(false), held = new Map(), pend = Array.from({ length: 16 }, () => []);
  let out = [];
  const stamp = t => sec + (t - last) * tempo / 1e6 / tpb, close = (n, t) => { n.t1 = t; n.s1 = stamp(t); out.push(n); };
  for (const e of events) {
    const t = e.tick;
    if (e.type === 'set_tempo') { sec = stamp(t); last = t; tempo = e.tempo; tmap.push([t, sec, tempo]); continue; }
    if (e.channel === undefined) continue;
    const c = e.channel;
    if (e.type === 'program_change') prog[c] = e.program;
    else if (e.type === 'control_change') {
      if (e.control === 7) vol[c] = e.value; else if (e.control === 11) expr[c] = e.value;
      else if (e.control === 64) { const on = e.value >= 64; if (sus[c] && !on) { for (const n of pend[c]) close(n, t); pend[c] = []; } sus[c] = on; }
    } else if (e.type === 'note_on' && e.velocity > 0) {
      const k = c * 128 + e.note; if (held.has(k)) { close(held.get(k), t); held.delete(k); }
      const g = (e.velocity / 127) ** 2 * (vol[c] / 127) ** 2 * (expr[c] / 127) ** 2;
      held.set(k, { t0: t, s0: stamp(t), pitch: e.note, gain: g, ch: c, prog: prog[c] });
    } else if (e.type === 'note_on' || e.type === 'note_off') {
      const k = c * 128 + e.note, n = held.get(k); if (!n) continue; held.delete(k);
      if (sus[c] && c !== 9) pend[c].push(n); else close(n, t);
    }
  }
  const end = events.reduce((m, e) => Math.max(m, e.tick), 0);
  for (const n of [...held.values(), ...pend.flat()]) close(n, end);
  const drop = cfg.drop_channels || []; out = out.filter(n => !drop.includes(n.ch + 1));
  if (cfg.start || cfg.end) { const a = cfg.start || 0, b = cfg.end ?? 1e9; out = out.filter(n => a <= n.s0 && n.s0 < b); }
  out.sort((a, b) => a.t0 - b.t0 || a.ch - b.ch || a.pitch - b.pitch);
  return { tpb, tmap, notes: out };
}

// Row lengths -> [rows, ticks, samples per tick, change per row] runs, each a linear ramp, keeping the accumulated
// timing error under tol seconds. Rubato tempo maps need far fewer runs than exact steps.
export function fitRuns(dur, k, tol = .02) {
  const T = dur.length, out = [], lim = tol * SR; let t = 0, drift = 0;
  const ok = (a, b) => {
    const n = b - a; let sl, c;
    if (n > 2) { let sx = 0, sy = 0, sxx = 0, sxy = 0; for (let i = 0; i < n; i++) { const y = dur[a + i]; sx += i; sy += y; sxx += i * i; sxy += i * y; } sl = (n * sxy - sx * sy) / (n * sxx - sx * sx); c = (sy - sl * sx) / n; }
    else { sl = 0; c = 0; for (let i = 0; i < n; i++) c += dur[a + i]; c /= n; }
    let cum = 0, mx = 0; for (let i = 0; i < n; i++) { cum += sl * i + c - dur[a + i]; mx = Math.max(mx, Math.abs(cum)); }
    return [mx <= lim && Math.abs(sl / k) < 127 && c / k < 4000, sl, c];
  };
  while (t < T) {
    let lo = t + 1, hi = t + 2;
    while (hi <= T && ok(t, hi)[0]) { lo = hi; hi = t + 2 * (hi - t); }
    hi = Math.min(hi, T + 1);
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ok(t, mid)[0]) lo = mid; else hi = mid; }
    const e = lo, [, sl, c] = ok(t, e), n = e - t; void c;
    let want = drift; for (let i = t; i < e; i++) want += dur[i];
    const sq = n > 2 ? rint(sl / k * 256) / 256 : 0, q = rint(((want / k) - sq * n * (n - 1) / 2) / n * 256) / 256;
    let got = 0; for (let i = 0; i < n; i++) got += k * (q + sq * i);
    drift = want - got; out.push([n, k, q, sq]); t = e;
  }
  return out;
}

// Row index of every note start and end, and the length of each row in samples.
function grid(notes, tpb, tmap, cfg) {
  const mode = cfg.grid || 'beat', t0 = Math.min(...notes.map(n => n.s0));
  if (mode === 'beat') {
    let best = null; const sample = notes.slice(0, 4000);
    for (const div of [4, 6, 8, 12, 16, 24]) {       // rows per beat; prefer the coarsest that places notes well
      const tpr = tpb / div, err = sample.reduce((a, n) => a + Math.abs(n.t0 / tpr - rint(n.t0 / tpr)), 0) / sample.length;
      if (!best || err < best[1] - .02) best = [div, err];
      if (err < .04) break;
    }
    if (best[1] > .12 && !cfg.grid) return grid(notes, tpb, tmap, { ...cfg, grid: 'time' });     // played in, not sequenced
    const div = best[0], tpr = tpb / div, r0 = rint(Math.min(...notes.map(n => n.t0)) / tpr);
    for (const n of notes) { n.r0 = rint(n.t0 / tpr) - r0; n.r1 = Math.max(n.r0 + 1, rint(n.t1 / tpr) - r0); }
    const T = Math.max(...notes.map(n => n.r1)) + 1, sec = new Float64Array(T + 1);
    for (let i = 0, m = 0; i <= T; i++) { const tk = (i + r0) * tpr; while (m + 1 < tmap.length && tmap[m + 1][0] <= tk) m++; sec[i] = tmap[m][1] + (tk - tmap[m][0]) * tmap[m][2] / 1e6 / tpb; }
    const dur = new Float64Array(T); for (let i = 0; i < T; i++) dur[i] = (sec[i + 1] - sec[i]) * SR;
    return [T, dur, `beat grid, ${div} rows per beat`];
  }
  const rs = (cfg.row_ms || 20) / 1000;
  for (const n of notes) { n.r0 = rint((n.s0 - t0) / rs); n.r1 = Math.max(n.r0 + 1, rint((n.s1 - t0) / rs)); }
  const T = Math.max(...notes.map(n => n.r1)) + 1;
  return [T, new Float64Array(T).fill(rs * SR), `time grid, ${Math.round(rs * 1000)} ms rows`];
}

export function buildSong(buf, cfg, name = 'song') {
  let { tpb, tmap, notes } = notesOf(buf, cfg);
  if (!notes.length) throw new Error('no notes found');
  const S = {}; [S.T, S.dur, S.gridinfo] = grid(notes, tpb, tmap, cfg); const T = S.T;
  const ton = notes.filter(n => n.ch !== 9), key = n => fam(n)[0] + '/' + fam(n)[1];
  const vkeys = [...new Map(ton.map(n => [key(n), fam(n).slice(0, 2)])).values()].sort((a, b) => WN.indexOf(a[0]) - WN.indexOf(b[0]) || a[1] - b[1]);
  const vk = vkeys.map(([w, d]) => w + '/' + d), wl = [...new Set(vkeys.map(k => k[0]))].sort((a, b) => WN.indexOf(a) - WN.indexOf(b));
  S.waves = wl.map(w => WAVES[w]); S.N = 16; S.voices = vkeys.map(([w, d]) => [wl.indexOf(w), d, [0, 0]]);
  S.programs = vk.map(k => { const cnt = new Map(); for (const n of ton) if (key(n) === k) cnt.set(n.prog, (cnt.get(n.prog) || 0) + 1); return [...cnt].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0]; });
  const dk = [...new Set(notes.filter(n => n.ch === 9).map(drum))].sort((a, b) => KN.indexOf(a) - KN.indexOf(b)); S.drums = dk.map(k => KIT[k]);
  const mode = a => { const m = new Map(); for (const x of a) m.set(x, (m.get(x) || 0) + 1); return [...m].sort((x, y) => y[1] - x[1] || x[0] - y[0])[0]?.[0] ?? 0; };
  S.drumKeys = dk.map(k => mode(notes.filter(n => n.ch === 9 && drum(n) === k).map(n => n.pitch)));     // GM key each kit drum stands for (Bagatelle 0.2 hint)
  const gmax = Math.max(...notes.map(n => n.gain));
  for (const n of notes) {
    if (n.ch === 9) { n.cell0 = 100 + dk.indexOf(drum(n)); n.voice = 0; }
    else { n.cell0 = Math.min(99, Math.max(2, n.pitch - PITCH0)); n.voice = vk.indexOf(key(n)); }
    const db = -10 * Math.log10(Math.max(n.gain, 1e-9) / gmax); n.level = Math.trunc(Math.min(7, rint(db / 3)));
  }
  // monophonic lanes per MIDI channel
  let lanes = []; const rowsec = S.dur.reduce((a, b) => a + b, 0) / T / SR, cap = Math.max(2, Math.trunc(1.2 / rowsec)), li = new Map();
  for (let c = 0; c < 16; c++) {
    const busy = [];
    for (const n of notes) {
      if (n.ch !== c) continue;
      let k = busy.findIndex(e => e <= n.r0);
      if (k < 0) { busy.push(0); k = busy.length - 1; li.set(c * 1000 + k, lanes.length); lanes.push([c, k]); }
      busy[k] = c === 9 ? n.r0 + 1 : fam(n)[1] === 0 ? n.r1 : Math.min(n.r1, n.r0 + cap); n.lane = li.get(c * 1000 + k);
    }
  }
  if (lanes.length > 32) {      // keep the 32 busiest lanes
    const cnt = new Array(lanes.length).fill(0); for (const n of notes) cnt[n.lane]++;
    const keep = cnt.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, 32).map(x => x[1]).sort((a, b) => a - b), ki = new Map(keep.map((l, i) => [l, i]));
    notes = notes.filter(n => ki.has(n.lane)); for (const n of notes) n.lane = ki.get(n.lane); lanes = keep.map(k => lanes[k]);
  }
  const C = lanes.length, A = zeros(C, T);
  for (const n of [...notes].sort((a, b) => a.r0 - b.r0)) {
    const q = n.lane; A[q][n.r0] = n.cell0 + 128 * (n.voice * 8 + n.level);
    if (n.ch !== 9 && n.r1 < T && A[q][n.r1] === 0) A[q][n.r1] = 1;
  }
  for (let q = 0; q < C; q++) {       // an off right before the lane's next note adds nothing
    const on = []; for (let t = 0; t < T; t++) if (A[q][t] > 1) on.push(t);
    for (let t = 0, i = 0; t < T; t++) { if (A[q][t] !== 1) continue; while (i < on.length && on[i] <= t) i++; if (i < on.length && on[i] - t <= 1) A[q][t] = 0; }
  }
  S.score = A; S.C = C; S.chan = Array.from({ length: C }, (_, i) => i); S.lanes = lanes;
  S.ticks = Math.trunc(Math.min(31, Math.max(1, Math.ceil(Math.max(...S.dur) / 3500))));     // samples per tick must stay under 4,096
  S.roles = lanes.map((_, q) => {
    const ps = notes.filter(n => n.lane === q); if (lanes[q][0] === 9) return 1;
    const med = ps.length ? median(ps.map(n => n.pitch)) : 60, r = ps.length ? fam(ps[0])[2] : 0; return med < 48 ? 2 : r;
  });
  S.lanePrograms = lanes.map(([c], q) => c === 9 ? 0 : mode(notes.filter(n => n.lane === q).map(n => n.prog)));     // per-channel GM program (0.2, mode 2)
  S.notes = notes.length; S.length = S.dur.reduce((a, b) => a + b, 0) / SR;
  S.title = cfg.title || name.replace(/\.[^.]*$/, '').replace(/_/g, ' ').slice(0, 63);
  return S;
}

// Bagatelle 0.1 limits a song to 2^25 samples (about 12.7 minutes), 65,535 rows and 2^20 cells; a longer song is
// cut at the point that fits, and the cut is reported in the grid info.
const MAXLEN = (2 ** 25 - 9) / SR;
function fitSong(buf, cfg, name) {
  let S = buildSong(buf, cfg, name);
  for (let i = 0; i < 6; i++) {
    const over = Math.max(S.length / (MAXLEN - 1), S.T / 65535, S.C * S.T / 2 ** 20);
    if (over <= 1) return S;
    const end = (cfg.start || 0) + (S.length / over) * .98;
    S = buildSong(buf, { ...cfg, end: Math.min(cfg.end ?? 1e9, end) }, name); S.gridinfo += `, cut at ${end.toFixed(0)} s to fit Bagatelle's length limits`;
  }
  throw new Error('could not fit the song within Bagatelle\'s length limits; set "end"');
}

export class MidiJob {
  constructor(buf, cfg = {}, name) {
    this.cfg = cfg; const S = this.S = fitSong(buf, cfg, name), k = S.ticks; let tol = cfg.timing_tolerance;
    if (tol) this.runs = fitRuns(S.dur, k, tol);
    else for (tol of [.015, .025, .04, .06, .08]) { this.runs = fitRuns(S.dur, k, tol); if (this.runs.length <= 40) break; }     // each run costs about 7 bytes
    if (this.runs.length > 255) throw new Error('tempo map too complex; try "grid": "time"');
    S.gridinfo += `, ${this.runs.length} tempo runs within ${Math.round(tol * 1000)} ms`; this.gain = .25;
    this.time = new Float64Array(S.T + 1); for (let t = 0; t < S.T; t++) this.time[t + 1] = this.time[t] + S.dur[t] / SR;
  }
  song(score, S = this.S) {
    const c = this.cfg, roles = S.roles2 || S.roles, C = score.length, title = 'title' in c ? c.title : S.title;
    return { meta: Object.fromEntries([['title', title], ['artist', c.artist]].filter(([, v]) => v)), score: score.map(r => Array.from(r)), runs: this.runs.map(r => [...r]), loop: [1, 0], gain: this.gain, tune: 0,
      flags: { w32: false, interp: true, vib: false, glide: false, arps: false }, waves: S.waves, voices: S.voices.length ? S.voices.map(v => [v[0], v[1], 0, 0]) : [[0, 0, 0, 0]],
      drums: S.drums, ...(c.output ? { output: c.output } : {}), roles: roles.length >= C ? roles.slice(0, C) : [...roles, ...new Array(C - roles.length).fill(0)],
      programs: (() => { const p = S.lanePrograms2 || S.lanePrograms; return p.length >= C ? p.slice(0, C) : [...p, ...new Array(C - p.length).fill(0)]; })(), programMode: 2,
      drumKeys: S.drumKeys && S.drumKeys.length ? S.drumKeys : null };
  }
  // codec 01 encode of a (reduced) score after dropping unused channels and instruments; full adds the code and a decode check
  enc(score, full = false) {
    let S = this.S, sc = score;
    if (score.some(r => r.some(v => v > 1))) { let keep, uv; [S, sc, keep, uv] = prune(this.S, score); S.roles2 = keep.map(q => this.S.roles[q]); S.lanePrograms2 = keep.map(q => this.S.lanePrograms[q]); }
    const { rep, r } = encodeSong(this.song(sc, S), full); return full ? { rep, r } : rep;
  }
  pcm(score) { return renderSong(this.song(score)); }
}

// One MIDI file -> code text and build report (the same report keys as the old Python midi2qr.py).
export async function encodeMidi(buf, cfg = {}, { seconds = 60, rounds = 1, name = 'song', say = () => {} } = {}) {
  const t0 = Date.now(), j = new MidiJob(buf, cfg, name);
  await make(j, seconds, { rounds, say }); const [sc, , st] = j.fit, { rep, r } = j.enc(sc, true);
  if (!rep.verified) throw new Error('decoder check failed; do not ship this code');
  if (rep.over_cap.length) throw new Error(rep.over_cap.join('; '));
  if (rep.bits > LIMIT) throw new Error('does not fit');
  const m = QR.matrix(r.headText, r.D); rep.scan_ok = await QR.scans(r.headText, r.D, m); rep.version = m.version;
  if (!rep.scan_ok) throw new Error('the image did not read back correctly');
  const report = { file: name, seconds: +j.S.length.toFixed(1), grid: j.S.gridinfo, notes_kept: st[2], notes_total: st[3], ...rep, thin_spots: j.thin, build_seconds: Math.round((Date.now() - t0) / 1000) };
  return { text: r.headText + r.D, head: r.headText, digits: r.D, player: r.pl.text, report, preview: () => j.pcm(sc) };
}

// ---- command line
async function main(argv) {
  const fs = await import('node:fs'), path = await import('node:path'), { spawnSync } = await import('node:child_process');
  const a = { out: 'out/song', seconds: 60, rounds: 1 }, pos = [];
  for (let i = 0; i < argv.length; i++) { const x = argv[i]; if (x === '-o' || x === '--out') a.out = argv[++i]; else if (x === '--config') a.config = argv[++i]; else if (x === '--preset') a.preset = argv[++i]; else if (x === '--seconds') a.seconds = +argv[++i]; else if (x === '--rounds') a.rounds = +argv[++i]; else pos.push(x); }
  const [cmd, file] = pos; if (!['inspect', 'build'].includes(cmd) || !file) { console.error('usage: midi2qr.js inspect|build song.mid [-o out/name] [--config c.json] [--preset P] [--seconds 60] [--rounds 1]'); process.exit(2); }
  const cfg = a.config ? JSON.parse(fs.readFileSync(a.config, 'utf8')) : {}; if (a.preset) cfg.preset = a.preset;
  const buf = fs.readFileSync(file), name = path.basename(file);
  if (cmd === 'inspect') {
    const j = new MidiJob(buf, cfg, name), S = j.S, by = {}; for (const [c] of S.lanes) by[c] = (by[c] || 0) + 1;
    console.log(`${name}: ${S.notes} notes, ${S.length.toFixed(1)} s, ${S.gridinfo}, ${S.T} rows, ${S.C} lanes`);
    console.log('lanes per MIDI channel:', Object.entries(by).map(([c, n]) => `ch${+c + 1}:${n}`).join(', '));
    console.log('instrument families:', S.voices.map(v => `${WN.find(w => WAVES[w] === S.waves[v[0]])}/decay ${v[1]}`).join(', '), '| drums:', S.drums.length);
    j.gain = 1e-3; const r = j.enc(zeros(S.C, S.T)), room = (LIMIT - r.bits) / 8, n = S.score.reduce((a, row) => a + row.filter(v => v > 1).length, 0), full = j.enc(S.score);
    console.log(`every note: ${full.bits}/${LIMIT} bits (${full.bits <= LIMIT ? 'fits' : 'does not fit'}); room for the score about ${room.toFixed(0)} bytes = ${(room * 8 / n).toFixed(2)} bits per note`);
    return;
  }
  const res = await encodeMidi(buf, cfg, { seconds: a.seconds, rounds: a.rounds, name, say: (...x) => console.log(...x) }), pre = a.out;
  fs.mkdirSync(path.dirname(path.resolve(pre)), { recursive: true });
  fs.writeFileSync(pre + '.uri', res.text); fs.writeFileSync(pre + '.player.js', res.player); await QR.png(pre + '.png', res.head, res.digits);
  const x = res.preview(), ff = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'f32le', '-ar', '44100', '-ac', '1', '-i', '-', '-b:a', '160k', pre + '-preview.mp3'], { input: Buffer.from(x.buffer, x.byteOffset, x.byteLength) });
  if (ff.error) console.log('(no ffmpeg: skipped the MP3 preview)');
  fs.writeFileSync(pre + '.report.json', JSON.stringify(res.report, null, 1)); console.log(JSON.stringify(res.report, null, 1)); console.log('wrote', pre + '.png');
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('midi2qr.js')) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exit(1); });
