#!/usr/bin/env node
// QR Coda deck pipeline. See README.md for the stage list and SKILL.md for the judgment steps.
//
//   deck gaps <deck>                          what still needs a decision (exit 2 if any)
//   deck build <deck> [--stage s] [--card id] [--force]   run stages (all by default), cached
//   deck review <deck>                        review sheets in <deck>/build/review/
//   deck new <deck> --name "Deck name" [--cards a,b,c]    scaffold a deck.json full of "?" gaps
//   deck find-score <MutopiaComposerDir>      list Mutopia scores with titles and licenses
//   deck find-portrait <deck> <id> "Category:Portraits of X"   numbered contact sheet of candidates
//   deck stages                               list stages
import fs from 'node:fs';
import path from 'node:path';
import { loadDeck, saveDeck, runCached, PIPELINE, get } from './lib/deck.js';
import score from '../../toolkit/pipeline/score.js';
import encode from '../../toolkit/pipeline/encode.js';
import validate from '../../toolkit/pipeline/validate.js';
import portrait from './stages/portrait.js';
import art from './stages/art.js';
import { card, sheet } from './stages/cards.js';
import verify from './stages/verify.js';
import credits from './stages/credits.js';
import { review, findPortrait } from './stages/review.js';
import * as mutopia from '../../toolkit/pipeline/lib/mutopia.js';
import * as commons from './lib/commons.js';

// Order matters: each stage reads what the earlier ones wrote. To add or replace a step, write a module
// with the same shape (name, scope, keys, gaps, inputs, outputs, run) and put it in this list.
export const STAGES = [score, encode, validate, portrait, art, card, sheet, verify, credits];

const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : undefined; };
const flag = k => args.includes('--' + k);
const [cmd, target] = args;

function context(dir) {
  const ctx = loadDeck(dir);
  ctx.fontDir = ctx.deck.fontDir ? path.resolve(ctx.dir, ctx.deck.fontDir) : path.join(PIPELINE, 'fonts');
  return ctx;
}

function gapsOf(ctx, stages = STAGES) {
  const out = [];
  for (const st of stages) {
    if (st.scope === 'card') for (const c of ctx.deck.cards) for (const g of st.gaps(c, ctx.deck)) out.push({ card: c.id, stage: st.name, ...g });
    else for (const g of st.gaps(null, ctx.deck)) out.push({ card: '-', stage: st.name, ...g });
  }
  return out;
}

async function build(ctx) {
  const only = opt('stage'), cardId = opt('card'), force = flag('force');
  const stages = only ? STAGES.filter(s => only.split(',').includes(s.name)) : STAGES;
  const gaps = gapsOf(ctx, stages);
  if (gaps.length) { printGaps(gaps); console.error(`\n${gaps.length} decision(s) needed before building. Fill them in deck.json (see SKILL.md).`); process.exit(2); }
  for (const st of stages) {
    if (st.scope === 'card') {
      for (const c of ctx.deck.cards) {
        if (cardId && c.id !== cardId) continue;
        const r = await runCached(st, c, ctx, force);
        console.log(`${st.name.padEnd(9)} ${c.id.padEnd(14)} ${r.skipped ? 'cached' : 'done  '} ${JSON.stringify(r.meta)}`);
      }
    } else {
      const r = await runCached(st, null, ctx, force);
      console.log(`${st.name.padEnd(9)} ${'(deck)'.padEnd(14)} ${r.skipped ? 'cached' : 'done  '} ${JSON.stringify(r.meta).slice(0, 200)}`);
    }
  }
}

function printGaps(gaps) {
  if (flag('json')) { console.log(JSON.stringify(gaps, null, 1)); return; }
  for (const g of gaps) console.log(`[${g.stage}] ${g.card}: ${g.field}\n    ${g.ask}`);
}

async function main() {
  if (cmd === 'stages') { for (const s of STAGES) console.log(`${s.name.padEnd(9)} ${s.scope.padEnd(5)} ${s.describe}`); return; }
  if (cmd === 'find-score') { for (const e of mutopia.list(target)) console.log(`${e.path}\n    ${e.title} | ${e.instrument} | ${e.license || 'no license field'} | ${e.id}${e.hasMidi ? '' : ' | no \\midi block'}`); return; }
  if (cmd === 'new') {
    const dir = path.resolve(target); fs.mkdirSync(dir, { recursive: true });
    const ids = (opt('cards') || 'card1').split(',');
    const deck = { name: opt('name') || '?', format: opt('format') || '?', layout: 'card-2x3.375', sheet: 'letter-4x3', pdf: path.basename(dir) + '.pdf',
      cards: ids.map(id => ({ id, composer: '?', title: '?', note: '?', score: { source: 'mutopia', path: '?', unfold: '?' }, encode: { grid: 'auto' },
        portrait: { commons: '?', mask: '?', crop: '?', mirror: '?' }, type: { file: '?' } })) };
    fs.writeFileSync(path.join(dir, 'deck.json'), JSON.stringify(deck, null, 2) + '\n'); console.log('wrote', path.join(dir, 'deck.json')); return;
  }
  if (!target) { console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(2, 11).map(l => l.slice(3)).join('\n')); return; }
  const ctx = context(target);
  if (cmd === 'gaps') { const g = gapsOf(ctx); printGaps(g); if (!g.length) console.log('no gaps'); process.exit(g.length ? 2 : 0); }
  if (cmd === 'build') return build(ctx);
  if (cmd === 'review') { console.log((await review(ctx)).join('\n')); return; }
  if (cmd === 'find-portrait') {
    const id = args[2], cat = args[3], out = ctx.b('review', 'portraits', id);
    const files = await findPortrait(commons, cat, out, ctx.fontDir);
    files.forEach((f, i) => console.log(`${i}\t${f.title}\t${f.width}x${f.height}\t${f.license}\t${f.date}`));
    console.log(`contact sheet: ${path.relative(process.cwd(), path.join(out, 'sheet.png'))}`); return;
  }
  throw new Error(`unknown command ${cmd}`);
}

main().catch(e => { console.error(process.env.DEBUG ? e : (e.message || e)); process.exit(1); });
