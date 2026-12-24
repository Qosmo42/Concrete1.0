"""Evalúa etiquetas y argumentos sin ejecutar herramientas ni entrenar."""
import json
import statistics
import sys
import time
from pathlib import Path

from nexa.desktop import PERCENTAGES, normalize, parse
from nexa.intents import MODEL, predict, propose

ROOT = Path(__file__).resolve().parents[1]
CHAT = ("charla", None)


def rows(part):
    for line in (ROOT / "datasets/intenciones" / f"{part}.txt").read_text().splitlines():
        label, *examples = line.split("|")
        for example in examples:
            value = int(example.split()[-1]) if label == "ajustar_volumen" else None
            yield normalize(example), (label, value)


def baseline(text):
    action = parse(text)
    if action and (action[1] is None or 1 <= action[1] <= 100):
        return action
    return CHAT


def evaluate(data):
    seen = set()
    for part in ("entrenamiento", "desarrollo", "prueba"):
        for text, _ in rows(part):
            if text in seen:
                raise ValueError(f"Frase duplicada en {part}: {text}")
            seen.add(text)
    test = list(rows("prueba"))
    result = {}
    methods = {
        "reglas": baseline,
        "red_sola_etiquetas": lambda s: (predict(s, data)[0], None),
        "red_con_validacion": lambda s: propose(s, PERCENTAGES, data) or CHAT,
        "integrado": lambda s: (parse(s) and baseline(s)) or propose(s, PERCENTAGES, data) or CHAT,
    }
    for name, classify in methods.items():
        misses, incorrect, delays = [], [], []
        for text, expected in test:
            start = time.perf_counter_ns()
            answer = classify(text)
            delays.append((time.perf_counter_ns()-start)/1000)
            if name == "red_sola_etiquetas":
                expected = (expected[0], None)
            if answer != expected:
                (misses if answer == CHAT else incorrect).append([text, expected, answer])
        result[name] = dict(total=len(test), correctas=len(test)-len(misses)-len(incorrect),
                            omitidas=misses, incorrectas=incorrect,
                            mediana_us=round(statistics.median(delays), 2),
                            p95_us=round(sorted(delays)[int(.95*len(delays))], 2))
    return result


if __name__ == "__main__":
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else MODEL
    print(json.dumps(evaluate(json.loads(path.read_text())), indent=2, ensure_ascii=False))
