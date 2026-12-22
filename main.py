#!/usr/bin/env python3
"""One Image: Santa's Reindeer Caught Napping on the Job.

A single wordless picture-book scene, drawn entirely with the Python
standard library: a big reindeer sprawled fast asleep on Christmas Eve,
harness half on (one strap slipped off and dangling, reins slack in the
snow), while the gift-laden sleigh waits and Santa taps his foot beside
an alarm clock near midnight.

Rendered at 2x and box-downsampled for anti-aliasing, written as a
1024x1024 PNG with a pure-stdlib (zlib + struct) encoder.
Output path: $ENTRY_OUT, default /output/entry.png.
"""

import math
import os
import struct
import zlib

W = H = 1024
SS = 2                      # supersampling factor
CW, CH = W * SS, H * SS     # canvas size

# ---------------------------------------------------------------- canvas
buf = bytearray(CW * CH * 3)


def _blend_span(y, x0, x1, r, g, b, a):
    """Alpha-blend a horizontal span (canvas coords)."""
    if y < 0 or y >= CH:
        return
    x0 = max(0, x0)
    x1 = min(CW - 1, x1)
    if x1 < x0:
        return
    ia = 255 - a
    i = (y * CW + x0) * 3
    for _ in range(x0, x1 + 1):
        buf[i] = (r * a + buf[i] * ia) // 255
        buf[i + 1] = (g * a + buf[i + 1] * ia) // 255
        buf[i + 2] = (b * a + buf[i + 2] * ia) // 255
        i += 3


def _solid_span(y, x0, x1, r, g, b):
    if y < 0 or y >= CH:
        return
    x0 = max(0, x0)
    x1 = min(CW - 1, x1)
    if x1 < x0:
        return
    i = (y * CW + x0) * 3
    n = x1 - x0 + 1
    buf[i:i + n * 3] = bytes((r, g, b)) * n


def poly(pts, color):
    """Scanline even-odd filled polygon. pts in 1024-space, color RGB(A)."""
    if len(color) == 4:
        r, g, b, a = color
    else:
        r, g, b = color
        a = 255
    P = [(x * SS, y * SS) for x, y in pts]
    ys = [p[1] for p in P]
    y0 = max(0, int(math.floor(min(ys))))
    y1 = min(CH - 1, int(math.ceil(max(ys))))
    n = len(P)
    edges = [(P[i], P[(i + 1) % n]) for i in range(n)]
    for y in range(y0, y1 + 1):
        yc = y + 0.5
        xs = []
        for (ax, ay), (bx, by) in edges:
            if (ay <= yc < by) or (by <= yc < ay):
                xs.append(ax + (yc - ay) * (bx - ax) / (by - ay))
        if len(xs) < 2:
            continue
        xs.sort()
        for k in range(0, len(xs) - 1, 2):
            xa = int(math.ceil(xs[k] - 0.5))
            xb = int(math.floor(xs[k + 1] - 0.5))
            if a == 255:
                _solid_span(y, xa, xb, r, g, b)
            else:
                _blend_span(y, xa, xb, r, g, b, a)


def ellipse(cx, cy, rx, ry, color, rot=0.0):
    steps = 72
    cr, sr = math.cos(rot), math.sin(rot)
    pts = []
    for i in range(steps):
        t = 2 * math.pi * i / steps
        ex, ey = rx * math.cos(t), ry * math.sin(t)
        pts.append((cx + ex * cr - ey * sr, cy + ex * sr + ey * cr))
    poly(pts, color)


def circle(cx, cy, r, color):
    ellipse(cx, cy, r, r, color)


def rrect(cx, cy, w, h, rad, color, rot=0.0):
    """Rounded rectangle centred at (cx, cy), rotated by rot radians."""
    pts = []
    hw, hh = w / 2 - rad, h / 2 - rad
    for ccx, ccy, a0 in ((hw, -hh, -90), (hw, hh, 0), (-hw, hh, 90), (-hw, -hh, 180)):
        for i in range(9):
            t = math.radians(a0 + i * 11.25)
            pts.append((ccx + rad * math.cos(t), ccy + rad * math.sin(t)))
    cr, sr = math.cos(rot), math.sin(rot)
    poly([(cx + x * cr - y * sr, cy + x * sr + y * cr) for x, y in pts], color)


