"""
Pipeline pemuatan model YOLOv8, validasi class map, inferensi klasifikasi, dan ekspor hasil SceneSense.

Logika inti:
- Validasi keberadaan dan containment file `best_model.pt` (tanpa mengizinkan unggah pickle `.pt` sembarangan).
- Verifikasi kesesuaian urutan 6 kelas model terhadap `model_info.json` (`jannatulferdaues/aquarium-fish-classification`).
- Pengecekan versi Ultralytics agar konsisten dengan eksperimen.
- Inferensi `model.predict(source=image, imgsz=..., verbose=False)` untuk output klasifikasi (`result.probs`)
  serta kompatibilitas mundur apabila checkpoint menghasilkan `result.boxes`.
- Konversi visualisasi BGR (OpenCV/Ultralytics) ke RGB (Pillow/Streamlit) serta ekspor PNG & CSV aman.
"""

from __future__ import annotations

import io
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pandas as pd
from PIL import Image

from core.constants import (
    BASE_DIR,
    EXPECTED_CLASS_NAMES,
    MODEL_PATH,
    PREDICTION_COLUMNS,
    get_display_meta,
)
from core.security import is_safe_local_path, sanitize_csv_cell


@dataclass(frozen=True)
class ModelLoadStatus:
    """Status ketersediaan dan validitas model lokal SceneSense."""

    available: bool
    model: Any | None
    class_id_to_name: dict[int, str]
    class_names: list[str]
    name_to_class_id: dict[str, int]
    ultralytics_version: str
    version_warning: str | None
    error_message: str | None


def extract_class_mapping(raw_names: Any) -> tuple[dict[int, str], list[str], dict[str, int]]:
    """
    Mengekstrak peta kelas `class_id -> class_name` dari atribut `model.names` Ultralytics.

    Mendukung `model.names` berbentuk dict `{0: 'Bete', ...}` maupun list `['Bete', ...]`.
    """
    if isinstance(raw_names, dict):
        class_id_to_name = {int(k): str(v) for k, v in raw_names.items()}
    else:
        class_id_to_name = {i: str(v) for i, v in enumerate(raw_names)}

    class_ids = sorted(class_id_to_name)
    class_names = [class_id_to_name[i] for i in class_ids]
    name_to_class_id = {name: cls_id for cls_id, name in class_id_to_name.items()}
    return class_id_to_name, class_names, name_to_class_id


def verify_class_map_consistency(
    model_class_names: list[str],
    expected_names: list[str] | None,
) -> bool:
    """
    Memverifikasi apakah urutan kelas pada checkpoint `best_model.pt` sama persis
    dengan urutan kelas metadata eksperimen (`model_info.json`).
    """
    target = list(expected_names) if expected_names else list(EXPECTED_CLASS_NAMES)
    return list(model_class_names) == target


