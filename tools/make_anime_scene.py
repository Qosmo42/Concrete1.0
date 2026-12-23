"""Cinematic anime-style love scene (twilight, giant sun, sakura, couple silhouette, glowing heart), drawn entirely in code.

    python tools/make_anime_scene.py [out.mp4]       # default: assets/scenes/loading.mp4

768x432, 24 fps, 6 s endless loop (every motion is periodic). Needs numpy, Pillow and ffmpeg.
"""
from __future__ import annotations

import math
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from flames_bot import fx  # noqa: E402

W, H, FPS, SECS = 768, 432, 24, 6
N = FPS * SECS
SUN = (384, 205)
SUN_R = 62
COUPLE_X = 533                      # boy's x; the girl stands 26 px to his left


def ridge_fg(x):
    return 352 - 26 * np.exp(-((x - 520) / 240.0) ** 2) + 4 * np.sin(x / 55.0)


def ss_layer(fn, ss=3, size=(W, H)):
    img = Image.new("RGBA", (size[0] * ss, size[1] * ss), (0, 0, 0, 0))
    fn(ImageDraw.Draw(img), ss)
    return img.resize(size, Image.LANCZOS)


# ------------------------------------------------------------------ static art
def sky_array():
    y = np.linspace(0, 1, H)
    stops = [(0, (26, 18, 78)), (0.36, (104, 42, 128)), (0.60, (232, 92, 140)), (0.78, (255, 156, 140)), (1.0, (255, 204, 160))]
    col = np.stack([np.interp(y, [s[0] for s in stops], [s[1][c] for s in stops]) for c in range(3)], axis=1)
    return np.repeat(col[:, None, :], W, axis=1).astype(np.float32)


YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)
DIST = np.hypot(XX - SUN[0], YY - SUN[1])
SUN_MASK = np.clip((SUN_R - DIST) / 1.6 + 0.5, 0, 1)[..., None]
_k = np.clip(DIST / SUN_R, 0, 1)[..., None]
SUN_COL = (np.array([255, 246, 238], np.float32) * (1 - _k) + np.array([255, 190, 204], np.float32) * _k)
VIGNETTE = (1 - 0.30 * np.clip((np.hypot((XX - W / 2) / (W / 2), (YY - H / 2) / (H / 2)) - 0.45) / 0.9, 0, 1) ** 1.6)[..., None]


def mountains():
    def draw(d, s):
        xs = np.arange(0, W + 4, 4)
        far = 292 - 30 * np.sin(xs / 95 + 1) - 16 * np.sin(xs / 37 + 2) - 8 * np.sin(xs / 17)
        d.polygon([(x * s, y * s) for x, y in zip(xs, far)] + [(W * s, H * s), (0, H * s)], fill=(150, 78, 150, 255))
        mid = 316 - 22 * np.sin(xs / 120 + 3) - 10 * np.sin(xs / 41 + 1)
        d.polygon([(x * s, y * s) for x, y in zip(xs, mid)] + [(W * s, H * s), (0, H * s)], fill=(98, 48, 126, 255))
    return ss_layer(draw)


def foreground():
    rng = random.Random(4)

    def draw(d, s):
        xs = np.arange(0, W + 2, 2)
        d.polygon([(x * s, y * s) for x, y in zip(xs, ridge_fg(xs))] + [(W * s, H * s), (0, H * s)], fill=(34, 18, 60, 255))
        for x in np.arange(0, W, 3.0):                                   # grass blades
            h = rng.uniform(5, 13) * (1.3 if x < 260 or x > 640 else 1.0)
            y0 = float(ridge_fg(x)) + 2
            lean = rng.uniform(-3, 3)
            d.polygon([((x - 1.4) * s, y0 * s), ((x + lean) * s, (y0 - h) * s), ((x + 1.4) * s, y0 * s)], fill=(30, 15, 54, 255))
    return ss_layer(draw)


