// Text measurement, wrapping and rendering. fontkit shapes the text (kerning, ligatures, variable-font
// instances); glyph outlines go into an SVG that resvg rasterizes, so no system fonts are involved.
import * as fontkit from 'fontkit';
import { Resvg } from '@resvg/resvg-js';
import { Bitmap } from './raster.js';

const cache = new Map();

// spec: { file, wght?, opsz?, ... any variation axis }
export function loadFont(file, axes = {}) {
  const key = file + JSON.stringify(axes);
  if (!cache.has(key)) {
    let f = fontkit.openSync(file);
    const want = Object.fromEntries(Object.entries(axes).filter(([k]) => f.variationAxes && k in f.variationAxes));
    if (Object.keys(want).length) f = f.getVariation(want);
    cache.set(key, f);
  }
  return cache.get(key);
}

export function missingGlyphs(font, text) {
  return [...new Set([...text])].filter(ch => ch.trim() && !font.hasGlyphForCodePoint(ch.codePointAt(0)));
}

export function measure(font, text, size) { return font.layout(text).advanceWidth * size / font.unitsPerEm; }

// Greedy wrap on ordinary spaces; a no-break space (U+00A0) keeps two words together.
export function wrap(font, text, size, width, maxLines) {
  const words = text.split(' '); const lines = []; let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (!cur || measure(font, t, size) <= width) cur = t; else { lines.push(cur); cur = w; }
  }
  lines.push(cur);
  const ok = lines.length <= maxLines && lines.every(l => measure(font, l, size) <= width);
  return { lines, ok };
}

// Largest size that fits, but fewer lines win unless much smaller, and a one- or two-letter line costs extra.
export function fit(font, text, width, maxLines, sizes) {
  let best = null;
  for (const s of sizes) {
    const { lines, ok } = wrap(font, text, s, width, maxLines); if (!ok) continue;
    const widow = lines.length > 1 && lines.some(l => l.length <= 2);
    const score = s * 0.8 ** (lines.length - 1) * (widow ? 0.6 : 1);
    if (!best || score > best.score) best = { score, size: s, lines };
  }
  return best;
}

// SVG path data for one line, baseline at (x, y); align 'left' | 'right' | 'center'.
export function linePath(font, text, size, x, y, align = 'left') {
  const run = font.layout(text.replace(/\u00a0/g, ' ')), k = size / font.unitsPerEm;
  let pen = align === 'left' ? x : align === 'right' ? x - run.advanceWidth * k : x - run.advanceWidth * k / 2;
  let d = '';
  run.glyphs.forEach((g, i) => {
    const p = run.positions[i];
    const path = g.path.scale(k, -k).translate(pen + p.xOffset * k, y - p.yOffset * k);
    d += path.toSVG(); pen += p.xAdvance * k;
  });
  return d;
}

// Rasterize a list of path strings on a w x h canvas (1 unit = 1 pixel) to a thresholded Bitmap.
export function rasterize(paths, w, h) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<rect width="100%" height="100%" fill="#fff"/><path fill="#000" d="${paths.join(' ')}"/></svg>`;
  const img = new Resvg(svg, { fitTo: { mode: 'original' }, font: { loadSystemFonts: false } }).render();
  const px = img.pixels, b = new Bitmap(w, h);
  for (let i = 0; i < w * h; i++) b.data[i] = px[i * 4] >= 128 ? 255 : 0;
  return b;
}
