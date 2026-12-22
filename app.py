"""
SceneSense — Aplikasi Streamlit Klasifikasi Gambar Ikan Akuarium

Aplikasi Streamlit untuk klasifikasi gambar spesies ikan akuarium berdasarkan
dataset Kaggle `jannatulferdaues/aquarium-fish-classification` (6 kategori, 1.016 gambar RGB):
- Audit data & pengujian data leakage antar gambar (MD5, dHash, thumbnail MAD).
- Protokol training terkontrol untuk perbandingan model klasifikasi baseline vs challenger.
- Seleksi model pada validation set, evaluasi test set, dan metrik per kelas.
- Antarmuka deployment SceneSense untuk klasifikasi gambar ikan akuarium secara interaktif.

Jalankan:
    python -m streamlit run app.py
"""

from __future__ import annotations

from collections import Counter
import math
from pathlib import Path

import pandas as pd
import streamlit as st

from core.audit import compare_image_leakage
from core.constants import (
    APP_NAME,
    APP_SUBTITLE,
    DATASET_LICENSE,
    DATASET_NAME,
    DATASET_SLUG,
    EXPECTED_CLASS_NAMES,
    INFO_PATH,
    MAX_BATCH_FILES,
    MAX_UPLOAD_BYTES,
    MAX_UPLOAD_MB,
    MODEL_PATH,
    get_display_meta,
)
from core.detector import (
    ModelLoadStatus,
    analyze_image,
    export_detections_to_csv_bytes,
    image_to_png_bytes,
    load_yolo_model_safe,
)
from core.evaluation import (
    compute_split_proportions,
    load_experiment_artifacts,
    pivot_class_distribution,
    round_slider_confidence,
    select_best_model_from_validation,
)
from core.security import (
    InputValidationError,
    sanitize_filename,
    validate_and_open_image,
)

# ---------------------------------------------------------------------------
# Konfigurasi halaman & gaya antarmuka SceneSense
# ---------------------------------------------------------------------------
st.set_page_config(
    page_title=f"{APP_NAME} — {APP_SUBTITLE}",
    page_icon="🐠",
    layout="wide",
    initial_sidebar_state="expanded",
)

# CSS statis murni tanpa interpolasi input pengguna untuk mencegah XSS.
st.markdown(
    """
    <style>
    .block-container {max-width: 1250px; padding-top: 1.4rem;}
    .hero {
        padding: 1.35rem 1.55rem;
        border-radius: 20px;
        background: linear-gradient(120deg, #0f766e, #0369a1 55%, #1d4ed8);
        color: white;
        margin-bottom: 1rem;
    }
    .hero h1 {margin: 0; color: white; font-size: 2rem;}
    .hero p {margin: 0.35rem 0 0; color: rgba(255, 255, 255, 0.9);}
    .hero code {
        background: rgba(255, 255, 255, 0.16);
        color: white;
        padding: 0.1rem 0.35rem;
        border-radius: 6px;
    }
    .foot {opacity: 0.65; text-align: center; font-size: 0.82rem; margin-top: 2rem;}
    </style>
    """,
    unsafe_allow_html=True,
)


# ---------------------------------------------------------------------------
# Utilitas tampilan & cache artefak eksperimen/model (invalidasi via mtime)
# ---------------------------------------------------------------------------
def _format_optional_metric(value: object, digits: int = 3) -> str:
    """Memformat metrik numerik opsional; menampilkan '—' jika belum tersedia."""
    if value is None:
        return "—"
    try:
        numeric = float(value)
    except (TypeError, ValueError):
        return "—"
    if math.isnan(numeric) or math.isinf(numeric):
        return "—"
    return f"{numeric:.{digits}f}"


def _format_optional_int(value: object, fallback: str = "Belum diaudit") -> str:
    """Memformat bilangan bulat opsional; menampilkan teks fallback jika belum tersedia."""
    if value is None:
        return fallback
    try:
        return str(int(value))
    except (TypeError, ValueError):
        return fallback


