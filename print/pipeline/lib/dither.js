// Tone mapping and 1-bit error diffusion for nameplate portraits.
//
// prepare(): grayscale -> CLAHE local contrast -> unsharp mask -> Lanczos resize -> percentile stretch
// -> gamma -> background to white (mask) and highlight cap -> optional fade. diffuse(): serpentine error
// diffusion with a choice of kernels. Atkinson drops a quarter of the error, which keeps highlights clean
// and shadows open at low resolution (the 1-bit Macintosh look); Stucki and Jarvis keep more mid-tones.
import sharp from 'sharp';

export const KERNELS = {
  floyd: [16, [[1, 0, 7], [-1, 1, 3], [0, 1, 5], [1, 1, 1]]],
  jarvis: [48, [[1, 0, 7], [2, 0, 5], [-2, 1, 3], [-1, 1, 5], [0, 1, 7], [1, 1, 5], [2, 1, 3], [-2, 2, 1], [-1, 2, 3], [0, 2, 5], [1, 2, 3], [2, 2, 1]]],
  stucki: [42, [[1, 0, 8], [2, 0, 4], [-2, 1, 2], [-1, 1, 4], [0, 1, 8], [1, 1, 4], [2, 1, 2], [-2, 2, 1], [-1, 2, 2], [0, 2, 4], [1, 2, 2], [2, 2, 1]]],
  atkinson: [8, [[1, 0, 1], [2, 0, 1], [-1, 1, 1], [0, 1, 1], [1, 1, 1], [0, 2, 1]]],
};

// gray: Float64Array of 0 (black) .. 1 (white). Returns Uint8Array, 1 = black ink.
export function diffuse(gray, w, h, kernel = 'atkinson') {
  const [div, taps] = KERNELS[kernel]; const P = 2, W = w + 2 * P;
  const a = new Float64Array(W * (h + 2 * P)).fill(1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[(y + P) * W + x + P] = gray[y * w + x];
  const ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const rev = y % 2 === 1;
    for (let n = 0; n < w; n++) {
      const x = rev ? w - 1 - n : n, k = (y + P) * W + x + P, old = a[k], nw = old >= 0.5 ? 1 : 0;
      ink[y * w + x] = nw ? 0 : 1; const err = (old - nw) / div;
      for (const [dx, dy, wt] of taps) a[(y + P + dy) * W + x + P + (rev ? -dx : dx)] += err * wt;
    }
  }
  return ink;
}

// Contrast-limited adaptive histogram equalization on 8-bit gray (like OpenCV's createCLAHE).
export function clahe(src, w, h, clipLimit = 2, tiles = 8) {
  const tx = tiles, ty = tiles, tw = w / tx, th = h / ty, luts = [];
  for (let j = 0; j < ty; j++) for (let i = 0; i < tx; i++) {
    const hist = new Float64Array(256);
    const x0 = Math.floor(i * tw), x1 = Math.floor((i + 1) * tw), y0 = Math.floor(j * th), y1 = Math.floor((j + 1) * th);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) hist[src[y * w + x]]++;
    const n = (x1 - x0) * (y1 - y0), clip = Math.max(1, clipLimit * n / 256);
    let excess = 0; for (let v = 0; v < 256; v++) if (hist[v] > clip) { excess += hist[v] - clip; hist[v] = clip; }
    for (let v = 0; v < 256; v++) hist[v] += excess / 256;
    const lut = new Uint8Array(256); let c = 0;
    for (let v = 0; v < 256; v++) { c += hist[v]; lut[v] = Math.min(255, Math.round(c * 255 / n)); }
    luts.push(lut);
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const gy = Math.min(Math.max(y / th - 0.5, 0), ty - 1), j0 = Math.floor(gy), j1 = Math.min(j0 + 1, ty - 1), fy = gy - j0;
    for (let x = 0; x < w; x++) {
      const gx = Math.min(Math.max(x / tw - 0.5, 0), tx - 1), i0 = Math.floor(gx), i1 = Math.min(i0 + 1, tx - 1), fx = gx - i0, v = src[y * w + x];
      const a = luts[j0 * tx + i0][v] * (1 - fx) + luts[j0 * tx + i1][v] * fx, b = luts[j1 * tx + i0][v] * (1 - fx) + luts[j1 * tx + i1][v] * fx;
      out[y * w + x] = Math.round(a * (1 - fy) + b * fy);
    }
  }
  return out;
}

function percentile(values, p) {
  const s = Float64Array.from(values).sort(); return s[Math.min(s.length - 1, Math.max(0, Math.round(p / 100 * (s.length - 1))))];
}

async function resizeGray(buf, w, h, ow, oh) {
  return new Uint8Array(await sharp(Buffer.from(buf), { raw: { width: w, height: h, channels: 1 } }).resize(ow, oh, { kernel: 'lanczos3', fit: 'fill' }).extractChannel(0).raw().toBuffer());
}

/**
 * image: path or Buffer; box: [left, top, width, height] in source pixels; size: [w, h] output pixels.
 * opts: mask (path; white = keep), mirror, gamma, white (highlight cap), clahe, contrast [lo, hi] percentiles,
 * sharpen (unsharp amount), fade (Float64Array w*h, 1 = fade to white).
 * Returns Float64Array 0 (black) .. 1 (white).
 */
export async function prepare(image, box, size, opts = {}) {
  const { gamma = 1, white = 0.86, clahe: clip = 2, contrast = [0.5, 99.5], sharpen = 0.8, mirror = false } = opts;
  const [left, top, cw, ch] = box.map(Math.round), [ow, oh] = size;
  let s = sharp(image).removeAlpha().extract({ left, top, width: cw, height: ch }).greyscale().extractChannel(0);
  if (mirror) s = s.flop();
  let g = new Uint8Array(await s.raw().toBuffer());
  if (clip) g = clahe(g, cw, ch, clip, Math.max(2, Math.round(Math.min(cw, ch) / 160)));
  if (sharpen) {
    const sigma = Math.max(2, cw / 80) / 2;
    const blur = new Uint8Array(await sharp(Buffer.from(g), { raw: { width: cw, height: ch, channels: 1 } }).blur(sigma).extractChannel(0).raw().toBuffer());
    for (let i = 0; i < g.length; i++) g[i] = Math.max(0, Math.min(255, Math.round(g[i] + sharpen * (g[i] - blur[i]))));
  }
  const small = await resizeGray(g, cw, ch, ow, oh);
  let m = null;
  if (opts.mask) {
    let ms = sharp(opts.mask).removeAlpha().extract({ left, top, width: cw, height: ch }).greyscale().extractChannel(0); if (mirror) ms = ms.flop();
    m = new Uint8Array(await ms.resize(ow, oh, { kernel: 'lanczos3', fit: 'fill' }).extractChannel(0).raw().toBuffer());
  }
  const a = new Float64Array(ow * oh); for (let i = 0; i < a.length; i++) a[i] = small[i] / 255;
  const sel = m ? a.filter((_, i) => m[i] > 127) : a;
  const lo = percentile(sel.length ? sel : a, contrast[0]), hi = percentile(sel.length ? sel : a, contrast[1]);
  for (let i = 0; i < a.length; i++) {
    let v = Math.min(1, Math.max(0, (a[i] - lo) / Math.max(hi - lo, 1e-6))) ** gamma * white;
    if (m) { const k = m[i] / 255; v = v * k + (1 - k); }
    if (opts.fade) v = v + (1 - v) * opts.fade[i];
    a[i] = v;
  }
  return a;
}
