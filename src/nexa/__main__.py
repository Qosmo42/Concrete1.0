"""Terminal de NEXA."""
import argparse
import os
import sqlite3
import subprocess
import sys
import tempfile
import time
import tomllib
from contextlib import closing
from pathlib import Path

from .desktop import Desktop
from .inference import Engine, Local
from .memory import connect, handle, transfer


def speak(model, text):
    with tempfile.TemporaryDirectory() as folder:
        wav = Path(folder) / "voice.wav"
        subprocess.run(["piper", "-m", model, "-f", wav], input=text, text=True, check=True)
        subprocess.run(["pw-play", wav], check=True)


def turn(db, engine: Engine, system, history, text, desktop=None):
    if desktop is not None:
        result = desktop.dispatch(text, desktop.prepare(db, text))
        if result is not None:
            return result
    answer = handle(db, text)
    if answer is not None:
        history.clear()
        return answer
    if engine is None:
        return "Solo tengo activadas las herramientas y la memoria. Di «herramientas»."
    user = dict(role="user", content=text)
    answer = engine.reply([dict(role="system", content=system), *history, user])
    if not answer.strip():
        raise ValueError("Respuesta vacía del motor")
    history.extend([user, dict(role="assistant", content=answer)])
    del history[:-8]
    return answer


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", type=Path, default=Path.home()/".local/share/nexa/state.sqlite")
    parser.add_argument("--persona", type=Path, default=Path(__file__).resolve().parents[2]
                        / "configs/personality.toml")
    parser.add_argument("--model")
    parser.add_argument("--llama", action="store_true")
    parser.add_argument("--piper")
    parser.add_argument("--solo-herramientas", action="store_true",
                        help="Usar herramientas y memoria sin conectar al motor de conversación")
    parser.add_argument("--voz", action="store_true")
    parser.add_argument("--auriculares", action="store_true")
    parser.add_argument("--whisper", default="models/whisper-base")
    parser.add_argument("--pausa-ms", type=int, default=600)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--exportar", type=Path)
    group.add_argument("--importar", type=Path)
    args = parser.parse_args()
    args.db.parent.mkdir(parents=True, exist_ok=True)
    system = tomllib.loads(args.persona.read_text())["system"]
    engine = None if args.solo_herramientas else Local(args.model, args.llama)
    desktop = Desktop()
    history = []
    with closing(connect(args.db)) as db:
        if args.exportar or args.importar:
            count = transfer(db, args.exportar or args.importar, bool(args.importar))
            print(f"Fichas transferidas = {count}")
            return
        if args.voz:
            from .voice import call
            try:
                call(args, db, engine, system)
            except KeyboardInterrupt:
                print("Llamada terminada.")
            except (ImportError, OSError, RuntimeError, ValueError) as error:
                raise SystemExit(f"No se pudo iniciar o mantener la llamada. {error}") from error
            return
        while True:
            try:
                text = input("Tú > ").strip()
                if text == "/salir":
                    break
                if not text:
                    continue
                start = time.perf_counter()
                answer = turn(db, engine, system, history, text, desktop)
                print("NEXA >", answer, flush=True)
                print(f"texto_ms={(time.perf_counter()-start)*1000:.2f}", file=sys.stderr)
                if args.piper:
                    speak(args.piper, answer)
            except (EOFError, KeyboardInterrupt):
                break
            except (OSError, sqlite3.Error, ValueError, KeyError, IndexError,
                    subprocess.CalledProcessError) as error:
                print(f"Error local ({type(error).__name__}) {error}", file=sys.stderr)


if __name__ == "__main__":
    main()
