"""Streamlit web app for Ancient Script Analysis (Brahmi, Devanagari, Tamil)."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "src"))

import joblib
import numpy as np
import pandas as pd
import streamlit as st
from PIL import Image
from common import CLASSES, hog_features, to_array

try:
    from streamlit_drawable_canvas import st_canvas
    HAS_CANVAS = True
except Exception:
    HAS_CANVAS = False

st.set_page_config(
    page_title="Ancient Script Analysis",
    page_icon="📜",
    layout="wide",
)


@st.cache_resource(show_spinner="Loading trained SVM & CNN models...")
def load_models():
    svm_model = joblib.load(ROOT / "models" / "svm_model.pkl")
    cnn_model = None
    emb_model = None
    cnn_path = ROOT / "models" / "cnn_model.keras"
    if cnn_path.exists():
        import tensorflow as tf
        cnn_model = tf.keras.models.load_model(cnn_path)
        try:
            emb_model = tf.keras.Model(cnn_model.inputs, cnn_model.get_layer("embedding").output)
        except Exception:
            emb_model = None
    wf = ROOT / "results" / "ensemble_weight.json"
    weight = json.loads(wf.read_text())["cnn_weight"] if wf.exists() else 0.5

    glyph_bank = None
    bank_path = ROOT / "models" / "glyph_bank.npz"
    if bank_path.exists():
        data = np.load(bank_path, allow_pickle=False)
        glyph_bank = {
            "cnn_embeddings": data["cnn_embeddings"],
            "hog_embeddings": data["hog_embeddings"],
            "scripts": data["scripts"],
            "labels": data["labels"],
            "thumbs": data["thumbs"],
        }
    return svm_model, cnn_model, emb_model, float(weight), glyph_bank


def l2_norm_1d(vec):
    n = float(np.linalg.norm(vec))
    return vec / max(n, 1e-12)


def find_similar_glyphs(arr64, emb_model, glyph_bank, method="HOG Stroke Shape", top_k=3):
    if glyph_bank is None:
        return None
    if method == "CNN 128-d Embedding" and emb_model is not None:
        q = l2_norm_1d(emb_model.predict(arr64[None, ..., None], verbose=0)[0])
        sims = glyph_bank["cnn_embeddings"] @ q
    else:
        q = l2_norm_1d(hog_features(arr64[None])[0])
        sims = glyph_bank["hog_embeddings"] @ q

    matches = {}
    for sc in CLASSES:
        idx = np.where(glyph_bank["scripts"] == sc)[0]
        if len(idx) == 0:
            matches[sc] = []
            continue
        top_idx = idx[np.argsort(sims[idx])[::-1][:top_k]]
        matches[sc] = [
            {
                "label": str(glyph_bank["labels"][i]),
                "score": float(np.clip(sims[i], 0.0, 1.0)),
                "thumb": Image.fromarray(glyph_bank["thumbs"][i]).resize((112, 112), Image.NEAREST),
            }
            for i in top_idx
        ]
    return matches


def predict_pil(pil_img, svm_model, cnn_model, weight):
    a = to_array(pil_img)
    if (a < 0.5).sum() == 0:
        return None, None, None, None, None
    preview = Image.fromarray((a * 255).clip(0, 255).astype("uint8")).resize((192, 192), Image.NEAREST)
    p_svm = svm_model.predict_proba(hog_features(a[None]))[0]
    svm_out = dict(zip(CLASSES, map(float, p_svm)))
    if cnn_model is None:
        return a, preview, svm_out, None, None
    p_cnn = cnn_model.predict(a[None, ..., None], verbose=0)[0]
    p_ens = weight * p_cnn + (1.0 - weight) * p_svm
    cnn_out = dict(zip(CLASSES, map(float, p_cnn)))
    ens_out = dict(zip(CLASSES, map(float, p_ens)))
    return a, preview, svm_out, cnn_out, ens_out


def render_probs(title, probs):
    if probs is None:
        return
    ordered = sorted(probs.items(), key=lambda kv: kv[1], reverse=True)
    with st.container(border=True):
        st.markdown(f"**{title}**")
        for cls, score in ordered:
            c1, c2 = st.columns([3, 1])
            c1.write(cls)
            c2.markdown(f"<div style='text-align:right;font-weight:700'>{score * 100:.1f}%</div>", unsafe_allow_html=True)
            st.progress(max(0.0, min(1.0, float(score))))


# Header
st.title("Ancient Script Analysis: Classification & Similarity")
st.caption(
    "Classify isolated character images into **Brahmi, Devanagari, or Tamil** using "
    "a classical **HOG + RBF SVM**, a 3-block **Keras CNN**, and their weighted **Ensemble**."
)

m1, m2, m3, m4 = st.columns(4)
m1.metric("SVM Test Accuracy", "99.78%", "Train: 46.0 s")
m2.metric("CNN Test Accuracy", "99.85%", "Latency: 0.54 ms")
m3.metric("Ensemble (0.5 / 0.5)", "99.85%", "1,350 test imgs")
m4.metric("Scripts Covered", "3", "Brahmi | Dev | Tamil")

st.divider()

svm_model, cnn_model, emb_model, ens_weight, glyph_bank = load_models()

SAMPLES = {
    "Try Brahmi Sample": ROOT / "examples" / "sample_brahmi.png",
    "Try Devanagari Sample": ROOT / "examples" / "sample_devanagari.png",
    "Try Tamil Sample": ROOT / "examples" / "sample_tamil.png",
}

if "sample_path" not in st.session_state:
    st.session_state.sample_path = str(SAMPLES["Try Brahmi Sample"])
if "last_upload_id" not in st.session_state:
    st.session_state.last_upload_id = None
if "use_sample" not in st.session_state:
    st.session_state.use_sample = True

left, right = st.columns([1, 1], gap="large")

with left:
    st.subheader("1. Upload, Sample, or Draw a Character")
    tab_upload, tab_draw = st.tabs(["Upload / Sample", "Draw Character"])

    active_img = None
    source_caption = ""

    with tab_upload:
        uploaded = st.file_uploader(
            "Upload PNG, JPG, BMP, or TIFF image",
            type=["png", "jpg", "jpeg", "bmp", "tif", "tiff"],
        )
        if uploaded is not None:
            uid = (uploaded.name, uploaded.size)
            if uid != st.session_state.last_upload_id:
                st.session_state.last_upload_id = uid
                st.session_state.use_sample = False
                st.session_state.active_tab_drawn = False

        st.write("Or click a quick sample character:")
        b1, b2, b3 = st.columns(3)
        for col, (label, path) in zip([b1, b2, b3], SAMPLES.items()):
            if path.exists() and col.button(label, width="stretch"):
                st.session_state.sample_path = str(path)
                st.session_state.use_sample = True
                st.session_state.active_tab_drawn = False

        if not st.session_state.use_sample and uploaded is not None:
            active_img = Image.open(uploaded)
            source_caption = f"Uploaded: {uploaded.name}"
        elif st.session_state.sample_path and Path(st.session_state.sample_path).exists():
            active_img = Image.open(st.session_state.sample_path)
            source_caption = f"Sample: {Path(st.session_state.sample_path).name}"

    with tab_draw:
        if not HAS_CANVAS:
            st.warning("Drawing canvas component is not installed in this environment. Please use Upload / Sample.")
        else:
            st.caption("Draw one character inside the white box (mouse or touch), then click **Predict Drawn Character**.")
            stroke_w = st.slider("Stroke width", min_value=4, max_value=24, value=12, key="stroke_w")
            canvas_res = st_canvas(
                fill_color="rgba(0, 0, 0, 0)",
                stroke_width=stroke_w,
                stroke_color="#000000",
                background_color="#FFFFFF",
                height=300,
                width=300,
                drawing_mode="freedraw",
                return_image_data=True,
                key="script_canvas",
            )
            if st.button("Predict Drawn Character", type="primary", width="stretch"):
                try:
                    img_data = canvas_res.image_data
                except RuntimeError:
                    img_data = None
                if img_data is not None:
                    drawn = Image.fromarray(img_data.astype("uint8"), mode="RGBA")
                    st.session_state.drawn_img = drawn
                    st.session_state.active_tab_drawn = True
                else:
                    st.info("Please draw a character inside the white box first.")
            if st.button("Use Sample / Uploaded Instead", width="stretch"):
                st.session_state.active_tab_drawn = False

    if st.session_state.get("active_tab_drawn") and st.session_state.get("drawn_img") is not None:
        active_img = st.session_state.drawn_img
        source_caption = "Drawn Character"

    if active_img is not None:
        i1, i2 = st.columns(2)
        with i1:
            st.image(active_img, caption=source_caption, width=192)
        arr64, preview, svm_out, cnn_out, ens_out = predict_pil(active_img, svm_model, cnn_model, ens_weight)
        with i2:
            if preview is not None:
                st.image(preview, caption="Preprocessed 64×64 Model Input", width=192)
    else:
        arr64, preview, svm_out, cnn_out, ens_out = None, None, None, None, None

top_script = None
with right:
    st.subheader("2. Prediction Results")
    if svm_out is None:
        st.warning("Could not detect character ink in the image. Please upload a clearer glyph.")
    else:
        final_probs = ens_out if ens_out is not None else svm_out
        top_script, top_conf = max(final_probs.items(), key=lambda kv: kv[1])
        st.success(f"Predicted Script: **{top_script}** ({top_conf * 100:.1f}% confidence)")

        render_probs("SVM (HOG + RBF)", svm_out)
        render_probs("CNN (Keras)", cnn_out)
        render_probs(f"Ensemble ({ens_weight:.1f} CNN + {1 - ens_weight:.1f} SVM)", ens_out)

st.divider()

if arr64 is not None and glyph_bank is not None:
    st.subheader("3. Most Visually Similar Characters (Per Script)")
    sim_method = st.radio(
        "Similarity matching method",
        ["HOG Stroke Shape", "CNN 128-d Embedding"],
        horizontal=True,
        help="HOG Stroke Shape compares direct edge/stroke angles across each letter; CNN 128-d compares learned script-level features.",
    )
    matches = find_similar_glyphs(arr64, emb_model, glyph_bank, method=sim_method, top_k=3)
    if matches:
        sc_cols = st.columns(len(CLASSES), gap="medium")
        for col, sc in zip(sc_cols, CLASSES):
            with col:
                with st.container(border=True):
                    tag = "Predicted script" if sc == top_script else "Cross-script visual match"
                    st.markdown(f"**{sc}**  \n:gray[{tag}]")
                    t_cols = st.columns(3)
                    for tc, item in zip(t_cols, matches[sc]):
                        with tc:
                            st.image(item["thumb"], width="stretch")
                            st.markdown(
                                f"<div style='text-align:center;font-size:0.85rem;font-weight:700'>{item['label']}</div>"
                                f"<div style='text-align:center;font-size:0.78rem;color:#2DD4BF'>{item['score'] * 100:.1f}%</div>",
                                unsafe_allow_html=True,
                            )
    st.caption(
        "Shows the **top 3 visually closest character prototypes** from each script bank "
        "(`23` Brahmi • `49` Devanagari • `156` Tamil HP Labs IDs). "
        "This reflects **visual glyph similarity**, not guaranteed exact letter OCR or historical/phonetic equivalence."
    )
    st.divider()

with st.expander("View Verified Benchmark Table & Result Plots"):
    csv_path = ROOT / "results" / "results.csv"
    if csv_path.exists():
        st.dataframe(pd.read_csv(csv_path), hide_index=True, width="stretch")

    g1, g2, g3 = st.columns(3)
    for col, fname, cap in [
        (g1, "confusion_cnn.png", "CNN Confusion Matrix (1,348/1,350)"),
        (g2, "confusion_svm.png", "SVM Confusion Matrix (1,347/1,350)"),
        (g3, "similarity_map.png", "Visual Similarity Map (Classical MDS)"),
    ]:
        fpath = ROOT / "results" / fname
        if fpath.exists():
            col.image(str(fpath), caption=cap)

    st.caption(
        "**Honest Scope & Note:** Visual embedding distance ≠ historical ancestry (Brahmi is historically ancestral, "
        "yet synthetic BrahmiGAN strokes appear farthest from Devanagari/Tamil). "
        "Phonetic analysis and Indus Valley Script are planned under Future Scope."
    )

st.caption(
    "B.Tech IT Major Project (2026–2027) • Bhumika Papnai, Harshit Khatri, Bhaskar Dangwal & Sudhanshu Bisht "
    "• Guide: Dr. Shri Prakash Dwivedi • Dept. of IT, College of Technology, GBPUAT Pantnagar"
)
