// Minimal Standard MIDI File reader/writer: enough to inspect timing and rewrite tempo.
const u32 = (b, o) => (b[o] << 24 | b[o + 1] << 16 | b[o + 2] << 8 | b[o + 3]) >>> 0;
const u16 = (b, o) => b[o] << 8 | b[o + 1];

function readVar(b, o) { let v = 0, c; do { c = b[o++]; v = v << 7 | c & 0x7f; } while (c & 0x80); return [v, o]; }
function writeVar(v) { const out = [v & 0x7f]; while ((v >>= 7)) out.unshift(v & 0x7f | 0x80); return out; }

export function parse(buf) {
  const b = new Uint8Array(buf);
  if (String.fromCharCode(...b.slice(0, 4)) !== 'MThd') throw new Error('not a MIDI file');
  const format = u16(b, 8), ntrk = u16(b, 10), division = u16(b, 12); let o = 8 + u32(b, 4); const tracks = [];
  for (let t = 0; t < ntrk; t++) {
    const len = u32(b, o + 4), end = o + 8 + len; let p = o + 8, status = 0; const ev = [];
    while (p < end) {
      let dt; [dt, p] = readVar(b, p); let s = b[p];
      if (s === 0xff) { const type = b[p + 1]; let l; [l, p] = readVar(b, p + 2); ev.push({ dt, meta: type, data: b.slice(p, p + l) }); p += l; }
      else if (s === 0xf0 || s === 0xf7) { let l; [l, p] = readVar(b, p + 1); ev.push({ dt, sysex: s, data: b.slice(p, p + l) }); p += l; }
      else {
        if (s & 0x80) { status = s; p++; } else s = status;
        const n = (s & 0xf0) === 0xc0 || (s & 0xf0) === 0xd0 ? 1 : 2;
        ev.push({ dt, status: s, data: b.slice(p, p + n) }); p += n;
      }
    }
    tracks.push(ev); o = end;
  }
  return { format, division, tracks };
}

export function serialize(mid) {
  const out = [Buffer.from([...Buffer.from('MThd'), 0, 0, 0, 6, 0, mid.format, 0, mid.tracks.length, mid.division >> 8, mid.division & 0xff])];
  for (const ev of mid.tracks) {
    const body = [];
    for (const e of ev) {
      body.push(...writeVar(e.dt));
      if (e.meta !== undefined) body.push(0xff, e.meta, ...writeVar(e.data.length), ...e.data);
      else if (e.sysex !== undefined) body.push(e.sysex, ...writeVar(e.data.length), ...e.data);
      else body.push(e.status, ...e.data);
    }
    const l = body.length;
    out.push(Buffer.from([...Buffer.from('MTrk'), l >>> 24, l >> 16 & 255, l >> 8 & 255, l & 255]), Buffer.from(body));
  }
  return Buffer.concat(out);
}

// Note-on ticks across all tracks.
export function noteStarts(mid) {
  const s = [];
  for (const ev of mid.tracks) { let t = 0; for (const e of ev) { t += e.dt; if (e.status !== undefined && (e.status & 0xf0) === 0x90 && e.data[1] > 0) s.push(t); } }
  return s;
}

export function tempos(mid) {
  const out = []; for (const ev of mid.tracks) for (const e of ev) if (e.meta === 0x51) out.push(60e6 / (e.data[0] << 16 | e.data[1] << 8 | e.data[2]));
  return out;
}

// Replace every tempo event with one quarter-note tempo (for sources with no metronome mark).
export function setTempo(mid, bpm) {
  const us = Math.round(60e6 / bpm), d = Uint8Array.of(us >> 16 & 255, us >> 8 & 255, us & 255);
  let found = false;
  for (const ev of mid.tracks) for (const e of ev) if (e.meta === 0x51) { e.data = d; found = true; }
  if (!found) mid.tracks[0].unshift({ dt: 0, meta: 0x51, data: d });
  return mid;
}

// Fraction of notes that miss a grid of `div` rows per beat by more than 1% of a row.
export function offGrid(mid, div) {
  const s = noteStarts(mid), tpr = mid.division / div;
  return s.filter(t => Math.abs(t / tpr - Math.round(t / tpr)) > 0.01).length / Math.max(1, s.length);
}