@st.cache_data(show_spinner=False)
def cached_experiment_artifacts(info_mtime: float) -> dict[str, object]:
    """Memuat metadata eksperimen dan tabel CSV hasil audit/evaluasi SceneSense."""
    _ = info_mtime  # Parameter kunci cache agar muat ulang jika model_info.json berubah.
    return load_experiment_artifacts()


@st.cache_resource(show_spinner="Memuat model klasifikasi...")
def cached_model_status(model_exists: bool, model_mtime: float, info_mtime: float) -> ModelLoadStatus:
    """
    Memuat checkpoint lokal `best_model.pt` dengan caching resource Streamlit.

    Cache otomatis diinvalidasi apabila file `best_model.pt` baru diletakkan atau diperbarui
    di direktori proyek (terdeteksi melalui `model_exists` dan `model_mtime`).
    """
    _ = (model_exists, model_mtime, info_mtime)
    artifacts = cached_experiment_artifacts(info_mtime)
    return load_yolo_model_safe(
        model_path=MODEL_PATH,
        model_info=artifacts["model_info"],  # type: ignore[arg-type]
    )


def _get_file_mtime(path: Path) -> float:
    """Mengembalikan timestamp modifikasi berkas atau 0.0 jika berkas belum ada."""
    try:
        return path.stat().st_mtime if path.is_file() else 0.0
    except OSError:
        return 0.0


# ---------------------------------------------------------------------------
# Pemuatan artefak utama secara aman
# ---------------------------------------------------------------------------
if not INFO_PATH.is_file():
    st.error("File metadata eksperimen `model_info.json` belum ditemukan.")
    st.markdown(
        "Letakkan **model_info.json** dan **best_model.pt** di folder yang sama dengan `app.py`."
    )
    st.stop()

try:
    info_mtime = _get_file_mtime(INFO_PATH)
    artifacts = cached_experiment_artifacts(info_mtime)
    info: dict = artifacts["model_info"]  # type: ignore[assignment]
except Exception:
    st.error(
        "Gagal membaca artefak eksperimen. Periksa integritas `model_info.json` "
        "dan file CSV di folder `data/`."
    )
    st.stop()

model_exists = MODEL_PATH.is_file()
model_mtime = _get_file_mtime(MODEL_PATH)
model_status = cached_model_status(model_exists, model_mtime, info_mtime)

CLASS_NAMES: list[str] = model_status.class_names or list(EXPECTED_CLASS_NAMES)
CLASS_ID_TO_NAME: dict[int, str] = model_status.class_id_to_name
NAME_TO_CLASS_ID: dict[str, int] = model_status.name_to_class_id

DEFAULT_CONF = round_slider_confidence(float(info.get("recommended_conf") or 0.50))
DATASET_DISPLAY_NAME = str(info.get("dataset_name", DATASET_NAME))
DATASET_DISPLAY_SLUG = str(info.get("dataset_slug", DATASET_SLUG))
DATASET_DISPLAY_LICENSE = str(info.get("dataset_license", DATASET_LICENSE))


