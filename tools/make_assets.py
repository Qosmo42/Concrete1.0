"""Generate every image asset as a STATIC picture (no gif / mp4):

    assets/scenes/<key>.jpg      one image card per screen (welcome, help, stats ...)
    assets/scenes/loader_1..8.jpg  the progress-ring images of the loading screen
    assets/cards/<key>_bg|fg.png   the layers of the result card

    python tools/make_assets.py            # regenerate everything
    python tools/make_assets.py lovers     # only some scenes
    python tools/make_assets.py loader     # only the loading images

Deterministic: running it twice gives the same files. Needs numpy (see requirements-dev.txt).
"""
from __future__ import annotations

import math
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from PIL import Image, ImageDraw, ImageFilter  # noqa: E402

from flames_bot import art, cards, fx  # noqa: E402
from flames_bot.art import font, mix  # noqa: E402

SCENES = ROOT / "assets" / "scenes"
CARDS = ROOT / "assets" / "cards"
CATEGORY_SCENES = ["friends", "lovers", "affection", "marriage", "enemies", "siblings"]
SCREEN_SCENES = ["welcome", "play", "first", "second", "help", "about", "daily", "stats"] + CATEGORY_SCENES
CARD_SIZE = (540, 676)
SCENE_SIZE = 960
PULSE_Y = {"welcome": 0.265, "play": 0.265, "lovers": 0.265, "marriage": 0.27, "affection": 0.27}


def specs_for(key: str, count: int = 13):
    specs = fx.default_hearts(art.THEMES[key].seed, count=count, avoid=None)
    if key in PULSE_Y:
        specs.append(fx.HeartSpec(x=0.5, p0=0, size=58, loops=1, sway=0, color0=0.0, fixed_y=PULSE_Y[key]))
    return specs


def build_scene(key: str) -> Path:
    bg, fg = art.render_layers(key, SCENE_SIZE, SCENE_SIZE)
    frame = fx.build_frames(bg, fg, specs_for(key), 1)[0]          # hearts frozen behind the characters
    out = SCENES / f"{key}.jpg"
    frame.convert("RGB").save(out, quality=90, optimize=True, progressive=True)
    return out


def build_card_layers(key: str) -> None:
    bg, fg = art.render_layers(key, *CARD_SIZE, card=True, title=False)
    bg.convert("RGB").save(CARDS / f"{key}_bg.png", optimize=True)
    fg.save(CARDS / f"{key}_fg.png", optimize=True)


# ----------------------------------------------------------------------------- loading images
def _gradient(size: int, c0, c1) -> Image.Image:
    """Soft diagonal gradient, built small and scaled up (smooth, cheap)."""
    n = 64
    im = Image.new("RGB", (n, n))
    px = im.load()
    for y in range(n):
        for x in range(n):
            px[x, y] = mix(c0, c1, (x + y) / (2 * n - 2))
    return im.resize((size, size), Image.BICUBIC)