def tree():
    rng = random.Random(11)

    def draw(d, s):
        dark = (44, 20, 62, 255)
        d.polygon([(95 * s, H * s), (118 * s, H * s), (124 * s, 250 * s), (132 * s, 190 * s), (122 * s, 150 * s), (112 * s, 190 * s), (104 * s, 250 * s)], fill=dark)
        for pts in ([(122, 200), (170, 170), (205, 150)], [(116, 215), (80, 175), (50, 160)], [(125, 160), (150, 120), (175, 95)]):
            d.line([(x * s, y * s) for x, y in pts], fill=dark, width=int(6 * s), joint="curve")
        blobs = []
        for _ in range(230):
            a, r = rng.uniform(0, 2 * math.pi), math.sqrt(rng.random())
            x, y = 150 + math.cos(a) * 128 * r, 128 + math.sin(a) * 82 * r
            lit = max(0.0, min(1.0, 0.5 + ((SUN[0] - x) * 0.002 + (SUN[1] - y) * 0.0016) + rng.uniform(-.25, .25)))
            blobs.append((y, x, rng.uniform(9, 24), lit))
        for y, x, r, lit in sorted(blobs):
            c = tuple(int(a + (b - a) * lit) for a, b in zip((128, 48, 112), (244, 150, 186))) + (255,)
            d.ellipse([(x - r) * s, (y - r * .85) * s, (x + r) * s, (y + r * .85) * s], fill=c)
        for _ in range(70):
            x, y, r = rng.uniform(40, 250), rng.uniform(70, 190), rng.uniform(1.5, 3.2)
            d.ellipse([(x - r) * s, (y - r) * s, (x + r) * s, (y + r) * s], fill=(255, 226, 236, 230))
    return ss_layer(draw)


def cloud_tile(tile_w, seed, y_lo, y_hi, scale, count):
    rng = random.Random(seed)
    S = 2
    mask = Image.new("L", (tile_w * S, H * S), 0)
    d = ImageDraw.Draw(mask)
    for _ in range(count):
        cx, cy = rng.uniform(0, tile_w), rng.uniform(y_lo, y_hi)
        base = cy + 14 * scale
        for k in range(rng.randint(4, 7)):
            rx, ry = rng.uniform(26, 58) * scale, rng.uniform(12, 26) * scale
            ex, ey = cx + rng.uniform(-60, 60) * scale, cy - rng.uniform(0, 16) * scale
            for off in (-tile_w, 0, tile_w):                           # wrap so the tile repeats seamlessly
                d.ellipse([(ex + off - rx) * S, (ey - ry) * S, (ex + off + rx) * S, (ey + ry) * S], fill=255)
        d.rectangle([0, base * S, tile_w * S, H * S], fill=0)          # flat anime-style underside
    mask = mask.resize((tile_w, H), Image.LANCZOS)
    up = ImageChops.offset(mask, 0, -7)
    rim = ImageChops.subtract(mask, up)                                 # bright lower edge (lit by the low sun)
    out = Image.new("RGBA", (tile_w, H), (0, 0, 0, 0))
    out.paste(Image.new("RGBA", (tile_w, H), (168, 84, 164, 255)), mask=mask.point(lambda v: int(v * .86)))
    out.paste(Image.new("RGBA", (tile_w, H), (255, 158, 140, 255)), mask=rim)
    return out


def paste_wrapped(base, tile, shift):
    tw = tile.width
    x = -(int(shift) % tw)
    while x < W:
        base.alpha_composite(tile, (x, 0))
        x += tw


