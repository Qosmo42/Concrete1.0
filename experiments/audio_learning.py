"""Diagnóstico acústico sintético. No ejecuta acciones ni guarda audio."""
import json
from types import SimpleNamespace

import numpy as np

from nexa.voice import Speech
from nexa.desktop import normalize

PHRASES = [
    "Aprende que prepara mi oficina significa abrir la terminal y el navegador.",
    "Autorizo entrenar.", "Activar intención.", "Prepara mi oficina.", "Cancelar.",
    "No autorizo entrenar.", "No quiero activar otra intención.", "Hola, ¿cómo estás?",
]


def main():
    speech = Speech(SimpleNamespace(whisper="models/whisper-base", solo_herramientas=True,
                                    piper="models/es_AR-daniela-high.onnx"))
    for phrase in PHRASES:
        x = np.frombuffer(speech.synthesize(phrase), dtype="<i2")
        pcm = np.interp(np.arange(0, len(x), speech.sample_rate/16000),
                        np.arange(len(x)), x).astype("<i2")
        text = speech.recognize(np.pad(pcm, 4000).tobytes())
        print(json.dumps(dict(phrase=phrase, text=text, exact=normalize(phrase) == normalize(text)),
                         ensure_ascii=False))


if __name__ == "__main__":
    main()
