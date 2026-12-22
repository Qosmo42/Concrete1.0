"""Set-of-Mark image and text views share the Portal's original node IDs."""

import json
from io import BytesIO

from PIL import Image, ImageDraw, ImageFont

from .protocol import ObserveResult, UiNode


def project_bounds(
    bounds: list[int], screen_size: tuple[int, int], image_size: tuple[int, int]
) -> tuple[int, int, int, int]:
    """Map Android's half-open rectangle to clipped, half-open image bounds."""
    left, top, right, bottom = bounds
    width, height = image_size
    sx, sy = width / screen_size[0], height / screen_size[1]
    return (
        max(0, min(width, round(left * sx))),
        max(0, min(height, round(top * sy))),
        max(0, min(width, round(right * sx))),
        max(0, min(height, round(bottom * sy))),
    )


def annotate_screenshot(
    jpeg_bytes: bytes, nodes: list[UiNode], screen_size: tuple[int, int]
) -> bytes:
    font = ImageFont.load_default(size=13)
    with Image.open(BytesIO(jpeg_bytes)) as source, source.convert("RGB") as image:
        draw = ImageDraw.Draw(image, "RGBA")
        for node in nodes:
            if not (
                node.clickable or node.editable or node.scrollable or node.checkable
            ):
                continue
            x, y, right, bottom = project_bounds(node.bounds, screen_size, image.size)
            if right <= x or bottom <= y:
                continue
            draw.rectangle(
                (x, y, right - 1, bottom - 1), outline=(0, 113, 231, 160), width=2
            )
            label = f"[{node.id}]"
            left, top, r, b = font.getbbox(label)
            w, h = r - left + 10, b - top + 6
            # Use the space just above the element to keep its center readable.
            bx, by = max(0, min(x, image.width - w)), max(0, y - h)
            draw.rounded_rectangle(
                (bx, by, bx + w - 1, by + h - 1),
                radius=h // 2,
                fill="#082B62",
                outline="white",
            )
            draw.text((bx + 5 - left, by + 3 - top), label, font=font, fill="white")
        output = BytesIO()
        image.save(output, "JPEG", quality=84)
        return output.getvalue()


def format_semantic_tree(obs: ObserveResult) -> str:
    keyboard = "on" if obs.keyboard_visible else "off"
    lines = [f"{obs.package_name}/{obs.activity_name} keyboard={keyboard}"]
    for node in obs.nodes:
        label = json.dumps(node.text or node.desc or node.hint, ensure_ascii=False)
        flags = [
            name
            for name, active in (
                ("tap", node.clickable),
                ("edit", node.editable),
                ("scroll", node.scrollable),
                ("check", node.checkable),
                ("checked", node.checked),
                ("focus", node.focused),
                ("selected", node.selected),
                ("disabled", not node.enabled),
            )
            if active
        ]
        bounds = ",".join(map(str, node.bounds))
        lines.append(f"[{node.id}] {node.role} {label} ({','.join(flags)}) [{bounds}]")
    return "\n".join(lines)
