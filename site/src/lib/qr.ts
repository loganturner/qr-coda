import QRCode from 'qrcode';
import { createHash } from 'node:crypto';

// Largest QR code there is: version 40 with the lowest error correction.
const OPTS = { errorCorrectionLevel: 'L' as const, margin: 4 };

export interface QrInfo {
  version: number;
  svg: string;
  pngDataUrl: string;
  modules: number;
}

// Throws if the payload does not fit in a version 40-L code, which fails the build (and CI).
export async function qrFor(payload: string): Promise<QrInfo> {
  const qr = QRCode.create(payload, OPTS);
  const svg = await QRCode.toString(payload, { ...OPTS, type: 'svg' });
  const pngDataUrl = await QRCode.toDataURL(payload, { ...OPTS, scale: 4 });
  return { version: qr.version, svg, pngDataUrl, modules: qr.modules.size };
}

// Stand-in for the card ID until the data format defines one: SHA-256 of the payload text.
export function cardId(payload: string): string {
  return createHash('sha256').update(payload).digest('hex');
}

// Placeholder cover art: two hues taken from the card ID. The print decks thread owns the real
// nameplate design; this keeps tiles distinct until that template exists.
export function hues(id: string): [number, number] {
  return [parseInt(id.slice(0, 4), 16) % 360, parseInt(id.slice(4, 8), 16) % 360];
}

// Placeholder cover art in the style of a two-ink letterpress print: shapes chosen from the card
// ID, printed in two pastel inks with multiply blending and a slight misregistration. 160x90 units.
export function coverArt(id: string): string {
  const b = (i: number) => parseInt(id.slice((i * 2) % 62, (i * 2) % 62 + 2), 16);
  const [h1, h2] = hues(id);
  const inks = [`hsl(${h1} 60% 70%)`, `hsl(${h2} 55% 64%)`];
  const layers: string[][] = [[], []];
  const kind = b(4) % 3;
  if (kind === 0) {           // overlapping discs
    for (let i = 0; i < 5; i++)
      layers[i % 2].push(`<circle cx="${10 + (b(5 + i) % 140)}" cy="${10 + (b(10 + i) % 70)}" r="${14 + (b(15 + i) % 26)}" fill="${inks[i % 2]}"/>`);
  } else if (kind === 1) {    // stripes with a sun
    for (let i = 0; i < 6; i++)
      layers[0].push(`<rect x="0" y="${8 + i * 14}" width="160" height="${3 + (b(6 + i) % 7)}" fill="${inks[0]}"/>`);
    layers[1].push(`<circle cx="${40 + (b(12) % 80)}" cy="45" r="${22 + (b(13) % 12)}" fill="${inks[1]}"/>`);
  } else {                    // mountains
    for (let i = 0; i < 5; i++) {
      const x = -20 + (b(5 + i) % 150), w = 50 + (b(9 + i) % 50), h = 30 + (b(14 + i) % 45);
      layers[i % 2].push(`<path d="M${x} 90L${x + w / 2} ${90 - h}L${x + w} 90Z" fill="${inks[i % 2]}"/>`);
    }
  }
  const dx = (b(20) % 3) - 1, dy = (b(21) % 3) - 1;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice">` +
    `<g style="mix-blend-mode:multiply" opacity=".9">${layers[0].join('')}</g>` +
    `<g style="mix-blend-mode:multiply" opacity=".85" transform="translate(${dx} ${dy})">${layers[1].join('')}</g></svg>`;
}
