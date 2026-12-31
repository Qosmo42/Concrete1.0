#!/usr/bin/env python3
"""Check local readiness for GPT-6.3 Astra (Python, OpenAI SDK, Codex CLI, keys, profile)."""

import importlib.util
import os
import shutil
import subprocess
import sys
from pathlib import Path


def check(label: str, ok: bool, detail: str) -> None:
    icon = "OK" if ok else "MISSING"
    print(f"[{icon:7}] {label}: {detail}")


def main() -> None:
    py_ok = sys.version_info >= (3, 10)
    check("Python", py_ok, f"{sys.version.split()[0]} (3.10+ recommended)")

    sdk_ok = importlib.util.find_spec("openai") is not None
    check("openai SDK", sdk_ok, "installed" if sdk_ok else "run: pip install openai")

    codex_bin = shutil.which("codex")
    if codex_bin:
        try:
            ver = subprocess.check_output([codex_bin, "--version"], text=True, stderr=subprocess.STDOUT).strip()
        except Exception as exc:
            ver = f"found at {codex_bin} (version check failed: {exc})"
        check("Codex CLI", True, f"{ver} (0.178+ adds /goal, /persistent & GPT-6.3 Astra default)")
    else:
        check("Codex CLI", False, "not found (install: npm install -g @openai/codex@latest)")

    check("OPENAI_API_KEY", bool(os.getenv("OPENAI_API_KEY")), "set" if os.getenv("OPENAI_API_KEY") else "not set (needed for API examples)")
    check("OPENROUTER_API_KEY", bool(os.getenv("OPENROUTER_API_KEY")), "set" if os.getenv("OPENROUTER_API_KEY") else "not set (optional, for $0 fallback router)")

    codex_dir = Path(os.getenv("CODEX_HOME", Path.home() / ".codex"))
    profile = codex_dir / "astra.config.toml"
    skills = list((codex_dir / "skills").glob("astra-*")) if (codex_dir / "skills").is_dir() else []
    check("Astra profile", profile.is_file(), str(profile) if profile.is_file() else "run: bash scripts/install.sh")
    check("Astra skills", len(skills) > 0, f"{len(skills)} installed" if skills else "0 installed (run: bash scripts/install.sh)")


if __name__ == "__main__":
    main()
