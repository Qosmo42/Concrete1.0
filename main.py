#!/usr/bin/env python3
"""Caught red-handed: a guilty cat beside a knocked-over coffee mug.

Pure Python 3.13 standard library.  Hand-coded vector shapes are
rasterised on a supersampled canvas and encoded as a 1024x1024 PNG.
No external assets, no fonts, no text in the image, deterministic.

Output contract: writes entry.png into $MAKEFUN_OUTPUT_DIR
(default /output), creating the directory if needed, plus a copy
beside this file for the repository.
"""

import math
import os
import struct
import zlib

W = H = 1024
SS = 2
CW, CH = W * SS, H * SS


def C(hexstr, a=255):
    h = hexstr.lstrip('#')
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


# palette
WALL_TOP = C('#26324a')
WALL_BOT = C('#4a4258')
TABLE = C('#8a5a36')
TABLE_DK = C('#6e4426')
TABLE_LT = C('#a97448')
SPOT = C('#ffe9b0', 46)
CAT = C('#f2a541')
CAT_DK = C('#d67f26')
CAT_LT = C('#ffc06a')
CREAM = C('#fff1d6')
PINK = C('#f49bb4')
INK = C('#2b2118')
MUG = C('#d64541')
MUG_DK = C('#a82e2e')
MUG_LT = C('#f0716a')
COFFEE = C('#4a2a16')
COFFEE_LT = C('#7a4a24')
WHITE = C('#ffffff')


class Canvas:
    def __init__(self):
        self.px = bytearray(CW * CH * 3)

    def span(self, y, x0, x1, col):
        if y < 0 or y >= CH:
            return
        x0, x1 = max(0, x0), min(CW - 1, x1)
        if x1 < x0:
            return
        r, g, b, a = col
        base = (y * CW + x0) * 3
        n = x1 - x0 + 1
        if a >= 255:
            self.px[base:base + n * 3] = bytes((r, g, b)) * n
        else:
            ia = 255 - a
            px = self.px
            for i in range(base, base + n * 3, 3):
                px[i] = (r * a + px[i] * ia) // 255
                px[i + 1] = (g * a + px[i + 1] * ia) // 255
                px[i + 2] = (b * a + px[i + 2] * ia) // 255

    def polygon(self, pts, col):
        pts = [(x * SS, y * SS) for x, y in pts]
        ys = [p[1] for p in pts]
        y0, y1 = max(0, int(min(ys))), min(CH - 1, int(max(ys)))
        n = len(pts)
        for y in range(y0, y1 + 1):
            yc = y + 0.5
            nodes = []
            for i in range(n):
                x1, yy1 = pts[i]
                x2, yy2 = pts[(i + 1) % n]
                if (yy1 <= yc < yy2) or (yy2 <= yc < yy1):
                    nodes.append(x1 + (yc - yy1) * (x2 - x1) / (yy2 - yy1))
            nodes.sort()
            for i in range(0, len(nodes) - 1, 2):
                self.span(y, int(math.ceil(nodes[i] - .5)),
                          int(math.floor(nodes[i + 1] - .5)), col)

    def ellipse(self, cx, cy, rx, ry, col, rot=0.0, seg=64):
        cr, sr = math.cos(rot), math.sin(rot)
        pts = []
        for i in range(seg):
            t = 2 * math.pi * i / seg
            ex, ey = rx * math.cos(t), ry * math.sin(t)
            pts.append((cx + ex * cr - ey * sr, cy + ex * sr + ey * cr))
        self.polygon(pts, col)

    def circle(self, cx, cy, r, col):
        self.ellipse(cx, cy, r, r, col)

    def rect(self, x, y, w, h, col, rot=0.0):
        cx, cy = x + w / 2, y + h / 2
        cr, sr = math.cos(rot), math.sin(rot)
        pts = []
        for dx, dy in ((-w/2, -h/2), (w/2, -h/2), (w/2, h/2), (-w/2, h/2)):
            pts.append((cx + dx * cr - dy * sr, cy + dx * sr + dy * cr))
        self.polygon(pts, col)

    def rrect(self, x, y, w, h, rad, col, rot=0.0):
        cx, cy = x + w / 2, y + h / 2
        cr, sr = math.cos(rot), math.sin(rot)
        pts = []
        for ccx, ccy, a0 in ((x+w-rad, y+rad, -90), (x+w-rad, y+h-rad, 0),
                             (x+rad, y+h-rad, 90), (x+rad, y+rad, 180)):
            for k in range(7):
                t = math.radians(a0 + 90 * k / 6)
                px_, py_ = ccx + rad * math.cos(t), ccy + rad * math.sin(t)
                dx, dy = px_ - cx, py_ - cy
                pts.append((cx + dx * cr - dy * sr, cy + dx * sr + dy * cr))
        self.polygon(pts, col)

    def line(self, p1, p2, width, col):
        (x1, y1), (x2, y2) = p1, p2
        dx, dy = x2 - x1, y2 - y1
        ln = math.hypot(dx, dy) or 1.0
        nx, ny = -dy / ln * width / 2, dx / ln * width / 2
        self.polygon([(x1+nx, y1+ny), (x2+nx, y2+ny),
                      (x2-nx, y2-ny), (x1-nx, y1-ny)], col)
        self.circle(x1, y1, width / 2, col)
        self.circle(x2, y2, width / 2, col)

    def polyline(self, pts, width, col):
        for a, b in zip(pts, pts[1:]):
            self.line(a, b, width, col)

    def bezier(self, p0, p1, p2, p3, width, col, steps=40):
        pts = []
        for i in range(steps + 1):
            t = i / steps
            u = 1 - t
            pts.append((u**3*p0[0] + 3*u*u*t*p1[0] + 3*u*t*t*p2[0] + t**3*p3[0],
                        u**3*p0[1] + 3*u*u*t*p1[1] + 3*u*t*t*p2[1] + t**3*p3[1]))
        self.polyline(pts, width, col)
        return pts

    def arc(self, cx, cy, r, a0, a1, width, col, ry=None):
        ry = r if ry is None else ry
        steps = max(10, int(abs(a1 - a0) / 5))
        pts = []
        for i in range(steps + 1):
            t = math.radians(a0 + (a1 - a0) * i / steps)
            pts.append((cx + r * math.cos(t), cy + ry * math.sin(t)))
        self.polyline(pts, width, col)


