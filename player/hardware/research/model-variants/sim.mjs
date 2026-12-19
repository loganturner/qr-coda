// Replays each song's score-stream decisions, taken from the real codec 01 decoder, through alternative
// context models, and reports each model's ideal code length (bits), so their compression cost can be compared.
//   node sim.mjs '<variants JSON>' code.uri...      one JSON line per song: res[i] = [bytes, % vs first variant, peak entries, flushes]
// Variants: {} exact (codec 01), {f32:1} float32 state, {lru:N} / {fifo:N} / {flush:N} entry caps with that eviction,
// {tb:K, bk:4} hashed table of 2^K slots in buckets of 4 (16-bit check, evict lowest count), {cap:N} stop adding entries.
import fs from 'fs';
const P = { lr: 0.01, lim: 3, ad: 1.1, w0: 0.2, eps: 0.005 };
const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) } return h >>> 0 };
const fnv2 = s => { let h = 0x9747b28c; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15 } return h >>> 0 };
// model factory. opts: table bits (hashed, no check), check (8-bit check + replace), cap (max entries), f32, drop (context indices to omit)
function Model(o = {}) {
  const M = new Map(), W = new Map(); let bits = 0, size = 0; const ring = o.fifo ? new Array(o.fifo) : null; let rp = 0; let flushes = 0; this.flushes = () => flushes; const head = {}; head.next = head.prev = head;
  const T = o.tb ? new Array(1 << o.tb) : null, mask = o.tb ? (1 << o.tb) - 1 : 0;
  const ctx = s => {
    if (T && o.bk) { const h = fnv(s), i0 = h & mask & ~(o.bk - 1), ck = fnv2(s) & 65535; let vic = -1;
      for (let i = i0; i < i0 + o.bk; i++) { const e = T[i]; if (e && e.ck === ck) return e; if (!e) { if (vic < 0 || T[vic]) vic = i } else if (vic < 0 || (T[vic] && e.n < T[vic].n)) vic = i }
      if (!T[vic]) size++; return T[vic] = { p: .5, n: 0, ck } }
    if (T) { const h = fnv(s), i = h & mask; let e = T[i];
      if (o.check) { const ck = fnv2(s) & 255; if (!e || e.ck !== ck) { if (!e) size++; T[i] = e = { p: .5, n: 0, ck } } return e }
      if (!e) { T[i] = e = { p: .5, n: 0 }; size++ } return e }
    if (o.fifo) { let e = M.get(s); if (e === undefined) { if (M.size >= o.fifo) M.delete(ring[rp]); ring[rp] = s; rp = (rp + 1) % o.fifo; M.set(s, e = { p: .5, n: 0 }) } return e }
    if (o.lru) { let e = M.get(s);
      if (e === undefined) { if (M.size >= o.lru) { const t = head.prev; t.prev.next = head; head.prev = t.prev; M.delete(t.k) } e = { p: .5, n: 0, k: s } ; M.set(s, e) }
      else { e.prev.next = e.next; e.next.prev = e.prev }
      e.next = head.next; e.prev = head; head.next.prev = e; head.next = e; return e }
    if (o.flush) { let e = M.get(s); if (e === undefined) { if (M.size + W.size >= o.flush) { M.clear(); W.clear(); flushes++ } M.set(s, e = { p: .5, n: 0 }) } return e }
    let e = M.get(s); if (e === undefined) { if (o.cap && M.size >= o.cap) return { p: .5, n: 0 }; M.set(s, e = { p: .5, n: 0 }) } return e };
  const wt = s => { let e = W.get(s); if (e === undefined) W.set(s, e = { p: P.w0 }); return e };
  this.step = (c, j, u, b) => {
    let d = 0; const cs = [];
    c.forEach((a0, i) => { if (o.drop && o.drop.includes(i)) return; const a = ctx(String([i, j, a0])), w = wt(String([i, u, a.n])), x = Math.log(a.p / (1 - a.p)); d += x * w.p; cs.push([a, w, x]) });
    const h = 1 / (1 + Math.exp(-d)); bits -= Math.log2(b ? h : 1 - h);
    for (const [a, w, x] of cs) { w.p += (b - h) * x * P.lr; a.p += (b * .99 + P.eps - a.p) / (a.n + P.ad); if (o.f32) a.p = Math.fround(a.p); a.n += a.n < P.lim }
  };
  this.bits = () => bits; this.size = () => T ? size : M.size;
}
const variants = JSON.parse(process.argv[2]);
const { Stream } = await import('../../../../format/ref/decode.js');
let models;
// wrap Stream: only the score stream (second Stream created) feeds models
let nth = 0;
globalThis.__W = function (D, s, bud) { const st = new Stream(D, s, bud); const me = nth++; const B = st.B;
  if (me === 1) st.B = (c, j, u) => { const cc = c.slice(); const b = B(c, j, u); for (const m of models) m.step(cc, j, u, b); return b };
  return st };
const src = fs.readFileSync(new URL('../../../../format/ref/decode.js', import.meta.url), 'utf8').replace(/new Stream\(/g, 'new globalThis.__W(');
const tmp = new URL('./.decode-wrapped.mjs', import.meta.url); fs.writeFileSync(tmp, src);
const { decodePayload } = await import(tmp);
for (const f of process.argv.slice(3)) {
  const D = fs.readFileSync(f, 'utf8').match(/'id=N%3E([0-9]+)/)[1];
  models = variants.map(v => new Model(v)); nth = 0;
  decodePayload(D, { budget: false });
  const base = models[0].bits();
  console.log(JSON.stringify({ song: f.split('/').pop().replace('.uri', ''), res: models.map((m, i) => [+(m.bits() / 8).toFixed(0), +((m.bits() / base - 1) * 100).toFixed(2), m.size(), m.flushes()]) }));
}