# ------------------------------------------------------------------ the couple (re-drawn each frame: hair and skirt move)
def couple(t):
    X0, Y0, CW, CH, s = COUPLE_X - 110, 150, 200, 200, 4
    fy = float(ridge_fg(COUPLE_X)) + 3 - Y0
    bx, gx = COUPLE_X - X0, COUPLE_X - 26 - X0
    wind = 0.8 + 0.25 * math.sin(2 * math.pi * t)

    def draw_figures(d, col):
        P = lambda pts: [(x * s, y * s) for x, y in pts]
        # boy
        for dx in (-8, 2):
            d.polygon(P([(bx + dx, fy), (bx + dx + 6, fy), (bx + dx + 5, fy - 44), (bx + dx - 1, fy - 44)]), fill=col)
        d.polygon(P([(bx - 13, fy - 36), (bx + 13, fy - 36), (bx + 11, fy - 82), (bx + 6, fy - 87), (bx - 6, fy - 87), (bx - 11, fy - 82)]), fill=col)
        d.ellipse([(bx - 7.5) * s, (fy - 103) * s, (bx + 7.5) * s, (fy - 87) * s], fill=col)
        d.polygon(P([(bx - 8, fy - 98), (bx - 9, fy - 107), (bx - 3, fy - 103), (bx, fy - 110), (bx + 4, fy - 104), (bx + 9, fy - 106), (bx + 8, fy - 97)]), fill=col)
        d.line(P([(bx - 11, fy - 80), (bx - 19, fy - 62), (bx - 22, fy - 47)]), fill=col, width=int(5 * s), joint="curve")
        d.line(P([(bx + 11, fy - 80), (bx + 14, fy - 62), (bx + 14, fy - 47)]), fill=col, width=int(5 * s), joint="curve")
        # girl
        sway = 1.6 * math.sin(2 * math.pi * (2 * t))
        for dx in (-4, 1):
            d.line(P([(gx + dx, fy), (gx + dx, fy - 26)]), fill=col, width=int(3.6 * s))
        d.polygon(P([(gx - 15 - sway, fy - 24), (gx + 15 + sway, fy - 24), (gx + 7, fy - 49), (gx - 7, fy - 49)]), fill=col)
        d.polygon(P([(gx - 6, fy - 48), (gx + 6, fy - 48), (gx + 5.5, fy - 69), (gx - 5.5, fy - 69)]), fill=col)
        d.ellipse([(gx - 7) * s, (fy - 84) * s, (gx + 7) * s, (fy - 69) * s], fill=col)
        d.line(P([(gx + 6, fy - 67), (bx - 21, fy - 47)]), fill=col, width=int(3.4 * s), joint="curve")
        d.line(P([(gx - 6, fy - 67), (gx - 8, fy - 47)]), fill=col, width=int(3.4 * s), joint="curve")
        # long hair streaming in the wind
        spine = []
        for i in range(10):
            f = i / 9
            x = gx + 3 - f * (30 * wind) - 2.0 * math.sin(2 * math.pi * (2 * t - f * 0.9)) * f * 3
            y = fy - 80 + f * 24 + 3.2 * math.sin(2 * math.pi * (2 * t - f * 0.9)) * f
            spine.append((x, y, 9.0 * (1 - f ** 1.4) + 1.4))
        top = [(x, y - w) for x, y, w in spine]
        bot = [(x, y + w) for x, y, w in spine][::-1]
        d.polygon(P(top + bot), fill=col)
        d.ellipse([(gx - 6.5) * s, (fy - 88) * s, (gx + 7) * s, (fy - 75) * s], fill=col)

    def render(col):
        im = Image.new("RGBA", (CW * s, CH * s), (0, 0, 0, 0))
        draw_figures(ImageDraw.Draw(im), col)
        return im
    dark = render((30, 14, 54, 255))
    rim = render((255, 168, 176, 255))
    a = rim.getchannel("A").filter(ImageFilter.MaxFilter(9))
    rim = Image.merge("RGBA", (*rim.split()[:3], a.point(lambda v: int(v * .9))))
    out = Image.new("RGBA", dark.size, (0, 0, 0, 0))
    out.alpha_composite(rim)
    out.alpha_composite(dark)
    return out.resize((CW, CH), Image.LANCZOS), (X0, Y0)


# ------------------------------------------------------------------ dynamic effects
def make_particles():
    rng = random.Random(21)
    stars = [(rng.uniform(10, W - 10), rng.uniform(8, 175), rng.uniform(1.0, 2.4), rng.random(), rng.choice((1, 2))) for _ in range(70)]
    petals = [dict(x=rng.uniform(0, W), p0=rng.random(), loops=rng.choice((1, 1, 2)), amp=rng.uniform(25, 80), ph=rng.random(),
                   sz=rng.uniform(.6, 1.5), spin=rng.choice((1, 2, 3)), a0=rng.uniform(0, 360)) for _ in range(46)]
    hearts = [dict(x=COUPLE_X - 13 + rng.uniform(-55, 55), p0=rng.random(), loops=1, sway=rng.uniform(5, 16), ph=rng.random(),
                   size=rng.randint(8, 17), col=rng.choice(((255, 110, 160), (255, 150, 190), (255, 214, 130), (255, 236, 240), (240, 70, 120)))) for _ in range(26)]
    bokeh = [dict(x=rng.uniform(0, W), p0=rng.random(), r=rng.choice((6, 9, 13, 18, 24)), ph=rng.random(), a=rng.uniform(.16, .34),
                  c=rng.choice(((255, 214, 200), (255, 190, 220), (255, 236, 180)))) for _ in range(20)]
    return stars, petals, hearts, bokeh


