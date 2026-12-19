// Stage: portrait -> 1-bit nameplate art at build/art/<id>.png, sized by the deck's layout.
//
// card.portrait.crop: [left, top, right] as fractions of the image width/height; the bottom follows
//   from the layout's art aspect ratio. Judgment: frame head and shoulders, eyes about 40% down.
// card.portrait.mirror: true flips the image so the face turns toward the text (left).
// card.portrait.mask: "auto" (portraits/<id>.mask.png), "none" (soft oval vignette), "oval" (crisp oval
//   frame: inside kept as is, outside white), or a path to a mask image.
// card.portrait.maskAdd: [[cx, cy, rx, ry], ...] ellipses in source-image fractions added to the mask
//   (for an ear or hair the model cut off).
// Pixels are one code module (layout.moduleDots), so the art sits on the code's dot grid.
// card.portrait.gamma (1.0), .kernel ("atkinson"), .white (0.86 highlight cap), .clahe (2.0), .contrast ([0.5, 99.5] stretch percentiles): tone knobs.
import fs from 'node:fs';
import sharp from 'sharp';
import { prepare, diffuse } from '../lib/dither.js';
import { Bitmap } from '../lib/raster.js';
import { isGap } from '../lib/deck.js';
import { layoutFor } from '../layouts/index.js';

export default {
  name: 'art', scope: 'card', version: 1, code: ['stages/art.js', 'lib/dither.js', 'lib/raster.js', 'layouts/card-2x3375.js', 'lib/qr.js'], keys: ['portrait', 'layout'], deckKeys: ['layout'],
  describe: 'Dither the portrait to 1 bit (build/art/<id>.png)',
  gaps(card) {
    const p = card.portrait || {}, g = [];
    if (isGap(p.crop)) g.push({ field: 'portrait.crop', ask: '[left, top, right] fractions framing head and shoulders; bottom follows from the art aspect. Check build/review/art.png.' });
    if (isGap(p.mirror)) g.push({ field: 'portrait.mirror', ask: 'true if the face turns toward the viewer\'s right in the source, so it faces the text after flipping. Judge by where the nose points relative to the eyes.' });
    return g;
  },
  inputs(card, ctx) { const m = card.portrait?.mask; return [ctx.p('codes', card.id + '.uri'), ctx.p('portraits', card.id + '.jpg'), ...(m === 'auto' ? [ctx.p('portraits', card.id + '.mask.png')] : m && m !== 'none' && m !== 'oval' ? [ctx.p(m)] : [])]; },
  outputs(card, ctx) { return [ctx.p('build', 'art', card.id + '.png')]; },
  async run(card, ctx) {
    const L = layoutFor(ctx.deck), p = card.portrait, src = ctx.p('portraits', card.id + '.jpg');
    const { width, height } = await sharp(src).metadata();
    const px = L.moduleDots ? L.moduleDots(fs.readFileSync(ctx.p('codes', card.id + '.uri'), 'utf8').trim()) : L.PX;
    const pw = Math.floor(L.ART_W / px), ph = Math.floor(L.ART_H / px);
    const [x0, y0, x1] = p.crop, cw = (x1 - x0) * width, ch = cw * ph / pw;
    if (y0 * height + ch > height + 1) throw new Error(`${card.id}: crop runs off the bottom of the image; lower 'top' or narrow it`);
    const box = [x0 * width, y0 * height, cw, Math.min(ch, height - y0 * height)];
    const fade = new Float64Array(pw * ph);
    for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
      let f = p.mask === 'oval' ? 0 : Math.max(0, (y / ph - 0.78) / 0.22) ** 1.4;                // dissolve the bust into the card
      if (p.mask === 'oval') f = Math.hypot(((x + 0.5) / pw - 0.5) / 0.5, ((y + 0.5) / ph - 0.5) / 0.5) > 1 ? 1 : 0;
      else if (p.mask === 'none') { const r = Math.hypot((x / pw - 0.5) / 0.52, (y / ph - 0.42) / 0.6); f = Math.max(f, Math.min(1, Math.max(0, (r - 0.62) / 0.38)) ** 1.2); }
      fade[y * pw + x] = Math.min(1, f);
    }
    let mask = p.mask === 'auto' ? ctx.p('portraits', card.id + '.mask.png') : p.mask && p.mask !== 'none' && p.mask !== 'oval' ? ctx.p(p.mask) : null;
    if (mask && p.maskAdd?.length) {
      const { data, info } = await sharp(mask).removeAlpha().greyscale().extractChannel(0).raw().toBuffer({ resolveWithObject: true });
      for (const [cx, cy, rx, ry] of p.maskAdd) for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
        const r = Math.hypot((x / info.width - cx) / rx, (y / info.height - cy) / ry);
        if (r < 1.15) { const k = Math.round(255 * Math.min(1, (1.15 - r) / 0.3)); const i = y * info.width + x; if (k > data[i]) data[i] = k; }
      }
      mask = await sharp(data, { raw: { width: info.width, height: info.height, channels: 1 } }).png().toBuffer();
    }
    const gray = await prepare(src, box, [pw, ph], { mask, mirror: !!p.mirror, gamma: p.gamma ?? 1, white: p.white ?? 0.86, clahe: p.clahe ?? 2, ...(p.contrast ? { contrast: p.contrast } : {}), fade });
    const ink = diffuse(gray, pw, ph, p.kernel || 'atkinson');
    const bmp = Bitmap.fromInk(ink, pw, ph, px);
    await bmp.savePng(ctx.b('art', card.id + '.png'));
    return { px: [pw, ph], dots: px };
  },
};
