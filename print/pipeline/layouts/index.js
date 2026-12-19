// Layout registry. A deck names its card layout and sheet in deck.json ("layout", "sheet"); add a module
// here to offer another size. A card layout exports W, H, DPI, ART_W, ART_H, PX, codeArea() and
// compose(ctx, card, number, total). A sheet exports PAGE_W, PAGE_H, PER_SHEET, place(L, i) and compose().
import * as card2x3375 from './card-2x3375.js';
import * as letter4x3 from './letter-4x3.js';

export const LAYOUTS = { 'card-2x3.375': card2x3375 };
export const SHEETS = { 'letter-4x3': letter4x3 };

export const layoutFor = deck => {
  const L = LAYOUTS[deck.layout || 'card-2x3.375']; if (!L) throw new Error(`unknown layout ${deck.layout}`); return L;
};
export const sheetFor = deck => {
  const S = SHEETS[deck.sheet || 'letter-4x3']; if (!S) throw new Error(`unknown sheet ${deck.sheet}`); return S;
};