# ---------------------------------------------------------------------------
# Sidebar — Pengaturan klasifikasi, ringkasan model, dan cara pakai
# ---------------------------------------------------------------------------
with st.sidebar:
    st.markdown(f"## 🐠 {APP_NAME}")
    st.caption(APP_SUBTITLE)

    st.markdown("### Pengaturan klasifikasi")
    conf = st.slider(
        "Batas keyakinan minimum",
        min_value=0.10,
        max_value=0.90,
        value=DEFAULT_CONF,
        step=0.05,
        help="Menentukan skor keyakinan minimum agar kelas ikan akuarium ditampilkan pada hasil prediksi.",
    )

    with st.expander("Pilih kelas yang ditampilkan"):
        selected_names = st.multiselect(
            "Kelas ikan akuarium",
            options=CLASS_NAMES,
            default=CLASS_NAMES,
            format_func=lambda x: f"{get_display_meta(x)['emoji']} {get_display_meta(x)['label']}",
        )
    selected_ids = [NAME_TO_CLASS_ID[name] for name in selected_names if name in NAME_TO_CLASS_ID]
    if not selected_ids:
        st.warning("Pilih minimal satu kelas agar klasifikasi dijalankan.")

    st.markdown("### Model")
    st.write(f"**{info.get('model_name', MODEL_PATH.stem)}**")
    if model_status.available:
        st.success("Checkpoint `best_model.pt` aktif & peta kelas terverifikasi.")
    else:
        st.warning("`best_model.pt` belum termuat (mode dokumentasi & audit aktif).")

    st.metric("Validation Top-1 Acc", _format_optional_metric(info.get("val_top1_acc")))
    st.metric("Test Top-1 Acc", _format_optional_metric(info.get("test_top1_acc")))
    st.caption(f"Input {int(info.get('imgsz', 224))} px · {len(CLASS_NAMES)} kelas")

    st.markdown("### Cara pakai")
    st.markdown(
        "1. Unggah satu atau beberapa foto ikan akuarium, atau gunakan kamera.\n"
        "2. Periksa hasil prediksi spesies dan skor keyakinan.\n"
        "3. Lihat ringkasan klasifikasi per gambar maupun keseluruhan.\n"
        "4. Unduh gambar hasil atau tabel CSV bila diperlukan."
    )


# ---------------------------------------------------------------------------
# Hero Header & Catatan Ruang Lingkup
# ---------------------------------------------------------------------------
st.markdown(
    f"""
    <div class="hero">
        <h1>🐠 {APP_NAME}</h1>
        <p>Klasifikasi gambar ikan akuarium untuk {len(CLASS_NAMES)} kategori spesies berdasarkan dataset Kaggle <code>{DATASET_DISPLAY_SLUG}</code>.</p>
    </div>
    """,
    unsafe_allow_html=True,
)
st.caption(
    "Aplikasi ini merupakan alat bantu klasifikasi citra berbasis pembelajaran mesin untuk "
    f"{len(CLASS_NAMES)} kategori pada dataset {DATASET_DISPLAY_NAME}. "
    "Akurasi prediksi dipengaruhi oleh kejernihan air, pencahayaan, resolusi, dan sudut pengambilan foto."
)

if model_status.version_warning:
    st.warning(model_status.version_warning)


# ---------------------------------------------------------------------------
# Navigasi Tab Utama
# ---------------------------------------------------------------------------
tab_classify, tab_classes, tab_audit, tab_eval, tab_model = st.tabs(
    [
        "🐠 Klasifikasi",
        "📋 Kelas",
        "🧪 Audit Data & Leakage",
        "📈 Evaluasi Model",
        "📊 Tentang Model",
    ]
)


