// Helpers for the toolkit's pipeline stages, which run inside print/pipeline's runner.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PIPELINE } from '../../../print/pipeline/lib/deck.js';

export const DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// stage.code entries are resolved against print/pipeline; give them as paths from there to toolkit/pipeline files
export const here = (...files) => files.map(f => path.relative(PIPELINE, path.join(DIR, f)));

export function splitCode(text) {
  const m = /^(data:text\/html,.*?%3E)(\d+)$/.exec(text.trim());
  if (!m) throw new Error('not a QR Coda code (expected data:text/html,...%3E followed by digits)');
  return { head: m[1], digits: m[2] };
}
