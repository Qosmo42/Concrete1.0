"""Shared settings and helpers. Both models use the SAME preprocessing."""
from pathlib import Path
import numpy as np
from PIL import Image
from skimage.feature import hog
from skimage.filters import threshold_otsu
from skimage.morphology import remove_small_objects, skeletonize, disk, binary_dilation

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
SIZE = 64
# One folder per script inside data/. To add English: add "English" to this list
# (keep alphabetical order) and put its images in data/English/.
CLASSES = ["Brahmi", "Devanagari", "Tamil"]


def to_array(pil_img):
    """PIL image -> 64x64 float32 array in [0,1]: black ink on pure white."""
    if pil_img.mode in ("RGBA", "LA"):
        bg = Image.new("RGBA", pil_img.size, (255, 255, 255, 255))
        pil_img = Image.alpha_composite(bg, pil_img.convert("RGBA"))
    a = np.asarray(pil_img.convert("L"), dtype="float32") / 255.0
    border = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
    if np.median(border) < 0.5:
        a = 1.0 - a                                   # ink dark, background light
    blank = np.ones((SIZE, SIZE), dtype="float32")
    if a.max() - a.min() < 0.05:
        return blank
    ink = a < threshold_otsu(a)
    cleaned = remove_small_objects(ink, max_size=5)
    if cleaned.any():
        ink = cleaned
    ys, xs = np.where(ink)
    if len(ys) == 0:
        return blank
    crop = (~ink[ys.min():ys.max() + 1, xs.min():xs.max() + 1]).astype("float32")
    h, w = crop.shape
    s = max(h, w)
    pad = int(0.12 * s) + 1
    canvas = np.ones((s + 2 * pad, s + 2 * pad), dtype="float32")
    oy, ox = pad + (s - h) // 2, pad + (s - w) // 2
    canvas[oy:oy + h, ox:ox + w] = crop
    # resize the INK mask, then redraw every stroke with the same width
    im = Image.fromarray(((1.0 - canvas) * 255).astype("uint8")).resize((SIZE, SIZE), Image.LANCZOS)
    mask = np.asarray(im, dtype="float32") / 255.0 > 0.2
    if not mask.any():
        return blank
    mask = binary_dilation(skeletonize(mask), disk(1))
    return np.where(mask, 0.0, 1.0).astype("float32")


def load_image(path):
    return to_array(Image.open(path))


def hog_features(X):
    """HOG features used by the SVM. X has shape (n, 64, 64)."""
    return np.array([
        hog(x, orientations=9, pixels_per_cell=(8, 8), cells_per_block=(2, 2))
        for x in X
    ])