# ===========================================================================
# TAB 1: KLASIFIKASI GAMBAR IKAN AKUARIUM (SceneSense Core)
# ===========================================================================
with tab_classify:
    if not model_status.available:
        st.error(model_status.error_message or "File model `best_model.pt` belum lengkap.")
        st.info(
            "Untuk menjalankan inferensi klasifikasi gambar ikan akuarium secara langsung:\n"
            f"1. Latih model klasifikasi menggunakan dataset Kaggle **`{DATASET_DISPLAY_SLUG}`** "
            f"({len(CLASS_NAMES)} kelas: {', '.join(CLASS_NAMES)}).\n"
            "2. Letakkan file checkpoint **`best_model.pt`** pada direktori yang sama dengan `app.py`.\n"
            f"3. Muat ulang halaman ini — {APP_NAME} otomatis memverifikasi kesesuaian {len(CLASS_NAMES)} kelas "
            "dan mengaktifkan inferensi.\n\n"
            "Demi keamanan sistem, unggahan file model `.pt` melalui browser dinonaktifkan "
            "untuk mencegah risiko deserialisasi berkas tidak tepercaya. Sementara itu, Anda tetap "
            "dapat mengeksplorasi tab **Kelas**, **Audit Data & Leakage**, **Evaluasi Model**, dan **Tentang Model**."
        )
    else:
        source = st.radio(
            "Sumber gambar",
            ["📁 Upload file", "📷 Kamera"],
            horizontal=True,
            label_visibility="collapsed",
        )
        items: list[tuple[str, bytes]] = []

        if source.startswith("📁"):
            uploaded = st.file_uploader(
                f"Seret atau pilih foto ikan akuarium (JPG/PNG/WEBP, maksimum {MAX_UPLOAD_MB} MB per file, "
                f"maksimum {MAX_BATCH_FILES} file). Boleh lebih dari satu.",
                type=["jpg", "jpeg", "png", "webp"],
                accept_multiple_files=True,
            )
            if uploaded and len(uploaded) > MAX_BATCH_FILES:
                st.warning(
                    f"Jumlah file melebihi batas {MAX_BATCH_FILES} foto per sesi. "
                    f"Hanya {MAX_BATCH_FILES} foto pertama yang diproses."
                )
                uploaded = uploaded[:MAX_BATCH_FILES]

            for file in uploaded or []:
                safe_name = sanitize_filename(file.name)
                data = file.getvalue()
                if len(data) > MAX_UPLOAD_BYTES:
                    st.warning(
                        f"File `{safe_name}` lebih besar dari {MAX_UPLOAD_MB} MB dan dilewati."
                    )
                    continue
                items.append((safe_name, data))
        else:
            shot = st.camera_input("Ambil foto ikan akuarium")
            if shot is not None:
                shot_bytes = shot.getvalue()
                if len(shot_bytes) > MAX_UPLOAD_BYTES:
                    st.warning(f"Foto kamera melebihi batas {MAX_UPLOAD_MB} MB dan dilewati.")
                else:
                    items.append(("foto_kamera.jpg", shot_bytes))

        if not items:
            st.info("Unggah foto ikan akuarium untuk memulai klasifikasi.")
        elif not selected_ids:
            st.info("Pilih minimal satu kelas pada sidebar.")
        else:
            all_rows: list[pd.DataFrame] = []
            top_class_counts: Counter = Counter()
            processed_count = 0
            imgsz = int(info.get("imgsz", 224))

            for idx, (safe_name, data) in enumerate(items, start=1):
                try:
                    image = validate_and_open_image(data, filename=safe_name)
                except InputValidationError as exc:
                    st.warning(str(exc))
                    continue

                with st.spinner(f"Mengklasifikasikan {safe_name}..."):
                    try:
                        annotated, df = analyze_image(
                            model=model_status.model,
                            image=image,
                            conf=conf,
                            selected_ids=selected_ids,
                            imgsz=imgsz,
                            class_id_to_name=CLASS_ID_TO_NAME,
                        )
                    except Exception:
                        # Jangan mengekspos traceback atau path internal sistem ke antarmuka.
                        st.error(f"Klasifikasi untuk `{safe_name}` gagal diproses.")
                        continue

                processed_count += 1
                if not df.empty:
                    top_cls = str(df.iloc[0]["kelas"])
                    top_class_counts[top_cls] += 1
                    df.insert(0, "file", safe_name)
                    all_rows.append(df)

                st.markdown(f"### {idx}. {safe_name}")
                left, right = st.columns([1.35, 1], gap="large")
                with left:
                    st.image(annotated, width="stretch", alt=f"Hasil klasifikasi untuk {safe_name}")
                    st.download_button(
                        "⬇️ Unduh gambar hasil",
                        data=image_to_png_bytes(annotated),
                        file_name=f"klasifikasi_{Path(safe_name).stem}.png",
                        mime="image/png",
                        key=f"img_{idx}_{safe_name}",
                        width="stretch",
                    )

                with right:
                    if not df.empty:
                        top_row = df.iloc[0]
                        top_meta = get_display_meta(str(top_row["kelas"]))
                        st.metric(
                            "Prediksi utama",
                            f"{top_meta['emoji']} {top_meta['label']}",
                            f"{float(top_row['confidence']) * 100:.1f}%",
                        )
                        st.markdown("**Kelas melewati batas keyakinan:**")
                        for _, row in df.iterrows():
                            meta_item = get_display_meta(str(row["kelas"]))
                            st.markdown(
                                f"- {meta_item['emoji']} **{meta_item['label']}** "
                                f"(`{row['kelas']}`): {float(row['confidence']) * 100:.1f}%"
                            )

                        show_df = df[["kelas", "label", "confidence"]].copy()
                        show_df["confidence"] = (
                            (show_df["confidence"] * 100).round(1).astype(str) + "%"
                        )
                        with st.expander("Lihat detail skor prediksi"):
                            st.dataframe(show_df, width="stretch", hide_index=True)
                    else:
                        st.info("Tidak ada kelas yang melewati batas keyakinan saat ini.")

                st.divider()

            if len(items) > 1:
                st.markdown("## Ringkasan seluruh gambar")
                m1, m2, m3 = st.columns(3)
                m1.metric("Gambar berhasil dianalisis", processed_count)
                m2.metric("Gambar terklasifikasi", int(sum(top_class_counts.values())))
                m3.metric("Variasi kelas teratas", len(top_class_counts))
                if all_rows:
                    combined = pd.concat(all_rows, ignore_index=True)
                    st.download_button(
                        "⬇️ Unduh seluruh hasil (CSV)",
                        data=export_detections_to_csv_bytes(combined),
                        file_name="hasil_klasifikasi_ikan.csv",
                        mime="text/csv",
                        width="stretch",
                    )


