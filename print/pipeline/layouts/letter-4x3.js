// Sheet "letter-4x3": twelve cards abutting on US Letter at 600 dpi, shared cut lines, crop marks only in
// the page margin (5 vertical + 4 horizontal cuts), and a one-line header with the format version.
import { Bitmap } from '../lib/raster.js';
import { linePath, rasterize } from '../lib/text.js';

export const PAGE_W = 5100, PAGE_H = 6600, COLS = 4, ROWS = 3, PER_SHEET = COLS * ROWS;

export function place(L, i) {
  const X0 = Math.floor((PAGE_W - COLS * L.W) / 2), Y0 = Math.floor((PAGE_H - ROWS * L.H) / 2);
  return { x: X0 + (i % COLS) * L.W, y: Y0 + Math.floor(i / COLS) * L.H, X0, Y0 };
}

export function compose(L, cards, header, uiFont) {
  const page = new Bitmap(PAGE_W, PAGE_H);
  cards.forEach((c, i) => { const { x, y } = place(L, i); page.blit(c, x, y); });
  const { X0, Y0 } = place(L, 0), gw = COLS * L.W, gh = ROWS * L.H;
  for (let c = 0; c <= COLS; c++) { const x = X0 + c * L.W; page.fillRect(x - 1, Y0 - 90, x + 2, Y0 - 30); page.fillRect(x - 1, Y0 + gh + 30, x + 2, Y0 + gh + 90); }
  for (let r = 0; r <= ROWS; r++) { const y = Y0 + r * L.H; page.fillRect(X0 - 90, y - 1, X0 - 30, y + 2); page.fillRect(X0 + gw + 30, y - 1, X0 + gw + 90, y + 2); }
  page.blit(rasterize([linePath(uiFont, header, 40, PAGE_W / 2, Y0 - 120, 'center')], PAGE_W, PAGE_H), 0, 0, 'darken');
  return page.threshold();
}
