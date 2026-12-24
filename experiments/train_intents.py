"""Entrena desde cero con ejemplos sintéticos. No lee la partición de prueba."""
import argparse
import json
import os
from pathlib import Path

os.environ["OPENBLAS_NUM_THREADS"] = "1"
import numpy as np

from nexa.desktop import PERCENTAGES, normalize, parse
from nexa.intents import LABELS, features, propose

ROOT = Path(__file__).resolve().parents[1]


def load(part):
    rows = []
    for line in (ROOT / "datasets/intenciones" / f"{part}.txt").read_text().splitlines():
        label, *phrases = line.split("|")
        rows.extend((normalize(s), label) for s in phrases)
    return rows


def train(rows, seed):
    vocab = sorted({w for s, _ in rows for w in features(s)})
    index = {w: i for i, w in enumerate(vocab)}
    x = np.zeros((len(rows), len(vocab)))
    for i, (s, _) in enumerate(rows):
        for w in features(s):
            x[i, index[w]] += 1/np.sqrt(len(features(s)))
    y = np.array([LABELS.index(label) for _, label in rows])
    rng = np.random.default_rng(seed)
    d = 24
    params = [rng.normal(0, .1, (len(vocab), d)), rng.normal(0, .1, (d, d)),
              np.zeros(d), rng.normal(0, .1, (d, len(LABELS))), np.zeros(len(LABELS))]
    emb, shared, bias, output, offset = params
    m, v = [[np.zeros_like(p) for p in params] for _ in range(2)]
    for step in range(1, 101):
        h = x @ emb
        cache = []
        for _ in range(2):
            update = np.tanh(h @ shared + bias)
            cache.append((h, update))
            h = h + update
        logits = h @ output + offset
        exp = np.exp(logits - logits.max(1, keepdims=True))
        delta = exp / exp.sum(1, keepdims=True)
        delta[np.arange(len(y)), y] -= 1
        delta /= len(rows)
        dh = delta @ output.T
        dw, db = np.zeros_like(shared), np.zeros_like(bias)
        for prev, update in reversed(cache):
            dz = dh * (1 - update**2)
            dw += prev.T @ dz
            db += dz.sum(0)
            dh = dh + dz @ shared.T
        grads = [x.T @ dh, dw, db, h.T @ delta, delta.sum(0)]
        for j, (p, grad) in enumerate(zip(params, grads)):
            m[j] = .9*m[j] + .1*grad
            v[j] = .999*v[j] + .001*grad**2
            p -= .015*(m[j]/(1-.9**step))/(np.sqrt(v[j]/(1-.999**step)) + 1e-8)
    return dict(version=1, seed=seed, labels=list(LABELS), params=sum(p.size for p in params),
                embedding=dict(zip(vocab, emb.round(7).tolist())), shared=shared.T.round(7).tolist(),
                bias=bias.round(7).tolist(), output=output.T.round(7).tolist(),
                offset=offset.round(7).tolist())


def build():
    rows, dev = load("entrenamiento"), load("desarrollo")
    assert len(dict(rows+dev)) == len(rows+dev)
    candidates = []
    for seed in (11, 23, 47):
        data = train(rows, seed)
        for threshold in (.80, .90, .95, .99):
            candidate = dict(data, threshold=threshold)
            results = [(label, (parse(s) or propose(s, PERCENTAGES, candidate)
                                or ("charla", None))[0]) for s, label in dev]
            wrong = sum(a != b and b != "charla" for a, b in results)
            hits = sum(a == b for a, b in results)
            print(seed, threshold, hits, "/", len(dev), "selecciones incorrectas", wrong)
            candidates.append(((-wrong, hits, threshold), candidate))
    return max(candidates, key=lambda pair: pair[0])[1]


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    data = build()
    with args.output.open("x") as f:
        json.dump(data, f, separators=(",", ":"), allow_nan=False)
    print(data["seed"], data["threshold"], data["params"])
