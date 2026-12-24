"""Create/check the portable Windows environment and optionally launch the app."""
from __future__ import annotations

import argparse
import importlib
import importlib.metadata
import os
from pathlib import Path
import re
import struct
import subprocess
import sys
import venv

ROOT = Path(__file__).resolve().parent
LOCK = ROOT / "requirements.lock.txt"
ENV_DIR = ROOT / ".venv"
ENV_PYTHON = ENV_DIR / "Scripts" / "python.exe"
DEFAULT_MODEL = "qwen3:8b"
MODULES = ("streamlit", "pandas", "openpyxl", "plotly", "reportlab",
           "arabic_reshaper", "bidi", "pydantic", "requests", "pytest", "pypdf")


def locked_versions(path: Path = LOCK) -> dict[str, str]:
    versions = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#"):
            name, version = line.split("==", 1)
            versions[name] = version
    return versions


def check_dependencies() -> int:
    """Check the exact pinned versions and the imports used by app/tests."""
    missing = []
    for name, expected in locked_versions().items():
        try:
            found = importlib.metadata.version(name)
            if found != expected:
                missing.append(f"{name} {found} (expected {expected})")
        except importlib.metadata.PackageNotFoundError:
            missing.append(name)
    if missing:
        print("Missing or mismatched dependencies: " + ", ".join(missing), flush=True)
        return 1
    for module in MODULES:
        try:
            importlib.import_module(module)
        except (ImportError, OSError) as exc:
            print(f"Dependency import failed: {module}: {exc}", flush=True)
            return 1
    return subprocess.run([sys.executable, "-m", "pip", "check"], cwd=ROOT).returncode


def python_ready() -> bool:
    if not ENV_PYTHON.is_file():
        return False
    try:
        result = subprocess.run(
            [str(ENV_PYTHON), "-c",
             "import sys,struct; sys.exit(not (sys.version_info[:2] == (3,12) and struct.calcsize('P') == 8))"],
            cwd=ROOT, capture_output=True, timeout=15,
        )
        return result.returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def prepare_environment() -> int:
    if not python_ready():
        print("Creating or repairing the local .venv (Python 3.12 64-bit)...", flush=True)
        # Do not clear the directory: an existing user environment is preserved.
        venv.EnvBuilder(with_pip=True).create(ENV_DIR)
    if not python_ready():
        print("Unable to create a usable local Python environment.", flush=True)
        return 1
    verify = [str(ENV_PYTHON), str(Path(__file__).resolve()), "--check-dependencies"]
    if subprocess.run(verify, cwd=ROOT).returncode:
        print("Installing pinned dependencies (internet may be needed)...", flush=True)
        result = subprocess.run([str(ENV_PYTHON), "-m", "pip", "install",
                                 "--disable-pip-version-check", "-r", str(LOCK)], cwd=ROOT)
        if result.returncode:
            return result.returncode
        return subprocess.run(verify, cwd=ROOT).returncode
    print("Python environment and dependencies are ready.", flush=True)
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", default=os.environ.get("MARKET_PULSE_MODEL", DEFAULT_MODEL),
                        help="preferred installed Ollama model; default qwen3:8b")
    parser.add_argument("--launch", action="store_true")
    parser.add_argument("--port", type=int, default=8501)
    parser.add_argument("--headless", action="store_true")
    parser.add_argument("--check-dependencies", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    if sys.version_info[:2] != (3, 12) or struct.calcsize("P") != 8:
        print("Install Python 3.12 (64-bit) from https://www.python.org/downloads/.", flush=True)
        return 1
    if args.check_dependencies:
        return check_dependencies()
    if os.name != "nt":
        print("This launcher is for Windows. See README.md for manual Python commands.")
        return 1
    if not re.fullmatch(r"[\w./:-]+", args.model) or "cloud" in args.model.casefold():
        parser.error("Choose a local Ollama model name, for example qwen3:8b.")
    if not 1 <= args.port <= 65535:
        parser.error("Port must be between 1 and 65535.")
    try:
        status = prepare_environment()
        if status:
            print("Dependency setup failed. See README.md.", flush=True)
            return status
        model_status = subprocess.run(
            [str(ENV_PYTHON), "-m", "market_pulse.preflight", "--model", args.model],
            cwd=ROOT,
        ).returncode
        if model_status not in (0, 2, 3, 4, 5):
            print("The Ollama readiness check failed unexpectedly.", flush=True)
            return model_status
        if model_status:
            print("DEMO MODE is available; live analysis requires a ready local model.", flush=True)
        if not args.launch:
            print("Setup complete. Double-click start.bat to open Market Pulse.", flush=True)
            return 0
        env = os.environ.copy()
        env["MARKET_PULSE_MODEL"] = args.model
        print(f"Starting Market Pulse at http://127.0.0.1:{args.port}", flush=True)
        return subprocess.run(
            [str(ENV_PYTHON), "-m", "streamlit", "run", str(ROOT / "app.py"),
             "--server.address", "127.0.0.1", "--server.port", str(args.port),
             "--server.headless", str(args.headless).lower()],
            cwd=ROOT, env=env,
        ).returncode
    except (OSError, subprocess.SubprocessError, RuntimeError) as exc:
        print(f"Setup or startup failed: {exc}", flush=True)
        return 1
    except KeyboardInterrupt:
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
