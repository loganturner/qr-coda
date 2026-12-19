// Audio measures used to judge a reduced score against the full one: 44.1 -> 24 kHz resampling, band
// levels per 4 s window and log-mel spectrogram correlation. Ports of the scipy calls in mod2qr.py.

// scipy.signal.resample_poly(x, 80, 147): Kaiser (beta 5) windowed-sinc FIR, polyphase.
let H;
function taps(up, down) {
  const mx = Math.max(up, down), half = 10 * mx, n = 2 * half + 1, fc = 1 / mx, h = new Float64Array(n), beta = 5, i0b = i0(beta);
  let s = 0;
  for (let k = 0; k < n; k++) {
    const m = k - half, x = fc * m, sinc = m === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x), r = 2 * k / (n - 1) - 1;
    h[k] = fc * sinc * i0(beta * Math.sqrt(Math.max(0, 1 - r * r))) / i0b; s += h[k];
  }
  for (let k = 0; k < n; k++) h[k] *= up / s;
  return { h, half };
}
function i0(x) { let s = 1, t = 1; for (let k = 1; k < 50; k++) { t *= (x / (2 * k)) ** 2; s += t; if (t < 1e-17 * s) break; } return s; }

export function r24(x) {
  const up = 80, down = 147; H = H || taps(up, down); const { h, half } = H, N = x.length, M = Math.ceil(N * up / down), y = new Float64Array(M);
  for (let m = 0; m < M; m++) {
    const c = m * down + half;             // position in the upsampled signal, shifted to the filter centre
    let j1 = Math.floor(c / up), j0 = Math.ceil((c - h.length + 1) / up), s = 0;
    if (j0 < 0) j0 = 0; if (j1 > N - 1) j1 = N - 1;
    for (let j = j0; j <= j1; j++) s += x[j] * h[c - j * up];
    y[m] = s;
  }
  return y;
}

// butter(4, 160, 'low') and butter(4, [300, 3000], 'band') at 24 kHz, as second-order sections
const LOW = [[1.8227112189045238e-07, 3.6454224378090476e-07, 1.8227112189045238e-07, 1.0, -1.9238169170534618, 0.9255059128847146], [1.0, 2.0, 1.0, 1.0, -1.96672860052705, 0.9684552702418497]];
const MID = [[0.007184041070521217, 0.014368082141042434, 0.007184041070521217, 1.0, -1.0159305734519262, 0.29474215376342267], [1.0, 2.0, 1.0, 1.0, -1.1714825985661996, 0.6337000447072787],
  [1.0, -2.0, 1.0, 1.0, -1.8400719920559148, 0.8481678305485328], [1.0, -2.0, 1.0, 1.0, -1.9435286282842816, 0.9497868285396823]];
function sosfilt(sos, x) {
  let y = Float64Array.from(x);
  for (const [b0, b1, b2, , a1, a2] of sos) { let z1 = 0, z2 = 0; for (let i = 0; i < y.length; i++) { const v = y[i], o = b0 * v + z1; z1 = b1 * v - a1 * o + z2; z2 = b2 * v - a2 * o; y[i] = o; } }
  return y;
}

// level in dB per 4 s window: [low, mid, all]
export function bands(x, win = 4) {
  const n = Math.round(win * 24000), k = Math.max(1, Math.floor(x.length / n));
  return [sosfilt(LOW, x), sosfilt(MID, x), x].map(y => { const o = []; for (let i = 0; i < k; i++) { let s = 0, c = 0; for (let t = i * n; t < Math.min(y.length, (i + 1) * n); t++) { s += y[t] * y[t]; c++; } o.push(10 * Math.log10(s / Math.max(1, c) + 1e-12)); } return o; });
}

// power spectrogram (Hann 1024, hop 480, zero-padded edges as scipy.signal.stft) through 80 mel bands
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const p = i + k, q = p + len / 2, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr; re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti; const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } }
  }
}
let MEL;
function melW() {
  if (MEL) return MEL;
  const nb = 513, n = 80, m = f => 2595 * Math.log10(1 + f / 700), lo = m(40), hi = m(11500), hz = [];
  for (let i = 0; i < n + 2; i++) hz.push(700 * (10 ** ((lo + (hi - lo) * i / (n + 1)) / 2595) - 1));
  const W = [];
  for (let i = 0; i < n; i++) {
    const w = new Float64Array(nb); let any = false;
    for (let k = 0; k < nb; k++) { const f = k * 24000 / 1024; w[k] = Math.max(0, Math.min((f - hz[i]) / (hz[i + 1] - hz[i]), (hz[i + 2] - f) / (hz[i + 2] - hz[i + 1]))); any ||= w[k] > 0; }
    if (!any) { let b = 0; for (let k = 1; k < nb; k++) if (Math.abs(k * 24000 / 1024 - hz[i + 1]) < Math.abs(b * 24000 / 1024 - hz[i + 1])) b = k; w[b] = 1; }
    W.push(w);
  }
  return (MEL = W);
}
function logmel(x) {
  const N = 1024, hop = 480, W = melW(), win = new Float64Array(N);
  for (let i = 0; i < N; i++) win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N);
  const L = x.length + N, extra = (L - N) % hop ? hop - (L - N) % hop : 0, pad = new Float64Array(L + extra); pad.set(x, N / 2);
  const frames = (pad.length - N) / hop + 1, out = new Float64Array(80 * frames), re = new Float64Array(N), im = new Float64Array(N);
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < N; i++) { re[i] = pad[f * hop + i] * win[i]; im[i] = 0; }
    fft(re, im);
    for (let b = 0; b < 80; b++) { const w = W[b]; let s = 0; for (let k = 0; k <= N / 2; k++) if (w[k]) s += w[k] * (re[k] * re[k] + im[k] * im[k]); out[b * frames + f] = s; }
  }
  return out;
}

export function similarity(a, b) {
  const n = Math.min(a.length, b.length); let ea = 0, eb = 0; for (let i = 0; i < n; i++) { ea += a[i] * a[i]; eb += b[i] * b[i]; }
  const g = Math.sqrt((ea / n) / (eb / n + 1e-12)), bb = new Float64Array(n); for (let i = 0; i < n; i++) bb[i] = b[i] * g;
  const A = logmel(a.subarray(0, n)), B = logmel(bb); let mA = 0; for (const v of A) mA += v; const fl = mA / A.length * 1e-4;
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0; const m = A.length;
  for (let i = 0; i < m; i++) { const x = Math.log(A[i] + fl), y = Math.log(B[i] + fl); sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; }
  return (sxy - sx * sy / m) / Math.sqrt((sxx - sx * sx / m) * (syy - sy * sy / m));
}
