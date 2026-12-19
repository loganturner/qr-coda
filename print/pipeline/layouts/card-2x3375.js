// Card layout "card-2x3.375": 2 x 3.375 in portrait card, 1-bit at 600 dpi (print/PROPOSAL.md,
// "Card size target" and "Logan's direction").
//
// - White everywhere, black ink only. Code at the bottom in a 1016-dot (43 mm) box, modules a whole
//   number of dots (7 where the version allows, else 6), so no module is resampled. 6 dots (0.254 mm)
//   is the floor Logan scan-tested: v39 and v40 at 6 dots (1038 and 1062 dots) overflow the box
//   evenly into the surrounding margin rather than drop to 5 dots, which leaves 11.5 modules or more
//   of quiet zone on every side (v40 is then the tested 45 mm code on a 2 in card).
// - One unprinted margin M runs around the card and between nameplate and code; the code's quiet zone
//   (>= 4 modules) is inside its box, so the nameplate never reaches it.
// - Nameplate: period typeface on the left (composer, rule, title, note), portrait on the right.
// - Strip under the nameplate: scan steps; on the right "Draft <format version>" over the site name.
import fs from 'node:fs';
import path from 'node:path';
import { Bitmap } from '../lib/raster.js';
import { loadFont, fit, linePath, rasterize, missingGlyphs } from '../lib/text.js';
import { qrMatrix } from '../lib/qr.js';

export const DPI = 600, W = 1200, H = 2025, M = 92, BOX = 1016;
export const NP = H - 3 * M - BOX;            // nameplate height, 733
export const STRIP = 96;
export const PX = 3;                           // legacy default; portraits now use moduleDots() per card
export const ART_W = 156 * PX, ART_H = 204 * PX;
export const GAP = 44;
export const MAX_MODULE = 7, MIN_MODULE = 6;
// Logan's wording (2026-12-19), broken to clear the right-hand column.
export const INSTRUCTIONS = ['Take a photo, then copy the QR code data and paste', 'into your browser\u2019s URL bar. No Internet needed.'];
export const SITE = 'qr-coda.org';
export const STRIP_PT = 29, STRIP_LEAD = 35;    // dots at 600 dpi: 29 = 3.5 pt (Logan: one point under the first 4.4 pt)
export const UI_FONT = { file: 'sourcesans3/SourceSans3[wght].ttf', wght: 500 };

// Code size and position for a payload: modules are a whole number of dots (see the header).
export function codePlacement(text) {
  const q = qrMatrix(text), dots = Math.max(MIN_MODULE, Math.min(MAX_MODULE, Math.floor(BOX / q.size))), size = q.size * dots;
  return { q, dots, size, qx: M + Math.floor((BOX - size) / 2), qy: H - M - BOX + Math.floor((BOX - size) / 2) };
}
// Portrait pixels are one code module (Logan, 2026-12-19): the art and the code share one dot grid.
export const moduleDots = (text) => codePlacement(text).dots;
const codeText = (ctx, card) => fs.readFileSync(ctx.p('codes', card.id + '.uri'), 'utf8').trim();

// Where the code box sits on the card (for verification crops).
export const codeArea = () => ({ x: 0, y: H - 2 * M - BOX, w: W, h: BOX + 2 * M });

function fontOf(ctx, spec) {
  const { file, ...axes } = spec;
  return loadFont(path.join(ctx.fontDir, file), axes);
}

export function textBlock(ctx, card) {
  const type = card.type, f = fontOf(ctx, type), tw = BOX - ART_W - GAP;
  for (const t of [card.composer, card.title, card.note || '']) {
    const miss = missingGlyphs(f, t); if (miss.length) throw new Error(`${card.id}: ${type.file} lacks ${miss.join(' ')}`);
  }
  const range = (a, b, step) => { const r = []; for (let s = Math.floor(a); s > b; s -= step) r.push(s); return r; };
  for (let scale = 1; scale > 0.5; scale -= 0.04) {
    const c = fit(f, card.composer, tw, 3, range(96 * scale, 36, 2));
    const t = c && fit(f, card.title, tw, 3, range(Math.min(c.size, 84 * scale), 32, 2));
    const n = t && (card.note ? fit(f, card.note, tw, 2, range(Math.min(46, t.size), 28, 1)) : { size: 0, lines: [] });
    if (!n) continue;
    const blocks = [[c, c.size * 1.08], ['rule', 34], [t, t.size * 1.12], ['gap', 14], [n, n.size * 1.15]];
    const total = blocks.reduce((s, [b, lh]) => s + (typeof b === 'string' ? lh : b.lines.length * lh), 0);
    if (total <= ART_H - 10) return { font: f, blocks, total, width: tw };
  }
  throw new Error(`${card.id}: text does not fit the nameplate`);
}

export function compose(ctx, card, number, total) {
  const card_ = new Bitmap(W, H);
  // code
  const { q, dots, size, qx, qy } = codePlacement(codeText(ctx, card));
  card_.blit(Bitmap.fromInk(q.data, q.size, q.size, dots), qx, qy);
  // portrait: right-aligned in the art box, snapped onto the code's module grid
  const art = ctx.art(card.id), mod = (v) => ((v % dots) + dots) % dots;
  let ax = M + BOX - art.w; ax -= mod(ax - qx);
  card_.blit(art, ax, M + mod(qy - M));
  // text
  const tb = textBlock(ctx, card), paths = [];
  let y = M + Math.max(0, (ART_H - tb.total) / 2);
  for (const [b, lh] of tb.blocks) {
    if (b === 'rule') { const ry = Math.round(y + lh / 2); card_.fillRect(M, ry - 2, M + Math.min(tb.width, 140), ry + 2, 0); y += lh; continue; }
    if (b === 'gap') { y += lh; continue; }
    for (const line of b.lines) { paths.push(linePath(tb.font, line, b.size, M, y + lh * 0.82)); y += lh; }
  }
  const ui = fontOf(ctx, UI_FONT), uiBold = fontOf(ctx, { ...UI_FONT, wght: 700 }), sy = M + NP - STRIP;
  const b0 = sy + 40, b1 = b0 + STRIP_LEAD;
  INSTRUCTIONS.forEach((l, i) => paths.push(linePath(ui, l, STRIP_PT, M, i ? b1 : b0)));
  paths.push(linePath(uiBold, `Draft ${ctx.deck.format}`, STRIP_PT, M + BOX, b0, 'right'));
  paths.push(linePath(ui, SITE, STRIP_PT, M + BOX, b1, 'right'));
  card_.blit(rasterize(paths, W, H), 0, 0, 'darken');
  return { bitmap: card_.threshold(), meta: { version: q.version, moduleDots: dots, codeMm: +(size / DPI * 25.4).toFixed(1), quietModules: +(((BOX - size) / 2 + M) / dots).toFixed(1) } };
}
