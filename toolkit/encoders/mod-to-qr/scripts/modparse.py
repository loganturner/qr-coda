"""Parse MOD / XM / S3M / IT into one common structure and walk the song in playing order.

Common cell: (note, ins, vol, fx)
  note: 0 none, >0 MIDI-like pitch (60 plays the sample at its C5 rate), -1 key off, -2 cut
  vol : -1 none, else 0..64      fx: list of tuples such as ('speed',6) or ('vs',-2)
"""
import struct
import numpy as np


class Sample:
    def __init__(s, data, rate, vol=64, loop=None, name=''):
        s.data, s.rate, s.vol, s.loop, s.name = data, rate, vol, loop, name  # loop: (start, length) or None


class Instrument:
    def __init__(s, name=''):
        s.name, s.samples, s.map = name, [], {}      # map: note -> (sample index, semitone shift)
        s.env, s.sus, s.envloop, s.fade = None, None, None, 0

    def sample(s, note):
        k, shift = s.map.get(note, (0, 0)) if s.map else (0, 0)
        return (s.samples[k] if 0 <= k < len(s.samples) else None), shift


class Module:
    def __init__(s):
        s.title = ''; s.kind = ''; s.channels = 0; s.order = []; s.patterns = {}
        s.instruments = {}; s.speed = 6; s.tempo = 125; s.gvol = 64; s.chanvol = None; s.warnings = []


def text(b):
    return b.split(b'\0')[0].decode('latin1').strip()


