"""Automatic first-run dependency installer and system checks for ZenTTS."""

import importlib.util
import shutil
import subprocess
import sys

REQUIRED_PACKAGES: list[tuple[str, str]] = [
    ("rich", "rich>=13.0.0"),
    ("edge_tts", "edge-tts>=6.1.12"),
    ("kokoro_onnx", "kokoro-onnx>=0.4.0"),
]


def ensure_dependencies() -> None:
    """Install any missing Python packages into the current interpreter."""
    missing_specs = [
        pip_spec
        for module_name, pip_spec in REQUIRED_PACKAGES
        if importlib.util.find_spec(module_name) is None
    ]
    if not missing_specs:
        return

    print(f"Installing missing dependencies: {', '.join(missing_specs)}")
    cmd = [sys.executable, "-m", "pip", "install", *missing_specs]
    result = subprocess.run(cmd)
    if result.returncode != 0:
        print(
            "\nFailed to install dependencies automatically. Run manually:\n"
            f"  {sys.executable} -m pip install {' '.join(missing_specs)}",
            file=sys.stderr,
        )
        sys.exit(1)
    print("Dependencies installed.\n")


def check_ffmpeg() -> bool:
    """Return True if ffmpeg is available on PATH."""
    return shutil.which("ffmpeg") is not None


def _extract_bad_numpy_pkg(exc: BaseException) -> str | None:
    """Identify the offending package from a NumPy 2 ABI mismatch traceback."""
    import re
    import traceback

    tb_text = "".join(traceback.format_exception(type(exc), exc, exc.__traceback__))
    matches = re.findall(r"site-packages/([a-zA-Z0-9_]+)/", tb_text)
    if not matches:
        return None
    mod = matches[-1]
    return {"sklearn": "scikit-learn"}.get(mod, mod)


def ensure_tokenizer_compat() -> None:
    """Self-heal NumPy 2 ABI mismatch (sklearn/pandas/scipy) before loading Qwen3-TTS."""
    import contextlib
    import io
    import warnings

    for _ in range(3):
        try:
            with warnings.catch_warnings(), contextlib.redirect_stderr(io.StringIO()):
                warnings.simplefilter("ignore")
                from transformers import AutoTokenizer  # noqa: F401
            return
        except ValueError as exc:
            if "numpy.dtype size changed" not in str(exc):
                raise
            pkg = _extract_bad_numpy_pkg(exc)
            if not pkg:
                raise
            print(f"Repairing {pkg} for NumPy 2 compatibility...")
            cmd = [sys.executable, "-m", "pip", "install", "-q", "-U", pkg]
            result = subprocess.run(cmd, capture_output=True, text=True)
            if result.returncode != 0:
                err = result.stderr.strip() or result.stdout.strip()
                raise RuntimeError(
                    f"Could not auto-repair {pkg} for NumPy 2. Run manually:\n"
                    f"  {sys.executable} -m pip install -U {pkg}\n{err}"
                )
            for key in [k for k in sys.modules if k == pkg or k.startswith(f"{pkg}.") or k in ("sklearn", "pandas") or k.startswith(("sklearn.", "pandas."))]:
                sys.modules.pop(key, None)
