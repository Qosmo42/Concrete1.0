"""
Implementasi Convolutional Neural Network (CNN) untuk Klasifikasi Jenis Sampah
Berdasarkan Citra Digital sebagai Pendukung Pemilahan Sampah.

Mata kuliah : Komputasi Lunak (UAS Gasal 2026/2027)
Dataset     : Garbage Classification (12 kelas, folder per kelas)

Alur program:
 1. Muat daftar path gambar + label dari folder dataset
 2. Bagi data stratified: train 70% / validation 15% / test 15%
 3. Bangun pipeline tf.data (resize, augmentasi hanya pada data latih)
 4. Bangun model (CNN kustom "scratch" atau MobileNetV2 sebagai pembanding)
 5. Latih model (class weight untuk data tidak seimbang, early stopping)
 6. Evaluasi pada data uji: accuracy, precision, recall, F1, confusion matrix
 7. Simpan model, label kelas, grafik, dan laporan metrik ke folder output

Contoh pemakaian:
    python train_cnn.py --data_dir garbage_classification
    python train_cnn.py --data_dir garbage_classification --model mobilenet
    python train_cnn.py --data_dir garbage_classification --max_per_class 100 --epochs 3   # uji cepat
"""
import argparse
import json
import os
import random
import time

import numpy as np

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
import tensorflow as tf
from tensorflow import keras
from tensorflow.keras import layers

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import seaborn as sns
from sklearn.metrics import (classification_report, confusion_matrix,
                             accuracy_score, precision_recall_fscore_support)
from sklearn.model_selection import train_test_split
from sklearn.utils.class_weight import compute_class_weight

VALID_EXT = (".jpg", ".jpeg", ".png", ".bmp")


# --------------------------------------------------------------------------
# 1. Data
# --------------------------------------------------------------------------
def set_seed(seed):
    random.seed(seed)
    np.random.seed(seed)
    tf.random.set_seed(seed)


def list_images(data_dir, max_per_class=None, seed=42):
    """Kembalikan (daftar path, daftar label int, nama kelas)."""
    class_names = sorted(
        d for d in os.listdir(data_dir)
        if os.path.isdir(os.path.join(data_dir, d))
    )
    if not class_names:
        raise SystemExit(f"Tidak ada subfolder kelas di: {data_dir}")
    rng = random.Random(seed)
    paths, labels = [], []
    for idx, cname in enumerate(class_names):
        folder = os.path.join(data_dir, cname)
        files = sorted(f for f in os.listdir(folder) if f.lower().endswith(VALID_EXT))
        if max_per_class and len(files) > max_per_class:
            rng.shuffle(files)
            files = files[:max_per_class]
        for f in files:
            paths.append(os.path.join(folder, f))
            labels.append(idx)
    return np.array(paths), np.array(labels), class_names


def split_data(paths, labels, seed=42):
    """Stratified 70/15/15."""
    p_tr, p_tmp, y_tr, y_tmp = train_test_split(
        paths, labels, test_size=0.30, stratify=labels, random_state=seed)
    p_va, p_te, y_va, y_te = train_test_split(
        p_tmp, y_tmp, test_size=0.50, stratify=y_tmp, random_state=seed)
    return (p_tr, y_tr), (p_va, y_va), (p_te, y_te)


def _load_image(path, label, img_size, num_classes):
    img = tf.io.read_file(path)
    img = tf.io.decode_image(img, channels=3, expand_animations=False)
    img = tf.image.resize(img, (img_size, img_size))
    img.set_shape((img_size, img_size, 3))
    return img, tf.one_hot(label, num_classes)


def make_dataset(paths, labels, img_size, num_classes, batch_size, training):
    ds = tf.data.Dataset.from_tensor_slices((paths, labels))
    if training:
        ds = ds.shuffle(len(paths), reshuffle_each_iteration=True)
    ds = ds.map(lambda p, y: _load_image(p, y, img_size, num_classes),
                num_parallel_calls=tf.data.AUTOTUNE)
    return ds.batch(batch_size).prefetch(tf.data.AUTOTUNE)


# --------------------------------------------------------------------------
# 2. Model
# --------------------------------------------------------------------------
def augmentation_block():
    return keras.Sequential([
        layers.RandomFlip("horizontal"),
        layers.RandomRotation(0.1),
        layers.RandomZoom(0.15),
        layers.RandomContrast(0.15),
    ], name="augmentasi")


def build_custom_cnn(img_size, num_classes):
    """CNN dari nol: 4 blok Conv-BN-ReLU-MaxPool -> GAP -> Dense -> Softmax."""
    inputs = keras.Input((img_size, img_size, 3))
    x = augmentation_block()(inputs)          # aktif hanya saat training
    x = layers.Rescaling(1.0 / 255)(x)
    for filters in (32, 64, 128, 256):
        x = layers.Conv2D(filters, 3, padding="same", use_bias=False)(x)
        x = layers.BatchNormalization()(x)
        x = layers.Activation("relu")(x)
        x = layers.Conv2D(filters, 3, padding="same", use_bias=False)(x)
        x = layers.BatchNormalization()(x)
        x = layers.Activation("relu")(x)
        x = layers.MaxPooling2D()(x)
        x = layers.Dropout(0.25)(x)
    x = layers.GlobalAveragePooling2D()(x)
    x = layers.Dense(256, activation="relu")(x)
    x = layers.Dropout(0.5)(x)
    outputs = layers.Dense(num_classes, activation="softmax")(x)
    return keras.Model(inputs, outputs, name="cnn_sampah")