# ===========================================================================
# TAB 2: KELAS DATASET IKAN AKUARIUM
# ===========================================================================
with tab_classes:
    class_dist_df: pd.DataFrame = artifacts["class_distribution"]  # type: ignore[assignment]
    image_counts_by_class: dict[str, int] = {}
    if not class_dist_df.empty and "class_name" in class_dist_df.columns:
        val_col = "images" if "images" in class_dist_df.columns else "instances"
        if val_col in class_dist_df.columns:
            image_counts_by_class = (
                class_dist_df.groupby("class_name")[val_col].sum().astype(int).to_dict()
            )

    st.markdown("### Kelas yang dikenali model")
    st.write(
        f"Model mengacu pada {len(CLASS_NAMES)} kelas asli dari dataset Kaggle "
        f"`{DATASET_DISPLAY_SLUG}`. Nama Bahasa Indonesia ditampilkan untuk memudahkan pembacaan antarmuka."
    )
    class_rows = []
    for cls_id, name in enumerate(CLASS_NAMES):
        meta_item = get_display_meta(name)
        row_data: dict[str, object] = {
            "class_id": cls_id,
            "Kelas dataset": name,
            "Tampilan": f"{meta_item['emoji']} {meta_item['label']}",
        }
        if name in image_counts_by_class:
            row_data["Jumlah gambar (dataset)"] = image_counts_by_class[name]
        class_rows.append(row_data)
    st.dataframe(pd.DataFrame(class_rows), width="stretch", hide_index=True)

    st.info(
        "**Catatan interpretasi klasifikasi gambar:**\n"
        f"- Dataset `{DATASET_DISPLAY_SLUG}` disusun untuk tugas *image classification* "
        "dengan struktur direktori per kelas (1 label kategori utama untuk setiap gambar).\n"
        "- Nama folder asli dataset dipertahankan apa adanya (`Bete`, `Cray`, `Discuss`, `Gold`, "
        "`Guppy`, `Oscar`) agar konsisten dengan pemetaan indeks model.\n"
        "- Model hanya dapat mengklasifikasikan gambar ke dalam 6 kategori tersebut dan "
        "tidak dirancang untuk spesies di luar cakupan dataset."
    )


