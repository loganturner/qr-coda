// Compares the C port's score with format/ref/decode.js for each code file given.
//   gcc -O2 -o dec dec.c -lm && node crosscheck.mjs path/to/*.uri
import fs from 'fs'; import { execFileSync } from 'child_process';
import { decodePayload } from '../../../../format/ref/decode.js';
let bad = 0;
for (const f of process.argv.slice(2)) {
  const D = fs.readFileSync(f, 'utf8').match(/'id=N%3E([0-9]+)/)[1], o = decodePayload(D);
  const js = o.score.map(ch => Array.from({ length: o.settings.T }, (_, t) => ch[t]).join('\n')).join('\n');
  const c = execFileSync(new URL('./dec', import.meta.url).pathname, [f], { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }).toString().trim();
  const same = c === js; bad += !same; console.log(same ? 'same' : 'DIFF', f.split('/').pop());
}
process.exit(bad ? 1 : 0);
