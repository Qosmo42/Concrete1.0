"""Turn the report's PDF export into the README screenshots.

    python -I scripts/model/pdf_to_screenshots.py <exported.pdf> [--width 1920]

Export first: build the report with a drill-through operator preset, so the
operator statement page is visible and has data, then in Power BI Desktop use
File > Export > Export to PDF:

    python -I scripts/model/build_report.py --drill-operator "RRP OPERATING LLC"

The PDF holds only the report pages (no ribbon, panes or tips), one page per
report page in report order. Each becomes screenshots/<name>.png through
pdftoppm (poppler; MiKTeX and most TeX installs ship it), cropped to the page
with Pillow. Desktop prints the canvas as it is on screen, so close any
notification bar over the canvas before exporting. Rebuild the report with no
options afterwards, so the committed version opens on the overview with an
empty drill-through filter.
"""
import argparse
import pathlib
import shutil
import subprocess
import tempfile

from PIL import Image, ImageChops

ROOT = pathlib.Path(__file__).resolve().parents[2]
NAMES = ["overview", "operator-statement", "data-quality"]
PAD = 16


def crop_to_page(path):
    """Drop the white margin Desktop prints around the page."""
    im = Image.open(path).convert("RGB")
    diff = ImageChops.difference(im, Image.new("RGB", im.size, (255, 255, 255)))
    box = diff.point(lambda v: 255 if v > 8 else 0).getbbox()
    if box:
        left, top, right, bottom = box
        im = im.crop((max(left - PAD, 0), max(top - PAD, 0),
                      min(right + PAD, im.width), min(bottom + PAD, im.height)))
    im.save(path, optimize=True)
    return im.size


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf", type=pathlib.Path)
    ap.add_argument("--width", type=int, default=1920, help="output width in pixels")
    args = ap.parse_args()
    tool = shutil.which("pdftoppm")
    if not tool:
        raise SystemExit("pdftoppm not found on PATH")
    out = ROOT / "screenshots"
    out.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run([tool, "-png", "-scale-to-x", str(args.width), "-scale-to-y", "-1",
                        str(args.pdf), str(pathlib.Path(tmp) / "page")], check=True)
        pages = sorted(pathlib.Path(tmp).glob("page-*.png"))
        if len(pages) != len(NAMES):
            raise SystemExit(f"expected {len(NAMES)} pages in the PDF, found {len(pages)}")
        for src, name in zip(pages, NAMES):
            dst = out / f"{name}.png"
            shutil.copyfile(src, dst)
            w, h = crop_to_page(dst)
            print(f"wrote {dst.relative_to(ROOT)} ({w} x {h})")


if __name__ == "__main__":
    main()
