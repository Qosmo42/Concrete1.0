#!/usr/bin/env python3
"""Write ONE image to /output/entry.png (or $MAKEFUN_OUTPUT_DIR/entry.png).

The exact second rain starts on laundry that was just hung out: the sun
still shines on the left half of the yard, a dark cloud has parked itself
over the clothesline on the right, the first fat drops are already spotting
the white shirt, and the owner -- empty basket in hand -- stares up at the
sky in betrayal. Pure standard library, deterministic, 1024x1024 PNG.
"""
import os, struct, zlib

W = H = 1024
px = bytearray(W * H * 3)

def put(x, y, c):
    if 0 <= x < W and 0 <= y < H:
        i = (y * W + x) * 3
        px[i:i+3] = bytes(c)

def rect(x0, y0, x1, y1, c):
    for y in range(max(0, y0), min(H, y1)):
        for x in range(max(0, x0), min(W, x1)):
            put(x, y, c)

def circle(cx, cy, r, c):
    for y in range(cy - r, cy + r + 1):
        for x in range(cx - r, cx + r + 1):
            if (x - cx) ** 2 + (y - cy) ** 2 <= r * r:
                put(x, y, c)

def ellipse(cx, cy, rx, ry, c):
    for y in range(cy - ry, cy + ry + 1):
        for x in range(cx - rx, cx + rx + 1):
            if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1:
                put(x, y, c)

