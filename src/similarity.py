"""Script similarity map from CNN embeddings (visual distance, not historical descent)."""
import numpy as np, tensorflow as tf
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from sklearn.manifold import MDS
from sklearn.preprocessing import normalize
from common import ROOT, CLASSES

cnn = tf.keras.models.load_model(ROOT / "models" / "cnn_model.keras")
emb = tf.keras.Model(cnn.inputs, cnn.get_layer("embedding").output)
d = np.load(ROOT / "data.npz")
X, y = d["Xte"], d["yte"]
E = emb.predict(X[..., None], verbose=0)

M = normalize(np.array([E[y == i].mean(0) for i in range(len(CLASSES))]))  # mean embedding per script
D = np.clip(1 - M @ M.T, 0, None); np.fill_diagonal(D, 0)                   # cosine distance
print("Cosine distance matrix:\n", np.round(D, 3))

J = np.eye(len(D)) - np.ones_like(D) / len(D)      # classical MDS (numpy), works on any sklearn version
B = -0.5 * J @ (D ** 2) @ J
vals, vecs = np.linalg.eigh(B)
top = np.argsort(vals)[::-1][:2]
xy = vecs[:, top] * np.sqrt(np.clip(vals[top], 0, None))
plt.figure(figsize=(5, 4))
plt.scatter(xy[:, 0], xy[:, 1], s=120)
for (a, b), n in zip(xy, CLASSES): plt.annotate(n, (a, b), xytext=(6, 6), textcoords="offset points")
plt.title("Script similarity map (CNN embeddings)"); plt.tight_layout()
plt.savefig(ROOT / "results" / "similarity_map.png", dpi=150)
