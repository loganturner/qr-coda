// Bagatelle 0.2 reference renderer: settings + score -> mono PCM at 44,100 Hz (CODEC01.md, "Synth").
// Plain ES2020, no dependencies. Readable on purpose: this file and CODEC01.md define the sound together.
// The buffer is a Float32Array and every write rounds to binary32, as AudioBuffer channel data does.

const SEED = 2463534242;   // xorshift32 seed, reset per channel

// Row tempo table: [ticks, samples per tick] per row. Samples per tick advances by repeated addition.
export function rowTable(runs) {
  const R = [];
  for (const [n, k, d0, e] of runs) for (let i = 0, d = d0 / 256; i < n; i++, d += e / 256) R.push([k, d]);
  return R;
}

export function songLength(runs) {   // floor of the tick-by-tick sum, plus 9
  let E = 0;
  for (const [k, d] of rowTable(runs)) for (let z = 0; z < k; z++) E += d;
  return Math.floor(E) + 9;
}

export function loopStartSample(runs, loop) {   // sample where the loop row starts, or -1
  if (!loop[0]) return -1;
  let E = 0, t = 0;
  for (const [k, d] of rowTable(runs)) { if (t++ === loop[1]) return Math.floor(E); for (let z = 0; z < k; z++) E += d; }
  return -1;
}

export function render(s, score) {
  const N = s.flags.w32 ? 32 : 16, R = rowTable(s.runs), len = songLength(s.runs);
  const W = s.waves.map(w => w.map(x => x / 4.5 - 1));
  const f0 = 440 * 2 ** (s.tune / 1200) / 44100, gain = s.gain / 1024;
  const tonal = W.length > 0, drums = s.drums.length > 0;
  const b = new Float32Array(len);
  for (const cells of score) {                  // channels in order; each adds into the shared buffer
    let E = 0, o = 0, f = 0, x32 = SEED | 0;    // xorshift state as a signed 32-bit integer
    let i = 0, note = 0, P = 0, V = 0, K = 0, F = 0, wave = null, arp = [0, 0, 0], vib = 0;
    let I = 0, L = 0, G = 0, H = 0, J = 0, T = 0;
    for (let t = 0; t < cells.length; t++) {
      const c = cells[t], [h, d] = R[t], n = c & 127;
      if (n) {                                    // any event: note on, drum hit or note off
        if (s.flags.glide) f = n < 100 && note > 1 && note < 100 && t - o < 3 && (n - note) ** 2 < 9 ? note - n : 0;
        if (note !== n) o = t;                    // row of the last change of note
        note = n;
        V = gain * 2 ** (-(c >> 7 & 7) / 2);      // level 0 to 7, 3 dB steps
        const drumHit = tonal && drums ? note > 99 : !tonal;
        if (tonal && drums ? true : note > 1) {   // (with both, note off also selects voice 0; it is silent either way)
          if (drumHit) {
            const g = s.drums[note - 100];        // noise gain, filter, decay, tone gain, tone pitch
            I = i; L = 0; H = 2 ** -g[1]; K = g[2] * 6 + 2;
            G = g[0] > 0 ? 2 ** (g[0] / 2 - 3.5) : 0; J = g[3] > 0 ? 2 ** (g[3] / 2 - 3.5) : 0; T = g[4] * 0.0952;
          } else {
            const v = s.voices[c >> 10];          // wave, decay, arpeggio steps
            K = 0.3 * 2 ** v[1]; if (s.flags.arps) arp = [0, v[2], v[3]]; wave = W[v[0]];
            if (s.flags.vib) vib = v[v.length - 1] * 0.055;   // depth in semitones (digit 4 = 0.22)
          }
        }
        K = Math.exp(-K / 44100);                 // per-sample decay factor
      }
      for (let k = h - 1; k >= 0; k--) {          // ticks of this row
        if (tonal) {
          let p = note;
          if (s.flags.glide) p += f;
          if (s.flags.arps) p += arp[(h - k - 1) % 3];
          if (s.flags.vib) p += t - o > 1 ? vib * Math.sin(i / 919) : 0;
          F = 2 ** ((p - 50) / 12) * f0;          // phase step per sample
        }
        let m = (E += d) - i | 0;                 // samples in this tick
        if (note < 2 || V < 1e-4) i += m;
        else for (; m--; V *= K) {
          const at = i++;                         // the sample formulas below see i already advanced
          let y;
          if (tonal && (!drums || note <= 99)) {
            P += F;
            if (s.flags.interp) { const x = P % 1 * N, r = wave[x | 0]; y = r + (wave[x + 1 & N - 1] - r) * (x % 1); }
            else y = wave[P % 1 * N | 0];
          } else {
            x32 ^= x32 << 13; x32 ^= x32 >>> 17; x32 ^= x32 << 5;
            const r = (x32 >>> 0) / 2 ** 31 - 1;
            y = G * (r - (L += (r - L) * H)) + (J && J * Math.sin(T * Math.sqrt(i - I)));
          }
          if (at < len) b[at] += V * y;
        }
        if (s.flags.glide) f -= Math.sign(f);
      }
    }
  }
  return b;
}