def line(pts, width, color):
    """Thick polyline with round joints and caps."""
    hw = width / 2
    for i in range(len(pts) - 1):
        ax, ay = pts[i]
        bx, by = pts[i + 1]
        dx, dy = bx - ax, by - ay
        ln = math.hypot(dx, dy) or 1.0
        nx, ny = -dy / ln * hw, dx / ln * hw
        poly([(ax + nx, ay + ny), (bx + nx, by + ny),
              (bx - nx, by - ny), (ax - nx, ay - ny)], color)
    for x, y in pts:
        circle(x, y, hw, color)


def bez(p0, p1, p2, p3, n=28):
    pts = []
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        pts.append((u**3 * p0[0] + 3 * u * u * t * p1[0] +
                    3 * u * t * t * p2[0] + t**3 * p3[0],
                    u**3 * p0[1] + 3 * u * u * t * p1[1] +
                    3 * u * t * t * p2[1] + t**3 * p3[1]))
    return pts


def arc_pts(cx, cy, rx, ry, a0, a1, n=36, rot=0.0):
    cr, sr = math.cos(rot), math.sin(rot)
    pts = []
    for i in range(n + 1):
        t = a0 + (a1 - a0) * i / n
        ex, ey = rx * math.cos(t), ry * math.sin(t)
        pts.append((cx + ex * cr - ey * sr, cy + ex * sr + ey * cr))
    return pts


def glow(cx, cy, radius, color, a_max, inner=0.0, exponent=1.6):
    """Smooth radial glow: alpha falls off continuously from full strength
    at `inner` to zero at `radius`, so there are no concentric banding
    rings. Coordinates in 1024-space."""
    r, g, b = color
    cx, cy = cx * SS, cy * SS
    radius, inner = radius * SS, inner * SS
    span = radius - inner
    # alpha for each integer canvas distance from the centre
    table = []
    for d in range(radius + 1):
        t = (radius - d) / span
        table.append(int(a_max * min(1.0, t) ** exponent) if t > 0 else 0)
    for y in range(max(0, cy - radius), min(CH, cy + radius + 1)):
        dy = y - cy
        dx_max = int(math.sqrt(radius * radius - dy * dy))
        x0 = max(0, cx - dx_max)
        x1 = min(CW - 1, cx + dx_max)
        i = (y * CW + x0) * 3
        for x in range(x0, x1 + 1):
            dx = x - cx
            a = table[int(math.sqrt(dx * dx + dy * dy))]
            if a:
                ia = 255 - a
                buf[i] = (r * a + buf[i] * ia) // 255
                buf[i + 1] = (g * a + buf[i + 1] * ia) // 255
                buf[i + 2] = (b * a + buf[i + 2] * ia) // 255
            i += 3


def sparkle(cx, cy, r, color):
    """Four-point star."""
    pts = []
    for i in range(8):
        t = math.pi / 2 * (i / 2) - math.pi / 2
        rad = r if i % 2 == 0 else r * 0.22
        pts.append((cx + rad * math.cos(t), cy + rad * math.sin(t)))
    poly(pts, color)


# ---------------------------------------------------------------- palette
SKY_TOP = (10, 32, 66)
SKY_BOT = (30, 92, 110)
MOON = (252, 236, 190)
MOON_SHADE = (238, 214, 156)
PINE = (13, 52, 58)
PINE_FAR = (20, 70, 80)
SNOW = (246, 244, 238)
SNOW_SHADE = (196, 216, 232)
SHADOW = (120, 155, 195, 110)
BROWN = (146, 92, 50)
BROWN_DARK = (112, 66, 34)
BROWN_DEEP = (84, 48, 24)
CREAM = (248, 226, 190)
ANTLER = (222, 186, 132)
HOOF = (52, 36, 30)
RED = (205, 40, 44)
RED_DARK = (164, 26, 34)
RED_DEEP = (128, 18, 28)
GOLD = (244, 184, 64)
GOLD_DARK = (206, 142, 34)
GREEN = (34, 122, 78)
GREEN_DARK = (22, 92, 58)
TEAL_GIFT = (38, 150, 158)
PINK = (240, 140, 160)
PEACH = (250, 198, 160)
WHITE = (255, 253, 248)
BLACKISH = (40, 32, 36)
LANTERN = (255, 205, 92)


