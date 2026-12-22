"""Datasets and transforms. Train/val come from data/splits.csv, test from data/test/manifest.csv."""
import csv
from pathlib import Path

from PIL import Image
from torch.utils.data import Dataset
from torchvision import transforms as T

from common import CLASS_TO_IDX

MEAN, STD = (0.485, 0.456, 0.406), (0.229, 0.224, 0.225)  # ImageNet statistics, both models


def train_tf(size=224):
    # the same augmentation for both models, so the comparison is fair
    return T.Compose([
        T.RandomResizedCrop(size, scale=(0.6, 1.0)),
        T.RandomHorizontalFlip(),
        T.ColorJitter(0.2, 0.2, 0.2),
        T.ToTensor(), T.Normalize(MEAN, STD),
    ])


def eval_tf(size=224):
    return T.Compose([T.Resize(size), T.CenterCrop(size), T.ToTensor(), T.Normalize(MEAN, STD)])


class ImageCSV(Dataset):
    """Rows with 'file' and 'label'; returns (image tensor, label index, file name)."""

    def __init__(self, root, rows, tf):
        self.root, self.rows, self.tf = Path(root), rows, tf

    def __len__(self):
        return len(self.rows)

    def __getitem__(self, i):
        r = self.rows[i]
        img = Image.open(self.root / r["file"]).convert("RGB")
        return self.tf(img), CLASS_TO_IDX[r["label"]], r["file"]


def web_split(split, tf):
    rows = [r for r in csv.DictReader(open("data/splits.csv", encoding="utf-8")) if r["split"] == split]
    return ImageCSV("data/web_raw", rows, tf)


def test_set(tf):
    rows = list(csv.DictReader(open("data/test/manifest.csv", encoding="utf-8")))
    return ImageCSV("data/test", rows, tf)