def load_yolo_model_safe(
    model_path: Path = MODEL_PATH,
    model_info: dict | None = None,
) -> ModelLoadStatus:
    """
    Memuat checkpoint `best_model.pt` lokal dengan validasi keamanan path,
    konsistensi class map, dan peringatan kesesuaian versi Ultralytics.
    """
    expected_names = list((model_info or {}).get("class_names") or EXPECTED_CLASS_NAMES)
    default_id_to_name = {i: name for i, name in enumerate(expected_names)}
    default_name_to_id = {name: i for i, name in default_id_to_name.items()}

    # Pastikan path model tidak melampaui direktori proyek (mencegah path traversal/symlink liar).
    if not is_safe_local_path(model_path, allowed_root=BASE_DIR):
        return ModelLoadStatus(
            available=False,
            model=None,
            class_id_to_name=default_id_to_name,
            class_names=expected_names,
            name_to_class_id=default_name_to_id,
            ultralytics_version="",
            version_warning=None,
            error_message="Lokasi file model tidak berada di direktori proyek yang diizinkan.",
        )

    try:
        import ultralytics
        from ultralytics import YOLO
    except ModuleNotFoundError as exc:
        return ModelLoadStatus(
            available=False,
            model=None,
            class_id_to_name=default_id_to_name,
            class_names=expected_names,
            name_to_class_id=default_name_to_id,
            ultralytics_version="tidak terpasang",
            version_warning=None,
            error_message=(
                f"Modul Python `{exc.name or 'ultralytics'}` belum terpasang pada environment aktif. "
                "Pastikan `requirements.txt` telah terpasang dan lakukan Reboot app pada Streamlit Cloud."
            ),
        )
    except Exception as exc:
        return ModelLoadStatus(
            available=False,
            model=None,
            class_id_to_name=default_id_to_name,
            class_names=expected_names,
            name_to_class_id=default_name_to_id,
            ultralytics_version="gagal dimuat",
            version_warning=None,
            error_message=(
                f"Gagal mengimpor Ultralytics ({type(exc).__name__}: {exc}). "
                "Pada Linux headless / Streamlit Cloud, pastikan `ultralytics-opencv-headless` "
                "tercantum di `requirements.txt` dan `libgl1` + `libglib2.0-0` ada di `packages.txt`."
            ),
        )

    current_ultralytics = str(getattr(ultralytics, "__version__", ""))
    trained_ultralytics = str((model_info or {}).get("ultralytics_version", ""))
    version_warning = None
    if trained_ultralytics and current_ultralytics and trained_ultralytics != current_ultralytics:
        version_warning = (
            f"Versi Ultralytics saat ini {current_ultralytics}, sedangkan model diekspor "
            f"dengan {trained_ultralytics}. Gunakan `requirements.txt` agar hasil konsisten."
        )

    if not model_path.is_file():
        return ModelLoadStatus(
            available=False,
            model=None,
            class_id_to_name=default_id_to_name,
            class_names=expected_names,
            name_to_class_id=default_name_to_id,
            ultralytics_version=current_ultralytics,
            version_warning=version_warning,
            error_message=(
                "File `best_model.pt` hasil training klasifikasi ikan akuarium belum ditemukan "
                "di folder yang sama dengan `app.py`."
            ),
        )

    try:
        model = YOLO(str(model_path))
        class_id_to_name, class_names, name_to_class_id = extract_class_mapping(model.names)
    except Exception:
        return ModelLoadStatus(
            available=False,
            model=None,
            class_id_to_name=default_id_to_name,
            class_names=expected_names,
            name_to_class_id=default_name_to_id,
            ultralytics_version=current_ultralytics,
            version_warning=version_warning,
            error_message=(
                "Gagal memuat `best_model.pt`. Pastikan file berasal dari ekspor "
                "training model klasifikasi ikan akuarium dan tidak rusak."
            ),
        )

    if not verify_class_map_consistency(class_names, expected_names):
        return ModelLoadStatus(
            available=False,
            model=None,
            class_id_to_name=default_id_to_name,
            class_names=expected_names,
            name_to_class_id=default_name_to_id,
            ultralytics_version=current_ultralytics,
            version_warning=version_warning,
            error_message=(
                "Urutan kelas pada model tidak sama dengan metadata eksperimen. "
                "Gunakan file ekspor dari run yang sama."
            ),
        )

    return ModelLoadStatus(
        available=True,
        model=model,
        class_id_to_name=class_id_to_name,
        class_names=class_names,
        name_to_class_id=name_to_class_id,
        ultralytics_version=current_ultralytics,
        version_warning=version_warning,
        error_message=None,
    )