def lerp(c1, c2, t):
    return tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(3))


# ---------------------------------------------------------------- scene
def sky():
    for y in range(CH):
        t = (y / CH) ** 1.15
        r, g, b = lerp(SKY_TOP, SKY_BOT, t)
        i = y * CW * 3
        buf[i:i + CW * 3] = bytes((r, g, b)) * CW
    # moon + smooth halo, top-left (continuous falloff, no banding rings)
    glow(168, 158, 252, MOON, 90, inner=96)
    circle(168, 158, 96, MOON)
    circle(138, 128, 17, MOON_SHADE)
    circle(196, 186, 12, MOON_SHADE)
    circle(206, 120, 9, MOON_SHADE)
    circle(150, 196, 8, MOON_SHADE)
    # stars (fixed positions, deterministic)
    stars = [(360, 90, 13), (520, 150, 10), (660, 80, 14), (820, 140, 11),
             (940, 70, 13), (450, 250, 9), (760, 250, 10), (960, 260, 9),
             (300, 300, 8), (590, 330, 8), (880, 360, 8), (90, 380, 9),
             (700, 420, 7), (420, 430, 7)]
    for x, y, r in stars:
        sparkle(x, y, r, (255, 244, 205, 225))
    dots = [(410, 180), (610, 220), (730, 160), (900, 200), (330, 200),
            (540, 90), (980, 150), (250, 90), (640, 300), (840, 300),
            (480, 360), (150, 470), (920, 450), (560, 470)]
    for x, y in dots:
        circle(x, y, 4, (255, 250, 230, 200))


def pine(x, base, h, color):
    w = h * 0.34
    poly([(x, base - h), (x + w * 0.55, base - h * 0.55),
          (x + w * 0.30, base - h * 0.55), (x + w * 0.75, base - h * 0.22),
          (x + w * 0.38, base - h * 0.22), (x + w, base),
          (x - w, base), (x - w * 0.38, base - h * 0.22),
          (x - w * 0.75, base - h * 0.22), (x - w * 0.30, base - h * 0.55),
          (x - w * 0.55, base - h * 0.55)], color)
    # snow dusting on top
    poly([(x, base - h), (x + w * 0.30, base - h * 0.76),
          (x - w * 0.30, base - h * 0.76)], (230, 240, 248, 160))


def ground():
    for x, h in ((40, 190), (130, 140), (905, 170), (985, 220), (830, 120)):
        pine(x, 700, h, PINE_FAR)
    for x, h in ((70, 250), (965, 280), (160, 165)):
        pine(x, 735, h, PINE)
    # snowy hill
    hill = bez((-20, 712), (260, 648), (640, 648), (1044, 716), 40)
    poly(hill + [(1044, 1044), (-20, 1044)], SNOW)
    # soft blue drifts
    ellipse(240, 905, 300, 62, (214, 230, 244, 130))
    ellipse(800, 945, 320, 66, (214, 230, 244, 120))
    ellipse(560, 800, 260, 40, (226, 238, 248, 110))


