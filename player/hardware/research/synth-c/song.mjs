// Decodes a card with format/ref/decode.js and writes what synth.c reads, plus the reference PCM:
//   node song.mjs card.uri out      ->  out.txt (settings and score events), out.ref.f32 (render.js, mono float32)
import fs from 'fs';
import { decodePayload } from '../../../../format/ref/decode.js';
import { render } from '../../../../format/ref/render.js';
const [, , uri, out] = process.argv;
const D = fs.readFileSync(uri, 'utf8').match(/'id=N%3E([0-9]+)/)[1];
const o = decodePayload(D), s = o.settings;
const L = [[s.C, s.T, s.gain, s.tune, s.flagBits].join(' '), s.runs.length + ' ' + s.runs.flat().join(' '),
  s.waves.length + ' ' + s.waves.flat().join(' '),
  s.voices.length + ' ' + s.voices.map(v => [v[0], v[1], s.flags.arps ? v[2] : 0, s.flags.arps ? v[3] : 0, s.flags.vib ? v[v.length - 1] : 0].join(' ')).join(' '),
  s.drums.length + ' ' + s.drums.flat().join(' ')];
for (const ch of o.score) { const ev = []; ch.forEach((c, t) => { if (c) ev.push(t, c); }); L.push(ev.length / 2 + ' ' + ev.join(' ')); }
fs.writeFileSync(out + '.txt', L.join('\n') + '\n');
fs.writeFileSync(out + '.ref.f32', Buffer.from(render(s, o.score).buffer));
