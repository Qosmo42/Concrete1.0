"""Deep model: small CNN (Keras)."""
import json, time
import numpy as np
import tensorflow as tf
from tensorflow.keras import layers, models
from common import ROOT, SIZE, CLASSES

d = np.load(ROOT / "data.npz")
Xtr, ytr = d["Xtr"][..., None], d["ytr"]
Xva, yva = d["Xva"][..., None], d["yva"]

model = models.Sequential([
    layers.Input((SIZE, SIZE, 1)),
    layers.RandomRotation(0.05),
    layers.RandomZoom(0.1),
    layers.Conv2D(32, 3, padding="same", activation="relu"), layers.MaxPooling2D(),
    layers.Conv2D(64, 3, padding="same", activation="relu"), layers.MaxPooling2D(),
    layers.Conv2D(128, 3, padding="same", activation="relu"), layers.MaxPooling2D(),
    layers.Flatten(),
    layers.Dense(128, activation="relu", name="embedding"),  # used for the similarity map
    layers.Dropout(0.4),
    layers.Dense(len(CLASSES), activation="softmax"),
])
model.compile("adam", "sparse_categorical_crossentropy", metrics=["accuracy"])

t0 = time.time()
model.fit(Xtr, ytr, validation_data=(Xva, yva), epochs=int(__import__("os").environ.get("EPOCHS",30)), batch_size=64,
          callbacks=[tf.keras.callbacks.EarlyStopping(patience=4, restore_best_weights=True)])
train_s = time.time() - t0

print("CNN validation accuracy: %.3f" % model.evaluate(Xva, yva, verbose=0)[1])
model.save(ROOT / "models" / "cnn_model.keras")
json.dump({"train_seconds": train_s}, open(ROOT / "results" / "train_time_cnn.json", "w"))