def gift(cx, cy, w, h, body, ribbon, rot=0.0):
    rrect(cx, cy, w, h, 8, body, rot)
    cr, sr = math.cos(rot), math.sin(rot)

    def tr(x, y):
        return (cx + x * cr - y * sr, cy + x * sr + y * cr)
    # lid band + ribbon cross
    poly([tr(-w / 2, -h / 2 + h * 0.22), tr(w / 2, -h / 2 + h * 0.22),
          tr(w / 2, -h / 2 + h * 0.22 + 7), tr(-w / 2, -h / 2 + h * 0.22 + 7)],
         (0, 0, 0, 36))
    rw = max(10.0, w * 0.16)
    poly([tr(-rw / 2, -h / 2), tr(rw / 2, -h / 2),
          tr(rw / 2, h / 2), tr(-rw / 2, h / 2)], ribbon)
    poly([tr(-w / 2, -rw / 2), tr(w / 2, -rw / 2),
          tr(w / 2, rw / 2), tr(-w / 2, rw / 2)], ribbon)
    # bow
    bx, by = tr(0, -h / 2)
    ellipse(bx - rw * 0.85, by - 6, rw * 0.95, rw * 0.55, ribbon, rot - 0.5)
    ellipse(bx + rw * 0.85, by - 6, rw * 0.95, rw * 0.55, ribbon, rot + 0.5)
    circle(bx, by - 5, rw * 0.42, ribbon)


def sleigh():
    # shadow
    ellipse(845, 838, 185, 30, SHADOW)
    # gifts piled high (behind sleigh body)
    gift(782, 512, 118, 108, TEAL_GIFT, GOLD, -0.10)
    gift(890, 492, 130, 120, GREEN, RED, 0.07)
    gift(838, 402, 108, 96, PINK, WHITE, -0.05)
    gift(940, 572, 92, 86, GOLD, RED_DARK, 0.12)
    gift(726, 596, 84, 78, RED, GOLD, -0.14)
    # sleigh body: classic curved hull, nose curling up at left (front)
    hull = (bez((688, 640), (700, 560), (760, 540), (800, 585), 20) +
            bez((800, 585), (900, 560), (985, 575), (990, 640), 20) +
            bez((990, 640), (992, 725), (930, 770), (845, 772), 20) +
            bez((845, 772), (745, 772), (690, 725), (688, 640), 20))
    poly(hull, RED)
    # hull shading + gold trim along top edge
    trim = (bez((688, 640), (700, 560), (760, 540), (800, 585), 20) +
            bez((800, 585), (900, 560), (985, 575), (990, 640), 20))
    line(trim, 13, GOLD)
    line(bez((712, 712), (800, 748), (920, 748), (968, 700), 24), 9, RED_DARK)
    line(arc_pts(852, 668, 52, 40, math.radians(0), math.radians(320), 36),
         8, GOLD)
    line(arc_pts(852, 668, 28, 21, math.radians(40), math.radians(380), 30),
         7, GOLD)
    sparkle(852, 668, 13, GOLD)
    # front curl scroll
    line(arc_pts(712, 600, 34, 34, math.radians(200), math.radians(560), 40),
         15, GOLD)
    circle(712, 600, 10, GOLD_DARK)
    # runners + struts
    for dy, col in ((0, GOLD_DARK),):
        line(bez((668, 800 + dy), (700, 842 + dy), (800, 850 + dy),
                 (980, 838 + dy), 30), 13, col)
        line(arc_pts(672, 796 + dy, 30, 30, math.radians(90),
                     math.radians(300), 30), 13, col)
    line([(745, 768), (752, 838)], 12, GOLD_DARK)
    line([(905, 768), (898, 840)], 12, GOLD_DARK)



def lantern():
    for rad, a in ((92, 30), (62, 46), (38, 72)):
        circle(716, 656, rad, (255, 205, 92, a))
    line([(712, 600), (716, 618)], 7, GOLD_DARK)
    rrect(716, 660, 48, 62, 10, GOLD_DARK)
    rrect(716, 660, 36, 50, 8, LANTERN)
    circle(716, 660, 12, (255, 240, 190))
    rrect(716, 626, 32, 12, 5, GOLD_DARK)
    circle(716, 618, 7, GOLD_DARK)


