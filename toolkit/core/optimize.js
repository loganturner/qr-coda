// Size-targeted note selection: runs optimize.wasm (built from optimize.cpp, see build-wasm.sh) on an
// in-memory input. Returns the chosen score and [bytes, loss, notes kept, notes total].
import { runWasi } from './wasi.js';

let MOD;
async function mod() {
  if (MOD) return MOD;
  const url = new URL('./optimize.wasm', import.meta.url);
  const bytes = url.protocol === 'file:' ? (await import('node:fs')).readFileSync(url) : new Uint8Array(await (await fetch(url)).arrayBuffer());
  return (MOD = await WebAssembly.compile(bytes));
}

// song: {T, C, voices: [[rate, loudness]], dur: seconds per row, score, start, W (weights), Pn (pins)} with
// C x T arrays of rows. Throws when no score under `target` bytes was found in `seconds`.
export async function optimize(song, target, seconds, seed = 1) {
  const { T, C, voices } = song, nb = 3 + Math.ceil(Math.log2(Math.max(1, voices.length)));
  const L = [`${T} ${C} ${voices.length} ${nb}`, ...voices.map(([r, l]) => `${r} ${l}`), Array.from(song.dur, d => d.toFixed(5)).join(' ')];
  for (const [a, f] of [[song.score, String], [song.start, String], [song.W, x => x.toFixed(3)], [song.Pn, String]]) for (const r of a) L.push(Array.from(r, f).join(' '));
  const m = await mod(), input = L.join('\n') + '\n';
  const run = (sec, sd) => parallel(m, input, target, sec, sd);
  let r = await run(seconds, seed);
  if (r.stdout.startsWith('0.0 ')) r = await run(Math.max(20, seconds * 3), seed + 100);     // time-bounded search: one longer retry
  if (r.code || r.stdout.startsWith('0.0 ')) throw new Error('could not reach the size target; lower max_voices, unpin something or shorten the song\n' + r.stderr.slice(-800));
  const rows = new TextDecoder().decode(r.files.get('/out.txt')).trim().split('\n').map(l => Int32Array.from(l.trim().split(/\s+/), Number));
  return { score: rows, stats: r.stdout.trim().split(/\s+/).map(Number), log: r.stderr };
}

// Independent searches with different seeds on every core (worker threads in Node), keeping the lowest loss that fits.
// The native build split one search across cores with OpenMP; WebAssembly here is single-threaded.
export const cores = async () => { try { return Math.min(8, (await import('node:os')).availableParallelism()); } catch { return 1; } };
async function parallel(m, input, target, sec, seed) {
  const n = await cores(), args = sd => ['optimize', '/in.txt', '/out.txt', String(target), String(sec), String(sd)];
  if (n < 2 || typeof process === 'undefined') return runWasi(m, args(seed), { '/in.txt': input });
  const { Worker } = await import('node:worker_threads'), url = new URL('./optimize-worker.js', import.meta.url);
  const rs = await Promise.all(Array.from({ length: n }, (_, i) => new Promise((ok, bad) => {
    const w = new Worker(url, { workerData: { module: m, args: args(seed + 1000 * i), input } });
    w.once('message', ok); w.once('error', bad);
  })));
  const fit = rs.filter(r => !r.code && !r.stdout.startsWith('0.0 '));
  return fit.length ? fit.reduce((a, b) => +b.stdout.split(' ')[1] < +a.stdout.split(' ')[1] ? b : a) : rs[0];
}
