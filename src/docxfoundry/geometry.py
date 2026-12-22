"""PDF body coordinates in millimetres, from the top-left of the cropped sheet."""

from pypdfium2 import raw

POINT = 25.4 / 72


def body_bounds(page, layout, number):
    width, height = page.get_size()
    left = layout.origin(number)
    right = width * POINT - (
        layout.left + layout.gutter if layout.binding == "mirror" and number % 2 == 0 else layout.right
    )
    return left, layout.top, right, height * POINT - layout.bottom


def rectangles(page):
    """Yield object bounds in displayed coordinates, with crop and rotation applied."""
    x0, y0, x1, y1 = page.get_bbox()
    rotation = page.get_rotation()
    kinds = {
        raw.FPDF_PAGEOBJ_TEXT: "text",
        raw.FPDF_PAGEOBJ_IMAGE: "image",
        raw.FPDF_PAGEOBJ_PATH: "path",
        raw.FPDF_PAGEOBJ_FORM: "form",
    }
    for obj in page.get_objects(max_depth=1):
        if obj.type not in kinds:
            continue
        a, b, c, d = obj.get_bounds()
        a, c = max(a, x0), min(c, x1)
        b, d = max(b, y0), min(d, y1)
        if a >= c or b >= d:
            continue
        if rotation == 90:
            coords = (b - y0, a - x0, d - y0, c - x0)
        elif rotation == 180:
            coords = (x1 - c, b - y0, x1 - a, d - y0)
        elif rotation == 270:
            coords = (y1 - d, x1 - c, y1 - b, x1 - a)
        else:
            coords = (a - x0, y1 - d, c - x0, y1 - b)
        rect = [round(v * POINT, 2) for v in coords]
        yield obj, kinds[obj.type], rect


def overflows(page, box, tolerance):
    """Report the outermost visible candidate on each side of the writing area."""
    left, top, right, bottom = box
    width, height = (v * POINT for v in page.get_size())
    worst = {}
    for _, kind, rect in rectangles(page):
        x, y, r, z = rect
        if z <= top or y >= bottom:
            continue
        if max(x, y, width - r, height - z) <= tolerance:
            continue
        for side, limit, value, distance in (
            ("left", left, x, left - x),
            ("top", top, y, top - y),
            ("right", right, r, r - right),
            ("bottom", bottom, z, z - bottom),
        ):
            if distance <= tolerance or (side in worst and worst[side]["overrun_mm"] >= distance):
                continue
            worst[side] = dict(
                code="bounds." + side,
                expected=round(limit, 2),
                actual=value,
                overrun_mm=round(distance, 2),
                box_mm=rect,
                kind=kind,
            )
    return list(worst.values())