def alarm_clock(cx, cy, r):
    # bells + handle
    line(arc_pts(cx, cy - r * 0.55, r * 0.62, r * 0.62,
                 math.radians(200), math.radians(340), 24), 8, GOLD_DARK)
    ellipse(cx - r * 0.72, cy - r * 0.88, r * 0.42, r * 0.26, GOLD, -0.6)
    ellipse(cx + r * 0.72, cy - r * 0.88, r * 0.42, r * 0.26, GOLD, 0.6)
    circle(cx - r * 0.95, cy - r * 1.02, 7, GOLD_DARK)
    circle(cx + r * 0.95, cy - r * 1.02, 7, GOLD_DARK)
    # legs
    line([(cx - r * 0.55, cy + r * 0.82), (cx - r * 0.78, cy + r * 1.22)],
         9, GOLD_DARK)
    line([(cx + r * 0.55, cy + r * 0.82), (cx + r * 0.78, cy + r * 1.22)],
         9, GOLD_DARK)
    # face
    circle(cx, cy, r, RED)
    circle(cx, cy, r * 0.84, (255, 248, 228))
    for k in range(12):
        t = math.pi / 6 * k
        circle(cx + r * 0.68 * math.sin(t), cy - r * 0.68 * math.cos(t),
               5 if k % 3 == 0 else 3.4, (90, 70, 60))
    # hands: just before midnight
    line([(cx, cy), (cx + r * 0.10, cy - r * 0.62)], 8, BLACKISH)
    line([(cx, cy), (cx - r * 0.34, cy - r * 0.44)], 10, BLACKISH)
    circle(cx, cy, 8, RED_DARK)


def santa():
    cx = 652
    ellipse(cx + 6, 842, 92, 20, SHADOW)
    # boots: one planted, one tapping (toe down, heel up) + motion arcs
    rrect(cx - 34, 822, 58, 30, 12, BLACKISH, 0.05)
    rrect(cx + 48, 812, 58, 28, 12, BLACKISH, -0.42)
    for rad in (34, 52):
        line(arc_pts(cx + 76, 806, rad, rad * 0.8,
                     math.radians(-70), math.radians(45), 20),
             7, (90, 130, 170, 200))
    # legs
    rrect(cx - 30, 768, 46, 84, 16, RED_DARK, 0.04)
    rrect(cx + 34, 760, 46, 84, 16, RED_DARK, -0.18)
    rrect(cx - 30, 800, 50, 20, 8, WHITE)      # cuffs
    rrect(cx + 40, 790, 50, 20, 8, WHITE, -0.18)
    # round belly / coat
    ellipse(cx, 668, 86, 104, RED)
    ellipse(cx, 700, 86, 72, RED)
    # white coat trim down the front
    line(bez((cx, 592), (cx + 4, 660), (cx + 2, 720), (cx, 768), 20), 17, WHITE)
    # belt + buckle
    poly([(cx - 82, 692), (cx + 82, 692), (cx + 80, 728), (cx - 80, 728)],
         BLACKISH)
    rrect(cx, 710, 44, 34, 6, GOLD)
    rrect(cx, 710, 28, 20, 4, BLACKISH)
    # left arm akimbo (hand on hip), right arm holding clock up
    line(bez((cx - 70, 612), (cx - 122, 648), (cx - 116, 700), (cx - 74, 716), 24),
         42, RED)
    circle(cx - 70, 718, 24, (44, 110, 70))            # mitten
    line(bez((cx + 70, 612), (cx + 128, 596), (cx + 140, 540), (cx + 128, 500), 24),
         42, RED)
    circle(cx + 126, 494, 24, (44, 110, 70))
    # head, beard, hat
    circle(cx, 540, 52, PEACH)
    # beard: big white blob with wavy bottom
    beard = []
    for i in range(41):
        t = math.pi * i / 40
        wob = 1 + 0.10 * math.sin(t * 7)
        beard.append((cx + 66 * math.cos(t) * wob, 548 + 92 * math.sin(t) * wob))
    beard += [(cx - 66, 548)]
    poly(beard, WHITE)
    ellipse(cx - 52, 560, 24, 52, WHITE, 0.25)
    ellipse(cx + 52, 560, 24, 52, WHITE, -0.25)
    # face over beard top
    ellipse(cx, 528, 46, 40, PEACH)
    circle(cx - 30, 546, 13, (244, 150, 140, 170))     # cheeks
    circle(cx + 30, 546, 13, (244, 150, 140, 170))
    circle(cx, 542, 11, (238, 140, 120))               # nose
    # exasperated eyes: half-lidded, looking left at reindeer + raised brow
    for ex in (cx - 20, cx + 20):
        circle(ex, 522, 8.5, WHITE)
        circle(ex - 3.5, 523, 4.6, BLACKISH)
        line([(ex - 10, 514), (ex + 10, 514)], 6, PEACH)   # heavy lid
    line([(cx - 34, 500), (cx - 8, 492)], 8, WHITE)    # brows
    line([(cx + 8, 492), (cx + 34, 500)], 8, WHITE)
    # moustache + flat unimpressed mouth
    ellipse(cx - 20, 560, 26, 12, WHITE, 0.35)
    ellipse(cx + 20, 560, 26, 12, WHITE, -0.35)
    line([(cx - 13, 578), (cx + 13, 578)], 6, (150, 90, 80))
    # hat: floppy, pom-pom drooping right
    poly(bez((cx - 56, 500), (cx - 58, 448), (cx - 6, 420), (cx + 44, 438), 20) +
         bez((cx + 44, 438), (cx + 92, 452), (cx + 104, 492), (cx + 88, 522), 16) +
         [(cx + 56, 500)], RED)
    rrect(cx, 502, 122, 34, 16, WHITE, -0.03)
    circle(cx + 88, 528, 20, WHITE)
    # the clock, held up high
    alarm_clock(cx + 128, 420, 56)


