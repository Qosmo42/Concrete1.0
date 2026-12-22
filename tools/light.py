"""The web page's two lights, day and night, as small sky pictures: python3 tools/light.py writes web/day.hdr and web/night.hdr"""
from math import cos, exp, frexp, pi, sin, sqrt
from pathlib import Path

W, H = 128, 64
# sky, horizon and ground colours, then lamps: where from (x right, y up, z to the viewer), colour, strength, how tight
DAY = ((.62, .76, 1), (.95, .9, .8), (.42, .34, .26)), (((.75, .75, .7), (1, .86, .62), 22, 18), ((-1, .35, .5), (.7, .82, 1), 1.6, 3))
NIGHT = ((.035, .06, .13), (.06, .1, .2), (.03, .035, .05)), (((-.6, .8, .55), (.5, .68, 1), 8, 14), ((1, .12, .35), (1, .52, .17), 7, 10))


def sky(colours, lamps):
    up, level, down = colours
    out = bytearray(f'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y {H} +X {W}\n'.encode())
    for j in range(H):
        a = pi*(j+.5)/H
        for i in range(W):
            t = 2*pi*((i+.5)/W-.5)
            d = (sin(a)*cos(t), cos(a), sin(a)*sin(t))
            far = up if d[1] > 0 else down
            rgb = [l+(f-l)*abs(d[1])**.6 for l, f in zip(level, far)]
            for at, colour, power, tight in lamps:
                n = sqrt(sum(c*c for c in at))
                glow = power*exp(tight*(sum(p*q for p, q in zip(at, d))/n-1))
                rgb = [c+glow*k for c, k in zip(rgb, colour)]
            m, e = frexp(max(rgb))
            out += bytes(int(c*m*256/max(rgb)) for c in rgb)+bytes([e+128])
    return out


for name, light in ('day', DAY), ('night', NIGHT):
    (Path(__file__).resolve().parent.parent/f'web/{name}.hdr').write_bytes(sky(*light))
