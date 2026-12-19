// Grayscale bitmaps: 0 = black ink, 255 = paper. Everything the pipeline draws is one of these.
import sharp from 'sharp';

export class Bitmap {
  constructor(w, h, fill = 255) {
    this.w = w; this.h = h; this.data = new Uint8Array(w * h).fill(fill);
  }
  static async fromFile(path) {
    const { data, info } = await sharp(path).removeAlpha().greyscale().extractChannel(0).raw().toBuffer({ resolveWithObject: true });
    const b = new Bitmap(info.width, info.height); b.data.set(data); return b;
  }
  get(x, y) { return this.data[y * this.w + x]; }
  set(x, y, v) { this.data[y * this.w + x] = v; }
  // Copy src onto this at (x, y). mode 'copy' replaces pixels, 'darken' keeps the darker of the two.
  blit(src, x, y, mode = 'copy') {
    for (let j = 0; j < src.h; j++) {
      const ty = y + j; if (ty < 0 || ty >= this.h) continue;
      for (let i = 0; i < src.w; i++) {
        const tx = x + i; if (tx < 0 || tx >= this.w) continue;
        const v = src.data[j * src.w + i], k = ty * this.w + tx;
        this.data[k] = mode === 'darken' ? Math.min(this.data[k], v) : v;
      }
    }
    return this;
  }
  fillRect(x0, y0, x1, y1, v = 0) {
    for (let y = Math.max(0, y0); y < Math.min(this.h, y1); y++) this.data.fill(v, y * this.w + Math.max(0, x0), y * this.w + Math.min(this.w, x1));
    return this;
  }
  crop(x, y, w, h) {
    const b = new Bitmap(w, h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const sx = x + i, sy = y + j;
      if (sx >= 0 && sy >= 0 && sx < this.w && sy < this.h) b.data[j * w + i] = this.data[sy * this.w + sx];
    }
    return b;
  }
  threshold(t = 128) { for (let i = 0; i < this.data.length; i++) this.data[i] = this.data[i] >= t ? 255 : 0; return this; }
  // From a boolean ink mask (true = black), each cell scaled up by `scale` pixels.
  static fromInk(ink, w, h, scale = 1) {
    const b = new Bitmap(w * scale, h * scale);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ink[y * w + x]) b.fillRect(x * scale, y * scale, (x + 1) * scale, (y + 1) * scale, 0);
    return b;
  }
  async savePng(path, { dpi = 600, bilevel = true } = {}) {
    let s = sharp(Buffer.from(this.data), { raw: { width: this.w, height: this.h, channels: 1 } }).withMetadata({ density: dpi });
    s = bilevel ? s.png({ palette: true, colours: 2, compressionLevel: 9 }) : s.png();
    await s.toFile(path);
  }
  // Pack to 1 bit per pixel, rows padded to a byte, 1 = white (PDF DeviceGray convention).
  packBits() {
    const stride = Math.ceil(this.w / 8), out = new Uint8Array(stride * this.h);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++)
      if (this.data[y * this.w + x] >= 128) out[y * stride + (x >> 3)] |= 0x80 >> (x & 7);
    return out;
  }
  async downscale(factor, path) {
    await sharp(Buffer.from(this.data), { raw: { width: this.w, height: this.h, channels: 1 } })
      .resize(Math.round(this.w / factor), Math.round(this.h / factor), { kernel: 'lanczos3' }).png().toFile(path);
  }
}

// Lay bitmaps out in a grid for review sheets.
export function contactSheet(tiles, cols, gap = 20) {
  const cw = Math.max(...tiles.map(t => t.w)), ch = Math.max(...tiles.map(t => t.h));
  const rows = Math.ceil(tiles.length / cols);
  const s = new Bitmap(cols * (cw + gap) + gap, rows * (ch + gap) + gap, 255);
  tiles.forEach((t, i) => s.blit(t, gap + (i % cols) * (cw + gap), gap + Math.floor(i / cols) * (ch + gap)));
  return s;
}