def leg(base, knee, hoof, w0, w1, color):
    """Tapered two-segment leg ending in a dark hoof."""
    for (ax, ay), (bx, by), wa, wb in ((base, knee, w0, (w0 + w1) / 2),
                                       (knee, hoof, (w0 + w1) / 2, w1)):
        dx, dy = bx - ax, by - ay
        ln = math.hypot(dx, dy) or 1.0
        nx, ny = -dy / ln, dx / ln
        poly([(ax + nx * wa / 2, ay + ny * wa / 2),
              (bx + nx * wb / 2, by + ny * wb / 2),
              (bx - nx * wb / 2, by - ny * wb / 2),
              (ax - nx * wa / 2, ay - ny * wa / 2)], color)
        circle(ax, ay, wa / 2, color)
        circle(bx, by, wb / 2, color)
    # hoof: dark rounded block angled along last segment
    ang = math.atan2(hoof[1] - knee[1], hoof[0] - knee[0])
    hx = hoof[0] + 14 * math.cos(ang)
    hy = hoof[1] + 14 * math.sin(ang)
    rrect(hx, hy, 52, 40, 14, HOOF, ang)
    line([(hx - 20 * math.sin(ang), hy + 20 * math.cos(ang)),
          (hx + 20 * math.sin(ang), hy - 20 * math.cos(ang))], 5, BROWN_DEEP)


def antler(base, pts, tines):
    widths = [19, 16, 13, 10, 8]
    for i in range(len(pts) - 1):
        line([pts[i], pts[i + 1]], widths[min(i, len(widths) - 1)], ANTLER)
    for a, b in tines:
        line([a, b], 10, ANTLER)
        circle(b[0], b[1], 5, ANTLER)


