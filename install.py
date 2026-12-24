#!/usr/bin/env python3
"""Install SayClip (张嘴就剪) for Codex, Claude Code or Google Antigravity."""
from __future__ import annotations

import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import urllib.request

ROOT = Path(__file__).resolve().parent
FILES = ("requirements.txt", "README.md", "README.zh-CN.md", "install.py",
         "scripts/clip.py", "scripts/match.py", "scripts/media.py", "scripts/translate.py",
         "tests/test_workflow.py", "agents/openai.yaml", "SKILL.md")
FONT_URL = ("https://raw.githubusercontent.com/notofonts/noto-cjk/"
            "f8d157532fbfaeda587e826d4cd5b21a49186f7c/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf")
FONT_SHA = "2c76254f6fc379fddfce0a7e84fb5385bb135d3e399294f6eeb6680d0365b74b"


def skill_directory(client):
    if client in ("gemini", "antigravity"):
        return Path.home() / ".gemini" / "config" / "skills" / "bilingual-video"
    if client == "claude":
        root = Path(os.getenv("CLAUDE_CONFIG_DIR") or Path.home() / ".claude")
        return root / "skills" / "bilingual-video"
    standard = Path.home() / ".agents" / "skills" / "bilingual-video"
    legacy = Path(os.getenv("CODEX_HOME") or Path.home() / ".codex") / "skills" / "bilingual-video"
    if (legacy / "SKILL.md").is_file() and not standard.exists():
        return legacy
    return standard


def create_environment(env):
    python = env / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if python.is_file():
        return python
    executable = sys.executable if sys.version_info[:2] in ((3, 11), (3, 12)) else None
    executable = executable or shutil.which("python3.12") or shutil.which("python3.11")
    if executable:
        subprocess.run([executable, "-m", "venv", str(env)], check=True)
    else:
        # uv can fetch Python without changing the user's default interpreter.
        with tempfile.TemporaryDirectory() as directory:
            uv = shutil.which("uv")
            if not uv:
                subprocess.run([sys.executable, "-m", "pip", "install", "-q", "--target", directory,
                                "--disable-pip-version-check", "uv"], check=True)
                binaries = Path(directory).rglob("uv.exe" if os.name == "nt" else "uv")
                uv = next((path for path in binaries if path.is_file()), None)
                if uv is None:
                    raise RuntimeError("Install Python 3.12 or uv and retry.")
            subprocess.run([str(uv), "venv", "--seed", "--python", "3.12", str(env)], check=True)
    return python


def install_font(target):
    print("Installing a local copy of Noto Sans CJK SC for subtitle rendering.", flush=True)
    with urllib.request.urlopen(FONT_URL, timeout=60) as response:
        data = response.read()
    if hashlib.sha256(data).hexdigest() != FONT_SHA:
        raise RuntimeError("CJK font integrity check failed. Check the download or set VIDEO_FONT.")
    directory = target / ".fonts"
    directory.mkdir(exist_ok=True)
    (directory / "NotoSansCJKsc-Regular.otf").write_bytes(data)


def install(target, update):
    print(f"Skill directory: {target}", flush=True)
    if target.is_symlink() or ((target / ".git").exists() and ROOT != target.resolve()):
        raise ValueError("Destination is a symlink or checkout. Use a separate skills directory.")
    target = target.resolve()
    for name in FILES:
        path = target / name
        if path.is_symlink() or path.parent.is_symlink():
            raise ValueError(f"Refusing to write through a symlink: {path}")
        if path.exists() and not update and path.read_bytes() != (ROOT / name).read_bytes():
            raise ValueError(f"Existing file differs: {path}. Review local changes before using --update.")
    if target.exists() and not (target / "SKILL.md").exists() and any(target.iterdir()):
        if not (target / ".bilingual-video-setup").exists():
            raise ValueError("Destination contains unrelated files. Use a separate skills directory.")
    target.mkdir(parents=True, exist_ok=True)
    marker = target / ".bilingual-video-setup"
    marker.touch()
    python = create_environment(target / ".venv")
    pip = [str(python), "-m", "pip", "install", "-q", "--disable-pip-version-check"]
    subprocess.run([*pip, "-r", str(ROOT / "requirements.txt")], check=True)
    for name in FILES:
        if name == "SKILL.md" or ROOT == target:
            continue
        path = target / name
        path.parent.mkdir(exist_ok=True)
        shutil.copyfile(ROOT / name, path)
    scripts = target / "scripts"
    check_js = "from media import js_runtime; print(js_runtime() or '')"
    runtime = subprocess.check_output([str(python), "-c", check_js], cwd=scripts, text=True).strip()
    if not runtime:
        subprocess.run([*pip, "nodejs-wheel>=22,<25"], check=True)
        if not subprocess.check_output([str(python), "-c", check_js], cwd=scripts, text=True).strip():
            raise RuntimeError("Install Node.js 22+ or Deno 2.3+ and retry.")
    check = [str(python), str(scripts / "clip.py"), "--check"]
    result = subprocess.run(check, capture_output=True, text=True)
    if result.returncode and "Missing subtitle glyphs" in result.stderr and not os.getenv("VIDEO_FONT"):
        install_font(target)
        subprocess.run(check, check=True)
    elif result.returncode:
        raise RuntimeError(result.stderr.strip())
    else:
        print(result.stdout, end="")
    subprocess.run([str(python), "-c", "from faster_whisper import WhisperModel"], check=True)
    if ROOT != target:
        shutil.copyfile(ROOT / "SKILL.md", target / "SKILL.md")
    marker.unlink(missing_ok=True)
    print(f"Ready. Use the Python executable at {python}")
    print("The current assistant translates cues.json. Whisper weights download on first transcription.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("client", choices=["codex", "claude", "gemini", "antigravity"])
    parser.add_argument("--skills-dir", type=Path, help="Override the parent directory for this skill")
    parser.add_argument("--update", action="store_true", help="Replace the listed skill files with this checkout")
    args = parser.parse_args()
    dest = args.skills_dir.expanduser().absolute() / "bilingual-video" if args.skills_dir else skill_directory(args.client)
    try:
        install(dest, args.update)
    except (OSError, ValueError, RuntimeError, subprocess.CalledProcessError) as exc:
        sys.exit(f"Installation failed: {exc}")