def pcm(raw, bits16, signed=True, stereo=False):
    if bits16:
        raw = raw[:len(raw) // 2 * 2]
        a = np.frombuffer(raw, '<i2' if signed else '<u2').astype(float)
        a = a / 32768 if signed else a / 32768 - 1
    else:
        a = np.frombuffer(raw, 'i1' if signed else 'u1').astype(float)
        a = a / 128 if signed else a / 128 - 1
    if stereo and len(a) > 1:
        h = len(a) // 2; a = (a[:h] + a[h:2 * h]) / 2
    return a


def unroll(data, loop, pingpong):
    """Turn a ping-pong loop into a forward loop."""
    if not loop: return data, None
    st, ln = loop; st = max(0, min(st, len(data))); ln = min(ln, len(data) - st)
    if ln < 2: return data, None
    body = data[st:st + ln]
    if pingpong: body = np.concatenate([body, body[::-1]])
    return np.concatenate([data[:st], body]), (st, len(body))


def protracker_fx(e, x, xm=False):
    hi, lo = x >> 4, x & 15
    if e == 0: return [('arp', hi, lo)] if x else []
    if e in (1, 2): return [('porta',)]
    if e == 3: return [('tp',)]
    if e == 4: return [('vib',)]
    if e in (5, 6, 10):
        d = hi if hi else -lo
        out = [('vs', d if x or not xm else None)]
        return out + ([('tp',)] if e == 5 else [('vib',)] if e == 6 else [])
    if e == 11: return [('jump', x)]
    if e == 12: return [('setvol', min(x, 64))]
    if e == 13: return [('break', hi * 10 + lo)]
    if e == 14:
        return {6: [('loop', lo)], 9: [('retrig', lo)] if lo else [], 10: [('fvs', lo)], 11: [('fvs', -lo)], 12: [('cut', lo)],
                13: [('delay', lo)] if lo else [], 14: [('pdelay', lo)]}.get(hi, [])
    if e == 15: return [] if not x else [('speed', x)] if x < 32 else [('tempo', x)]
    if e == 16: return [('gvol', min(x, 64))]
    if e == 20: return [('off',)]
    return []


def load_mod(d):
    m = Module(); m.kind = 'MOD'; m.title = text(d[:20]); tag = d[1080:1084]
    n = {b'M.K.': 4, b'M!K!': 4, b'FLT4': 4, b'M&K!': 4, b'FLT8': 8, b'OCTA': 8, b'CD81': 8}.get(tag)
    if n is None and tag[1:] == b'CHN': n = int(tag[:1])
    if n is None and tag[2:] in (b'CH', b'CN'): n = int(tag[:2])
    ns = 31
    if n is None:
        n, ns = 4, 15
        if any(not (32 <= c < 127 or c == 0) for c in d[:20]): raise ValueError('not a recognised module file')
    m.channels = n; info = []; o = 20
    for i in range(ns):
        ln, ft, vol, ls, ll = struct.unpack('>HBBHH', d[o + 22:o + 30]); info.append((text(d[o:o + 22]), ln * 2, ft & 15, vol, ls * 2, ll * 2)); o += 30
    sl = d[o]; od = list(d[o + 2:o + 130]); o += 130 + (4 if ns == 31 else 0); m.order = od[:sl]; np_ = max(od) + 1
    if tag == b'FLT8': m.warnings.append('FLT8 pattern layout is not supported; result may be wrong')
    for p in range(np_):
        P = []
        for r in range(64):
            R = []
            for c in range(n):
                q = d[o:o + 4]; o += 4
                if len(q) < 4: q = bytes(4)
                per = (q[0] & 15) << 8 | q[1]
                R.append((60 + int(round(12 * np.log2(428 / per))) if per > 20 else 0, (q[0] & 240) | q[2] >> 4, -1, protracker_fx(q[2] & 15, q[3])))
            P.append(R)
        m.patterns[p] = P
    for i, (nm, ln, ft, vol, ls, ll) in enumerate(info):
        raw = d[o:o + ln]; o += ln; I = Instrument(nm); m.instruments[i + 1] = I
        if len(raw) > 2:
            dat, lp = unroll(pcm(raw, False), (ls, ll) if ll > 2 else None, False)
            I.samples = [Sample(dat, 8363 * 2 ** (((ft ^ 8) - 8) / 96), min(vol, 64), lp, nm)]
    return m


def load_xm(d):
    m = Module(); m.kind = 'XM'; m.title = text(d[17:37])
    hs, ln, rs, nc, np_, ni, fl, sp, bpm = struct.unpack('<IHHHHHHHH', d[60:80])
    m.channels, m.speed, m.tempo, m.order = nc, sp, bpm, list(d[80:80 + ln]); o = 60 + hs
    for pi in range(np_):
        hl, pt, rows, sz = struct.unpack('<IBHH', d[o:o + 9]); p = o + hl; P = []
        for r in range(rows):
            R = []
            for c in range(nc):
                if sz == 0: R.append((0, 0, -1, [])); continue
                b = d[p]; p += 1
                if b & 128:
                    v = []
                    for k in range(5):
                        if b >> k & 1: v.append(d[p]); p += 1
                        else: v.append(0)
                else: v = [b, *d[p:p + 4]]; p += 4
                nt, ins, vc, e, x = v; vol = -1; fx = protracker_fx(e, x, True)
                if 16 <= vc <= 80: vol = vc - 16
                elif vc >> 4 in (6, 7): fx.append(('vs', (vc & 15) * (1 if vc >> 4 == 7 else -1)))
                elif vc >> 4 in (8, 9): fx.append(('fvs', (vc & 15) * (1 if vc >> 4 == 9 else -1)))
                elif vc >> 4 == 11: fx.append(('vib',))
                elif vc >> 4 == 15: fx.append(('tp',))
                R.append((-1 if nt == 97 else nt + 11 if 0 < nt < 97 else 0, ins, vol, fx))
            P.append(R)
        m.patterns[pi] = P; o += hl + sz
    for q in range(ln):
        if m.order[q] not in m.patterns: m.patterns[m.order[q]] = [[(0, 0, -1, [])] * nc for _ in range(64)]
    for i in range(ni):
        isz, nm, ty, ns = struct.unpack('<I22sBH', d[o:o + 29]); I = Instrument(text(nm)); m.instruments[i + 1] = I; hd = []
        if ns:
            q = o + 29; shs, = struct.unpack('<I', d[q:q + 4]); q += 4; mp = d[q:q + 96]; q += 96
            ve = struct.unpack('<24H', d[q:q + 48]); q += 96; t = d[q:q + 14]; fade, = struct.unpack('<H', d[q + 14:q + 16])
            I.map = {k + 12: (mp[k], 0) for k in range(96)}; I.fade = fade / 65536 * 2
            if t[8] & 1 and t[0]:
                I.env = [(ve[2 * k], ve[2 * k + 1]) for k in range(min(12, t[0]))]
                if t[8] & 2: I.sus = t[2]
                if t[8] & 4: I.envloop = (t[3], t[4])
            o += isz
            for k in range(ns): hd.append(struct.unpack('<IIIBbBBbB22s', d[o:o + 40])); o += shs
            for L, ls, ll, vol, ft, sty, pan, rel, rv, snm in hd:
                raw = d[o:o + L]; o += L
                if sty & 16:
                    a = np.frombuffer(raw[:L // 2 * 2], '<i2').astype(np.int64); a = ((np.cumsum(a) + 32768) % 65536 - 32768) / 32768; ls //= 2; ll //= 2
                else:
                    a = np.frombuffer(raw, 'i1').astype(np.int64); a = ((np.cumsum(a) + 128) % 256 - 128) / 128
                a, lp = unroll(a, (ls, ll) if sty & 3 and ll > 1 else None, sty & 3 == 2)
                I.samples.append(Sample(a, 8363 * 2 ** ((rel + ft / 128) / 12), min(vol, 64), lp, text(snm)))
        else: o += isz
    return m


def letter_fx(e, x, it):
    hi, lo = x >> 4, x & 15; c = chr(64 + e) if 0 < e < 27 else ''
    if c == 'A': return [('speed', x)] if x else []
    if c == 'B': return [('jump', x)]
    if c == 'C': return [('break', x if it else hi * 10 + lo)]
    if c in 'DKL' and c:
        ex = [('vib',)] if c == 'K' else [('tp',)] if c == 'L' else []
        if not x: return [('vs', None)] + ex
        if lo == 15 and hi: return [('fvs', hi)] + ex
        if hi == 15 and lo: return [('fvs', -lo)] + ex
        return [('vs', hi if hi else -lo)] + ex
    if c in 'EF' and c: return [('porta',)]
    if c == 'G': return [('tp',)]
    if c in 'HU' and c: return [('vib',)]
    if c == 'J': return [('arp', hi, lo) if x else ('arp', None, None)]
    if c == 'Q': return [('retrig', lo)] if lo else []
    if c == 'S': return {11: [('loop', lo)], 12: [('cut', lo or 1)], 13: [('delay', lo)] if lo else [], 14: [('pdelay', lo)]}.get(hi, [])
    if c == 'T': return [('tempo', x)] if x >= 32 else []
    if c == 'V': return [('gvol', min(64, x // 2 if it else x))]
    return []


def load_s3m(d):
    m = Module(); m.kind = 'S3M'; m.title = text(d[:28]); on, inn, pn, fl, cwt, ffi = struct.unpack('<6H', d[32:44])
    m.gvol, m.speed, m.tempo = min(d[48], 64), d[49] or 6, max(d[50], 32); ch = [c for c in range(32) if d[64 + c] < 16]; idx = {c: k for k, c in enumerate(ch)}; m.channels = len(ch)
    m.order = list(d[96:96 + on]); pp = struct.unpack('<%dH' % (inn + pn), d[96 + on:96 + on + 2 * (inn + pn)])
    for i in range(inn):
        o = pp[i] * 16; I = Instrument(text(d[o + 48:o + 76])); m.instruments[i + 1] = I
        if d[o] == 1:
            seg = (d[o + 13] << 16 | d[o + 15] << 8 | d[o + 14]) * 16; L, ls, le = struct.unpack('<III', d[o + 16:o + 28]); fl2 = d[o + 31]; rate, = struct.unpack('<I', d[o + 32:o + 36])
            b16 = fl2 & 4; st = fl2 & 2; n = L * (2 if b16 else 1) * (2 if st else 1); raw = d[seg:seg + n]
            if len(raw) > 4:
                a, lp = unroll(pcm(raw, b16, ffi == 1, st), (ls, le - ls) if fl2 & 1 else None, False); I.samples = [Sample(a, rate or 8363, min(d[o + 28], 64), lp, I.name)]
        elif d[o] > 1: m.warnings.append(f'instrument {i+1} is an AdLib/FM instrument and will be silent')
    for p in range(pn):
        P = [[(0, 0, -1, [])] * m.channels for _ in range(64)]; o = pp[inn + p] * 16; m.patterns[p] = P
        if not o: continue
        o += 2; r = 0
        while r < 64 and o < len(d):
            b = d[o]; o += 1
            if not b: r += 1; continue
            nt = ins = 0; vol = -1; fx = []
            if b & 32:
                q, ins = d[o], d[o + 1]; o += 2; nt = 0 if q == 255 else -2 if q == 254 else (q >> 4) * 12 + (q & 15) + 12
            if b & 64: vol = d[o] if d[o] <= 64 else -1; o += 1
            if b & 128: fx = letter_fx(d[o], d[o + 1], False); o += 2
            if b & 31 in idx: P[r][idx[b & 31]] = (nt, ins, vol, fx)
    return m


def it_unpack(d, o, n, b16, it215):
    out = np.zeros(n); pos = 0; width0 = 17 if b16 else 9; blk = 0x4000 if b16 else 0x8000; half = 1 << (15 if b16 else 7)
    while pos < n:
        ln, = struct.unpack('<H', d[o:o + 2]); v = int.from_bytes(d[o + 2:o + 2 + ln], 'little'); o += 2 + ln; w = width0; d1 = d2 = 0; k = min(blk, n - pos); i = 0; bits = ln * 8
        while i < k and bits > 0:
            x = v & ((1 << w) - 1); v >>= w; bits -= w
            if w < 7:
                if x == 1 << (w - 1):
                    nb = 4 if b16 else 3; y = (v & ((1 << nb) - 1)) + 1; v >>= nb; bits -= nb; w = y if y < w else y + 1; continue
            elif w < width0:
                bd = ((0xFFFF if b16 else 0xFF) >> (width0 - w)) - (8 if b16 else 4)
                if bd < x <= bd + (16 if b16 else 8): y = x - bd; w = y if y < w else y + 1; continue
            elif x >> (width0 - 1) & 1: w = (x + 1) & 0xFF; continue
            if w < width0 and x >> (w - 1) & 1: x -= 1 << w
            elif w == width0: x = (x + half) % (2 * half) - half
            d1 = (d1 + x + half) % (2 * half) - half; d2 = (d2 + d1 + half) % (2 * half) - half
            out[pos + i] = (d2 if it215 else d1) / half; i += 1
            if i % 512 == 0 and bits > 0: v &= (1 << bits) - 1
        pos += k
    return out


def load_it(d):
    m = Module(); m.kind = 'IT'; m.title = text(d[4:30]); on, inn, sn, pn, cwt, cmwt, fl, sp = struct.unpack('<8H', d[32:48]); m.gvol = d[48] / 2; m.speed, m.tempo = d[50] or 6, max(32, d[51])
    chv = list(d[128:192]); o = 192; m.order = list(d[o:o + on]); o += on; ps = struct.unpack('<%dI' % (inn + sn + pn), d[o:o + 4 * (inn + sn + pn)]); smp = {}
    for i in range(sn):
        o = ps[inn + i]; gv, f, vol = d[o + 17], d[o + 18], d[o + 19]; cv = d[o + 46]; L, ls, le, c5, ss, se, ptr = struct.unpack('<7I', d[o + 48:o + 76]); nm = text(d[o + 20:o + 46])
        if not f & 1 or not L: continue
        b16 = f & 2
        if f & 8:
            a = it_unpack(d, ptr, L, b16, cv & 4)
        else: a = pcm(d[ptr:ptr + L * (2 if b16 else 1) * (2 if f & 4 else 1)], b16, cv & 1, f & 4)
        lp, pp = ((ls, le - ls), f & 64) if f & 16 else ((ss, se - ss), f & 128) if f & 32 else (None, 0); a, lp = unroll(a, lp, pp)
        smp[i + 1] = Sample(a * gv / 64, c5 or 8363, min(vol, 64), lp, nm)
    if fl & 4:
        for i in range(inn):
            o = ps[i]; I = Instrument(text(d[o + 32:o + 58])); m.instruments[i + 1] = I; keys = []; tab = d[o + 64:o + 304]; gv = d[o + 24] / 128 if cmwt >= 0x200 else 1
            I.fade = struct.unpack('<H', d[o + 20:o + 22])[0] / 1024 if cmwt >= 0x200 else 0
            for k in range(120):
                n2, s = tab[2 * k], tab[2 * k + 1]
                if s in smp:
                    if s not in keys: keys.append(s); q = smp[s]; I.samples.append(Sample(q.data * gv, q.rate, q.vol, q.loop, q.name))
                    I.map[k] = (keys.index(s), n2 - k)
                else: I.map[k] = (-1, 0)
            if cmwt >= 0x200:
                e = o + 304; f, num, lb, le2, sb, se2 = d[e:e + 6]
                if f & 1 and num:
                    I.env = [(struct.unpack('<H', d[e + 7 + 3 * k:e + 9 + 3 * k])[0], d[e + 6 + 3 * k]) for k in range(min(num, 25))]
                    if f & 2: I.envloop = (lb, le2)
                    if f & 4: I.sus = se2
    else:
        for k, q in smp.items(): I = Instrument(q.name); I.samples = [q]; m.instruments[k] = I
    raws = {}; used = set()
    for p in range(pn):
        o = ps[inn + sn + p]
        if not o: raws[p] = [{} for _ in range(64)]; continue
        ln, rows = struct.unpack('<HH', d[o:o + 4]); o += 8; R = [{} for _ in range(rows)]; r = 0; mask = {}; last = {}
        while r < rows and o < len(d):
            b = d[o]; o += 1
            if not b: r += 1; continue
            c = (b - 1) & 63
            if b & 128: mask[c] = d[o]; o += 1
            k = mask.get(c, 0); l = last.setdefault(c, [0, 0, -1, (0, 0)]); nt = ins = 0; vc = -1; ef = None
            if k & 1: l[0] = d[o]; o += 1
            if k & 2: l[1] = d[o]; o += 1
            if k & 4: l[2] = d[o]; o += 1
            if k & 8: l[3] = (d[o], d[o + 1]); o += 2
            if k & 17: nt = l[0]; nt = -1 if nt == 255 else -2 if nt == 254 else (nt or 1) if nt < 120 else 0
            if k & 34: ins = l[1]
            if k & 68: vc = l[2]
            fx = letter_fx(*l[3], True) if k & 136 else []; vol = vc if 0 <= vc <= 64 else -1
            if 65 <= vc <= 74: fx = fx + [('fvs', vc - 65)]
            elif 75 <= vc <= 84: fx = fx + [('fvs', 75 - vc)]
            elif 85 <= vc <= 94: fx = fx + [('vs', vc - 85)]
            elif 95 <= vc <= 104: fx = fx + [('vs', 95 - vc)]
            elif 193 <= vc <= 202: fx = fx + [('tp',)]
            elif 203 <= vc <= 212: fx = fx + [('vib',)]
            R[r][c] = (nt, ins, vol, fx)
            if nt or ins or vol >= 0: used.add(c)
        raws[p] = R
    for p in raws:
        for R in raws[p]:
            for c, v in R.items():
                if any(f[0] in ('speed', 'tempo', 'jump', 'break', 'loop', 'pdelay', 'gvol') for f in v[3]): used.add(c)
    ch = sorted(c for c in used if not chv[c] & 128 or True); m.channels = len(ch); m.chanvol = [min(chv[c] & 127, 64) / 64 for c in ch]
    for p, R in raws.items(): m.patterns[p] = [[q.get(c, (0, 0, -1, [])) for c in ch] for q in R]
    return m


def load(fn):
    d = open(fn, 'rb').read()
    if d[:17] == b'Extended Module: ': return load_xm(d)
    if d[:4] == b'IMPM': return load_it(d)
    if d[44:48] == b'SCRM': return load_s3m(d)
    return load_mod(d)


def walk(m, maxrows=60000):
    """Play order -> list of (order, pattern, row, speed, tempo, gvol, extra rows of delay). Stops when the song loops."""
    out = []; sp, te, gv = m.speed, m.tempo, m.gvol; oi = r = 0; seen = set(); lstart = {}; lcount = {}
    while len(out) < maxrows:
        while oi < len(m.order) and m.order[oi] == 254: oi += 1
        if oi >= len(m.order) or m.order[oi] == 255: break
        p = m.order[oi]
        if p not in m.patterns: oi += 1; r = 0; continue
        P = m.patterns[p]
        if r >= len(P): oi += 1; r = 0; continue
        if (oi, r) in seen and not any(lcount.values()): break
        seen.add((oi, r)); jump = brk = None; pd = 0; back = None
        for c, q in enumerate(P[r]):
            for f in q[3]:
                if f[0] == 'speed': sp = f[1]
                elif f[0] == 'tempo': te = f[1]
                elif f[0] == 'gvol': gv = f[1]
                elif f[0] == 'jump': jump = f[1]
                elif f[0] == 'break': brk = f[1]
                elif f[0] == 'pdelay': pd = f[1]
                elif f[0] == 'loop':
                    if not f[1]: lstart[c] = r
                    elif lcount.get(c, 0) == 0: lcount[c] = f[1]; back = lstart.get(c, 0)
                    else:
                        lcount[c] -= 1
                        if lcount[c]: back = lstart.get(c, 0)
        out.append((oi, p, r, sp, te, gv, pd))
        if back is not None: r = back
        elif jump is not None: oi, r = jump, brk or 0; lstart = {}
        elif brk is not None: oi, r = oi + 1, brk; lstart = {}
        else:
            r += 1
            if r >= len(P): oi += 1; r = 0; lstart = {}
    return out


if __name__ == '__main__':
    import sys
    for fn in sys.argv[1:]:
        m = load(fn); w = walk(m); print(fn.split('/')[-1], m.kind, repr(m.title), m.channels, 'ch', len(w), 'rows %.2fs' % sum(x[3] * (1 + x[6]) * 2.5 / x[4] for x in w), m.warnings[:2])
