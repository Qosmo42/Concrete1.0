"""Minimal TrueType (glyf) outline reader -> SVG path data. Simple glyphs only (enough for plain Latin)."""
import struct

class Font:
    def __init__(self, path):
        self.b = open(path, 'rb').read()
        n = struct.unpack('>H', self.b[4:6])[0]
        self.t = {}
        for i in range(n):
            tag, _, off, ln = struct.unpack('>4sIII', self.b[12+16*i:28+16*i]); self.t[tag.decode()] = (off, ln)
        o = self.t['head'][0]
        self.upm = struct.unpack('>H', self.b[o+18:o+20])[0]
        self.loc_fmt = struct.unpack('>h', self.b[o+50:o+52])[0]
        self.nglyph = struct.unpack('>H', self.b[self.t['maxp'][0]+4:self.t['maxp'][0]+6])[0]
        self.nhm = struct.unpack('>H', self.b[self.t['hhea'][0]+34:self.t['hhea'][0]+36])[0]
        self.asc, self.desc = struct.unpack('>hh', self.b[self.t['hhea'][0]+4:self.t['hhea'][0]+8])
        self._cmap()
    def _cmap(self):
        o = self.t['cmap'][0]; n = struct.unpack('>H', self.b[o+2:o+4])[0]; best = None
        for i in range(n):
            pid, eid, off = struct.unpack('>HHI', self.b[o+4+8*i:o+12+8*i])
            fmt = struct.unpack('>H', self.b[o+off:o+off+2])[0]
            if fmt == 4 and (pid, eid) in ((3, 1), (0, 3), (0, 4)): best = o+off
        assert best, 'no format-4 cmap'
        p = best; segx2 = struct.unpack('>H', self.b[p+6:p+8])[0]; seg = segx2//2
        ends = struct.unpack(f'>{seg}H', self.b[p+14:p+14+segx2]); q = p+16+segx2
        starts = struct.unpack(f'>{seg}H', self.b[q:q+segx2]); q += segx2
        deltas = struct.unpack(f'>{seg}h', self.b[q:q+segx2]); q += segx2
        self._cm = (ends, starts, deltas, q, seg)
    def gid(self, ch):
        ends, starts, deltas, ro, seg = self._cm; c = ord(ch)
        for i in range(seg):
            if ends[i] >= c >= starts[i]:
                ro_i = struct.unpack('>H', self.b[ro+2*i:ro+2*i+2])[0]
                if ro_i == 0: return (c + deltas[i]) & 0xFFFF
                a = ro + 2*i + ro_i + 2*(c - starts[i]); g = struct.unpack('>H', self.b[a:a+2])[0]
                return (g + deltas[i]) & 0xFFFF if g else 0
        return 0
    def advance(self, g):
        o = self.t['hmtx'][0]; i = min(g, self.nhm-1); return struct.unpack('>H', self.b[o+4*i:o+4*i+2])[0]
    def _loc(self, g):
        o = self.t['loca'][0]
        if self.loc_fmt == 0: a, b = struct.unpack('>HH', self.b[o+2*g:o+2*g+4]); return a*2, b*2
        return struct.unpack('>II', self.b[o+4*g:o+4*g+8])
    def contours(self, g):
        a, b = self._loc(g)
        if a == b: return []
        p = self.t['glyf'][0] + a; nc = struct.unpack('>h', self.b[p:p+2])[0]
        assert nc >= 0, 'composite glyph not supported'
        p += 10; ends = struct.unpack(f'>{nc}H', self.b[p:p+2*nc]); p += 2*nc
        il = struct.unpack('>H', self.b[p:p+2])[0]; p += 2+il
        npts = ends[-1]+1; flags = []
        while len(flags) < npts:
            f = self.b[p]; p += 1; flags.append(f)
            if f & 8:
                r = self.b[p]; p += 1; flags += [f]*r
        def coords(short, same):
            nonlocal p; v = 0; out = []
            for f in flags:
                if f & short:
                    d = self.b[p]; p += 1; v += d if f & same else -d
                elif not f & same:
                    v += struct.unpack('>h', self.b[p:p+2])[0]; p += 2
                out.append(v)
            return out
        xs = coords(2, 16); ys = coords(4, 32)
        res = []; s = 0
        for e in ends:
            res.append([(xs[i], ys[i], bool(flags[i] & 1)) for i in range(s, e+1)]); s = e+1
        return res

def contour_path(pts, tx=lambda x: x, ty=lambda y: y):
    """quadratic TrueType contour -> SVG path (Q commands)"""
    n = len(pts)
    # start at an on-curve point
    start = next((i for i, p in enumerate(pts) if p[2]), None)
    if start is None:
        m = ((pts[0][0]+pts[-1][0])/2, (pts[0][1]+pts[-1][1])/2); seq = [(m[0], m[1], True)] + pts
    else:
        seq = pts[start:] + pts[:start]
    P = lambda x, y: f'{tx(x):.2f} {ty(y):.2f}'
    d = [f'M{P(seq[0][0], seq[0][1])}']; i = 1; cur = seq[0]
    L = len(seq)
    while i <= L:
        p = seq[i % L]
        if p[2]:
            d.append(f'L{P(p[0], p[1])}'); cur = p; i += 1
        else:
            nxt = seq[(i+1) % L]
            if nxt[2]:
                d.append(f'Q{P(p[0], p[1])} {P(nxt[0], nxt[1])}'); cur = nxt; i += 2
            else:
                mx, my = (p[0]+nxt[0])/2, (p[1]+nxt[1])/2
                d.append(f'Q{P(p[0], p[1])} {P(mx, my)}'); cur = (mx, my, True); i += 1
    d.append('Z'); return ''.join(d)