# ===========================================================================
# TAB 3: AUDIT DATA & LEAKAGE
# ===========================================================================
with tab_audit:
    audit_df: pd.DataFrame = artifacts["dataset_audit"]  # type: ignore[assignment]
    class_dist_df = artifacts["class_distribution"]  # type: ignore[assignment]

    st.markdown("### 1. Ringkasan Dataset Ikan Akuarium")
    st.write(
        f"Dataset Kaggle **`{DATASET_DISPLAY_SLUG}`** memuat citra RGB dalam folder per kategori "
        "untuk tugas klasifikasi spesies ikan akuarium. Tabel berikut merangkum jumlah citra "
        "dan kelas yang tercatat pada artefak audit lokal."
    )
    st.dataframe(audit_df, width="stretch", hide_index=True)
    st.caption(
        "Dataset mentah di Kaggle tersusun berdasarkan folder kelas (belum terbagi menjadi "
        "split `train`/`valid`/`test` bawaan). Pembagian split dilakukan pada tahap persiapan eksperimen."
    )

    st.markdown("### 2. Distribusi Gambar per Kelas & Status Audit Leakage")
    col_prop, col_leak = st.columns(2, gap="large")
    with col_prop:
        split_prop_df = compute_split_proportions(audit_df)
        st.markdown("**Proporsi jumlah gambar per split**")
        st.dataframe(
            split_prop_df.style.format({"image_share_%": "{:.2f}"}),
            width="stretch",
            hide_index=True,
        )
    with col_leak:
        st.markdown("**Status Audit Data Leakage Lintas Split**")
        l1, l2 = st.columns(2)
        l1.metric(
            "Grup Exact Duplicate (MD5)",
            _format_optional_int(info.get("exact_cross_split_groups")),
        )
        l2.metric(
            "Kandidat Near-Duplicate",
            _format_optional_int(info.get("near_duplicate_candidates")),
        )
        st.caption(
            "Nilai akan terisi otomatis setelah audit leakage dijalankan pada split train/valid/test "
            "dan disimpan ke `model_info.json`."
        )

    pivot_df = pivot_class_distribution(class_dist_df)
    if not pivot_df.empty:
        st.markdown("**Distribusi jumlah gambar per kelas**")
        st.dataframe(pivot_df, width="stretch")
        st.bar_chart(pivot_df)

    st.divider()
    st.markdown("### 3. Utilitas Interaktif Uji Leakage Dua Gambar")
    st.write(
        "Memeriksa apakah dua gambar ikan akuarium merupakan *exact duplicate* (MD5 identik) "
        "atau kandidat *near-duplicate* menggunakan **dHash 64-bit (`Hamming ≤ 2`)** dan "
        "**Thumbnail 32×32 grayscale (`MAD ≤ 3,0`)**."
    )
    lk_col1, lk_col2 = st.columns(2)
    with lk_col1:
        leak_file_a = st.file_uploader(
            "Gambar A (mis. dari split train)",
            type=["jpg", "jpeg", "png", "webp"],
            key="leak_img_a",
        )
    with lk_col2:
        leak_file_b = st.file_uploader(
            "Gambar B (mis. dari split valid/test)",
            type=["jpg", "jpeg", "png", "webp"],
            key="leak_img_b",
        )

    if leak_file_a is not None and leak_file_b is not None:
        try:
            bytes_a = leak_file_a.getvalue()
            bytes_b = leak_file_b.getvalue()
            img_a = validate_and_open_image(bytes_a, filename=sanitize_filename(leak_file_a.name))
            img_b = validate_and_open_image(bytes_b, filename=sanitize_filename(leak_file_b.name))
            cmp_res = compare_image_leakage(bytes_a, img_a, bytes_b, img_b)

            if cmp_res.is_exact_duplicate:
                st.error(cmp_res.status_label)
            elif cmp_res.is_near_duplicate_candidate:
                st.warning(cmp_res.status_label)
            else:
                st.success(cmp_res.status_label)

            r1, r2, r3 = st.columns(3)
            r1.metric("MD5 Identik", "Ya" if cmp_res.is_exact_duplicate else "Tidak")
            r2.metric("dHash Hamming Distance", f"{cmp_res.hamming_distance} (batas ≤ 2)")
            r3.metric("Thumbnail 32×32 MAD", f"{cmp_res.thumbnail_mad:.3f} (batas ≤ 3.0)")
        except InputValidationError as exc:
            st.warning(str(exc))
        except Exception:
            st.error("Gagal membandingkan kedua gambar.")


