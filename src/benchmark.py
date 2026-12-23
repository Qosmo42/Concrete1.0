"""Evaluates SVM, CNN and their ensemble on the SAME held-out test set."""
import csv, json, os, time
import joblib, numpy as np
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from sklearn.metrics import accuracy_score, f1_score, ConfusionMatrixDisplay
from common import ROOT, CLASSES, hog_features

d = np.load(ROOT / "data.npz")
Xva, yva, Xte, yte = d["Xva"], d["yva"], d["Xte"], d["yte"]
fns, sizes = {}, {}

svm = joblib.load(ROOT / "models" / "svm_model.pkl")
fns["SVM"] = lambda X: svm.predict_proba(hog_features(X))
sizes["SVM"] = os.path.getsize(ROOT / "models" / "svm_model.pkl") / 1e6

cnn_path = ROOT / "models" / "cnn_model.keras"
if cnn_path.exists():
    import tensorflow as tf
    cnn = tf.keras.models.load_model(cnn_path)
    fns["CNN"] = lambda X: cnn.predict(X[..., None], batch_size=128, verbose=0)
    sizes["CNN"] = os.path.getsize(cnn_path) / 1e6
else:
    print("cnn_model.keras not found: benchmarking SVM only")

probs, ms = {}, {}
for name, fn in fns.items():
    t0 = time.time(); probs[name] = fn(Xte)
    ms[name] = (time.time() - t0) / len(Xte) * 1000      # ms per image, includes feature extraction

if len(fns) == 2:                                          # pick ensemble weight on validation data
    pv = {k: fns[k](Xva) for k in fns}
    ws = np.linspace(0, 1, 11)
    best_w = max(ws, key=lambda w: accuracy_score(yva, (w * pv["CNN"] + (1 - w) * pv["SVM"]).argmax(1)))
    probs["Ensemble"] = best_w * probs["CNN"] + (1 - best_w) * probs["SVM"]
    ms["Ensemble"] = ms["CNN"] + ms["SVM"]
    sizes["Ensemble"] = sizes["CNN"] + sizes["SVM"]
    json.dump({"cnn_weight": float(best_w)}, open(ROOT / "results" / "ensemble_weight.json", "w"))
    print(f"Ensemble weight for CNN (chosen on validation set): {best_w:.1f}")

rows = [["Model", "Accuracy", "Macro-F1", "Train time (s)", "Predict (ms/img)", "Size (MB)"]]
for name, p in probs.items():
    pred = p.argmax(1)
    tt = ROOT / "results" / f"train_time_{name.lower()}.json"
    train_s = round(json.load(open(tt))["train_seconds"], 1) if tt.exists() else "-"
    rows.append([name, round(accuracy_score(yte, pred), 4), round(f1_score(yte, pred, average="macro"), 4),
                 train_s, round(ms[name], 2), round(sizes[name], 2)])
    ConfusionMatrixDisplay.from_predictions(yte, pred, display_labels=CLASSES, cmap="Blues", xticks_rotation=30)
    plt.title(f"{name} confusion matrix"); plt.tight_layout()
    plt.savefig(ROOT / "results" / f"confusion_{name.lower()}.png", dpi=150); plt.close()

for r in rows: print(" | ".join(str(c) for c in r))
csv.writer(open(ROOT / "results" / "results.csv", "w", newline="")).writerows(rows)
