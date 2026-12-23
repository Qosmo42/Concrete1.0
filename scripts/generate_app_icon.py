"""Generate the custom AudioFlow application icon (`assets/audioflow.ico` and `assets/audioflow.png`)."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

# AudioFlow v0.7 dark UI palette
BG_OUTER = (15, 20, 27, 255)  # #0F141B
BG_INNER = (23, 31, 42, 255)  # #171F2A
BORDER = (36, 48, 65, 255)  # #243041
BLUE_MAIN = (37, 99, 235, 255)  # #2563EB
BLUE_LIGHT = (59, 130, 246, 255)  # #3B82F6
GREEN_DOT = (34, 197, 94, 255)  # #22C55E
GREEN_RING = (15, 20, 27, 255)  # cutout ring around status dot

ICO_SIZES = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]


def render_icon(size: int = 512) -> Image.Image:
    """Render the AudioFlow dark rounded-square icon with 5-bar blue waveform and green pulse dot."""
    scale = 2
    canvas_size = size * scale
    img = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Outer rounded square tile
    pad = int(canvas_size * 0.04)
    radius = int(canvas_size * 0.22)
    draw.rounded_rectangle(
        (pad, pad, canvas_size - pad, canvas_size - pad),
        radius=radius,
        fill=BG_OUTER,
        outline=BORDER,
        width=max(2, int(canvas_size * 0.022)),
    )

    # Subtle inner elevated panel
    inner_pad = int(canvas_size * 0.11)
    inner_radius = int(canvas_size * 0.16)
    draw.rounded_rectangle(
        (inner_pad, inner_pad, canvas_size - inner_pad, canvas_size - inner_pad),
        radius=inner_radius,
        fill=BG_INNER,
    )

    # Centered 5-bar waveform emblem
    center_y = canvas_size // 2 + int(canvas_size * 0.01)
    bar_heights = [0.22, 0.44, 0.62, 0.40, 0.24]
    bar_width = int(canvas_size * 0.088)
    bar_gap = int(canvas_size * 0.056)
    total_w = len(bar_heights) * bar_width + (len(bar_heights) - 1) * bar_gap
    start_x = (canvas_size - total_w) // 2

    for idx, height_ratio in enumerate(bar_heights):
        x0 = start_x + idx * (bar_width + bar_gap)
        x1 = x0 + bar_width
        half_h = int((canvas_size * height_ratio) / 2)
        y0 = center_y - half_h
        y1 = center_y + half_h
        color = BLUE_LIGHT if idx == 2 else BLUE_MAIN
        draw.rounded_rectangle((x0, y0, x1, y1), radius=bar_width // 2, fill=color)

    # Green status pulse dot at upper-right
    dot_r = int(canvas_size * 0.072)
    ring_r = int(canvas_size * 0.102)
    dot_cx = int(canvas_size * 0.77)
    dot_cy = int(canvas_size * 0.23)
    draw.ellipse((dot_cx - ring_r, dot_cy - ring_r, dot_cx + ring_r, dot_cy + ring_r), fill=GREEN_RING)
    draw.ellipse((dot_cx - dot_r, dot_cy - dot_r, dot_cx + dot_r, dot_cy + dot_r), fill=GREEN_DOT)

    return img.resize((size, size), Image.Resampling.LANCZOS)


def generate_icons(assets_dir: Path | None = None) -> tuple[Path, Path]:
    """Generate `audioflow.png` (256x256) and multi-size `audioflow.ico` in `assets_dir`."""
    target_dir = assets_dir or (Path(__file__).resolve().parents[1] / "assets")
    target_dir.mkdir(parents=True, exist_ok=True)

    master = render_icon(512)
    png_path = target_dir / "audioflow.png"
    ico_path = target_dir / "audioflow.ico"

    png_img = master.resize((256, 256), Image.Resampling.LANCZOS)
    png_img.save(png_path, format="PNG")
    master.save(ico_path, format="ICO", sizes=ICO_SIZES)
    return png_path, ico_path


def main() -> int:
    png_path, ico_path = generate_icons()
    print(f"Generated {png_path} and {ico_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
