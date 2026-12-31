"""Build every declauded badge file from one description of the badge.

Writes the SVGs, then renders each to PNG with headless Chrome and converts the PNGs
to WebP (and the icon to ``favicon.ico``) with Pillow.

    uv run --with pillow python build.py
"""

from __future__ import annotations

import math
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).parent
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
FONT = "Verdana,Geneva,DejaVu Sans,sans-serif"

GOLD = "#f0b429"
INK = "#0d1117"
DARK = "#24292f"
LIGHT = "#eaeef2"
WHITE = "#ffffff"

# Ray lengths of the starburst, in units of the 20px-high badge.
RAYS = (5.0, 4.3, 4.9, 4.2, 5.0, 4.4, 4.8, 4.2, 5.0, 4.3, 4.9)


def symbol(cx: float, cy: float, k: float, ink: str = INK, ground: str = GOLD) -> str:
    """The struck-through starburst, centred on (cx, cy) and scaled by k."""
    rays = []
    for i, length in enumerate(RAYS):
        angle = -math.pi / 2 + 2 * math.pi * i / len(RAYS) + 0.12
        x, y = math.cos(angle), math.sin(angle)
        rays.append(
            f"M{cx + k * x:.2f} {cy + k * y:.2f}L{cx + k * length * x:.2f} {cy + k * length * y:.2f}"
        )
    d = 5.3 * k
    slash = f"M{cx - d:.2f} {cy + d:.2f}l{2 * d:.2f} {-2 * d:.2f}"
    return (
        '  <g fill="none" stroke-linecap="round">\n'
        f'    <path d="{"".join(rays)}" stroke="{ink}" stroke-width="{1.25 * k:.2f}"/>\n'
        f'    <circle cx="{cx}" cy="{cy}" r="{7.6 * k:.2f}" stroke="{ink}" stroke-width="{1.5 * k:.2f}"/>\n'
        f'    <path d="{slash}" stroke="{ground}" stroke-width="{3.6 * k:.2f}"/>\n'
        f'    <path d="{slash}" stroke="{ink}" stroke-width="{1.6 * k:.2f}"/>\n'
        "  </g>\n"
    )


def badge(
    *,
    width: int,
    height: int,
    tile: int,
    radius: float,
    field: str,
    text_fill: str,
    label: str,
    font_size: int,
    text_length: int,
    baseline: float,
    bold: bool = False,
    spacing: float = 0,
) -> str:
    k = height / 20
    weight = ' font-weight="bold"' if bold else ""
    tracking = f' letter-spacing="{spacing}"' if spacing else ""
    text_x = tile + (width - tile) / 2
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
        f'viewBox="0 0 {width} {height}" role="img" aria-label="declauded">\n'
        "  <title>declauded</title>\n"
        f'  <clipPath id="r"><rect width="{width}" height="{height}" rx="{radius}"/></clipPath>\n'
        '  <g clip-path="url(#r)">\n'
        f'    <rect width="{tile}" height="{height}" fill="{GOLD}"/>\n'
        f'    <rect x="{tile}" width="{width - tile}" height="{height}" fill="{field}"/>\n'
        "  </g>\n"
        + symbol(tile / 2, height / 2, k)
        + f'  <text x="{text_x:g}" y="{baseline:g}" fill="{text_fill}" font-family="{FONT}" '
        f'font-size="{font_size}"{weight}{tracking} text-anchor="middle" '
        f'textLength="{text_length}" lengthAdjust="spacingAndGlyphs">{label}</text>\n'
        "</svg>\n"
    )


def icon(size: int = 64) -> str:
    k = size / 20
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" '
        f'viewBox="0 0 {size} {size}" role="img" aria-label="declauded">\n'
        "  <title>declauded</title>\n"
        f'  <rect width="{size}" height="{size}" rx="{size * 0.1875:g}" fill="{GOLD}"/>\n'
        + symbol(size / 2, size / 2, k)
        + "</svg>\n"
    )


SMALL = dict(width=94, height=20, tile=24, label="declauded", font_size=11, text_length=58, baseline=14)
LARGE = dict(
    width=134, height=28, tile=34, label="DECLAUDED", font_size=10, text_length=80,
    baseline=18, bold=True, spacing=1.2,
)  # fmt: skip

BADGES = {
    "declauded": badge(**SMALL, radius=3, field=DARK, text_fill=WHITE),
    "declauded-flat-square": badge(**SMALL, radius=0, field=DARK, text_fill=WHITE),
    "declauded-light": badge(**SMALL, radius=3, field=LIGHT, text_fill=DARK),
    "declauded-large": badge(**LARGE, radius=4, field=DARK, text_fill=WHITE),
    "declauded-large-light": badge(**LARGE, radius=4, field=LIGHT, text_fill=DARK),
}
BADGE_SCALES = (1, 2, 4)
ICON_SIZES = (32, 64, 128, 256, 512)
FAVICON_SIZES = (16, 32, 48)


def render(svg: Path, width: int, height: int, scale: float, out: Path) -> None:
    """Render an SVG to a transparent PNG of width*scale by height*scale pixels."""
    with tempfile.TemporaryDirectory() as tmp:
        page = Path(tmp) / "page.html"
        shot = Path(tmp) / "shot.png"
        page.write_text(
            '<body style="margin:0;background:transparent">'
            f'<img src="{svg.resolve().as_uri()}" width="{width}" height="{height}" '
            'style="display:block"></body>'
        )
        # Headless Chrome on macOS never lays out narrower than 500px, so shoot a
        # larger window and crop to the badge.
        subprocess.run(
            [
                CHROME, "--headless", "--hide-scrollbars",
                "--default-background-color=00000000",
                f"--force-device-scale-factor={scale}",
                f"--window-size={max(600, width + 10)},{max(200, height + 10)}",
                f"--screenshot={shot}", page.as_uri(),
            ],
            check=True, capture_output=True,
        )  # fmt: skip
        with Image.open(shot) as image:
            image.crop((0, 0, round(width * scale), round(height * scale))).save(out, optimize=True)


def main() -> None:
    for name in ("svg", "png", "webp", "icon"):
        shutil.rmtree(ROOT / name, ignore_errors=True)
        (ROOT / name).mkdir()

    for name, svg in BADGES.items():
        path = ROOT / "svg" / f"{name}.svg"
        path.write_text(svg)
        width, height = (134, 28) if "large" in name else (94, 20)
        for scale in BADGE_SCALES:
            suffix = "" if scale == 1 else f"-{scale}x"
            png = ROOT / "png" / f"{name}{suffix}.png"
            render(path, width, height, scale, png)
            with Image.open(png) as image:
                image.save(ROOT / "webp" / f"{name}{suffix}.webp", lossless=True)

    # The two addresses the README hands out stay at the repository root.
    for name in ("declauded", "declauded-large"):
        shutil.copy2(ROOT / "svg" / f"{name}.svg", ROOT / f"{name}.svg")

    icon_svg = ROOT / "icon" / "declauded-icon.svg"
    icon_svg.write_text(icon())
    for size in ICON_SIZES:
        png = ROOT / "icon" / f"declauded-icon-{size}.png"
        render(icon_svg, 64, 64, size / 64, png)
        with Image.open(png) as image:
            image.save(ROOT / "icon" / f"declauded-icon-{size}.webp", lossless=True)
    with Image.open(ROOT / "icon" / "declauded-icon-256.png") as image:
        image.save(ROOT / "icon" / "favicon.ico", sizes=[(s, s) for s in FAVICON_SIZES])


if __name__ == "__main__":
    main()
