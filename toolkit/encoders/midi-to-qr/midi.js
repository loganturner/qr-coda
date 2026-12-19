// Standard MIDI File reader: every track merged into one time-ordered event list (absolute ticks).
// Data bytes above 127 are clipped, as mido does with clip=True; malformed meta events are skipped.
const u32 = (b, o) => (b[o] << 24 | b[o + 1] << 16 | b[o + 2] << 8 | b[o + 3]) >>> 0, u16 = (b, o) => b[o] << 8 | b[o + 1];
function vlq(b, o) { let v = 0, c; do { c = b[o++]; v = v * 128 + (c & 0x7f); } while (c & 0x80 && o < b.length); return [v, o]; }

// -> {division, events: [{tick, type, channel, ...}]} with type one of note_on, note_off, control_change,
// program_change, set_tempo, other
export function readMidi(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (String.fromCharCode(...b.subarray(0, 4)) !== 'MThd') throw new Error('not a MIDI file');
  const ntrk = u16(b, 10), division = u16(b, 12); let o = 8 + u32(b, 4); const events = [];
  if (division & 0x8000) throw new Error('SMPTE time division is not supported');
  for (let k = 0; k < ntrk && o + 8 <= b.length; k++) {
    if (String.fromCharCode(...b.subarray(o, o + 4)) !== 'MTrk') { o += 8 + u32(b, o + 4); k--; continue; }
    const end = Math.min(b.length, o + 8 + u32(b, o + 4)); let p = o + 8, status = 0, tick = 0;
    while (p < end) {
      let dt; [dt, p] = vlq(b, p); tick += dt; let s = b[p];
      if (s === 0xff) {
        const type = b[p + 1]; let l; [l, p] = vlq(b, p + 2); const d = b.subarray(p, p + l); p += l;
        events.push(type === 0x51 && l === 3 ? { tick, type: 'set_tempo', tempo: d[0] << 16 | d[1] << 8 | d[2] } : { tick, type: 'other' });
        continue;
      }
      if (s === 0xf0 || s === 0xf7) { let l; [l, p] = vlq(b, p + 1); p += l; events.push({ tick, type: 'other' }); continue; }
      if (s & 0x80) { status = s; p++; } else s = status;
      const hi = s & 0xf0, n = hi === 0xc0 || hi === 0xd0 ? 1 : 2, d1 = Math.min(127, b[p]), d2 = Math.min(127, b[p + 1] ?? 0); p += n;
      const channel = s & 15;
      if (hi === 0x90) events.push({ tick, type: 'note_on', channel, note: d1, velocity: d2 });
      else if (hi === 0x80) events.push({ tick, type: 'note_off', channel, note: d1, velocity: d2 });
      else if (hi === 0xb0) events.push({ tick, type: 'control_change', channel, control: d1, value: d2 });
      else if (hi === 0xc0) events.push({ tick, type: 'program_change', channel, program: d1 });
      else events.push({ tick, type: 'other', channel });
    }
    o = end;
  }
  events.sort((a, b) => a.tick - b.tick);       // stable: tracks in file order at equal ticks
  return { division, events };
}