def build_mobilenet(img_size, num_classes):
    """Transfer learning MobileNetV2 (ImageNet) sebagai model pembanding."""
    inputs = keras.Input((img_size, img_size, 3))
    x = augmentation_block()(inputs)
    x = keras.applications.mobilenet_v2.preprocess_input(x)
    try:
        base = keras.applications.MobileNetV2(
            input_shape=(img_size, img_size, 3), include_top=False, weights="imagenet")
    except Exception as e:  # tanpa internet
        print("[PERINGATAN] Bobot ImageNet gagal diunduh, pakai bobot acak:", e)
        base = keras.applications.MobileNetV2(
            input_shape=(img_size, img_size, 3), include_top=False, weights=None)
    base.trainable = False
    x = base(x, training=False)
    x = layers.GlobalAveragePooling2D()(x)
    x = layers.Dropout(0.3)(x)
    outputs = layers.Dense(num_classes, activation="softmax")(x)
    return keras.Model(inputs, outputs, name="mobilenetv2_sampah")


# --------------------------------------------------------------------------
# 3. Visualisasi & evaluasi
# --------------------------------------------------------------------------
def plot_history(history, out_path):
    h = history.history
    fig, ax = plt.subplots(1, 2, figsize=(11, 4))
    ax[0].plot(h["accuracy"], label="train")
    ax[0].plot(h["val_accuracy"], label="validasi")
    ax[0].set_title("Akurasi"); ax[0].set_xlabel("Epoch"); ax[0].legend()
    ax[1].plot(h["loss"], label="train")
    ax[1].plot(h["val_loss"], label="validasi")
    ax[1].set_title("Loss"); ax[1].set_xlabel("Epoch"); ax[1].legend()
    fig.tight_layout(); fig.savefig(out_path, dpi=150); plt.close(fig)


def plot_confusion(cm, class_names, out_path, normalize=False):
    data = cm.astype(float) / cm.sum(axis=1, keepdims=True) if normalize else cm
    fig, ax = plt.subplots(figsize=(9, 7.5))
    sns.heatmap(data, annot=True, fmt=".2f" if normalize else "d", cmap="Blues",
                xticklabels=class_names, yticklabels=class_names, ax=ax)
    ax.set_xlabel("Prediksi"); ax.set_ylabel("Aktual")
    ax.set_title("Confusion Matrix" + (" (ternormalisasi)" if normalize else ""))
    plt.setp(ax.get_xticklabels(), rotation=45, ha="right")
    fig.tight_layout(); fig.savefig(out_path, dpi=150); plt.close(fig)


def save_misclassified(paths, y_true, y_pred, probs, class_names, out_path, n=12):
    wrong = np.where(y_true != y_pred)[0]
    if len(wrong) == 0:
        return
    wrong = wrong[np.argsort(-probs[wrong].max(axis=1))][:n]  # salah dengan keyakinan tertinggi
    cols = 4
    rows = int(np.ceil(len(wrong) / cols))
    fig, axes = plt.subplots(rows, cols, figsize=(3 * cols, 3.2 * rows))
    axes = np.atleast_1d(axes).ravel()
    for ax in axes:
        ax.axis("off")
    for ax, i in zip(axes, wrong):
        ax.imshow(keras.utils.load_img(paths[i], target_size=(160, 160)))
        ax.set_title(f"A: {class_names[y_true[i]]}\nP: {class_names[y_pred[i]]} "
                     f"({probs[i].max():.0%})", fontsize=8)
    fig.suptitle("Contoh kesalahan klasifikasi (A=aktual, P=prediksi)")
    fig.tight_layout(); fig.savefig(out_path, dpi=150); plt.close(fig)


