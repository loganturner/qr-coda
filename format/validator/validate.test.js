import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate, qrBits, PREFIX, HEAD_END } from './validate.js';
import { makeRunner } from './run-player.mjs';

const head = PREFIX + 'B%3D1' + HEAD_END;
const code = (digits) => head + digits;
const good = readFileSync(new URL('./fixtures/test-tune.uri', import.meta.url), 'utf8').trim();

test('a well-formed code passes', async () => {
  const r = await validate(good);
  assert.equal(r.ok, true, JSON.stringify(r));
  const c = r.codes[0];
  assert.equal(c.info.codec, 1); assert.ok(c.info.scoreOffset > 19 && c.info.playerOffset > c.info.scoreOffset && c.info.length === c.info.digits);
  assert.equal(c.info.title, 'Format Test Tune'); assert.equal(c.info.channels, 2); assert.equal(c.info.rows, 64); assert.equal(c.info.notes, 44);
  assert.equal(c.info.output, 'element'); assert.ok(c.info.decisions > 0 && c.info.decisions < 1048576);
  assert.match(c.info.cardId, /^[0-9a-f]{64}$/); assert.match(c.info.songId, /^[0-9a-f]{64}$/);
});

test('the page has plain play that sounds like the reference', async () => {
  const r = await validate(good, { runPlayer: makeRunner() });
  assert.equal(r.ok, true, JSON.stringify(r.codes[0].errors)); assert.equal(r.codes[0].warnings.filter(w => w.rule.startsWith('sounds-like')).length, 0);
});

test('trailing digits past E are an error, and the card ID ignores them', async () => {
  const a = await validate(good), b = await validate(good + '7');
  assert.ok(b.codes[0].errors.some(e => e.rule === 'trailing-digits')); assert.equal(a.codes[0].info.cardId, b.codes[0].info.cardId);
});

test('a custom loader is allowed', async () => {
  const r = await validate(good.replace('M=%7B%7D;', 'M=%7B%7D;;'), { runPlayer: makeRunner() });
  assert.equal(r.ok, true, JSON.stringify(r.codes[0].errors)); assert.equal(r.codes[0].info.loader, 'custom');
});

test('a two-stage loader still gets the static player checks, from what eval ran', async () => {
  const text = readFileSync(new URL('./fixtures/features-0.2-two-stage.uri', import.meta.url), 'utf8');
  const r = await validate(text, { runPlayer: makeRunner() });
  assert.equal(r.ok, true, JSON.stringify(r.codes[0].errors));
  assert.equal(r.codes[0].info.loader, 'custom'); assert.equal(r.codes[0].info.playerText, 'from eval'); assert.equal(r.codes[0].info.output, 'webaudio');
});

test('a page that fetches is caught at load', async () => {
  const r = await validate(good.replace('M=%7B%7D;', 'fetch(1);M=%7B%7D;'), { runPlayer: makeRunner() });
  assert.ok(r.codes[0].errors.some(e => e.rule === 'forbidden'));
});

test('bit formula matches the v40-L arithmetic', () => {
  assert.equal(qrBits(0, 0), 38);
  assert.equal(qrBits(1, 3), 38 + 8 + 10);
  assert.equal(qrBits(0, 4), 38 + 10 + 4);
});

test('several pasted codes become a playlist', async () => {
  const r = await validate(`${good}\n\n  ${good}\r\n${good}`);
  assert.equal(r.ok, true); assert.equal(r.codes.length, 3);
});

test('unknown version or codec and bad offsets are errors; reserved contents is a note', async () => {
  const h = (v, c, f, S, O, E) => `${v}${c}${f}${S}${O}${E}`;
  for (const [d, rule, list] of [[h(1, 99, 0, '00030', '00040', '00050') + '0'.repeat(31), 'codec', 'errors'], [h(2, '01', 0, '00030', '00040', '00050') + '0'.repeat(31), 'version', 'errors'],
    [h(1, '01', 0, '00040', '00030', '00050') + '0'.repeat(31), 'offsets', 'errors'], [h(1, '01', 5, '00030', '00040', '00050') + '0'.repeat(31), 'contents', 'warnings']]) {
    const r = await validate(code(d));
    assert.ok(r.codes[0][list].some(e => e.rule === rule), `${d} should report ${rule}`);
  }
});

test('loader characters must be percent-encoded', async () => {
  const r = await validate(PREFIX + 'a<b' + HEAD_END + '1010000300004000050' + '0'.repeat(31));
  assert.ok(r.codes[0].errors.some(e => e.rule === 'loader-char'));
});

test('too big for one code', async () => {
  const r = await validate(code('1010000300004008000' + '0'.repeat(8000)));
  assert.ok(r.codes[0].errors.some(e => e.rule === 'too-big'));
});

test('not a code at all', async () => {
  const r = await validate('hello');
  assert.equal(r.ok, false); assert.equal(r.errors[0].rule, 'no-prefix');
});

test('digits that do not decode are an error', async () => {
  const r = await validate(good.slice(0, good.indexOf("'id=N%3E") + 8) + '1010000300004000050' + '1234567890'.repeat(3) + '1');
  assert.equal(r.ok, false);
});

test('readers accept wrapped lines and a lowercase prefix', async () => {
  const wrapped = good.slice(0, 900) + '\r\n' + good.slice(900, 1800) + '\n' + good.slice(1800);
  assert.equal((await validate(wrapped)).ok, true);
  const lower = good.replace('%3Cbody', '%3cbody').replace("'id=N%3E", "'id=N%3e").replace('data:text/html', 'DATA:text/html');
  assert.equal((await validate(lower)).ok, true);
});

test('a tempo outside [1, 4096) is rejected before the score is decoded', async () => {
  const bad = readFileSync(new URL('./fixtures/bad-tempo.uri', import.meta.url), 'utf8').trim();
  const r = await validate(bad);
  assert.ok(r.codes[0].errors.some(e => e.rule === 'tempo'));
});

test('Unicode names round-trip', async () => {
  const u = readFileSync(new URL('./fixtures/unicode-names.uri', import.meta.url), 'utf8').trim();
  const r = await validate(u);
  assert.equal(r.ok, true, JSON.stringify(r.codes[0].errors));
  assert.equal(r.codes[0].info.title, 'Åse’s Death ♪'); assert.equal(r.codes[0].info.artist, 'Dvořák (test, CC0)');
});

test('Bagatelle 0.2 fields: per-voice vibrato, programs per channel, drum keys', async () => {
  const u = readFileSync(new URL('./fixtures/features-0.2.uri', import.meta.url), 'utf8').trim();
  const r = await validate(u, { runPlayer: makeRunner() });
  assert.equal(r.ok, true, JSON.stringify(r.codes[0].errors)); assert.equal(r.codes[0].info.soundsLike, 'identical to reference');
});
