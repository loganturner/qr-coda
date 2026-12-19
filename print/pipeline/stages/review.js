// Review sheets for the judgment steps (build/review/*.png). Not part of the build; run `deck review`.
// An agent looks at these to decide crops, mirroring, masks and typefaces (see SKILL.md).
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { Bitmap, contactSheet } from '../lib/raster.js';
import { loadFont, linePath, rasterize } from '../lib/text.js';

function label(ctx, bmp, text) {
  const ui = loadFont(path.join(ctx.fontDir, 'sourcesans3/SourceSans3[wght].ttf'), { wght: 600 });
  const out = new Bitmap(bmp.w, bmp.h + 50); out.blit(bmp, 0, 0);
  return out.blit(rasterize([linePath(ui, text, 34, 4, bmp.h + 38)], out.w, out.h), 0, 0, 'darken');
}

async function grayTile(file, w, maskFile) {
  let img = sharp(file).removeAlpha().greyscale().extractChannel(0);
  if (maskFile && fs.existsSync(maskFile)) {
    const { width, height } = await sharp(file).metadata();
    const m = await sharp(maskFile).removeAlpha().greyscale().extractChannel(0).resize(width, height, { fit: 'fill' }).extractChannel(0).raw().toBuffer();
    const g = await sharp(file).removeAlpha().greyscale().extractChannel(0).raw().toBuffer();
    for (let i = 0; i < g.length; i++) g[i] = Math.round(g[i] * m[i] / 255 + 200 * (1 - m[i] / 255));   // background shown as light gray
    img = sharp(g, { raw: { width, height, channels: 1 } });
  }
  const { data, info } = await img.resize(w).extractChannel(0).raw().toBuffer({ resolveWithObject: true });
  const b = new Bitmap(info.width, info.height); b.data.set(data); return b;
}

export async function review(ctx) {
  const out = d => ctx.b('review', d), made = [];
  const cards = ctx.deck.cards.filter(c => fs.existsSync(ctx.p('portraits', c.id + '.jpg')));
  if (cards.length) {
    const tiles = await Promise.all(cards.map(async c => label(ctx, await grayTile(ctx.p('portraits', c.id + '.jpg'), 420, ctx.p('portraits', c.id + '.mask.png')), c.id)));
    await contactSheet(tiles, 6).savePng(out('masks.png'), { bilevel: false }); made.push('masks.png');
  }
  const arts = ctx.deck.cards.filter(c => fs.existsSync(ctx.p('build', 'art', c.id + '.png')));
  if (arts.length) {
    const tiles = await Promise.all(arts.map(async c => label(ctx, await Bitmap.fromFile(ctx.p('build', 'art', c.id + '.png')), `${c.id}${c.portrait?.mirror ? ' (mirrored)' : ''}`)));
    await contactSheet(tiles, 6).savePng(out('art.png')); made.push('art.png');
  }
  const done = ctx.deck.cards.filter(c => fs.existsSync(ctx.p('build', 'cards', c.id + '.png')));
  if (done.length) {
    const tiles = await Promise.all(done.map(async c => (await Bitmap.fromFile(ctx.p('build', 'cards', c.id + '.png'))).crop(0, 0, 1200, 840)));
    const s = contactSheet(tiles, 4); await s.downscale(2, out('nameplates.png')); made.push('nameplates.png');
  }
  return made.map(f => path.relative(ctx.dir, out(f)));
}

// Contact sheet of a Commons category, numbered, plus the file list as JSON, for choosing a portrait.
export async function findPortrait(commons, category, outDir, fontDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const files = await commons.category(category, 40); const tiles = [];
  for (const [i, f] of files.entries()) {
    const t = commons.thumbUrl(f, 330); if (!t) continue;
    const dest = path.join(outDir, `${String(i).padStart(2, '0')}.jpg`);
    if (!fs.existsSync(dest)) { try { fs.writeFileSync(dest, Buffer.from(await (await fetch(t.url, { headers: { 'User-Agent': 'qr-coda-deck-pipeline/0.1' } })).arrayBuffer())); } catch { continue; } await new Promise(r => setTimeout(r, 2500)); }
    try { tiles.push(label({ fontDir }, await grayTile(dest, 300), `${i}`)); } catch { /* not an image */ }
  }
  fs.writeFileSync(path.join(outDir, 'files.json'), JSON.stringify(files, null, 1));
  if (tiles.length) await contactSheet(tiles, 6).savePng(path.join(outDir, 'sheet.png'), { bilevel: false });
  return files;
}
