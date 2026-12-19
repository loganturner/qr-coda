// Deck files, build context, judgment gaps and stage caching.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const PIPELINE = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const REPO = path.resolve(PIPELINE, '..', '..');

// A value the pipeline can't decide by itself is written "?" in deck.json (or left out where the
// stage says it is required). `deck gaps` lists them; an agent following SKILL.md fills them in.
export const GAP = '?';
export const isGap = v => v === undefined || v === null || v === GAP;

export function get(obj, dotted) { return dotted.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj); }

export function loadDeck(dir) {
  dir = path.resolve(dir);
  const file = path.join(dir, 'deck.json');
  const deck = JSON.parse(fs.readFileSync(file, 'utf8'));
  const build = path.join(dir, 'build');
  const p = (...a) => path.join(dir, ...a), b = (...a) => { const f = path.join(build, ...a); fs.mkdirSync(path.dirname(f), { recursive: true }); return f; };
  return { deck, dir, file, build, p, b, log: (...a) => console.log(...a) };
}

export function saveDeck(ctx) { fs.writeFileSync(ctx.file, JSON.stringify(ctx.deck, null, 2) + '\n'); }

const hashFile = f => fs.existsSync(f) ? crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') : 'missing';

// Runs stage.run(card, ctx) unless its inputs, card settings and stage version are unchanged and its
// outputs exist (stage.code lists pipeline files whose edits should also rebuild). State lives in build/state/<stage>/<id>.json.
export async function runCached(stage, card, ctx, force) {
  const id = card ? card.id : '_deck';
  const sel = card ? Object.fromEntries((stage.keys || []).map(k => [k, get(card, k)])) : (stage.deckKeys || []).map(k => get(ctx.deck, k));
  const inputs = (stage.inputs?.(card, ctx) || []).map(f => [path.relative(ctx.dir, f), hashFile(f)]);
  for (const f of stage.code || []) inputs.push([f, hashFile(path.join(PIPELINE, f))]);   // the stage's own code
  const hash = crypto.createHash('sha256').update(JSON.stringify([stage.version || 1, sel, inputs])).digest('hex');
  const stateFile = ctx.b('state', stage.name, id + '.json');
  const outs = stage.outputs?.(card, ctx) || [];
  if (!force && fs.existsSync(stateFile) && outs.every(f => fs.existsSync(f))) {
    const st = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    if (st.hash === hash) return { skipped: true, meta: st.meta };
  }
  const meta = await stage.run(card, ctx);
  fs.writeFileSync(stateFile, JSON.stringify({ hash, meta, at: new Date().toISOString() }, null, 1));
  return { skipped: false, meta };
}

export function stageMeta(ctx, stage, id) {
  const f = path.join(ctx.build, 'state', stage, id + '.json');
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).meta : null;
}

// Provenance records (where each source came from, under what license) are committed next to the deck,
// so CREDITS.md can be regenerated without network access.
export function provenance(ctx, id, patch) {
  const f = ctx.p('provenance', id + '.json'); fs.mkdirSync(path.dirname(f), { recursive: true });
  const cur = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  if (patch) { Object.assign(cur, patch); fs.writeFileSync(f, JSON.stringify(cur, null, 1) + '\n'); }
  return cur;
}
