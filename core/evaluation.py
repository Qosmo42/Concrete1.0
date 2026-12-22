"""
Pengolahan artefak eksperimen, perhitungan proporsi split, seleksi model, dan threshold SceneSense.

Fungsi utama modul:
- Pemuatan artefak JSON dan CSV eksperimen secara aman dari direktori proyek.
- Perhitungan proporsi gambar per split dan pivot distribusi kelas dataset ikan akuarium.
- Pengurutan dan seleksi model terbaik berdasarkan metrik evaluasi pada validation set.
- Penentuan recommended confidence dari kurva F1 validation dan pembulatan slider.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd

from core.constants import DATA_DIR, INFO_PATH, TRAIN_CONFIG_PATH
from core.security import is_safe_local_path


def load_json_artifact(path: Path) -> dict:
    """Membaca artefak JSON lokal setelah memastikan path berada di dalam direktori proyek."""
    if not is_safe_local_path(path):
        raise ValueError("Path artefak berada di luar direktori proyek yang diizinkan.")
    if not path.is_file():
        raise FileNotFoundError(f"Artefak JSON tidak ditemukan: {path.name}")
    with path.open("r", encoding="utf-8") as handle:
        data = json.load(handle)
    if not isinstance(data, dict):
        raise ValueError(f"Struktur JSON pada {path.name} tidak valid.")
    return data


def load_csv_artifact(filename: str) -> pd.DataFrame:
    """Membaca tabel CSV hasil eksperimen dari folder `data/` secara aman."""
    csv_path = DATA_DIR / filename
    if not is_safe_local_path(csv_path, allowed_root=DATA_DIR):
        raise ValueError("Nama berkas CSV tidak valid.")
    if not csv_path.is_file():
        raise FileNotFoundError(f"Tabel eksperimen `{filename}` tidak ditemukan.")
    return pd.read_csv(csv_path)


def load_experiment_artifacts() -> dict[str, object]:
    """Memuat seluruh artefak tabular dan konfigurasi eksperimen SceneSense."""
    return {
        "model_info": load_json_artifact(INFO_PATH),
        "training_config": load_json_artifact(TRAIN_CONFIG_PATH),
        "dataset_audit": load_csv_artifact("dataset_audit.csv"),
        "class_distribution": load_csv_artifact("class_distribution.csv"),
        "val_comparison": load_csv_artifact("validation_model_comparison.csv"),
        "val_per_class": load_csv_artifact("val_per_class_metrics.csv"),
        "test_comparison": load_csv_artifact("test_model_comparison.csv"),
        "test_per_class": load_csv_artifact("test_per_class_metrics.csv"),
    }


def compute_split_proportions(audit_df: pd.DataFrame) -> pd.DataFrame:
    """
    Menghitung persentase jumlah gambar per split dataset.

    Rumus:
    - `image_share_% = 100 * images / sum(images)`
    """
    if audit_df.empty or "split" not in audit_df.columns or "images" not in audit_df.columns:
        return pd.DataFrame(columns=["split", "images", "image_share_%"])

    summary = audit_df[["split", "images"]].copy()
    total_images = float(summary["images"].sum())
    summary["image_share_%"] = (
        100.0 * summary["images"] / total_images if total_images > 0 else 0.0
    )
    return summary


def pivot_class_distribution(class_df: pd.DataFrame) -> pd.DataFrame:
    """Menyusun tabel pivot distribusi jumlah gambar per kelas dan split."""
    if class_df.empty:
        return pd.DataFrame()

    value_col = "images" if "images" in class_df.columns else "instances"
    pivot = (
        class_df.pivot(index="class_name", columns="split", values=value_col)
        .fillna(0)
        .astype(int)
    )
    preferred_order = ["train", "valid", "test", "full"]
    ordered_cols = [c for c in preferred_order if c in pivot.columns]
    extra_cols = [c for c in pivot.columns if c not in ordered_cols]
    return pivot[ordered_cols + extra_cols]


def select_best_model_from_validation(val_df: pd.DataFrame) -> tuple[pd.DataFrame, str | None]:
    """
    Mengurutkan kandidat model pada validation set berdasarkan metrik evaluasi utama.

    Kriteria pengurutan untuk klasifikasi gambar:
    1. `Top-1 Accuracy` tertinggi (descending) — metrik seleksi utama.
    2. `Macro F1` tertinggi (descending) — pemecah seri keseimbangan antar kelas.
    3. `Inference ms/image` tercepat (ascending) — pemecah seri efisiensi.
    """
    if val_df.empty:
        return val_df.copy(), None

    sort_specs = [
        ("Top-1 Accuracy", False),
        ("Macro F1", False),
        ("Top-5 Accuracy", False),
        ("Inference ms/image", True),
    ]
    by_cols = [col for col, _ in sort_specs if col in val_df.columns]
    asc_flags = [asc for col, asc in sort_specs if col in val_df.columns]

    if by_cols:
        ranked = val_df.sort_values(by=by_cols, ascending=asc_flags).reset_index(drop=True)
    else:
        ranked = val_df.reset_index(drop=True)

    best_model_name = str(ranked.loc[0, "Model"]) if "Model" in ranked.columns else None
    return ranked, best_model_name


def compute_recommended_conf_from_curve(
    f1_curve: np.ndarray,
    conf_grid: np.ndarray,
    fallback: float = 0.50,
) -> float:
    """
    Menentukan confidence threshold rekomendasi dari kurva F1 validation.

    Mekanisme:
    - Hitung rata-rata F1 lintas kelas untuk tiap titik threshold (`np.nanmean(f1_curve, axis=0)`).
    - Pilih threshold pada indeks maksimum (`np.nanargmax(mean_f1)`).
    - Batasi nilai ke rentang aman `[0.05, 0.90]` memakai `np.clip`.
    """
    recommended = fallback
    try:
        arr_f1 = np.asarray(f1_curve, dtype=float)
        arr_conf = np.asarray(conf_grid, dtype=float)
        if arr_f1.ndim != 2 or arr_f1.shape[1] != len(arr_conf):
            raise ValueError("Bentuk kurva F1 tidak sesuai dengan grid confidence.")
        mean_f1 = np.nanmean(arr_f1, axis=0)
        recommended = float(arr_conf[int(np.nanargmax(mean_f1))])
    except Exception:
        recommended = fallback
    return float(np.clip(recommended, 0.05, 0.90))


def round_slider_confidence(recommended_conf: float) -> float:
    """
    Membulatkan recommended_conf ke kelipatan 0,05 dalam rentang slider [0,10; 0,90].
    """
    rounded = round(float(recommended_conf) / 0.05) * 0.05
    return round(min(0.90, max(0.10, rounded)), 2)
