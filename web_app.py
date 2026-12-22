"""Aplikasi web klasifikasi sampah (Flask).

Jalankan:
    python web_app.py --model output/custom/best_model.keras --classes output/custom/class_names.json
Buka http://127.0.0.1:5000 di browser. Dari HP di WiFi yang sama: http://<IP-laptop>:5000
(kamera HP butuh HTTPS; unggah foto dari galeri tetap bisa lewat HTTP).
API: POST /predict (form-data, field 'image') -> JSON.
"""
import argparse, io, json, os
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
import numpy as np
from flask import Flask, jsonify, render_template, request
from PIL import Image, UnidentifiedImageError
from tensorflow import keras
from sorting_map import kategori

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 8 * 1024 * 1024  # maks 8 MB
MODEL, NAMES, SIZE = None, None, None


def load(model_path, classes_path):
    global MODEL, NAMES, SIZE
    MODEL = keras.models.load_model(model_path)
    NAMES = json.load(open(classes_path))
    SIZE = MODEL.input_shape[1]


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/predict", methods=["POST"])
def predict():
    f = request.files.get("image")
    if f is None or f.filename == "":
        return jsonify(error="Tidak ada gambar yang diunggah."), 400
    try:
        img = Image.open(io.BytesIO(f.read())).convert("RGB").resize((SIZE, SIZE))
    except (UnidentifiedImageError, OSError):
        return jsonify(error="File bukan gambar yang valid."), 400
    p = MODEL.predict(np.asarray(img, dtype="float32")[None, ...], verbose=0)[0]
    order = np.argsort(-p)[:5]
    top = NAMES[int(order[0])]
    kat, tempat = kategori(top)
    return jsonify(
        kelas=top, confidence=float(p[order[0]]), kategori=kat, tempat=tempat,
        top5=[{"kelas": NAMES[int(i)], "prob": float(p[i])} for i in order],
        peringatan="Keyakinan rendah, coba foto ulang dengan latar polos." if p[order[0]] < 0.6 else None,
    )


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", required=True)
    ap.add_argument("--classes", required=True)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=5000)
    a = ap.parse_args()
    load(a.model, a.classes)
    app.run(host=a.host, port=a.port, debug=False)
