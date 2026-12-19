// Stage: render the finished PDF (MuPDF, WebAssembly) at 600 and 300 dpi, crop each card's code area and
// decode it (ZXing, WebAssembly); every code must read back exactly as codes/<id>.uri.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as mupdf from 'mupdf';
import { readBarcodes, prepareZXingModule } from 'zxing-wasm/reader';
import { layoutFor, sheetFor } from '../layouts/index.js';

const require = createRequire(import.meta.url);
prepareZXingModule({ overrides: { wasmBinary: fs.readFileSync(require.resolve('zxing-wasm/reader/zxing_reader.wasm')) }, fireImmediately: true });

export default {
  name: 'verify', scope: 'deck', version: 1, code: ['stages/verify.js'], deckKeys: ['pdf', 'layout', 'sheet'],
  describe: 'Decode every code back out of the PDF at 600 and 300 dpi',
  gaps() { return []; },
  inputs(_, ctx) { return [ctx.p(ctx.deck.pdf || 'deck.pdf'), ...ctx.deck.cards.map(c => ctx.p('codes', c.id + '.uri'))]; },
  outputs() { return []; },
  async run(_, ctx) {
    const L = layoutFor(ctx.deck), S = sheetFor(ctx.deck), area = L.codeArea();
    const doc = mupdf.Document.openDocument(fs.readFileSync(ctx.p(ctx.deck.pdf || 'deck.pdf')), 'application/pdf');
    const results = {}; let failed = [];
    for (const dpi of [600, 300]) {
      const pages = [];
      for (let n = 0; n < doc.countPages(); n++) pages.push(doc.loadPage(n).toPixmap(mupdf.Matrix.scale(dpi / 72, dpi / 72), mupdf.ColorSpace.DeviceGray, false, true));
      const s = dpi / L.DPI;
      for (let i = 0; i < ctx.deck.cards.length; i++) {
        const c = ctx.deck.cards[i], pix = pages[Math.floor(i / S.PER_SHEET)], pw = pix.getWidth(), px = pix.getPixels();
        const { x, y } = S.place(L, i % S.PER_SHEET);
        const x0 = Math.round((x + area.x) * s), y0 = Math.round((y + area.y) * s), w = Math.round(area.w * s), h = Math.round(area.h * s);
        const rgba = new Uint8ClampedArray(w * h * 4);
        for (let j = 0; j < h; j++) for (let k = 0; k < w; k++) { const v = px[(y0 + j) * pw + x0 + k], o = (j * w + k) * 4; rgba[o] = rgba[o + 1] = rgba[o + 2] = v; rgba[o + 3] = 255; }
        const got = await readBarcodes({ data: rgba, width: w, height: h, colorSpace: 'srgb' }, { formats: ['QRCode'], tryHarder: true });
        const want = fs.readFileSync(ctx.p('codes', c.id + '.uri'), 'utf8').trim();
        const ok = got.length > 0 && got[0].text === want;
        (results[c.id] ||= {})[dpi] = ok; if (!ok) failed.push(`${c.id}@${dpi}`);
        ctx.log(`  verify ${dpi} dpi ${c.id.padEnd(14)} ${ok ? 'OK' : 'FAIL'}`);
      }
    }
    if (failed.length) throw new Error('codes failed to decode from the PDF: ' + failed.join(', '));
    return results;
  },
};
