"""Demo web untuk presentasi (2 menit demo). Jalankan:
    python app_demo.py --model output/custom/best_model.keras --classes output/custom/class_names.json
Lalu buka alamat lokal yang tampil (mis. http://127.0.0.1:7860)."""
import argparse, json, os
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
import numpy as np
import gradio as gr
from tensorflow import keras
from sorting_map import kategori

ap = argparse.ArgumentParser()
ap.add_argument("--model", required=True); ap.add_argument("--classes", required=True)
a = ap.parse_args()
model = keras.models.load_model(a.model)
names = json.load(open(a.classes))
SIZE = model.input_shape[1]

def klasifikasi(img):
    if img is None:
        return {}, ""
    x = keras.utils.img_to_array(img.convert("RGB").resize((SIZE, SIZE)))[None, ...]
    p = model.predict(x, verbose=0)[0]
    top = names[int(p.argmax())]
    kat, tempat = kategori(top)
    info = f"**Jenis terdeteksi:** {top} ({p.max():.1%})\n\n**Kategori:** {kat}\n\n**Buang ke:** {tempat}"
    return {n: float(s) for n, s in zip(names, p)}, info

gr.Interface(fn=klasifikasi, inputs=gr.Image(type="pil", label="Unggah / foto sampah"),
             outputs=[gr.Label(num_top_classes=5, label="Probabilitas"), gr.Markdown()],
             title="Klasifikasi Jenis Sampah (CNN)",
             description="Pendukung pemilahan sampah berbasis citra digital.").launch()
