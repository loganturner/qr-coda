// Stage (toolkit-owned): check every code against the format spec with format/validator, and read its metadata back
// with the codec-01 reference decoder (format/ref) to confirm the card says what the code says.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO } from '../../print/pipeline/lib/deck.js';
import { here, splitCode } from './lib/paths.js';

export default {
  name: 'validate', scope: 'card', version: 1, code: here('validate.js', 'lib/paths.js'), keys: [],
  describe: 'Format validator and reference decode of codes/<id>.uri',
  gaps() { return []; },
  inputs(card, ctx) { return [ctx.p('codes', card.id + '.uri'), path.join(REPO, 'format/validator/validate.js'), path.join(REPO, 'format/ref/decode.js')]; },
  outputs() { return []; },
  async run(card, ctx) {
    const text = fs.readFileSync(ctx.p('codes', card.id + '.uri'), 'utf8').trim();
    const { validate } = await import(pathToFileURL(path.join(REPO, 'format/validator/validate.js')));
    const rep = await validate(text);
    if (!rep.ok) throw new Error(`${card.id}: validator errors: ${JSON.stringify(rep.errors || rep.codes?.[0]?.errors)}`);
    const out = { spec: rep.spec, warnings: rep.codes?.[0]?.warnings?.length || 0 };
    try {
      const ref = await import(pathToFileURL(path.join(REPO, 'format/ref/decode.js')));
      const d = ref.decodePayload(splitCode(text).digits);
      out.title = d.metadata?.title ?? d.meta?.title; out.artist = d.metadata?.artist ?? d.meta?.artist;
      out.seconds = d.lengthSamples ? +(d.lengthSamples / 44100).toFixed(1) : undefined;
    } catch (e) { out.refDecode = 'failed: ' + e.message; }
    return out;
  },
};
