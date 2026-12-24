#!/usr/bin/env python3
"""raw/ -> assets/ : one shared print grade for every source, plus photomontage cut-outs.

    $LIB/.venv/bin/python tools/prep.py [photos|cuts|sheet|all]     (numpy, pillow, scipy; onnxruntime for cuts)

Grade ("constructivist print", from the style): luminance -> percentile stretch -> S-curve ->
mapped between warm ink #141210 and paper #EDE4D0, so red #D52B1E sits on top as the only colour.
Photographs 0.8/99.4 + s 0.32; engravings and documents keep their paper (s 0.18).
"""
import sys, json
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter, ImageDraw

HERE = Path(__file__).resolve().parent.parent
RAW, OUT = HERE / "raw", HERE / "assets"
OUT.mkdir(exist_ok=True)
INK = np.array([20, 18, 16], np.float32)
PAPER = np.array([237, 228, 208], np.float32)


def tone(x, s=0.32):
    return np.clip(x + s * (x - 0.5) * (1 - np.abs(2 * x - 1)) * 2, 0, 1)


def duo(g):
    return (INK + (PAPER - INK) * g[..., None]).astype(np.uint8)


def grade_arr(a, lo=0.8, hi=99.4, s=0.32):
    p = np.percentile(a, [lo, hi])
    return tone(np.clip((a - p[0]) / max(1, p[1] - p[0]), 0, 1), s)


def grade(im, **k):
    return Image.fromarray(duo(grade_arr(np.asarray(im.convert("L"), np.float32), **k)), "RGB")


DOCS = {"pit1871", "pit1872", "whims", "wash1888", "routes", "dbcm1902"}   # engravings, prints, a document
CROP = {  # trim borders / captions (fractions l,t,r,b), chosen from the contact sheet
}


def find(stem):
    c = sorted(RAW.glob(stem + ".*"))
    return c[0] if c else None


def photos():
    for f in sorted(RAW.iterdir()):
        k = f.stem
        im = Image.open(f)
        if im.mode in ("RGBA", "LA", "P"):
            bg = Image.new("RGB", im.size, (255, 255, 255)); im = im.convert("RGBA"); bg.paste(im, mask=im.split()[-1]); im = bg
        if k in CROP:
            l, t, r, b = CROP[k]; W, H = im.size; im = im.crop((int(l * W), int(t * H), int(r * W), int(b * H)))
        im.thumbnail((2400, 2400), Image.LANCZOS)
        if min(im.size) < 900:     # small scans: up-res once with Lanczos, then a light unsharp, so windows stay crisp
            s = 900 / min(im.size); im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS).filter(ImageFilter.UnsharpMask(2, 60, 2))
        g = grade(im, lo=0.5, hi=99.0, s=0.18) if k in DOCS else grade(im)
        g.save(OUT / f"{k}.jpg", quality=88)
        print("graded", k, g.size)


# ----------------------------------------------------------------------------- cut-outs
U2 = Path.home() / ".rembg/models/u2net_human_seg/u2net_human_seg.onnx"
_sess = None


def human_mask(im):
    global _sess
    import onnxruntime as ort
    if _sess is None:
        _sess = ort.InferenceSession(str(U2), providers=["CPUExecutionProvider"])
    x = np.asarray(im.convert("RGB").resize((320, 320), Image.LANCZOS), np.float32) / 255.0
    x = ((x - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]).transpose(2, 0, 1)[None].astype(np.float32)
    m = _sess.run(None, {_sess.get_inputs()[0].name: x})[0][0, 0]
    m = (m - m.min()) / max(1e-6, m.max() - m.min())
    return np.asarray(Image.fromarray((m * 255).astype(np.uint8)).resize(im.size, Image.BICUBIC), np.float32) / 255


def finish_cut(im, mk, name, border=7):
    from scipy import ndimage
    lab, n = ndimage.label(np.asarray(mk) > 127)
    if n > 1:
        sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
        mk = Image.fromarray(((lab == 1 + int(np.argmax(sizes))) * 255).astype(np.uint8))
    a_in = np.asarray(mk.filter(ImageFilter.GaussianBlur(1.0)), np.float32) / 255
    a_out = np.asarray(mk.filter(ImageFilter.MaxFilter(2 * border + 1)).filter(ImageFilter.GaussianBlur(0.8)), np.float32) / 255
    g = np.asarray(grade(im), np.float32)
    rgb = g * a_in[..., None] + PAPER * (1 - a_in[..., None])          # scissor border = paper
    rgba = np.dstack([rgb, a_out * 255]).astype(np.uint8)
    ys, xs = np.nonzero(a_out > 0.02)
    Image.fromarray(rgba, "RGBA").crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)).save(OUT / f"cut_{name}.png")
    print("cut", name)


CUTS = [  # (raw stem, name, crop box l,t,r,b as fractions)
    ("bride47", "bride", (0.0, 0.0, 1.0, 1.0)),
    ("jackson", "couple", (0.0, 0.0, 1.0, 1.0)),
    ("wed47e", "couple2", (0.0, 0.0, 1.0, 1.0)),
]


def cuts():
    for stem, name, box in CUTS:
        f = find(stem)
        if not f: continue
        im = Image.open(f).convert("RGB"); W, H = im.size
        im = im.crop((int(box[0] * W), int(box[1] * H), int(box[2] * W), int(box[3] * H)))
        m = human_mask(im)
        finish_cut(im, Image.fromarray(((m > .5) * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5)), name)


def sheet():
    fs = sorted(OUT.glob("*.jpg")); n = len(fs); cols = 6; cw, ch = 320, 240
    S = Image.new("RGB", (cols * cw, ((n + cols - 1) // cols) * (ch + 20)), (60, 60, 60)); d = ImageDraw.Draw(S)
    for i, f in enumerate(fs):
        im = Image.open(f); im.thumbnail((cw - 8, ch - 8)); x, y = (i % cols) * cw, (i // cols) * (ch + 20)
        S.paste(im, (x + 4, y + 4)); d.text((x + 4, y + ch + 2), f.stem, fill=(255, 255, 255))
    S.save(HERE / "out" / "contact.jpg", quality=85); print("contact sheet", n)


if __name__ == "__main__":
    what = sys.argv[1] if len(sys.argv) > 1 else "all"
    (HERE / "out").mkdir(exist_ok=True)
    if what in ("photos", "all"): photos()
    if what in ("cuts", "all"): cuts()
    if what in ("sheet", "all"): sheet()