# ===========================================================================
# TAB 4: EVALUASI MODEL KLASIFIKASI
# ===========================================================================
with tab_eval:
    train_cfg: dict = artifacts["training_config"]  # type: ignore[assignment]
    val_comp_df: pd.DataFrame = artifacts["val_comparison"]  # type: ignore[assignment]
    val_pc_df: pd.DataFrame = artifacts["val_per_class"]  # type: ignore[assignment]
    test_comp_df: pd.DataFrame = artifacts["test_comparison"]  # type: ignore[assignment]
    test_pc_df: pd.DataFrame = artifacts["test_per_class"]  # type: ignore[assignment]

    st.markdown("### 1. Protokol Training Terkontrol")
    st.write(
        f"Konfigurasi eksperimen klasifikasi pada dataset `{DATASET_DISPLAY_SLUG}` dirancang "
        f"*apple-to-apple* antara *baseline* (`{info.get('baseline', 'YOLOv8n-cls')}`) dan "
        f"*challenger* (`{info.get('challenger', 'YOLOv8s-cls')}`) dengan parameter acak terkunci "
        f"(`seed={train_cfg.get('seed', 42)}`, `imgsz={train_cfg.get('imgsz', 224)}`, "
        f"`epochs={train_cfg.get('epochs', 60)}`, `batch={train_cfg.get('batch', 16)}`)."
    )
    with st.expander("Lihat konfigurasi training lengkap (`training_config.json`)"):
        st.json(train_cfg, expanded=True)

    st.markdown("### 2. Seleksi & Penguncian Model pada Validation Set")
    if val_comp_df.empty:
        st.info(
            f"Hasil evaluasi validation set untuk dataset `{DATASET_DISPLAY_SLUG}` belum tersedia. "
            "Setelah training selesai, perbarui `data/validation_model_comparison.csv`, "
            "`data/val_per_class_metrics.csv`, dan `model_info.json` untuk menampilkan perbandingan metrik."
        )
    else:
        ranked_val, locked_model_name = select_best_model_from_validation(val_comp_df)
        st.success(
            f"**MODEL TERKUNCI: {locked_model_name or '—'}** · Validation Top-1 Accuracy = "
            f"`{_format_optional_metric(info.get('val_top1_acc'), 4)}` "
            "(diurutkan berdasarkan `Top-1 Accuracy`, lalu `Macro F1`, lalu `Inference ms/image`). "
            "Test set tidak digunakan pada tahap pemilihan model."
        )
        val_format = {
            col: fmt
            for col, fmt in {
                "Top-1 Accuracy": "{:.4f}",
                "Top-5 Accuracy": "{:.4f}",
                "Macro Precision": "{:.4f}",
                "Macro Recall": "{:.4f}",
                "Macro F1": "{:.4f}",
                "Params": "{:,}",
                "Model MB": "{:.1f}",
                "Train min": "{:.1f}",
                "Inference ms/image": "{:.2f}",
            }.items()
            if col in ranked_val.columns
        }
        st.dataframe(ranked_val.style.format(val_format), width="stretch", hide_index=True)

        chart_cols = [
            c
            for c in ["Top-1 Accuracy", "Top-5 Accuracy", "Macro Precision", "Macro Recall", "Macro F1"]
            if c in ranked_val.columns
        ]
        if chart_cols and "Model" in ranked_val.columns:
            st.markdown("**Perbandingan Validation Set antar Model**")
            st.bar_chart(ranked_val.set_index("Model")[chart_cols])

        if not val_pc_df.empty:
            pc_fmt = {c: "{:.4f}" for c in ["Precision", "Recall", "F1"] if c in val_pc_df.columns}
            with st.expander(f"Metrik per kelas pada Validation Set — {locked_model_name or 'Model'}"):
                st.dataframe(val_pc_df.style.format(pc_fmt), width="stretch", hide_index=True)

    st.divider()
    st.markdown("### 3. Evaluasi Akhir pada Test Set Setelah Model Dikunci")
    if test_comp_df.empty:
        st.info(
            f"Hasil evaluasi test set untuk dataset `{DATASET_DISPLAY_SLUG}` belum tersedia. "
            "Setelah model dikunci dari validation set dan dievaluasi pada test set, "
            "perbarui `data/test_model_comparison.csv` dan `data/test_per_class_metrics.csv`."
        )
    else:
        st.write(
            "Setelah model dikunci dari validation set, evaluasi dilakukan pada test set "
            "untuk mengukur kemampuan generalisasi akhir."
        )
        test_format = {
            col: fmt
            for col, fmt in {
                "Top-1 Accuracy": "{:.4f}",
                "Top-5 Accuracy": "{:.4f}",
                "Macro Precision": "{:.4f}",
                "Macro Recall": "{:.4f}",
                "Macro F1": "{:.4f}",
                "Inference ms/image": "{:.2f}",
            }.items()
            if col in test_comp_df.columns
        }
        st.dataframe(
            test_comp_df.fillna("").style.format(test_format),
            width="stretch",
            hide_index=True,
        )

        if not test_pc_df.empty and "F1" in test_pc_df.columns:
            test_pc_sorted = test_pc_df.sort_values("F1", ascending=True).reset_index(drop=True)
            st.markdown("**Metrik per kelas pada Test Set (diurutkan berdasarkan F1)**")
            t_left, t_right = st.columns([1.25, 1], gap="large")
            pc_fmt = {c: "{:.4f}" for c in ["Precision", "Recall", "F1"] if c in test_pc_sorted.columns}
            with t_left:
                st.dataframe(
                    test_pc_sorted.style.format(pc_fmt),
                    width="stretch",
                    hide_index=True,
                )
            with t_right:
                if "class_name" in test_pc_sorted.columns:
                    st.bar_chart(test_pc_sorted.set_index("class_name")[["F1"]])


