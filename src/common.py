"""Shared constants and helpers. The class order defines the label index everywhere."""
import random

import numpy as np
from PIL import Image

CLASSES = ["sleeping", "eating", "grooming", "sitting", "lying_awake", "playing"]
CLASS_TO_IDX = {c: i for i, c in enumerate(CLASSES)}


def dhash(img, size=8):
    """64-bit difference hash; near-identical images differ in only a few bits."""
    g = img.convert("L").resize((size + 1, size), Image.BILINEAR)
    px = list(g.tobytes())
    bits = 0
    for r in range(size):
        for c in range(size):
            bits = (bits << 1) | (px[r * (size + 1) + c] > px[r * (size + 1) + c + 1])
    return bits


def hamming(a, b):
    return bin(a ^ b).count("1")


def set_seed(seed):
    random.seed(seed)
    np.random.seed(seed)
    try:
        import torch
        torch.manual_seed(seed)
        torch.cuda.manual_seed_all(seed)
    except ImportError:
        pass
