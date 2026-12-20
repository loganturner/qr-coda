// Where the score's bits go: per-cell cost under the real codec 01 score model (ideal code length, within ~0.1% of cost.cjs).
//   node costmap.cjs song.json out.json [codec.js]
// out.json: {C, T, total_bytes, cell: [[bits per cell] per channel], event: [[bits for "is there an event"]], value: [[bits for pitch/drum/off]],
//   attr: [[bits for voice+level]], per_channel_bytes, per_role?}. Empty cells cost too (the "nothing here" decision).
const path = require('path'), fs = require('fs');
const codec = require(path.resolve(process.argv[4] || path.join(__dirname, '../../codec01/codec01.js')));
const J0 = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); J0.skipRangeCheck = true;
const J = codec.normalize(J0), G = J.score, C = G.length, T = G[0].length; let Q = 8; while (Q < 8 * J.voices.length) Q *= 2;
const nb = Math.log2(Q), depth = j => 31 - Math.clz32(j), P = {lr: .01, lim: 3, ad: 1.1, w0: .2, eps: .005}, m = +(1 - 2 * P.eps).toFixed(4);
const z = () => Array.from({length: C}, () => new Float64Array(T)), cell = z(), ev = z(), val = z(), att = z();
const M = new Map(), get = (k, f) => { let v = M.get(k); if (!v) M.set(k, v = f()); return v };
const env = {N: {innerText: '', style: {}}, D: '0'.repeat(19)};
env.B = (c, j, u) => {
  const y = G[env.q][env.t], bit = j === 0 ? +(y > 0) : j > 0 ? (y & 127) >> (6 - depth(j)) & 1 : (y >> 7) >> (nb - 1 - depth(-j)) & 1;
  let dd = 0; c = c.map((a, i) => { a = get('' + [i, j, a], () => ({p: .5, n: 0})); const w = get('' + [i, u, a.n], () => ({p: P.w0})), x = Math.log(a.p / (1 - a.p)); dd += x * w.p; return [a, w, x] });
  const h = 1 / (1 + Math.exp(-dd)), bits = -Math.log2(bit ? h : 1 - h);
  cell[env.q][env.t] += bits; (j === 0 ? ev : j > 0 ? val : att)[env.q][env.t] += bits;
  for (const [a, i, x] of c) { i.p += (bit - h) * x * P.lr; a.p += (bit * m + P.eps - a.p) / (a.n + P.ad); a.n += a.n < P.lim }
  return bit;
};
const pl = codec.makePlayer(J), sc = new Proxy(env, {has: (t, k) => !(k in globalThis) || k in t, get: (t, k) => k === Symbol.unscopables ? undefined : t[k]});
new Function('c_', 'with(c_){' + pl.head + '}')(sc);
const sum = a => a.reduce((s, x) => s + x, 0), r = a => a.map(x => Array.from(x, v => +v.toFixed(3)));
const out = {C, T, total_bytes: +(sum(cell.map(sum)) / 8).toFixed(1), per_channel_bytes: cell.map(x => +(sum(x) / 8).toFixed(1)),
  split_bytes: {event: +(sum(ev.map(sum)) / 8).toFixed(1), value: +(sum(val.map(sum)) / 8).toFixed(1), attr: +(sum(att.map(sum)) / 8).toFixed(1)}};
console.log(JSON.stringify(out));
fs.writeFileSync(process.argv[3], JSON.stringify({...out, cell: r(cell), event: r(ev), value: r(val), attr: r(att)}));
