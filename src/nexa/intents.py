"""Inferencia local de intenciones. El modelo solo propone etiquetas."""
import json
import math
import re
from functools import lru_cache
from pathlib import Path

MODEL = Path(__file__).with_name("intenciones-v1.json")
LABELS = ("hora", "bateria", "ram", "disco", "volumen", "navegador", "terminal",
          "archivos", "ajustar_volumen", "charla")
TARGETS = {
    "hora": {"hora", "reloj"}, "bateria": {"bateria", "carga"},
    "ram": {"ram", "memoria"}, "disco": {"espacio", "almacenamiento", "disco"},
    "volumen": {"volumen", "sonido", "audio"}, "navegador": {"navegador", "web"},
    "terminal": {"terminal", "consola"}, "archivos": {"archivos", "carpetas", "carpeta"},
}
START = {
    "abrir": {"abre", "abrir", "lanza", "inicia", "ejecuta", "muestrame", "pon"},
    "nivel": {"cambia", "ajusta", "pon", "sube", "baja", "fija", "deja"},
    "consulta": {"que", "cual", "cuanto", "cuanta", "cuantos", "como", "a", "me",
                 "dime", "dame", "consulta", "mira", "revisa", "muestrame", "nivel", "estado"},
}


def features(s):
    return re.sub(r"\b[0-9]+\b", "numero", s).split()


@lru_cache(maxsize=1)
def weights():
    data = json.loads(MODEL.read_text())
    if data["labels"] != list(LABELS) or data["version"] != 1:
        raise ValueError("Versión de intenciones incompatible")
    return data


def predict(s, data):
    rows = [data["embedding"][w] for w in features(s) if w in data["embedding"]]
    if not rows:
        return "charla", 1.
    h = [sum(col)/math.sqrt(len(rows)) for col in zip(*rows)]
    for _ in range(2):
        h = [x + math.tanh(sum(a*b for a, b in zip(h, col)) + bias)
             for x, col, bias in zip(h, data["shared"], data["bias"])]
    logits = [sum(a*b for a, b in zip(h, col)) + bias
              for col, bias in zip(data["output"], data["offset"])]
    best = max(logits)
    return LABELS[logits.index(best)], 1/sum(math.exp(v-best) for v in logits)


def propose(s, percentages, data=None):
    if len(s) > 120 or not re.fullmatch(r"[a-z0-9 ]+%?", s):
        return None
    data = weights() if data is None else data
    clean = re.sub(r" ?%$| por ciento$", "", s)
    value = None
    if re.search(r"\b(volumen|sonido|audio)\b", clean):
        match = re.fullmatch(r"(.+ (?:a|al|en)) ([a-z ]+|[0-9]{1,3})", clean)
        if match:
            arg = match[2]
            value = int(arg) if arg.isdigit() else percentages.get(arg)
            if value is not None:
                clean = f"{match[1]} {value}"
    words = features(clean)
    if not words or len(words) > 12 or any(w not in data["embedding"] for w in words):
        return None
    if set(words) & {"no", "ni", "sin", "nunca", "y", "o", "pero", "si", "recuerda",
                     "olvida", "corrige", "explica", "explicame", "comoquiera"}:
        return None
    targets = [k for k, synonyms in TARGETS.items() if synonyms.intersection(words)]
    if len(targets) != 1:
        return None
    label, probability = predict(clean, data)
    if probability < data["threshold"]:
        return None
    if label == "ajustar_volumen":
        if (targets != ["volumen"] or words[0] not in START["nivel"] or value is None
                or not 1 <= value <= 100 or words.count("numero") != 1):
            return None
        return label, value
    if label != targets[0] or "numero" in words or clean != s:
        return None
    if label in ("navegador", "terminal", "archivos"):
        if words[0] not in START["abrir"] and not clean.startswith(
                ("quiero abrir ", "puedes abrir ", "podrias abrir ")):
            return None
    elif words[0] not in START["consulta"] and words[0] not in TARGETS[label]:
        return None
    return label, None