def soft_dot(r, color, alpha):
    im = Image.new("RGBA", (r * 4, r * 4), (0, 0, 0, 0))
    ImageDraw.Draw(im).ellipse([r, r, r * 3, r * 3], fill=color + (255,))
    im = im.filter(ImageFilter.GaussianBlur(r * 0.45))
    im.putalpha(im.getchannel("A").point(lambda v: int(v * alpha)))
    return im


PETAL = Image.new("RGBA", (24, 24), (0, 0, 0, 0))
ImageDraw.Draw(PETAL).ellipse([4, 8, 20, 16], fill=(255, 176, 200, 255))
ImageDraw.Draw(PETAL).ellipse([6, 10, 15, 14], fill=(255, 214, 226, 255))
PETAL = PETAL.resize((12, 12), Image.LANCZOS)


def beat_curve(t, beats=4):
    u = (t * beats) % 1.0
    return u, 1 + 0.20 * math.exp(-((u - 0.07) / 0.05) ** 2) + 0.12 * math.exp(-((u - 0.27) / 0.05) ** 2)


def light_heart(t, cx, cy):
    """A glowing heart of light that beats above the couple, with ripples; returns an RGB layer to add."""
    u, beat = beat_curve(t)
    layer = Image.new("RGB", (W, H), (0, 0, 0))
    d = ImageDraw.Draw(layer)
    for off in (0.0, 0.5):
        v = (u + off) % 1.0
        pts = fx.heart_points(cx, cy, 46 * (0.9 + 1.3 * v))
        k = int(150 * (1 - v) ** 1.6)
        d.line(pts + [pts[0]], fill=(k, int(k * .45), int(k * .7)), width=3, joint="curve")
    glow = Image.new("RGB", (W, H), (0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.polygon(fx.heart_points(cx, cy, 46 * beat), fill=(255, 90, 150))
    big = glow.filter(ImageFilter.GaussianBlur(20))
    core = Image.new("RGB", (W, H), (0, 0, 0))
    ImageDraw.Draw(core).polygon(fx.heart_points(cx, cy, 40 * beat), fill=(255, 226, 238))
    core = core.filter(ImageFilter.GaussianBlur(1.6))
    out = ImageChops.add(layer, big)
    out = ImageChops.add(out, glow.filter(ImageFilter.GaussianBlur(6)))
    return ImageChops.add(out, core)


def build():
    sky = sky_array()
    mtn, fg, tr = mountains(), foreground(), tree()
    far_clouds = cloud_tile(192, 5, 120, 190, 0.55, 2)
    near_clouds = cloud_tile(384, 8, 205, 262, 1.0, 3)
    stars, petals, hearts, bokeh = make_particles()
    dots = {}
    frames = []
    for f in range(N):
        t = f / N
        pulse = 1 + 0.07 * math.sin(2 * math.pi * 4 * t)
        a = sky.copy()
        g1 = np.exp(-(DIST / (150 * pulse)) ** 2)[..., None]
        g2 = np.exp(-(DIST / 360) ** 2)[..., None]
        a += g1 * np.array([255, 150, 160], np.float32) * 0.55 + g2 * np.array([255, 110, 150], np.float32) * 0.22
        a = a * (1 - SUN_MASK) + SUN_COL * SUN_MASK
        img = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).convert("RGBA")
        d = ImageDraw.Draw(img)
        for x, y, r, ph, k in stars:                                       # twinkling stars
            v = 0.5 + 0.5 * math.sin(2 * math.pi * (t * k + ph))
            al = int(220 * v * max(0.0, 1 - y / 190))
            if al > 8:
                d.line([(x - r * 2.2, y), (x + r * 2.2, y)], fill=(255, 240, 250, al), width=1)
                d.line([(x, y - r * 2.2), (x, y + r * 2.2)], fill=(255, 240, 250, al), width=1)
        paste_wrapped(img, far_clouds, 192 * t)
        # god rays
        rays = Image.new("L", (W, H), 0)
        rd = ImageDraw.Draw(rays)
        off = 2 * math.pi * t / 18
        for i in range(18):
            a0 = off + i * 2 * math.pi / 18
            rd.polygon([SUN, (SUN[0] + 900 * math.cos(a0), SUN[1] + 900 * math.sin(a0)),
                        (SUN[0] + 900 * math.cos(a0 + 0.10), SUN[1] + 900 * math.sin(a0 + 0.10))], fill=255)
        rays = rays.filter(ImageFilter.GaussianBlur(4)).point(lambda v: int(v * 0.10))
        img = Image.composite(Image.new("RGBA", (W, H), (255, 214, 214, 255)), img, rays)
        img.alpha_composite(mtn)
        paste_wrapped(img, near_clouds, 384 * t)
        for b in bokeh:                                                    # soft bokeh lights drifting up
            p = (b["p0"] - t) % 1.0
            y = (H + 80) * (1 - p) - 40
            x = b["x"] + 14 * math.sin(2 * math.pi * (t + b["ph"]))
            al = min(1.0, p / .15, (1 - p) / .15)
            key = (b["r"], b["c"])
            dots.setdefault(key, soft_dot(b["r"], b["c"], b["a"]))
            sp = dots[key].copy()
            sp.putalpha(sp.getchannel("A").point(lambda v, al=al: int(v * al)))
            img.alpha_composite(sp, (int(x - sp.width / 2), int(y - sp.height / 2)))
        img.alpha_composite(tr)
        img.alpha_composite(fg)
        cp, pos = couple(t)
        img.alpha_composite(cp, pos)
        # glowing heart + rising hearts
        rgb = img.convert("RGB")
        rgb = ImageChops.add(rgb, light_heart(t, COUPLE_X - 13, 178))
        img = rgb.convert("RGBA")
        for h in hearts:
            p = (h["p0"] - t) % 1.0
            y = 235 * (1 - p) + 18
            x = h["x"] + h["sway"] * math.sin(2 * math.pi * (t + h["ph"]))
            al = min(1.0, p / .12, (1 - p) / .25)
            spr = fx.heart_sprite(h["col"], h["size"]).copy()
            spr.putalpha(spr.getchannel("A").point(lambda v, al=al: int(v * al)))
            img.alpha_composite(spr, (int(x - spr.width / 2), int(y - spr.height / 2)))
        for pt in petals:                                                  # sakura petals
            p = (pt["p0"] - pt["loops"] * t) % 1.0
            y = (H + 40) * (1 - p) - 20
            x = pt["x"] + pt["amp"] * math.sin(2 * math.pi * (t + pt["ph"]))
            sp = PETAL.resize((max(3, int(12 * pt["sz"])),) * 2, Image.BILINEAR).rotate(pt["a0"] + 360 * pt["spin"] * t, expand=True)
            sp.putalpha(sp.getchannel("A").point(lambda v: int(v * .92)))
            img.alpha_composite(sp, (int(x - sp.width / 2), int(y - sp.height / 2)))
        # bloom, vignette, tiny grade
        arr = np.asarray(img.convert("RGB"), np.float32)
        bright = Image.fromarray(np.clip((arr - 225) * 2.6, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(10))
        arr = np.clip(arr + np.asarray(bright, np.float32) * 0.5, 0, 255)
        arr = np.clip((arr - 128) * 1.06 + 128, 0, 255) * VIGNETTE
        frames.append(Image.fromarray(arr.astype(np.uint8)))
    return frames


def main(argv):
    out = Path(argv[0]) if argv else ROOT / "assets" / "scenes" / "loading.mp4"
    ffmpeg = fx.find_ffmpeg()
    if not ffmpeg:
        raise SystemExit("ffmpeg is required")
    frames = build()
    fx.frames_to_mp4(frames, str(out), FPS, ffmpeg, crf=24)
    frames[20].save(out.with_suffix(".preview.png"))
    print(out, f"{out.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main(sys.argv[1:])