def reindeer():
    ellipse(372, 852, 310, 40, SHADOW)
    # far-side leg (darker): hind leg kicked up, shin flopped loosely back
    # over the body at the knee, hoof dangling — asleep sprawl, not a pillar
    leg((462, 632), (540, 465), (422, 484), 62, 34, BROWN_DARK)
    # tail puff at right end of body
    circle(606, 688, 34, CREAM)
    # big sprawled body, tilted, belly toward viewer
    ellipse(378, 714, 268, 152, BROWN, -0.10)
    ellipse(392, 744, 208, 116, CREAM, -0.10)          # belly
    ellipse(300, 640, 120, 62, (168, 112, 64), -0.25)  # shoulder highlight
    for x, y, r in ((500, 640, 26), (552, 690, 20), (452, 612, 18)):
        circle(x, y, r, (196, 146, 96, 150))           # pale spots
    # near legs draped / curled over belly
    leg((520, 760), (612, 800), (668, 756), 62, 42, BROWN)      # hind flopped out
    # gift-box pillow under the head
    gift(168, 742, 190, 128, GREEN, GOLD, -0.06)
    leg((312, 722), (256, 788), (198, 800), 54, 38, BROWN)      # front draped on pillow
    # ---- head flopped sideways onto the pillow
    # antlers first (behind head), big and branching
    antler((238, 566), [(238, 566), (252, 468), (292, 388), (356, 330)],
           [((252, 468), (196, 420)), ((272, 424), (232, 352)),
            ((316, 362), (300, 288)), ((292, 388), (352, 330))])
    antler((196, 580), [(196, 580), (168, 482), (176, 392), (222, 316)],
           [((168, 482), (112, 442)), ((172, 432), (122, 374)),
            ((192, 356), (160, 284))])
    # far ear flopped flat
    ellipse(286, 618, 52, 26, BROWN_DARK, 0.85)
    ellipse(290, 622, 34, 15, PINK, 0.85)
    # head
    ellipse(212, 648, 108, 92, BROWN, 0.28)
    ellipse(196, 612, 78, 58, (168, 112, 64), 0.28)
    # muzzle (cream) low-left, resting on pillow
    ellipse(128, 700, 72, 54, CREAM, 0.30)
    # tongue lolling out
    ellipse(96, 744, 30, 17, (244, 130, 150), 0.55)
    line([(82, 730), (104, 754)], 5, (220, 100, 125))
    # big red nose
    circle(84, 672, 34, RED)
    circle(72, 660, 11, (255, 170, 160))
    # closed happy eye (curved) + relaxed brow
    line(arc_pts(196, 640, 30, 22, math.radians(15), math.radians(165), 24),
         9, BROWN_DEEP)
    line(arc_pts(200, 606, 32, 20, math.radians(200), math.radians(330), 20),
         8, BROWN_DARK)
    circle(158, 690, 17, (244, 150, 140, 150))         # cheek blush
    # near ear flopped over
    ellipse(272, 690, 56, 27, BROWN, 1.05)
    ellipse(276, 694, 37, 15, PINK, 1.05)
    # ---- harness, HALF ON
    # collar askew around neck, tilted as if slipping
    line(arc_pts(298, 672, 94, 106, math.radians(-100), math.radians(145), 40,
                 rot=0.38), 30, RED)
    line(arc_pts(298, 672, 94, 106, math.radians(-100), math.radians(145), 40,
                 rot=0.38), 8, GOLD)
    for t in (0.30, 0.55, 0.80):
        ang = math.radians(-100 + 245 * t)
        ex, ey = 94 * math.cos(ang), 106 * math.sin(ang)
        cr, sr = math.cos(0.38), math.sin(0.38)
        x, y = 298 + ex * cr - ey * sr, 672 + ex * sr + ey * cr
        circle(x, y + 16, 15, GOLD)
        circle(x - 5, y + 10, 5, (255, 236, 170))
    # chest strap slipped askew: leaning diagonally toward the belly
    # rather than sitting square around the torso, bells along it
    strap = bez((348, 590), (420, 660), (458, 752), (446, 846), 28)
    line(strap, 34, RED_DARK)
    line(strap, 22, RED)
    for t in (0.20, 0.46, 0.72):
        i = int(t * (len(strap) - 1))
        x, y = strap[i]
        circle(x, y, 17, GOLD)
        circle(x - 5, y - 6, 5, (255, 236, 170))
        line([(x - 10, y + 8), (x + 10, y + 8)], 4, GOLD_DARK)
    # slipped strap end: chest strap unbuckled, trailing loose in the snow
    trail = bez((446, 846), (492, 888), (534, 890), (566, 862), 28)
    line(trail, 27, RED_DARK)
    line(trail, 17, RED)
    circle(496, 886, 16, GOLD)
    circle(491, 880, 5, (255, 236, 170))
    rrect(582, 856, 42, 30, 7, GOLD, -0.35)             # loose buckle in snow
    rrect(582, 856, 25, 16, 4, SNOW, -0.35)
    # candy cane cuddled against the belly like a teddy
    cane = (bez((486, 842), (486, 748), (486, 684), (524, 658), 24) +
            bez((524, 658), (558, 640), (576, 670), (562, 704), 20))
    line(cane, 34, WHITE)
    for a, b in ((2, 6), (10, 14), (18, 22), (26, 30), (34, 38), (41, 44)):
        line(cane[a:b + 1], 34, RED)
    # front hoof curled over the cane (hugging it)
    leg((336, 706), (408, 764), (472, 750), 50, 36, BROWN)
    # snooze bubbles rising from the nose (wordless)
    for x, y, r, a in ((70, 604, 13, 150), (64, 546, 19, 135),
                       (66, 480, 27, 120), (100, 406, 37, 105)):
        circle(x, y, r, (220, 240, 252, a))
        circle(x - r * 0.35, y - r * 0.35, r * 0.28, (255, 255, 255, 190))


