"""
Konstanta utama SceneSense untuk klasifikasi gambar ikan akuarium.

Seluruh definisi dataset, daftar kelas, metadata tampilan, dan batasan validasi
mengacu pada dataset Kaggle `jannatulferdaues/aquarium-fish-classification`.
"""

from __future__ import annotations

from pathlib import Path

# Identitas aplikasi dan dataset rujukan
APP_NAME: str = "SceneSense"
APP_SUBTITLE: str = "Klasifikasi Gambar Ikan Akuarium"
DATASET_SLUG: str = "jannatulferdaues/aquarium-fish-classification"
DATASET_NAME: str = "Aquarium Fish Classification"
DATASET_LICENSE: str = "Apache 2.0"

# Direktori root proyek dan lokasi artefak lokal yang diizinkan
BASE_DIR = Path(__file__).resolve().parent.parent
MODEL_PATH = BASE_DIR / "best_model.pt"
INFO_PATH = BASE_DIR / "model_info.json"
TRAIN_CONFIG_PATH = BASE_DIR / "training_config.json"
DATA_DIR = BASE_DIR / "data"

# Urutan 6 kelas resmi dataset Kaggle `jannatulferdaues/aquarium-fish-classification` (alfabetis folder).
# Urutan indeks (0-5) menentukan pemetaan class_id pada label dan output model klasifikasi.
EXPECTED_CLASS_NAMES: list[str] = [
    "Bete",
    "Cray",
    "Discuss",
    "Gold",
    "Guppy",
    "Oscar",
]
NUM_CLASSES = len(EXPECTED_CLASS_NAMES)

# Metadata tampilan Bahasa Indonesia dan emoji untuk antarmuka SceneSense.
DISPLAY_META: dict[str, dict[str, str]] = {
    "Bete": {"label": "Ikan Cupang (Betta)", "emoji": "🐟"},
    "Cray": {"label": "Crayfish (Udang Hias)", "emoji": "🦞"},
    "Discuss": {"label": "Ikan Discus", "emoji": "🐠"},
    "Gold": {"label": "Ikan Mas Koki (Goldfish)", "emoji": "🐠"},
    "Guppy": {"label": "Ikan Guppy", "emoji": "🐟"},
    "Oscar": {"label": "Ikan Oscar", "emoji": "🐡"},
}

# Kolom standar tabel hasil klasifikasi SceneSense.
PREDICTION_COLUMNS: list[str] = ["no", "kelas", "label", "confidence"]
DETECTION_COLUMNS: list[str] = PREDICTION_COLUMNS

# Batasan keamanan dan validasi input file
MAX_UPLOAD_MB: int = 20
MAX_UPLOAD_BYTES: int = MAX_UPLOAD_MB * 1024 * 1024
MAX_LABEL_BYTES: int = 1 * 1024 * 1024  # 1 MB maksimum untuk file teks label
MAX_LABEL_LINES: int = 5000             # Batas baris file teks untuk mencegah exhaustion memori
MAX_BATCH_FILES: int = 20               # Batas jumlah foto per sesi unggah agar beban CPU/RAM terkendali
MAX_IMAGE_PIXELS: int = 25_000_000      # ~25 megapiksel untuk mitigasi decompression bomb

# Ekstensi gambar yang diizinkan pada antarmuka SceneSense dan audit dataset
ALLOWED_IMAGE_EXTENSIONS: set[str] = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_PIL_FORMATS: set[str] = {"JPEG", "PNG", "WEBP"}

# Ambang batas algoritma near-duplicate pada audit leakage
NEAR_DUP_DHASH_SIZE: int = 8
NEAR_DUP_MAX_HAMMING: int = 2
NEAR_DUP_THUMB_SIZE: tuple[int, int] = (32, 32)
NEAR_DUP_MAX_MAD: float = 3.0


def get_display_meta(class_name: str) -> dict[str, str]:
    """Mengembalikan label Bahasa Indonesia dan emoji untuk suatu nama kelas dataset."""
    return DISPLAY_META.get(class_name, {"label": class_name, "emoji": "🐠"})