def line(x0, y0, x1, y1, c, w=6):
    steps = max(abs(x1 - x0), abs(y1 - y0), 1)
    for s in range(steps + 1):
        x = x0 + (x1 - x0) * s // steps
        y = y0 + (y1 - y0) * s // steps
        circle(x, y, w // 2, c)

def poly(points, c):
    ys = [p[1] for p in points]
    for y in range(min(ys), max(ys) + 1):
        xs = []
        for i in range(len(points)):
            x0, y0 = points[i]; x1, y1 = points[(i + 1) % len(points)]
            if (y0 <= y < y1) or (y1 <= y < y0):
                xs.append(x0 + (y - y0) * (x1 - x0) / (y1 - y0))
        xs.sort()
        for i in range(0, len(xs) - 1, 2):
            rect(int(xs[i]), y, int(xs[i + 1]) + 1, y + 1, c)

def outline_poly(points, c, w=7):
    for i in range(len(points)):
        x0, y0 = points[i]; x1, y1 = points[(i + 1) % len(points)]
        line(x0, y0, x1, y1, c, w)

INK = (38, 42, 58)

def drop(cx, cy, s=1.0):
    # fat teardrop: circle + triangle tip, with a highlight
    r = int(20 * s)
    poly([(cx, cy - int(52 * s)), (cx - r, cy + int(8 * s)), (cx + r, cy + int(8 * s))], (46, 116, 214))
    circle(cx, cy + int(10 * s), r, (46, 116, 214))
    circle(cx - int(7 * s), cy + int(4 * s), max(3, int(6 * s)), (170, 214, 255))

def main():
    # sky: sunny left, storm creeping in from the right
    for y in range(0, 800):
        for x in range(W):
            t = x / W
            r = int(135 + (86 - 135) * t)
            g = int(206 + (104 - 206) * t)
            b = int(250 + (138 - 250) * t)
            put(x, y, (r, g, b))
    # sun, still shining on the left half
    for ang in range(0, 360, 30):
        import math
        x1 = 150 + int(118 * math.cos(math.radians(ang)))
        y1 = 150 + int(118 * math.sin(math.radians(ang)))
        x2 = 150 + int(158 * math.cos(math.radians(ang)))
        y2 = 150 + int(158 * math.sin(math.radians(ang)))
        line(x1, y1, x2, y2, (255, 190, 40), 16)
    circle(150, 150, 92, (255, 214, 64))
    circle(150, 150, 92, (255, 214, 64))
    circle(118, 138, 10, INK); circle(182, 138, 10, INK)
    # sun's smug little smile
    for x in range(116, 185):
        y = 168 + int(18 * (1 - ((x - 150) / 36) ** 2))
        circle(x, y, 5, INK)
    # the cloud that waited: parked exactly over the laundry
    for cx, cy, r in [(560, 150, 105), (680, 110, 130), (810, 140, 120), (920, 170, 95), (640, 190, 100), (780, 200, 105)]:
        circle(cx, cy, r, (74, 82, 104))
    rect(470, 150, 1010, 235, (74, 82, 104))
    for cx, cy, r in [(560, 150, 105), (680, 110, 130), (810, 140, 120), (920, 170, 95)]:
        circle(cx, cy - 18, r - 26, (96, 106, 132))
    # cloud's grumpy eyes, looking down at the line
    circle(700, 185, 13, (240, 244, 255)); circle(790, 185, 13, (240, 244, 255))
    circle(700, 192, 6, INK); circle(790, 192, 6, INK)
    line(672, 158, 726, 172, INK, 9); line(818, 158, 764, 172, INK, 9)
    # grass
    rect(0, 790, W, H, (92, 176, 84))
    rect(0, 790, W, 812, (74, 156, 70))
    for gx in range(30, W, 64):
        line(gx, 1010, gx - 12, 962, (66, 146, 62), 7)
        line(gx + 20, 1014, gx + 34, 968, (66, 146, 62), 7)
    # clothesline posts and sagging line
    rect(88, 330, 116, 810, (120, 84, 52)); rect(908, 330, 936, 810, (120, 84, 52))
    rect(52, 322, 152, 346, (120, 84, 52)); rect(872, 322, 972, 346, (120, 84, 52))
    line(102, 356, 512, 404, INK, 6); line(512, 404, 922, 356, INK, 6)
    # white shirt, center-left: already spotted by the first drops
    shirt = [(250, 386), (330, 398), (402, 386), (452, 452), (398, 486), (398, 640), (254, 640), (254, 486), (200, 452)]
    poly(shirt, (250, 250, 246)); outline_poly(shirt, INK, 7)
    ellipse(326, 402, 34, 16, (226, 232, 238))
    for sx, sy, sr in [(300, 470, 26), (366, 540, 20), (292, 586, 15)]:
        circle(sx, sy, sr, (150, 190, 232))
    line(268, 386, 268, 344, (232, 84, 84), 12); line(384, 386, 384, 344, (232, 84, 84), 12)
    # red towel
    towel = [(470, 402), (590, 402), (590, 618), (470, 618)]
    poly(towel, (226, 72, 72)); outline_poly(towel, INK, 7)
    rect(470, 560, 590, 588, (250, 214, 120))
    circle(540, 480, 18, (160, 60, 70))
    line(492, 402, 492, 362, (64, 140, 220), 12); line(568, 402, 568, 362, (64, 140, 220), 12)
    # yellow socks, one already drooping wet
    for sx, droop in [(648, 0), (716, 26)]:
        sock = [(sx, 392), (sx + 46, 392), (sx + 46, 500 + droop), (sx + 86, 540 + droop), (sx + 70, 584 + droop), (sx, 548 + droop)]
        poly(sock, (250, 200, 60)); outline_poly(sock, INK, 7)
        line(sx + 8, 392, sx + 8, 356, (90, 180, 90), 12)
    # owner, right foreground: just hung it all, basket empty, staring up
    # body
    body = [(700, 1024), (716, 800), (760, 726), (884, 726), (928, 800), (944, 1024)]
    poly(body, (64, 140, 220)); outline_poly(body, INK, 8)
    # arm reaching back toward the line
    line(748, 780, 636, 664, (244, 196, 152), 40)
    circle(630, 658, 30, (244, 196, 152))
    # head tilted up at the cloud
    circle(822, 612, 108, (244, 196, 152))
    # hair, already getting wet on top
    for cx, cy, r in [(748, 548, 52), (822, 520, 60), (896, 548, 52)]:
        circle(cx, cy, r, (92, 58, 38))
    rect(726, 520, 918, 566, (92, 58, 38))
    # wide betrayed eyes looking up
    ellipse(778, 606, 26, 32, (255, 255, 255)); ellipse(866, 606, 26, 32, (255, 255, 255))
    circle(778, 588, 11, INK); circle(866, 588, 11, INK)
    line(744, 556, 806, 544, INK, 10); line(900, 556, 838, 544, INK, 10)
    # nose with a drop landing on it, mouth a round O
    line(822, 622, 812, 656, (214, 160, 116), 10)
    ellipse(822, 692, 24, 30, (120, 44, 44))
    ellipse(822, 704, 14, 12, (196, 92, 92))
    drop(822, 612, 0.55)
    # empty laundry basket in the other hand
    basket = [(884, 846), (1012, 846), (992, 972), (904, 972)]
    poly(basket, (196, 150, 92)); outline_poly(basket, INK, 7)
    for bx in range(912, 992, 26):
        line(bx, 856, bx - 6, 962, (150, 108, 62), 8)
    rect(876, 830, 1020, 856, (170, 124, 72))
    line(916, 812, 880, 846, (244, 196, 152), 34)
    # the first fat drops, only over the laundry side
    for dx, dy, s in [(330, 300, 1.0), (520, 286, 0.9), (676, 306, 1.1), (470, 660, 0.8),
                      (610, 690, 0.9), (300, 700, 0.75), (880, 320, 0.9), (760, 300, 0.8),
                      (420, 320, 0.7), (950, 470, 0.8)]:
        drop(dx, dy, s)
    # splashes where drops already landed on the grass
    for sx, sy in [(360, 856), (560, 892), (700, 848)]:
        ellipse(sx, sy, 44, 12, (120, 180, 235))
        line(sx - 30, sy - 6, sx - 48, sy - 34, (120, 180, 235), 7)
        line(sx + 30, sy - 6, sx + 48, sy - 34, (120, 180, 235), 7)
        line(sx, sy - 8, sx, sy - 42, (120, 180, 235), 7)
    # write PNG
    raw = b"".join(b"\x00" + bytes(px[y * W * 3:(y + 1) * W * 3]) for y in range(H))
    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xffffffff)
    png = (b"\x89PNG\r\n\x1a\n"
           + chunk(b"IHDR", struct.pack(">IIBBBBB", W, H, 8, 2, 0, 0, 0))
           + chunk(b"IDAT", zlib.compress(raw, 9))
           + chunk(b"IEND", b""))
    out = os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, "entry.png"), "wb") as f:
        f.write(png)

if __name__ == "__main__":
    main()
