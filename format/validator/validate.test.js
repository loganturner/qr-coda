import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate, qrBits, PREFIX, HEAD_END } from './validate.js';

const head = PREFIX + 'B%3D1' + HEAD_END;
const code = (digits) => head + digits;
const good = readFileSync(new URL('./fixtures/test-tune.uri', import.meta.url), 'utf8').trim();

test('a well-formed code passes', async () => {
  const r = await validate(good);
  assert.equal(r.ok, true, JSON.stringify(r));
  const c = r.codes[0];
  assert.equal(c.info.codec, 1); assert.ok(c.info.scoreOffset > 14 && c.info.playerOffset > c.info.scoreOffset);
  assert.equal(c.info.title, 'Format Test Tune'); assert.equal(c.info.channels, 2); assert.equal(c.info.rows, 64); assert.equal(c.info.notes, 44);
  assert.equal(c.info.output, 'element'); assert.ok(c.info.decisions > 0 && c.info.decisions < 1048576);
  assert.match(c.info.cardId, /^[0-9a-f]{64}$/);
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

test('unknown codec, reserved flags and bad offset are errors', async () => {
  for (const [d, rule] of [['199000020000300000000000000000', 'codec'], ['101200020000300000000000000000', 'reserved-flags'], ['201000020000300000000000000000', 'envelope'], ['101000030000200000000000000000', 'offsets']]) {
    const r = await validate(code(d));
    assert.ok(r.codes[0].errors.some(e => e.rule === rule), `${d} should fail ${rule}`);
  }
});

test('loader characters must be percent-encoded', async () => {
  const r = await validate(PREFIX + 'a<b' + HEAD_END + '101000020000300000000000000000');
  assert.ok(r.codes[0].errors.some(e => e.rule === 'loader-char'));
});

test('too big for one code', async () => {
  const r = await validate(code('10100002000030' + '0'.repeat(8000)));
  assert.ok(r.codes[0].errors.some(e => e.rule === 'too-big'));
});

test('not a code at all', async () => {
  const r = await validate('hello');
  assert.equal(r.ok, false); assert.equal(r.errors[0].rule, 'no-prefix');
});

test('digits that do not decode are an error', async () => {
  const r = await validate(code('1010' + '00020' + '00030' + '123456' + '1234567890' + '9876543210'));
  assert.ok(r.codes[0].errors.some(e => e.section === '6a' || e.section === '9a'));
});

test('readers accept wrapped lines and a lowercase prefix', async () => {
  const wrapped = good.slice(0, 900) + '\r\n' + good.slice(900, 1800) + '\n' + good.slice(1800);
  assert.equal((await validate(wrapped)).ok, true);
  const lower = good.replace('%3Cbody', '%3cbody').replace("'id=N%3E", "'id=N%3e").replace('data:text/html', 'DATA:text/html');
  assert.equal((await validate(lower)).ok, true);
});
