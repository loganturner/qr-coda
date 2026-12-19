#!/usr/bin/env node
// node cli.mjs [file ...]   validate text files (or stdin) against the QR Coda spec; exit 1 on any error.
import { readFileSync } from 'node:fs';
import { validate } from './validate.js';
import { makeRunner } from './run-player.mjs';
const inputs = process.argv.slice(2).filter(a => a !== '--no-pcm');
const texts = inputs.length ? inputs.map(f => [f, readFileSync(f, 'utf8')]) : [['stdin', readFileSync(0, 'utf8')]];
let bad = false;
for (const [name, text] of texts) {
  const n = /z\+\+%3C(\d+)/i.exec(text);
  const r = await validate(text, process.argv.includes('--no-pcm') || !n ? {} : { runPlayer: makeRunner(+n[1]) }); bad ||= !r.ok;
  console.log(`${name}: ${r.ok ? 'OK' : 'FAIL'} (${r.codes.length} code${r.codes.length == 1 ? '' : 's'}, spec draft ${r.spec})`);
  for (const e of r.errors) console.log(`  error  [§${e.section} ${e.rule}] ${e.message}`);
  r.codes.forEach((c, i) => {
    console.log(`  code ${i + 1}: ` + Object.entries(c.info).map(([k, v]) => `${k}=${v}`).join(' '));
    for (const e of c.errors) console.log(`    error  [§${e.section} ${e.rule}] ${e.message}`);
    for (const w of c.warnings) console.log(`    note   [§${w.section} ${w.rule}] ${w.message}`);
  });
}
process.exit(bad ? 1 : 0);
