"""Prediksi jenis sampah dari satu gambar atau satu folder gambar.

    python predict.py --model output/custom/best_model.keras \
        --classes output/custom/class_names.json --image contoh.jpg
    python predict.py --model ... --classes ... --folder folder_uji/
"""
import argparse, json, os
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
import numpy as np
from tensorflow import keras
from sorting_map import kategori

EXT = (".jpg", ".jpeg", ".png", ".bmp")

def predict_image(model, class_names, path, top_k=3):
    size = model.input_shape[1]
    img = keras.utils.load_img(path, target_size=(size, size), color_mode="rgb")
    x = keras.utils.img_to_array(img)[None, ...]
    p = model.predict(x, verbose=0)[0]
    idx = np.argsort(-p)[:top_k]
    return [(class_names[i], float(p[i])) for i in idx]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", required=True)
    ap.add_argument("--classes", required=True)
    ap.add_argument("--image"); ap.add_argument("--folder")
    a = ap.parse_args()
    model = keras.models.load_model(a.model)
    names = json.load(open(a.classes))
    files = [a.image] if a.image else sorted(
        os.path.join(a.folder, f) for f in os.listdir(a.folder) if f.lower().endswith(EXT))
    for f in files:
        top = predict_image(model, names, f)
        kat, tempat = kategori(top[0][0])
        print(f"\n{os.path.basename(f)}")
        for n, s in top:
            print(f"   {n:<12} {s:6.1%}")
        print(f"   -> Kategori: {kat} | {tempat}")

if __name__ == "__main__":
    main()