def analyze_image(
    model: Any,
    image: Image.Image,
    conf: float,
    iou: float = 0.50,
    selected_ids: list[int] | None = None,
    imgsz: int = 224,
    class_id_to_name: dict[int, str] | None = None,
) -> tuple[Image.Image, pd.DataFrame]:
    """
    Menjalankan inferensi klasifikasi citra ikan akuarium pada satu citra RGB.

    Mekanisme kerja:
    1. Jika daftar `selected_ids` kosong, kembalikan salinan gambar & tabel kosong.
    2. Jalankan `model.predict()` untuk menghasilkan probabilitas kelas (`result.probs`).
    3. Gambar hasil plot Ultralytics berformat BGR dikonversi ke RGB (`plotted_bgr[..., ::-1]`).
    4. Saring kelas berdasarkan `selected_ids` dan threshold `conf`, lalu urutkan berdasarkan
       skor keyakinan tertinggi ke DataFrame standar SceneSense.
    """
    id_map = class_id_to_name or {i: name for i, name in enumerate(EXPECTED_CLASS_NAMES)}
    active_ids = list(id_map.keys()) if selected_ids is None else list(selected_ids)
    if not active_ids:
        return image.copy(), pd.DataFrame(columns=PREDICTION_COLUMNS)

    selected_set = set(active_ids)
    predict_kwargs: dict[str, Any] = {
        "source": image,
        "imgsz": int(imgsz),
        "verbose": False,
    }
    task = getattr(model, "task", None)
    if task != "classify":
        predict_kwargs["conf"] = float(conf)
        predict_kwargs["iou"] = float(iou)
        predict_kwargs["classes"] = active_ids

    results = model.predict(**predict_kwargs)
    if not results:
        return image.copy(), pd.DataFrame(columns=PREDICTION_COLUMNS)

    result = results[0]
    if hasattr(result, "plot"):
        plotted_bgr = result.plot()
        annotated = Image.fromarray(plotted_bgr[..., ::-1])
    else:
        annotated = image.copy()

    rows: list[dict[str, object]] = []
    probs = getattr(result, "probs", None)
    boxes = getattr(result, "boxes", None)

    if probs is not None and getattr(probs, "data", None) is not None:
        scores = probs.data.cpu().numpy().astype(float).ravel()
        ranked_indices = sorted(
            range(len(scores)),
            key=lambda idx: float(scores[idx]),
            reverse=True,
        )
        row_no = 1
        for cls_id in ranked_indices:
            score = float(scores[cls_id])
            if cls_id not in selected_set or score < float(conf):
                continue
            cls_name = id_map.get(int(cls_id), str(cls_id))
            meta_item = get_display_meta(cls_name)
            rows.append(
                {
                    "no": row_no,
                    "kelas": cls_name,
                    "label": meta_item["label"],
                    "confidence": score,
                }
            )
            row_no += 1
    elif boxes is not None and len(boxes) > 0:
        confs = boxes.conf.cpu().numpy()
        clss = boxes.cls.cpu().numpy().astype(int)
        row_no = 1
        for score, cls_id in zip(confs, clss):
            if int(cls_id) not in selected_set or float(score) < float(conf):
                continue
            cls_name = id_map.get(int(cls_id), str(cls_id))
            meta_item = get_display_meta(cls_name)
            rows.append(
                {
                    "no": row_no,
                    "kelas": cls_name,
                    "label": meta_item["label"],
                    "confidence": float(score),
                }
            )
            row_no += 1

    return annotated, pd.DataFrame(rows, columns=PREDICTION_COLUMNS)


def image_to_png_bytes(image: Image.Image) -> bytes:
    """Mengonversi citra PIL menjadi byte PNG untuk tombol unduh SceneSense."""
    buf = io.BytesIO()
    image.save(buf, format="PNG")
    return buf.getvalue()


def export_detections_to_csv_bytes(combined_df: pd.DataFrame) -> bytes:
    """
    Mengekspor tabel gabungan hasil klasifikasi ke bytes UTF-8 CSV dengan sanitasi formula injection.

    Setiap sel string dilewatkan ke `sanitize_csv_cell` agar nama file unggahan tidak dapat
    menyisipkan formula spreadsheet (mis. awalan `=` atau `+`) saat file CSV dibuka.
    """
    safe_df = combined_df.copy()
    for col in safe_df.columns:
        if pd.api.types.is_string_dtype(safe_df[col]) or safe_df[col].dtype == object:
            safe_df[col] = safe_df[col].map(sanitize_csv_cell)
    return safe_df.to_csv(index=False).encode("utf-8")
