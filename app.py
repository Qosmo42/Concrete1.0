"""Demo: upload or draw a single character -> SVM, CNN and Ensemble predictions."""
import json
import sys
from pathlib import Path

sys.path.insert(0, "src")
import joblib
import numpy as np
import gradio as gr
from PIL import Image
from common import ROOT, CLASSES, to_array, hog_features

svm = joblib.load(ROOT / "models" / "svm_model.pkl")
cnn = None
if (ROOT / "models" / "cnn_model.keras").exists():
    import tensorflow as tf
    cnn = tf.keras.models.load_model(ROOT / "models" / "cnn_model.keras")
wf = ROOT / "results" / "ensemble_weight.json"
W = json.load(open(wf))["cnn_weight"] if wf.exists() else 0.5

EXAMPLES_DIR = ROOT / "examples"
EXAMPLE_FILES = [
    [str(p)] for p in [
        EXAMPLES_DIR / "sample_brahmi.png",
        EXAMPLES_DIR / "sample_devanagari.png",
        EXAMPLES_DIR / "sample_tamil.png",
    ] if p.exists()
]


def to_pil(x):
    if x is None:
        return None
    if isinstance(x, dict):                  # Gradio Sketchpad returns a dict
        x = x.get("composite")
    if isinstance(x, (str, Path)):
        return Image.open(x)
    if isinstance(x, np.ndarray):
        return Image.fromarray(x.astype("uint8"))
    if isinstance(x, Image.Image):
        return x
    return None


def predict(img):
    pil_img = to_pil(img)
    if pil_img is None:
        return None, {}, {}, {}
    a = to_array(pil_img)
    # Reject completely blank canvas
    if (a < 0.5).sum() == 0:
        return None, {}, {}, {}
    preview = Image.fromarray((a * 255).clip(0, 255).astype("uint8")).resize((192, 192), Image.NEAREST)
    p_svm = svm.predict_proba(hog_features(a[None]))[0]
    svm_out = dict(zip(CLASSES, map(float, p_svm)))
    if cnn is None:
        return preview, svm_out, {}, {}
    p_cnn = cnn.predict(a[None, ..., None], verbose=0)[0]
    p_ens = W * p_cnn + (1.0 - W) * p_svm
    return (
        preview,
        svm_out,
        dict(zip(CLASSES, map(float, p_cnn))),
        dict(zip(CLASSES, map(float, p_ens))),
    )


def clear_upload():
    return None, None, {}, {}, {}


def clear_draw():
    return None, None, {}, {}, {}


with gr.Blocks(title="Ancient Script Identifier") as demo:
    gr.Markdown(
        "# Ancient Script Identifier\n"
        "Upload a character image or draw one on the canvas to classify it as **Brahmi, Devanagari, or Tamil** "
        "using SVM (HOG + RBF), CNN (Keras), and their weighted Ensemble."
    )
    with gr.Row():
        with gr.Column(scale=1):
            with gr.Tabs():
                with gr.Tab("Upload Image"):
                    img_in = gr.Image(
                        type="pil",
                        sources=["upload", "clipboard"],
                        label="Upload a character image (PNG, JPG, TIFF)",
                        height=300,
                    )
                    with gr.Row():
                        btn_clear_img = gr.Button("Clear")
                        btn_pred_img = gr.Button("Predict Uploaded Image", variant="primary")
                    if EXAMPLE_FILES:
                        gr.Examples(
                            examples=EXAMPLE_FILES,
                            inputs=img_in,
                            label="Sample Test Characters (click to load)",
                        )
                with gr.Tab("Draw Character"):
                    draw_in = gr.Sketchpad(
                        type="pil",
                        label="Draw one character",
                        canvas_size=(300, 300),
                    )
                    with gr.Row():
                        btn_clear_draw = gr.Button("Clear")
                        btn_pred_draw = gr.Button("Predict Drawn Character", variant="primary")

        with gr.Column(scale=1):
            out_svm = gr.Label(label="SVM (HOG + RBF)")
            out_cnn = gr.Label(label="CNN (Keras)")
            out_ens = gr.Label(label=f"Ensemble ({W:.1f} CNN + {1-W:.1f} SVM)")
            out_prev = gr.Image(label="Preprocessed 64×64 Model Input (upscaled)", height=192, interactive=False)

    btn_pred_img.click(predict, inputs=img_in, outputs=[out_prev, out_svm, out_cnn, out_ens])
    img_in.change(predict, inputs=img_in, outputs=[out_prev, out_svm, out_cnn, out_ens])
    btn_clear_img.click(clear_upload, outputs=[img_in, out_prev, out_svm, out_cnn, out_ens])

    btn_pred_draw.click(predict, inputs=draw_in, outputs=[out_prev, out_svm, out_cnn, out_ens])
    btn_clear_draw.click(clear_draw, outputs=[draw_in, out_prev, out_svm, out_cnn, out_ens])


demo.launch()
