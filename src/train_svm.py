"""Classical model: HOG features + RBF SVM."""
import json, time
import joblib, numpy as np
from sklearn.svm import SVC
from sklearn.metrics import accuracy_score
from common import ROOT, hog_features

d = np.load(ROOT / "data.npz")
t0 = time.time()
Ftr = hog_features(d["Xtr"])
svm = SVC(kernel="rbf", C=10, gamma="scale", probability=True)  # probability=True is needed for the ensemble
svm.fit(Ftr, d["ytr"])
train_s = time.time() - t0

val_acc = accuracy_score(d["yva"], svm.predict(hog_features(d["Xva"])))
print(f"SVM validation accuracy: {val_acc:.3f}  (trained in {train_s:.0f}s)")
joblib.dump(svm, ROOT / "models" / "svm_model.pkl")
json.dump({"train_seconds": train_s}, open(ROOT / "results" / "train_time_svm.json", "w"))