def paw_print(cv, cx, cy, scale, rot, col):
    """A coffee paw print: one pad plus four toes."""
    cr, sr = math.cos(rot), math.sin(rot)

    def place(dx, dy):
        return (cx + (dx * cr - dy * sr) * scale,
                cy + (dx * sr + dy * cr) * scale)

    x, y = place(0, 6)
    cv.ellipse(x, y, 17 * scale, 13 * scale, col, rot)
    for dx, dy in ((-20, -8), (-7, -15), (7, -15), (20, -8)):
        x, y = place(dx, dy)
        cv.ellipse(x, y, 7 * scale, 10 * scale, col, rot)


def draw(cv):
    # ---- kitchen wall, evening gradient
    for y in range(CH):
        t = min(1.0, y / (CH * 0.72))
        col = tuple(int(WALL_TOP[i] + (WALL_BOT[i] - WALL_TOP[i]) * t)
                    for i in range(3)) + (255,)
        cv.span(y, 0, CW - 1, col)
    # faint wall tiles
    for x in range(64, W, 128):
        cv.line((x, 0), (x, 700), 3, C('#ffffff', 22))
    for y in range(96, 700, 128):
        cv.line((0, y), (W, y), 3, C('#ffffff', 22))
    # window with moon, top right
    cv.rrect(756, 58, 196, 228, 14, C('#1b2740'))
    cv.rrect(756, 58, 196, 228, 14, C('#ffffff', 0))
    cv.circle(884, 124, 34, C('#f7ead0'))
    cv.circle(866, 114, 30, C('#1b2740'))
    for x, y in ((796, 104), (822, 176), (788, 228), (918, 210), (848, 250)):
        cv.circle(x, y, 4, C('#fff6d8'))
    cv.line((854, 58), (854, 286), 10, C('#141d30'))
    cv.line((756, 172), (952, 172), 10, C('#141d30'))

    # ---- dramatic spotlight cone from top centre
    cv.polygon([(462, -10), (562, -10), (980, 1024), (60, 1024)], SPOT)
    cv.ellipse(512, 880, 470, 150, C('#ffe9b0', 34))

    # ---- table
    cv.polygon([(0, 706), (W, 664), (W, H), (0, H)], TABLE)
    cv.polygon([(0, 706), (W, 664), (W, 692), (0, 734)], TABLE_LT)
    for i, y in enumerate((790, 880, 962)):
        cv.bezier((0, y), (340, y - 16), (700, y + 8), (W, y - 24), 5, TABLE_DK)
    for x, y in ((150, 930), (880, 850), (620, 968)):
        cv.arc(x, y, 34, 10, 170, 4, TABLE_DK, ry=12)

    # shadows under cat and mug
    cv.ellipse(392, 918, 292, 52, C('#000000', 70))
    cv.ellipse(798, 876, 196, 36, C('#000000', 70))

    # ============================================================ coffee spill
    # big irregular puddle spreading from the mug towards the viewer:
    # overlapping ellipses so the edge blobs organically, never polygonal
    for cx, cy, rx, ry in ((756, 896, 208, 78), (640, 872, 104, 52),
                           (884, 884, 110, 56), (716, 940, 150, 52),
                           (862, 940, 96, 42), (596, 916, 62, 34)):
        cv.ellipse(cx, cy, rx, ry, COFFEE)
    cv.ellipse(712, 882, 128, 42, COFFEE_LT)
    cv.ellipse(664, 868, 62, 18, C('#a06a34', 180))
    cv.arc(820, 920, 90, 15, 140, 7, C('#a06a34', 150), ry=30)
    # splash droplets flying off
    for x, y, r in ((566, 824, 13), (596, 788, 9), (950, 792, 11),
                    (982, 858, 8), (540, 888, 8), (902, 986, 10),
                    (634, 760, 7), (980, 934, 7)):
        cv.circle(x, y, r, COFFEE)
    # paw prints: pale where the paw lifted coffee off the puddle,
    # then dark prints trailing across the table straight to the cat
    paw_print(cv, 788, 934, 1.3, -0.5, C('#c98d4e'))
    paw_print(cv, 612, 962, 1.15, -0.7, C('#2e1a0c'))
    paw_print(cv, 452, 982, 1.05, -0.8, C('#33200f'))

    # ============================================================ the mug
    # knocked on its side, mouth facing lower-left, coffee still pouring
    # handle first (behind body), sticking up
    cv.arc(884, 724, 62, -70, 190, 30, MUG_DK, ry=76)
    cv.arc(884, 724, 62, -70, 190, 16, MUG, ry=76)
    # body: a tapered cylinder lying down
    body = [(676, 726), (866, 668), (924, 752), (902, 856), (716, 884),
            (648, 812)]
    cv.polygon(body, MUG)
    cv.polygon([(676, 726), (866, 668), (896, 716), (700, 780),
                (648, 812)], MUG_LT)
    # cream stripe round the mug, following its lying-down curve
    cv.bezier((806, 684), (846, 744), (850, 800), (836, 848), 34, CREAM)
    # shaded underside where the mug rests on the table
    cv.polygon([(716, 884), (902, 856), (902, 830), (730, 856)], MUG_DK)
    # open mouth: dark ellipse rimmed in cream, coffee surface inside
    cv.ellipse(680, 806, 62, 92, CREAM, rot=0.42)
    cv.ellipse(680, 806, 48, 78, COFFEE, rot=0.42)
    cv.ellipse(664, 836, 30, 48, COFFEE_LT, rot=0.42)
    # stream pouring from mouth into puddle
    cv.bezier((648, 852), (620, 884), (622, 910), (650, 932), 26, COFFEE)
    cv.bezier((648, 852), (624, 886), (626, 908), (650, 930), 10, COFFEE_LT)
    # steam curls rising off the spill: soft, thick, translucent
    for x0, h in ((700, 150), (806, 196), (756, 118)):
        cv.bezier((x0, 796), (x0 - 38, 796 - h * .4),
                  (x0 + 38, 796 - h * .7), (x0 - 8, 796 - h),
                  22, C('#ffffff', 44))
        cv.bezier((x0, 796), (x0 - 38, 796 - h * .4),
                  (x0 + 38, 796 - h * .7), (x0 - 8, 796 - h),
                  9, C('#ffffff', 72))

    # ============================================================ the cat
    # tail curled round the side, tip dipped in coffee
    cv.bezier((168, 856), (74, 820), (66, 700), (140, 646), 54, CAT)
    cv.bezier((168, 856), (74, 820), (66, 700), (140, 646), 54, CAT)
    for t in (0.25, 0.5, 0.75):
        pass
    cv.circle(140, 646, 30, CAT_DK)
    cv.circle(150, 626, 16, COFFEE)          # coffee on the tail tip

    # body: a plump sitting loaf, leaning away from the mug
    cv.ellipse(372, 726, 218, 196, CAT, rot=0.10)
    cv.ellipse(384, 772, 140, 132, CREAM, rot=0.06)      # belly
    # tabby stripes across the tail and one flank
    for x, y in ((92, 742), (104, 676)):
        cv.line((x - 22, y - 12), (x + 24, y + 16), 17, CAT_DK)
    cv.arc(548, 724, 46, 205, 315, 15, CAT_DK, ry=64)
    # front leg planted on the table, paw in the edge of the spill
    cv.line((470, 800), (512, 902), 62, CAT)
    cv.ellipse(522, 916, 52, 30, CREAM)
    for dx in (-26, 0, 26):
        cv.line((522 + dx, 900), (522 + dx, 928), 6, CAT_DK)
    cv.ellipse(500, 932, 40, 12, COFFEE)                  # coffee under paw
    # other front paw still raised mid-air near the mug, dripping
    cv.line((520, 696), (626, 606), 64, CAT)
    cv.circle(644, 594, 52, CREAM)
    for dx, dy in ((-36, -20), (-10, -36), (18, -34), (38, -12)):
        cv.circle(644 + dx, 594 + dy, 17, PINK)           # toe beans
    cv.ellipse(644, 606, 22, 18, PINK)                    # main pad
    for x, y in ((620, 668), (650, 702), (632, 742)):     # drips
        cv.ellipse(x, y, 9, 16, COFFEE)
    cv.circle(632, 782, 10, COFFEE)

    # ---- head: huge, ears flattened sideways in guilt
    # ears pressed flat and sideways against the head: pure guilt
    cv.polygon([(252, 318), (78, 366), (110, 456), (246, 442)], CAT)
    cv.polygon([(238, 352), (130, 382), (146, 428), (236, 416)], PINK)
    cv.polygon([(486, 312), (660, 354), (628, 448), (490, 438)], CAT)
    cv.polygon([(500, 346), (606, 372), (594, 420), (500, 412)], PINK)
    # skull + cheeks
    cv.ellipse(368, 448, 212, 182, CAT)
    cv.ellipse(368, 516, 168, 118, CREAM)                 # muzzle / chin
    cv.ellipse(214, 500, 74, 62, CAT_LT)
    cv.ellipse(524, 496, 74, 62, CAT_LT)
    # forehead tabby stripes
    for dx, tilt in ((-64, -0.25), (0, 0), (64, 0.25)):
        cv.line((368 + dx, 282), (368 + dx + tilt * 60, 348), 20, CAT_DK)
    # raised, slanted guilty brows
    cv.line((222, 386), (312, 360), 15, CAT_DK)
    cv.line((516, 356), (428, 382), 15, CAT_DK)
    # wide eyes, pupils slid hard sideways towards the mug
    for cx in (282, 456):
        cv.ellipse(cx, 446, 56, 66, WHITE)
        cv.ellipse(cx + 30, 450, 30, 44, INK)
        cv.circle(cx + 40, 428, 11, WHITE)
        cv.circle(cx + 18, 472, 6, WHITE)
    # nose + a small wavy "it wasn't me" mouth, off to one side
    cv.polygon([(348, 528), (390, 528), (369, 550)], PINK)
    wobble = [(322 + 13 * i, 584 + (7 if i % 2 else -7)) for i in range(8)]
    cv.polyline(wobble, 8, INK)
    # whiskers, drooping
    for sgn in (-1, 1):
        for dy, droop in ((-16, 6), (4, 22), (24, 40)):
            x0 = 368 + sgn * 108
            cv.bezier((x0, 528 + dy), (x0 + sgn * 80, 520 + dy + droop * .4),
                      (x0 + sgn * 150, 528 + dy + droop),
                      (x0 + sgn * 196, 540 + dy + droop), 6, C('#e8ddc8'))
    # blush + sweat drops of pure panic
    cv.ellipse(226, 540, 34, 20, C('#f49bb4', 130))
    cv.ellipse(512, 536, 34, 20, C('#f49bb4', 130))
    for x, y, s in ((118, 268, 1.0), (624, 252, 1.2), (688, 386, 0.85)):
        cv.polygon([(x, y - 34 * s), (x + 20 * s, y + 12 * s),
                    (x - 20 * s, y + 12 * s)], C('#8fd0f2'))
        cv.circle(x, y + 12 * s, 20 * s, C('#8fd0f2'))
        cv.circle(x - 7 * s, y + 4 * s, 6 * s, WHITE)

    # short motion ticks above the raised paw: it was JUST there
    for x, y, dx, dy in ((588, 516, -16, -30), (648, 500, 2, -36),
                         (706, 522, 22, -28)):
        cv.line((x, y), (x + dx, y + dy), 9, C('#ffd873', 210))

    # ---- vignette
    for i in range(26):
        a = int(120 * (1 - i / 26))
        cv.rect(0, i * 3, W, 3, C('#000000', a // 3))
        cv.rect(0, H - (i + 1) * 3, W, 3, C('#000000', a // 3))
        cv.rect(i * 3, 0, 3, H, C('#000000', a // 3))
        cv.rect(W - (i + 1) * 3, 0, 3, H, C('#000000', a // 3))


def downsample(cv):
    out = bytearray(W * H * 3)
    px = cv.px
    for y in range(H):
        row0, row1 = (2 * y) * CW * 3, (2 * y + 1) * CW * 3
        orow = y * W * 3
        for x in range(W):
            i0, i1, o = row0 + 6 * x, row1 + 6 * x, orow + 3 * x
            out[o] = (px[i0] + px[i0+3] + px[i1] + px[i1+3]) // 4
            out[o+1] = (px[i0+1] + px[i0+4] + px[i1+1] + px[i1+4]) // 4
            out[o+2] = (px[i0+2] + px[i0+5] + px[i1+2] + px[i1+5]) // 4
    return bytes(out)


def write_png(path, rgb):
    def chunk(tag, data):
        return (struct.pack('>I', len(data)) + tag + data
                + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff))

    raw = bytearray()
    stride = W * 3
    for y in range(H):
        raw.append(0)
        raw += rgb[y * stride:(y + 1) * stride]
    png = (b'\x89PNG\r\n\x1a\n'
           + chunk(b'IHDR', struct.pack('>IIBBBBB', W, H, 8, 2, 0, 0, 0))
           + chunk(b'IDAT', zlib.compress(bytes(raw), 9))
           + chunk(b'IEND', b''))
    with open(path, 'wb') as f:
        f.write(png)
    return len(png)


def main():
    cv = Canvas()
    draw(cv)
    rgb = downsample(cv)

    out_dir = os.environ.get('MAKEFUN_OUTPUT_DIR', '/output')
    os.makedirs(out_dir, exist_ok=True)
    primary = os.path.join(out_dir, 'entry.png')
    size = write_png(primary, rgb)

    # a copy beside main.py so the repo carries the rendered image
    here = os.path.dirname(os.path.abspath(__file__))
    local = os.path.join(here, 'entry.png')
    if os.path.abspath(local) != os.path.abspath(primary):
        write_png(local, rgb)

    print(f'entry.png {W}x{H} {size} bytes -> {primary}')


if __name__ == '__main__':
    main()
