"""Report Ollama and selected model availability without downloading anything."""
import argparse
import os
from pathlib import Path
import shutil

from .ollama_client import AnalysisError, DEFAULT_MODEL, OllamaClient


def ollama_executable() -> Path | None:
    path = shutil.which("ollama")
    if path:
        return Path(path)
    local = os.environ.get("LOCALAPPDATA")
    if local:
        candidate = Path(local) / "Programs" / "Ollama" / "ollama.exe"
        if candidate.is_file():
            return candidate
    return None


def check_model(model: str) -> int:
    client = OllamaClient(model)
    executable = ollama_executable()
    command = f'"{executable}"' if executable else "ollama"
    try:
        models = client.models()
    except AnalysisError:
        if executable is None:
            print("Ollama not detected. Install from https://ollama.com/download/windows and launch it.")
            return 2
        print(f"Ollama installed at {executable}, but the local server is unavailable.")
        print(f"Launch Ollama or run: {command} serve")
        return 3
    if model not in models:
        print(f"Ollama is online; selected local model is missing: {model}")
        print("Installed local models: " + (", ".join(models) if models else "(none)"))
        print(f"To download the selected model manually: {command} pull {model}")
        return 4
    try:
        client.ensure_available()
    except AnalysisError:
        print(f"Selected model could not be verified as local: {model}. Choose an installed local model.")
        return 5
    print(f"Ollama online. Selected local AI model ready: {model}")
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", default=DEFAULT_MODEL)
    args = parser.parse_args()
    raise SystemExit(check_model(args.model))


if __name__ == "__main__":
    main()