def build_loader(index: int, pct: int, size: int = SCENE_SIZE) -> Path:
    """Clean progress-ring card: gradient backdrop, glass disc, gradient ring, big percentage."""
    ss = 2
    S = size * ss
    cx = cy = S / 2
    pink, violet, deep = (255, 122, 178), (150, 110, 235), (74, 40, 120)

    base = _gradient(S, (255, 214, 232), (196, 176, 250)).convert("RGBA")
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    for (x, y, r, col, a) in ((0.16, 0.18, 0.20, (255, 255, 255), 120), (0.86, 0.80, 0.26, (255, 160, 205), 110),
                              (0.82, 0.14, 0.12, (190, 170, 255), 130), (0.12, 0.84, 0.14, (255, 230, 170), 110)):
        gd.ellipse([S * (x - r), S * (y - r), S * (x + r), S * (y + r)], fill=col + (a,))
    base.alpha_composite(glow.filter(ImageFilter.GaussianBlur(S * 0.035)))

    # glass disc with a soft shadow
    R = S * 0.245
    sh = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(sh).ellipse([cx - R, cy - R + S * 0.018, cx + R, cy + R + S * 0.018], fill=(110, 60, 150, 90))
    base.alpha_composite(sh.filter(ImageFilter.GaussianBlur(S * 0.02)))
    d = ImageDraw.Draw(base, "RGBA")
    d.ellipse([cx - R, cy - R, cx + R, cy + R], fill=(255, 255, 255, 238))

    # ring: track + gradient progress arc with round caps
    rr, wd = S * 0.31, S * 0.032
    d.ellipse([cx - rr - wd / 2, cy - rr - wd / 2, cx + rr + wd / 2, cy + rr + wd / 2], outline=(255, 255, 255, 150), width=int(wd))
    steps = max(2, int(360 * pct / 100 * 2))
    sweep = 360.0 * pct / 100

    def point(a_deg: float):
        a = math.radians(a_deg - 90)
        return cx + rr * math.cos(a), cy + rr * math.sin(a)

    for k in range(steps):
        a0, a1 = sweep * k / steps, sweep * (k + 1) / steps + 0.6
        col = mix(pink, violet, (a0 / 360.0) if pct < 100 else (a0 / 360.0))
        d.arc([cx - rr, cy - rr, cx + rr, cy + rr], a0 - 90, a1 - 90, fill=col + (255,), width=int(wd))
    for a, col in ((0.0, pink), (sweep, mix(pink, violet, sweep / 360.0))):
        x, y = point(a)
        d.ellipse([x - wd / 2, y - wd / 2, x + wd / 2, y + wd / 2], fill=col + (255,))
    if pct < 100:                                    # glowing dot at the tip of the arc
        x, y = point(sweep)
        d.ellipse([x - wd * 0.22, y - wd * 0.22, x + wd * 0.22, y + wd * 0.22], fill=(255, 255, 255, 255))

    # texts
    d.text((cx, cy - S * 0.01), f"{pct}%", font=font("Poppins-Bold.ttf", int(S * 0.125)), fill=deep, anchor="mm")
    d.text((cx, cy + S * 0.095), "ANALYZING" if pct < 100 else "READY", font=font("Poppins-Medium.ttf", int(S * 0.026)),
           fill=mix(violet, deep, 0.3), anchor="mm")
    d.text((cx, S * 0.095), "FLAMES", font=font("Pacifico-Regular.ttf", int(S * 0.085)), fill=(255, 255, 255, 255),
           anchor="mm", stroke_width=int(S * 0.004), stroke_fill=mix(pink, violet, 0.5) + (255,))
    d.text((cx, S * 0.905), "LOVE CALCULATOR", font=font("Poppins-Medium.ttf", int(S * 0.027)), fill=(255, 255, 255, 235), anchor="mm")

    # three small coloured hearts on top of the disc (static accents)
    for dx, col in ((-0.06, (255, 92, 150)), (0.0, (255, 160, 60)), (0.06, (150, 100, 230))):
        spr = fx.heart_sprite(col, int(S * 0.03))
        base.alpha_composite(spr, (int(cx + dx * S - spr.width / 2), int(cy - S * 0.135 - spr.height / 2)))

    out = SCENES / f"loader_{index}.jpg"
    base.convert("RGB").resize((size, size), Image.LANCZOS).save(out, quality=92, optimize=True, progressive=True)
    return out


def main(argv):
    SCENES.mkdir(parents=True, exist_ok=True)
    CARDS.mkdir(parents=True, exist_ok=True)
    wanted = argv or SCREEN_SCENES + ["loader"]
    for key in wanted:
        t = time.time()
        if key == "loader":
            outs = [build_loader(i + 1, p) for i, p in enumerate(cards.LOADER_PCTS)]
            print(f"loader     {len(outs)} images  {time.time() - t:4.1f}s")
            continue
        p = build_scene(key)
        if key in CATEGORY_SCENES:
            build_card_layers(key)
        print(f"{key:10s} {p.stat().st_size / 1024:7.0f} KB  {time.time() - t:4.1f}s")


if __name__ == "__main__":
    main(sys.argv[1:])
