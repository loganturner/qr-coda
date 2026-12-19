// Cross-check: decode each card's score with the reference decoder and with the card's own
// loader+player (run in a Node vm with stubbed browser APIs), and compare the results.
// Usage: node crosscheck.mjs card1.uri [card2.uri ...]   (a .uri file holds one code's text)
import { decodePayload } from './decode.js';
import fs from 'fs';
import vm from 'vm';

let failed = 0;
for (const f of process.argv.slice(2)) {
  const u = fs.readFileSync(f, 'utf8').trim();
  const D = u.slice(u.lastIndexOf('%3E') + 3).match(/^\d+/)[0];
  const js = decodeURIComponent(u.slice(u.indexOf("onload='") + 8, u.lastIndexOf("'id=N")));
  const stub = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : stub(), apply: () => stub(), construct: () => stub(), set: () => true });
  const ctx = { N: { innerText: D }, document: stub(), navigator: stub(), window: stub(), AudioContext: stub(), webkitAudioContext: stub(), AudioBuffer: stub(), MediaMetadata: stub() };
  vm.createContext(ctx);
  try { vm.runInContext(js, ctx, { timeout: 120000 }); } catch (e) { /* audio/UI setup fails on stubs after the score is decoded */ }
  const ref = decodePayload(D);
  const same = Array.isArray(ctx.S) && JSON.stringify(ctx.S.map(a => Array.from(a))) === JSON.stringify(ref.score);
  if (!same) failed++;
  console.log(`${same ? 'ok  ' : 'FAIL'} ${f}  title=${JSON.stringify(ref.meta.title)} C=${ref.settings.C} T=${ref.settings.T}`);
}
process.exit(failed ? 1 : 0);
