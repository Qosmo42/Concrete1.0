"""Draw the Vento v1 brand icon: round wall vent, fan blades, in/out arrows."""
import math
import sys

import cairocffi as cairo


def draw(size: int, dark: bool, path: str) -> None:
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    c = cairo.Context(s)
    c.scale(size / 256, size / 256)
    cx, cy = 116, 128

    ring = (0.85, 0.90, 0.95) if dark else (0.13, 0.25, 0.36)
    blade = (0.36, 0.78, 0.86) if dark else (0.10, 0.55, 0.66)
    warm = (0.98, 0.55, 0.30)
    cool = (0.36, 0.70, 1.00) if dark else (0.20, 0.50, 0.90)

    # outer vent ring
    c.set_line_width(14)
    c.set_source_rgb(*ring)
    c.arc(cx, cy, 84, 0, 2 * math.pi)
    c.stroke()

    # fan blades
    c.set_source_rgb(*blade)
    for i in range(5):
        a = i * 2 * math.pi / 5
        c.save()
        c.translate(cx, cy)
        c.rotate(a)
        c.move_to(0, -12)
        c.curve_to(30, -36, 26, -66, 4, -66)
        c.curve_to(-12, -52, -14, -26, 0, -12)
        c.close_path()
        c.fill()
        c.restore()

    # hub
    c.set_source_rgb(*ring)
    c.arc(cx, cy, 14, 0, 2 * math.pi)
    c.fill()

    # two arrows: warm out (top), cool in (bottom), showing heat recovery
    def arrow(y, direction, colour):
        c.set_source_rgb(*colour)
        c.set_line_width(12)
        c.set_line_cap(cairo.LINE_CAP_ROUND)
        x0, x1 = (150, 244) if direction > 0 else (244, 150)
        c.move_to(x0, y)
        c.line_to(x1 - 14 * direction, y)
        c.stroke()
        c.move_to(x1, y)
        c.line_to(x1 - 24 * direction, y - 16)
        c.line_to(x1 - 24 * direction, y + 16)
        c.close_path()
        c.fill()

    # shift arrows left so they sit on the ring edge without clipping
    arrow(26, 1, warm)
    arrow(230, -1, cool)

    s.write_to_png(path)


out = sys.argv[1]
for size, suffix in ((256, ""), (512, "@2x")):
    draw(size, False, f"{out}/icon{suffix}.png")
    draw(size, True, f"{out}/dark_icon{suffix}.png")
