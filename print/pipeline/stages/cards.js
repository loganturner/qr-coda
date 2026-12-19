// Stages: compose each card (build/cards/NN-<id>.png), then the sheet PDF (<deck>.pdf, committed).
import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument, PDFName } from 'pdf-lib';
import { Bitmap } from '../lib/raster.js';
import { loadFont } from '../lib/text.js';
import { isGap } from '../lib/deck.js';
import { layoutFor, sheetFor } from '../layouts/index.js';

export const card = {
  name: 'card', scope: 'card', version: 1, code: ['stages/cards.js', 'layouts/card-2x3375.js', 'lib/text.js', 'lib/qr.js', 'lib/raster.js'], keys: ['composer', 'title', 'note', 'type'], deckKeys: ['format', 'layout'],
  describe: 'Compose the card (build/cards/NN-<id>.png)',
  gaps(c) {
    const g = [];
    for (const f of ['composer', 'title']) if (isGap(c[f])) g.push({ field: f, ask: `Text printed on the card (${f}); any Unicode the font covers.` });
    if (isGap(c.note)) g.push({ field: 'note', ask: 'Small line under the title: catalogue number or source work and year, e.g. "Op. 28 No. 4, 1839".' });
    if (isGap(c.type?.file)) g.push({ field: 'type.file', ask: 'A typeface from the composer\'s time and place (fonts/ in the deck, OFL). Variable axes go alongside, e.g. {"file": "...", "wght": 500}. Check build/review/nameplates.png for fit and legibility.' });
    return g;
  },
  inputs(c, ctx) { return [ctx.p('codes', c.id + '.uri'), ctx.p('build', 'art', c.id + '.png'), path.join(ctx.fontDir, c.type.file)]; },
  outputs(c, ctx) { return [ctx.p('build', 'cards', c.id + '.png')]; },
  async run(c, ctx) {
    const L = layoutFor(ctx.deck), i = ctx.deck.cards.indexOf(c);
    const art = await Bitmap.fromFile(ctx.p('build', 'art', c.id + '.png'));
    ctx.art = () => art;
    const { bitmap, meta } = L.compose(ctx, c, i + 1, ctx.deck.cards.length);
    await bitmap.savePng(ctx.b('cards', c.id + '.png'));
    return meta;
  },
};

// Embed a 1-bit page as a Flate-compressed DeviceGray image at exactly 600 dpi.
async function pdfFromPages(pages, dpi) {
  const doc = await PDFDocument.create();
  for (const pg of pages) {
    const bits = pg.packBits();
    const img = doc.context.flateStream(bits, { Type: 'XObject', Subtype: 'Image', Width: pg.w, Height: pg.h, ColorSpace: 'DeviceGray', BitsPerComponent: 1 });
    const ref = doc.context.register(img);
    const wPt = pg.w / dpi * 72, hPt = pg.h / dpi * 72, page = doc.addPage([wPt, hPt]);
    page.node.setXObject(PDFName.of('Im0'), ref);
    const ops = `q ${wPt} 0 0 ${hPt} 0 0 cm /Im0 Do Q`;
    page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(Buffer.from(ops))));
  }
  doc.setTitle('QR Coda deck'); doc.setProducer('qr-coda deck pipeline');
  return doc.save({ useObjectStreams: false });
}

export const sheet = {
  name: 'sheet', scope: 'deck', version: 1, code: ['stages/cards.js', 'layouts/letter-4x3.js', 'lib/raster.js'], deckKeys: ['format', 'name', 'layout', 'sheet', 'pdf'],
  describe: 'Lay cards on sheets and write the PDF',
  gaps() { return []; },
  inputs(_, ctx) { return ctx.deck.cards.map(c => ctx.p('build', 'cards', c.id + '.png')); },
  outputs(_, ctx) { return [ctx.p(ctx.deck.pdf || 'deck.pdf')]; },
  async run(_, ctx) {
    const L = layoutFor(ctx.deck), S = sheetFor(ctx.deck), ui = loadFont(path.join(ctx.fontDir, 'sourcesans3/SourceSans3[wght].ttf'), { wght: 500 });
    const cards = await Promise.all(ctx.deck.cards.map(c => Bitmap.fromFile(ctx.p('build', 'cards', c.id + '.png'))));
    const pages = [];
    for (let i = 0; i < cards.length; i += S.PER_SHEET) {
      const header = `QR Coda · ${ctx.deck.name} · format ${ctx.deck.format} (pre-release draft) · print at 100% / Actual Size on US Letter, cut on the marks`;
      pages.push(S.compose(L, cards.slice(i, i + S.PER_SHEET), header, ui));
    }
    const pdf = ctx.p(ctx.deck.pdf || 'deck.pdf');
    fs.writeFileSync(pdf, await pdfFromPages(pages, L.DPI));
    await pages[0].downscale(4, ctx.b('sheet-preview.png'));
    return { pages: pages.length, bytes: fs.statSync(pdf).size };
  },
};
