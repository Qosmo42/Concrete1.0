"""Read-only readiness checks for AHDH."""

import platform
import shutil
import subprocess
import tempfile

from .codex_planner import account_status, codex_environment, executable
from .core import Ollama, local_endpoint
from .credentials import redact_credentials


def check_environment(endpoint, model, mode="local"):
    git = shutil.which("git.exe")
    report = {
        "python": {"ok": True, "version": platform.python_version()},
        "git": {"ok": bool(git), "executable": git},
    }
    if mode in ("local", "hybrid"):
        display_model = redact_credentials(model)
        try:
            client = Ollama(local_endpoint(endpoint), model)
            installed = client.local_model(timeout=3)
            digest = installed.get("digest")
            report["ollama"] = {"ok": True, "model": display_model,
                                "digest": redact_credentials(digest) if isinstance(digest, str) else None}
        except (OSError, ValueError, TypeError, AttributeError) as error:
            report["ollama"] = {"ok": False, "model": display_model, "error": redact_credentials(str(error))}
    if mode in ("hybrid", "cloud"):
        try:
            with tempfile.TemporaryDirectory(prefix="ahdh-doctor-") as directory:
                report["codex"] = {"ok": True, **account_status(executable(), codex_environment(), directory)}
        except (OSError, ValueError, TypeError, KeyError, subprocess.SubprocessError) as error:
            report["codex"] = {"ok": False, "error": redact_credentials(str(error))}
    return report
