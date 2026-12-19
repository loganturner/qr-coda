// Stage: portrait -> 1-bit nameplate art at build/art/<id>.png, sized by the deck's layout.
//
// card.portrait.crop: [left, top, right] as fractions of the image width/height; the bottom follows
//   from the layout's art aspect ratio. Judgment: frame head and shoulders, eyes about 40% down.
// card.portrait.mirror: true flips the image so the face turns toward the text (left).
// card.portrait.gamma (1.0), .kernel ("atkinson"), .white (0.86 highlight cap), .clahe (2.0): tone knobs.
import sharp from 'sharp';
import { prepare, diffuse } from '../lib/dither.js';
import { Bitmap } from '../lib/raster.js';
import { isGap } from '../lib/deck.js';
import { layoutFor } from '../layouts/index.js';

export default {
  name: 'art', scope: 'card', version: 1, code: ['stages/art.js', 'lib/dither.js', 'lib/raster.js'], keys: ['portrait', 'layout'], deckKeys: ['layout'],
  describe: 'Dither the portrait to 1 bit (build/art/<id>.png)',
  gaps(card) {
    const p = card.portrait || {}, g = [];
    if (isGap(p.crop)) g.push({ field: 'portrait.crop', ask: '[left, top, right] fractions framing head and shoulders; bottom follows from the art aspect. Check build/review/art.png.' });
    if (isGap(p.mirror)) g.push({ field: 'portrait.mirror', ask: 'true if the face turns toward the viewer\'s right in the source, so it faces the text after flipping. Judge by where the nose points relative to the eyes.' });
    return g;
  },
  inputs(card, ctx) { const m = card.portrait?.mask; return [ctx.p('portraits', card.id + '.jpg'), ...(m === 'auto' ? [ctx.p('portraits', card.id + '.mask.png')] : m && m !== 'none' ? [ctx.p(m)] : [])]; },
  outputs(card, ctx) { return [ctx.p('build', 'art', card.id + '.png')]; },
  async run(card, ctx) {
    const L = layoutFor(ctx.deck), p = card.portrait, src = ctx.p('portraits', card.id + '.jpg');
    const { width, height } = await sharp(src).metadata();
    const pw = L.ART_W / L.PX, ph = L.ART_H / L.PX;
    const [x0, y0, x1] = p.crop, cw = (x1 - x0) * width, ch = cw * ph / pw;
    if (y0 * height + ch > height + 1) throw new Error(`${card.id}: crop runs off the bottom of the image; lower 'top' or narrow it`);
    const box = [x0 * width, y0 * height, cw, Math.min(ch, height - y0 * height)];
    const fade = new Float64Array(pw * ph);
    for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
      let f = Math.max(0, (y / ph - 0.78) / 0.22) ** 1.4;                                         // dissolve the bust into the card
      if (p.mask === 'none') { const r = Math.hypot((x / pw - 0.5) / 0.52, (y / ph - 0.42) / 0.6); f = Math.max(f, Math.min(1, Math.max(0, (r - 0.62) / 0.38)) ** 1.2); }
      fade[y * pw + x] = Math.min(1, f);
    }
    const mask = p.mask === 'auto' ? ctx.p('portraits', card.id + '.mask.png') : p.mask && p.mask !== 'none' ? ctx.p(p.mask) : null;
    const gray = await prepare(src, box, [pw, ph], { mask, mirror: !!p.mirror, gamma: p.gamma ?? 1, white: p.white ?? 0.86, clahe: p.clahe ?? 2, fade });
    const ink = diffuse(gray, pw, ph, p.kernel || 'atkinson');
    const bmp = Bitmap.fromInk(ink, pw, ph, L.PX);
    await bmp.savePng(ctx.b('art', card.id + '.png'));
    return { px: [pw, ph] };
  },
};