# --------------------------------------------------------------------------
# 4. Main
# --------------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data_dir", required=True, help="folder berisi subfolder per kelas")
    ap.add_argument("--out_dir", default="output")
    ap.add_argument("--model", choices=["custom", "mobilenet"], default="custom")
    ap.add_argument("--img_size", type=int, default=128)
    ap.add_argument("--batch_size", type=int, default=32)
    ap.add_argument("--epochs", type=int, default=30)
    ap.add_argument("--lr", type=float, default=1e-3)
    ap.add_argument("--max_per_class", type=int, default=None,
                    help="batasi jumlah gambar per kelas (untuk uji cepat)")
    ap.add_argument("--no_class_weight", action="store_true")
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()

    set_seed(args.seed)
    out = os.path.join(args.out_dir, args.model)
    os.makedirs(out, exist_ok=True)

    # --- data
    paths, labels, class_names = list_images(args.data_dir, args.max_per_class, args.seed)
    num_classes = len(class_names)
    (p_tr, y_tr), (p_va, y_va), (p_te, y_te) = split_data(paths, labels, args.seed)
    print(f"Kelas ({num_classes}): {class_names}")
    print(f"Total {len(paths)} | train {len(p_tr)} | val {len(p_va)} | test {len(p_te)}")

    with open(os.path.join(out, "class_names.json"), "w") as f:
        json.dump(class_names, f, indent=2)
    with open(os.path.join(out, "split_info.json"), "w") as f:
        json.dump({"train": int(len(p_tr)), "val": int(len(p_va)), "test": int(len(p_te)),
                   "per_class_total": {c: int((labels == i).sum()) for i, c in enumerate(class_names)}},
                  f, indent=2)

    train_ds = make_dataset(p_tr, y_tr, args.img_size, num_classes, args.batch_size, True)
    val_ds = make_dataset(p_va, y_va, args.img_size, num_classes, args.batch_size, False)
    test_ds = make_dataset(p_te, y_te, args.img_size, num_classes, args.batch_size, False)

    # --- model
    build = build_custom_cnn if args.model == "custom" else build_mobilenet
    model = build(args.img_size, num_classes)
    model.compile(optimizer=keras.optimizers.Adam(args.lr),
                  loss="categorical_crossentropy", metrics=["accuracy"])
    model.summary()

    class_weight = None
    if not args.no_class_weight:
        w = compute_class_weight("balanced", classes=np.arange(num_classes), y=y_tr)
        class_weight = {i: float(v) for i, v in enumerate(w)}
        print("Class weight:", {class_names[i]: round(v, 2) for i, v in class_weight.items()})

    callbacks = [
        keras.callbacks.ModelCheckpoint(os.path.join(out, "best_model.keras"),
                                        monitor="val_accuracy", save_best_only=True, verbose=1),
        keras.callbacks.EarlyStopping(monitor="val_loss", patience=7,
                                      restore_best_weights=True, verbose=1),
        keras.callbacks.ReduceLROnPlateau(monitor="val_loss", factor=0.5, patience=3,
                                          min_lr=1e-6, verbose=1),
        keras.callbacks.CSVLogger(os.path.join(out, "training_log.csv")),
    ]

    # --- latih
    t0 = time.time()
    history = model.fit(train_ds, validation_data=val_ds, epochs=args.epochs,
                        class_weight=class_weight, callbacks=callbacks)
    train_time = time.time() - t0
    plot_history(history, os.path.join(out, "kurva_training.png"))

    # --- evaluasi pada data uji (model terbaik)
    best = keras.models.load_model(os.path.join(out, "best_model.keras"))
    probs = best.predict(test_ds, verbose=0)
    y_pred = probs.argmax(axis=1)

    acc = accuracy_score(y_te, y_pred)
    prec, rec, f1, _ = precision_recall_fscore_support(y_te, y_pred, average="macro",
                                                       zero_division=0)
    _, _, f1w, _ = precision_recall_fscore_support(y_te, y_pred, average="weighted",
                                                   zero_division=0)
    report_txt = classification_report(y_te, y_pred, target_names=class_names,
                                       digits=4, zero_division=0)
    cm = confusion_matrix(y_te, y_pred, labels=np.arange(num_classes))

    # waktu inferensi per gambar
    t1 = time.time(); best.predict(test_ds, verbose=0)
    infer_ms = (time.time() - t1) / len(p_te) * 1000

    print("\n=== HASIL PENGUJIAN (data uji) ===")
    print(report_txt)
    print(f"Accuracy={acc:.4f}  Macro-F1={f1:.4f}  Weighted-F1={f1w:.4f}")

    with open(os.path.join(out, "classification_report.txt"), "w") as f:
        f.write(report_txt)
    np.savetxt(os.path.join(out, "confusion_matrix.csv"), cm, fmt="%d", delimiter=",")
    plot_confusion(cm, class_names, os.path.join(out, "confusion_matrix.png"))
    plot_confusion(cm, class_names, os.path.join(out, "confusion_matrix_norm.png"), True)
    save_misclassified(p_te, y_te, y_pred, probs, class_names,
                       os.path.join(out, "contoh_salah_prediksi.png"))

    metrics = {
        "model": args.model, "img_size": args.img_size, "epochs_dijalankan": len(history.history["loss"]),
        "test_accuracy": float(acc), "macro_precision": float(prec), "macro_recall": float(rec),
        "macro_f1": float(f1), "weighted_f1": float(f1w),
        "best_val_accuracy": float(max(history.history["val_accuracy"])),
        "train_time_sec": round(train_time, 1), "inference_ms_per_image": round(infer_ms, 2),
        "n_params": int(best.count_params()),
        "model_size_mb": round(os.path.getsize(os.path.join(out, "best_model.keras")) / 1e6, 2),
    }
    with open(os.path.join(out, "metrics.json"), "w") as f:
        json.dump(metrics, f, indent=2)
    print(json.dumps(metrics, indent=2))
    print(f"\nSemua keluaran tersimpan di: {out}/")


if __name__ == "__main__":
    main()
