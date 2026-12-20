// Render a song with the real player code: node render.cjs song.json out.wav [codec.js]   (mono 44.1 kHz float WAV)
const path = require('path'), fs = require('fs');
const codec = require(path.resolve(process.argv[4] || path.join(__dirname, '../../codec01/codec01.js')));
const J = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); J.skipRangeCheck = !!process.env.NO_RANGE;
const b = codec.render(codec.encode(J)), n = b.length * 4, h = Buffer.alloc(44);
h.write('RIFF', 0); h.writeUInt32LE(36 + n, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(1, 22);
h.writeUInt32LE(44100, 24); h.writeUInt32LE(176400, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(32, 34); h.write('data', 36); h.writeUInt32LE(n, 40);
fs.writeFileSync(process.argv[3], Buffer.concat([h, Buffer.from(b.buffer, b.byteOffset, n)]));
