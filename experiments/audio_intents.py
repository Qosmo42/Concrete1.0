"""Prueba local en RAM con Daniela y Whisper. Sin micrófono ni ejecución de acciones."""
import json
import sys
from types import SimpleNamespace

import numpy as np

from nexa.desktop import PERCENTAGES, normalize, parse
from nexa.intents import propose
from nexa.voice import Speech

CASES = [
    ("Cómo anda la batería", "bateria", None),
    ("Revisa la memoria libre", "ram", None),
    ("Consulta el almacenamiento disponible", "disco", None),
    ("Lanza una terminal", "terminal", None),
    ("Inicia el administrador de archivos", "archivos", None),
    ("Cambia el sonido al veinticuatro por ciento", "ajustar_volumen", 24),
    ("No abras la consola", "charla", None),
    ("Hola, cómo estás", "charla", None),
]


EXTRA = [
    ("Dime la hora", "hora", None),
    ("Consulta la batería", "bateria", None),
    ("Cuánta memoria RAM tengo", "ram", None),
    ("Cuánto espacio libre queda en disco", "disco", None),
    ("Cuál es el volumen actual", "volumen", None),
    ("Inicia el navegador", "navegador", None),
    ("Abre la terminal", "terminal", None),
    ("Abre mis archivos", "archivos", None),
    ("Pon el volumen al cuarenta por ciento", "ajustar_volumen", 40),
    ("No abras el navegador", "charla", None),
    ("Qué es una batería", "charla", None),
    ("Me gusta conversar contigo", "charla", None),
]


def main():
    speech = Speech(SimpleNamespace(solo_herramientas="--solo-herramientas" in sys.argv,
                                    whisper="models/whisper-base",
                                    piper="models/es_AR-daniela-high.onnx"))
    for phrase, label, value in (EXTRA if "--extra" in sys.argv else CASES):
        samples = np.frombuffer(speech.synthesize(phrase), dtype="<i2")
        idx = np.arange(0, len(samples), speech.sample_rate/16000)
        pcm = np.interp(idx, np.arange(len(samples)), samples).astype("<i2")
        text = speech.recognize(np.pad(pcm, 4000).tobytes())
        s = normalize(text)
        selected = parse(s) or propose(s, PERCENTAGES) or ("charla", None)
        print(json.dumps(dict(frase=phrase, texto=text, seleccion=selected,
                              acierto=selected == (label, value)), ensure_ascii=False))


if __name__ == "__main__":
    main()
