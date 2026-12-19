// Stage: portrait source -> portraits/<id>.jpg and, when masked, portraits/<id>.mask.png (both committed).
//
// card.portrait.commons: a Wikimedia Commons file title ("File:...jpg"), fetched as a standard-width
//   thumbnail with its license recorded in provenance/<id>.json. Or card.portrait.file: a local image.
// card.portrait.mask: "auto" removes the background with rembg (Python, external; the only non-JS step,
//   skipped when the mask file already exists), "none" keeps the background and the art stage fades it
//   with an oval vignette (use for painted backgrounds rembg can't separate), or a path to a mask image.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import * as commons from '../lib/commons.js';
import { isGap, provenance, PIPELINE } from '../lib/deck.js';

export default {
  name: 'portrait', scope: 'card', version: 1, code: ['stages/portrait.js', 'tools/mask.py'], keys: ['portrait.commons', 'portrait.file', 'portrait.mask'],
  describe: 'Fetch the portrait and its background mask (portraits/<id>.jpg, .mask.png)',
  gaps(card) {
    const p = card.portrait || {}, g = [];
    if (isGap(p.commons) && isGap(p.file)) g.push({ field: 'portrait.commons', ask: 'A public domain portrait of the composer on Wikimedia Commons ("File:..."). Prefer one already facing left (toward the text); `deck find-portrait <id> "Category:Portraits of ..."` makes a contact sheet.' });
    if (isGap(p.mask)) g.push({ field: 'portrait.mask', ask: '"auto" (remove background) unless the background is a dark painting that merges with the sitter; then "none" (oval vignette). Check build/review/masks.png.' });
    return g;
  },
  inputs(card, ctx) { return card.portrait?.file ? [ctx.p(card.portrait.file)] : []; },
  outputs(card, ctx) {
    const o = [ctx.p('portraits', card.id + '.jpg')];
    if (card.portrait?.mask === 'auto') o.push(ctx.p('portraits', card.id + '.mask.png'));
    return o;
  },
  async run(card, ctx) {
    const p = card.portrait, img = ctx.p('portraits', card.id + '.jpg'); fs.mkdirSync(ctx.p('portraits'), { recursive: true });
    let info = null;
    if (p.file) fs.copyFileSync(ctx.p(p.file), img);
    else if (!fs.existsSync(img) || provenance(ctx, card.id).portrait?.title !== p.commons) {
      [info] = await commons.fileInfo([p.commons]);
      if (info.missing) throw new Error(`${card.id}: Commons has no ${p.commons}`);
      if (!/public domain|cc0|pd/i.test(info.license)) throw new Error(`${card.id}: ${p.commons} is ${info.license}, not public domain`);
      const t = await commons.download(info, img);
      provenance(ctx, card.id, { portrait: { ...info, thumb: t.url, thumbWidth: t.width } });
    }
    const mask = ctx.p('portraits', card.id + '.mask.png');
    if (p.mask === 'auto' && !fs.existsSync(mask)) {
      execFileSync('python3', ['-I', `${PIPELINE}/tools/mask.py`, img, mask, p.maskModel || 'u2net_human_seg'], { stdio: 'inherit' });
    }
    return { fetched: !!info };
  },
};
