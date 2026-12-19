// Wikimedia Commons: file info and thumbnails. Commons refuses original downloads from busy shared IPs
// (HTTP 429) but serves thumbnails at its standard widths, so we only fetch those, slowly.
import fs from 'node:fs';

const UA = { 'User-Agent': 'qr-coda-deck-pipeline/0.1' };
const API = 'https://commons.wikimedia.org/w/api.php';
export const THUMB_WIDTHS = [3840, 1920, 1280, 960, 500, 330, 250, 120];
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function get(url, { tries = 6, pause = 20000 } = {}) {
  for (let i = 0; i < tries; i++) {
    const r = await fetch(url, { headers: UA });
    if (r.ok) return r;
    if (r.status !== 429) throw new Error(`${r.status} ${url}`);
    await sleep(pause * (i + 1));
  }
  throw new Error(`still rate-limited: ${url}`);
}

const strip = s => (s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

function summarize(pg) {
  const ii = pg.imageinfo?.[0]; if (!ii) return { title: pg.title, missing: true };
  const m = ii.extmetadata || {}, v = k => strip(m[k]?.value);
  return { title: pg.title, url: ii.url.split('?')[0], width: ii.width, height: ii.height, mime: ii.mime,
    license: v('LicenseShortName'), artist: v('Artist'), date: v('DateTimeOriginal').replace(/date QS:.*/, ''), credit: v('Credit') };
}

export async function fileInfo(titles) {
  const p = new URLSearchParams({ action: 'query', titles: titles.join('|'), redirects: 1, prop: 'imageinfo', iiprop: 'url|size|extmetadata|mime', format: 'json' });
  const j = await (await get(`${API}?${p}`)).json();
  return Object.values(j.query.pages).map(summarize);
}

// Files in a category (no full-text search: Commons' search API is often "too busy" for shared IPs).
export async function category(cat, limit = 50) {
  const p = new URLSearchParams({ action: 'query', generator: 'categorymembers', gcmtitle: cat, gcmtype: 'file', gcmlimit: limit, prop: 'imageinfo', iiprop: 'url|size|extmetadata|mime', format: 'json' });
  const j = await (await get(`${API}?${p}`)).json();
  return Object.values(j.query?.pages || {}).map(summarize).filter(f => !f.missing && /^image\/(jpeg|png|tiff)/.test(f.mime));
}

export function thumbUrl(info, maxWidth = 1280) {
  const w = THUMB_WIDTHS.find(s => s < info.width && s <= maxWidth); if (!w) return null;
  const i = info.url.lastIndexOf('/'), base = info.url.slice(0, i).replace('/commons/', '/commons/thumb/'), name = info.url.slice(i + 1);
  return { url: `${base}/${name}/${w}px-${name}${/\.tiff?$/i.test(name) ? '.jpg' : ''}`, width: w };
}

export async function download(info, dest, maxWidth = 1280) {
  const t = thumbUrl(info, maxWidth); if (!t) throw new Error(`${info.title}: too small for a standard thumbnail`);
  fs.writeFileSync(dest, Buffer.from(await (await get(t.url)).arrayBuffer()));
  await sleep(3000);
  return t;
}
