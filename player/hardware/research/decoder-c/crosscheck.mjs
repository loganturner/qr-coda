// Compares the C port with format/ref/decode.js on each code file given: the same score, or both reject.
//   gcc -O2 -ffp-contract=off -o dec dec.c -lm && node crosscheck.mjs ../../../../format/vectors/*.uri ../../../../format/validator/fixtures/*.uri
import fs from 'fs'; import { spawnSync } from 'child_process';
import { decodePayload } from '../../../../format/ref/decode.js';
let bad = 0;
for (const f of process.argv.slice(2)) {
  const D = fs.readFileSync(f, 'utf8').match(/'id=N%3E([0-9]+)/)[1];
  let js = null, why = '';
  try { const o = decodePayload(D); js = o.score.map(ch => Array.from({ length: o.settings.T }, (_, t) => ch[t]).join('\n')).join('\n'); } catch (e) { why = e.message; }
  const c = spawnSync(new URL('./dec', import.meta.url).pathname, [f], { maxBuffer: 1 << 28 });
  const ok = js === null ? c.status === 2 : c.status === 0 && c.stdout.toString().trim() === js;
  bad += !ok;
  console.log(ok ? (js === null ? 'both reject' : 'same') : 'DIFF', f.split('/').pop(), js === null ? `(${why.slice(0, 60)})` : '');
}
process.exit(bad ? 1 : 0);