# ===========================================================================
# TAB 5: TENTANG MODEL
# ===========================================================================
with tab_model:
    st.markdown("### Tentang aplikasi & eksperimen")
    st.write(
        f"**{APP_NAME}** adalah aplikasi klasifikasi gambar ikan akuarium yang dibangun untuk "
        f"mengenali {len(CLASS_NAMES)} kategori pada dataset Kaggle **`{DATASET_DISPLAY_SLUG}`**. "
        "Model dipilih melalui protokol evaluasi terkontrol pada validation set sebelum "
        "diuji pada test set."
    )
    cols = st.columns(4)
    cols[0].metric("Val Top-1 Acc", _format_optional_metric(info.get("val_top1_acc")))
    cols[1].metric("Val Top-5 Acc", _format_optional_metric(info.get("val_top5_acc")))
    cols[2].metric("Test Top-1 Acc", _format_optional_metric(info.get("test_top1_acc")))
    cols[3].metric("Test Top-5 Acc", _format_optional_metric(info.get("test_top5_acc")))
    st.markdown(
        "**Batasan:** hasil klasifikasi hanya mencakup 6 kategori pada dataset "
        "(`Bete`, `Cray`, `Discuss`, `Gold`, `Guppy`, `Oscar`) serta bergantung pada "
        "kualitas gambar, kejernihan air akuarium, pencahayaan, sudut pengambilan foto, "
        "dan batas keyakinan inferensi."
    )
    st.caption(
        f"Dataset: {DATASET_DISPLAY_NAME} ({DATASET_DISPLAY_SLUG}), "
        f"lisensi {DATASET_DISPLAY_LICENSE}."
    )
    with st.expander("Metadata eksperimen"):
        st.json(info, expanded=False)

st.markdown(
    f'<div class="foot">{APP_NAME} · {APP_SUBTITLE} · Streamlit</div>',
    unsafe_allow_html=True,
)
