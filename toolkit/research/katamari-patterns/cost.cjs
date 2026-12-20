// Exact size of a song under the real codec 01 encoder (no decode check; about 5 s for full Katamari).
//   node cost.cjs song.json [codec.js]     codec.js defaults to toolkit/codec01/codec01.js; pass your experimental copy instead
// Prints score/settings/player bytes, total bits against the QR limit, and how many bytes the score must still lose.
const path = require('path'), fs = require('fs');
const codec = require(path.resolve(process.argv[3] || path.join(__dirname, '../../codec01/codec01.js')));
const J = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); J.skipRangeCheck = !!process.env.NO_RANGE;
const r = codec.encode(J), notes = J.score.flat().filter(c => (c & 127) > 1).length;
console.log(JSON.stringify({fits: r.bits <= r.limit, spare_bytes: r.spare_bytes, score: r.score_bytes, settings: r.settings_bytes, player: r.player_bytes, head: r.head,
  notes, score_bits_per_note: +(r.score_bytes * 8 / notes).toFixed(3), over_cap: r.over_cap}));