def reins():
    # one slack rein snaking through the foreground snow, collar to sleigh
    rein = (bez((338, 806), (420, 880), (500, 862), (566, 900), 24) +
            bez((566, 900), (640, 934), (716, 884), (756, 806), 24))
    line(rein, 10, RED_DEEP)
    # Santa's footprints in the snow, pacing beside the sleigh
    for x, y, rot in ((596, 884, 0.4), (640, 902, -0.3), (692, 888, 0.35),
                      (736, 904, -0.25)):
        ellipse(x, y, 17, 9, (170, 198, 226, 170), rot)



def snowfall():
    flakes = [(120, 300, 7), (300, 140, 6), (470, 300, 8), (610, 120, 6),
              (740, 340, 7), (900, 420, 8), (60, 540, 7), (520, 520, 6),
              (980, 540, 7), (380, 470, 6), (820, 90, 6), (200, 470, 6),
              (660, 470, 6), (90, 880, 8), (940, 900, 8), (520, 940, 7),
              (240, 960, 7), (760, 960, 6), (150, 920, 5), (880, 950, 5),
              (420, 970, 5), (640, 960, 5)]
    for x, y, r in flakes:
        circle(x, y, r, (255, 255, 255, 215))


def draw():
    sky()
    ground()
    sleigh()
    santa()
    lantern()
    reindeer()
    reins()
    snowfall()


# ---------------------------------------------------------------- output
def downsample():
    """Box-downsample the 2x canvas to 1024x1024 RGB bytes."""
    out = bytearray(W * H * 3)
    src = buf
    row = CW * 3
    for y in range(H):
        i0 = (2 * y) * row
        i1 = i0 + row
        o = y * W * 3
        for x in range(W):
            j = x * 6
            out[o] = (src[i0 + j] + src[i0 + j + 3] +
                      src[i1 + j] + src[i1 + j + 3] + 2) >> 2
            out[o + 1] = (src[i0 + j + 1] + src[i0 + j + 4] +
                          src[i1 + j + 1] + src[i1 + j + 4] + 2) >> 2
            out[o + 2] = (src[i0 + j + 2] + src[i0 + j + 5] +
                          src[i1 + j + 2] + src[i1 + j + 5] + 2) >> 2
            o += 3
    return bytes(out)


def png_bytes(rgb):
    raw = bytearray()
    stride = W * 3
    for y in range(H):
        raw.append(0)
        raw += rgb[y * stride:(y + 1) * stride]

    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", W, H, 8, 2, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) +
            chunk(b"IDAT", zlib.compress(bytes(raw), 9)) +
            chunk(b"IEND", b""))


def main():
    draw()
    data = png_bytes(downsample())
    path = os.environ.get("ENTRY_OUT", "/output/entry.png")
    parent = os.path.dirname(os.path.abspath(path))
    os.makedirs(parent, exist_ok=True)
    with open(path, "wb") as fh:
        fh.write(data)


if __name__ == "__main__":
    main()
