"""Draws the extension icon at every size Chrome needs: python scripts/make_icons.py (needs Pillow)."""
from pathlib import Path
from PIL import Image, ImageDraw

S = 1024  # drawn big, then scaled down so small sizes stay smooth
OUT = Path(__file__).resolve().parent.parent / "icons"


def draw():
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    # Rounded square, red gradient top -> bottom
    grad = Image.new("RGBA", (S, S))
    gd = ImageDraw.Draw(grad)
    top, bottom = (255, 104, 92), (198, 34, 52)
    for y in range(S):
        t = y / (S - 1)
        gd.line([(0, y), (S, y)], fill=tuple(round(a + (b - a) * t) for a, b in zip(top, bottom)) + (255,))
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([40, 40, S - 40, S - 40], radius=230, fill=255)
    img.paste(grad, (0, 0), mask)

    d = ImageDraw.Draw(img)
    # "Click" rays around the cursor tip
    tip = (400, 340)
    for (dx, dy) in [(-1, -1), (0, -1.25), (-1.25, 0)]:
        x1, y1 = tip[0] + dx * 85, tip[1] + dy * 85
        x2, y2 = tip[0] + dx * 175, tip[1] + dy * 175
        d.line([(x1, y1), (x2, y2)], fill=(255, 255, 255, 235), width=56)
        for (x, y) in [(x1, y1), (x2, y2)]:
            d.ellipse([x - 28, y - 28, x + 28, y + 28], fill=(255, 255, 255, 235))
    # Mouse pointer with a dark outline
    arrow = [(400, 340), (400, 820), (515, 710), (590, 870), (675, 832), (600, 672), (760, 672)]
    d.line(arrow + arrow[:2], fill=(60, 10, 24, 255), width=64, joint="curve")  # outline: half of it shows outside
    d.polygon(arrow, fill=(255, 255, 255, 255))
    # Record dot
    d.ellipse([690, 170, 870, 350], fill=(255, 255, 255, 255))
    d.ellipse([730, 210, 830, 310], fill=(198, 34, 52, 255))
    return img


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    big = draw()
    for size in (16, 32, 48, 128, 512):
        big.resize((size, size), Image.LANCZOS).save(OUT / f"icon{size}.png")
    print("icons written to", OUT)
