// Minimal in-memory WASI (preview 1) host: just enough for a command-line program that reads and writes
// whole files, prints to stdout/stderr and reads the clock. Works the same in Node and in a browser.
//   const {code, stdout, stderr, files} = runWasi(module, ['prog', '/in.txt', '/out.txt'], {'/in.txt': bytes})
const ERR = { SUCCESS: 0, BADF: 8, INVAL: 28, NOENT: 44, NOSYS: 52 };
class Exit { constructor(code) { this.code = code; } }

export function runWasi(module, args, files = {}) {
  const fsx = new Map(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? new TextEncoder().encode(v) : v]));
  const fds = new Map([[0, { buf: new Uint8Array(0), pos: 0 }], [1, { out: [] }], [2, { out: [] }], [3, { dir: '/' }]]);
  let next = 4, mem;
  const u8 = () => new Uint8Array(mem.buffer), dv = () => new DataView(mem.buffer);
  const enc = new TextEncoder(), argv = args.map(a => enc.encode(a + '\0'));
  const iov = (p, n) => { const d = dv(), r = []; for (let i = 0; i < n; i++) r.push([d.getUint32(p + 8 * i, true), d.getUint32(p + 8 * i + 4, true)]); return r; };
  const W = {
    args_sizes_get(c, s) { dv().setUint32(c, argv.length, true); dv().setUint32(s, argv.reduce((a, b) => a + b.length, 0), true); return 0; },
    args_get(pp, bp) { for (const a of argv) { dv().setUint32(pp, bp, true); u8().set(a, bp); pp += 4; bp += a.length; } return 0; },
    environ_sizes_get(c, s) { dv().setUint32(c, 0, true); dv().setUint32(s, 0, true); return 0; },
    environ_get() { return 0; },
    clock_time_get(id, prec, out) { const ns = BigInt(Math.round((id === 0 ? Date.now() : performance.now()) * 1e6)); dv().setBigUint64(out, ns, true); return 0; },
    random_get(p, n) { crypto.getRandomValues(u8().subarray(p, p + n)); return 0; },
    fd_prestat_get(fd, p) { const f = fds.get(fd); if (!f?.dir) return ERR.BADF; dv().setUint32(p, 0, true); dv().setUint32(p + 4, f.dir.length, true); return 0; },
    fd_prestat_dir_name(fd, p, n) { const f = fds.get(fd); if (!f?.dir) return ERR.BADF; u8().set(enc.encode(f.dir).subarray(0, n), p); return 0; },
    fd_fdstat_get(fd, p) { const f = fds.get(fd); if (!f) return ERR.BADF; const d = dv(); d.setUint8(p, f.dir ? 3 : f.out ? 2 : 4); d.setUint16(p + 2, 0, true); d.setBigUint64(p + 8, 0xffffffffn, true); d.setBigUint64(p + 16, 0xffffffffn, true); return 0; },
    fd_fdstat_set_flags() { return 0; },
    path_open(dirfd, dirflags, pp, pl, oflags, rb, ri, fdflags, outp) {
      let name = new TextDecoder().decode(u8().subarray(pp, pp + pl)); if (!name.startsWith('/')) name = '/' + name;
      const create = oflags & 1, trunc = oflags & 8; let f;
      if (create || trunc) { f = { name, out: [] }; } else { const b = fsx.get(name); if (!b) return ERR.NOENT; f = { buf: b, pos: 0 }; }
      const fd = next++; fds.set(fd, f); dv().setUint32(outp, fd, true); return 0;
    },
    fd_read(fd, p, n, outp) {
      const f = fds.get(fd); if (!f?.buf) return ERR.BADF; let got = 0;
      for (const [b, l] of iov(p, n)) { const k = Math.min(l, f.buf.length - f.pos); u8().set(f.buf.subarray(f.pos, f.pos + k), b); f.pos += k; got += k; if (k < l) break; }
      dv().setUint32(outp, got, true); return 0;
    },
    fd_write(fd, p, n, outp) {
      const f = fds.get(fd); if (!f?.out) return ERR.BADF; let put = 0;
      for (const [b, l] of iov(p, n)) { f.out.push(u8().slice(b, b + l)); put += l; }
      dv().setUint32(outp, put, true); return 0;
    },
    fd_seek(fd, off, whence, outp) {
      const f = fds.get(fd); if (!f) return ERR.BADF;
      if (f.buf) { const o = Number(off); f.pos = whence === 0 ? o : whence === 1 ? f.pos + o : f.buf.length + o; dv().setBigUint64(outp, BigInt(f.pos), true); return 0; }
      dv().setBigUint64(outp, 0n, true); return 0;
    },
    fd_close(fd) { const f = fds.get(fd); if (!f) return ERR.BADF; if (f.name) fsx.set(f.name, join(f.out)); fds.delete(fd); return 0; },
    proc_exit(code) { throw new Exit(code); },
  };
  const imports = { wasi_snapshot_preview1: new Proxy(W, { get: (t, k) => t[k] || (() => ERR.NOSYS) }) };
  const inst = new WebAssembly.Instance(module, imports); mem = inst.exports.memory; let code = 0;
  try { inst.exports._start(); } catch (e) { if (e instanceof Exit) code = e.code; else throw e; }
  for (const [, f] of fds) if (f.name) fsx.set(f.name, join(f.out));
  const td = new TextDecoder();
  return { code, stdout: td.decode(join(fds.get(1).out)), stderr: td.decode(join(fds.get(2).out)), files: fsx };
}

function join(parts) { const n = parts.reduce((a, b) => a + b.length, 0), o = new Uint8Array(n); let i = 0; for (const p of parts) { o.set(p, i); i += p.length; } return o; }
