from dataclasses import dataclass
from pathlib import Path

import numpy as np
import scipy.io

ROOT = Path(__file__).resolve().parent.parent / "data" / "cmdp"


@dataclass(frozen=True)
class Dataset:
    paths: np.ndarray
    distances_mm: np.ndarray
    train: np.ndarray
    test: np.ndarray


def load(root=ROOT):
    info = scipy.io.loadmat(root / "CMDP-ANNO" / "dinfo.mat", squeeze_me=True, struct_as_record=False)
    paths = np.vectorize(lambda p: str(root / "images" / p))(info["imagePathsOriginal"])
    return Dataset(
        paths=paths,
        distances_mm=info["distancesVec_MM"].astype(float),
        train=info["trainSub"].astype(int) - 1,
        test=info["testSub"].astype(int) - 1,
    )