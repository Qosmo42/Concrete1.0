"""Copies the application files that an installed Deciplain needs from a source tree into an app folder.

    python packaging/common/stage_app.py SOURCE_TREE APP_DIR

SOURCE_TREE must contain the built interface (frontend/dist), as a release archive does or after `npm run build`.
Only what runs is copied: the Python packages, the built interface, the brand icons, and the license files. Tests,
tools, the interface sources and caches stay out. Standard library only.
"""
from __future__ import annotations

import shutil
import sys
from pathlib import Path

PACKAGES = ("backend", "integration", "client", "runner", "storage", "scenarios")
FILES = ("config.py", "models.py", "registry.py", "requirements.txt", "VERSION", "LICENSE", "NOTICE",
         "THIRD_PARTY_NOTICES.md", "TRADEMARKS.md", "README.md")
TREES = ("frontend/dist", "brand/png/app-icon", "brand/svg")
IGNORE = shutil.ignore_patterns("__pycache__", "*.pyc", "*.pyo", ".DS_Store")


def stage(src: Path, dest: Path) -> list:
    src, dest = Path(src).resolve(), Path(dest)
    if not (src / "frontend" / "dist" / "index.html").is_file():
        raise SystemExit(f"{src} has no built interface (frontend/dist). Use a release tree or run `npm run build`.")
    if dest.exists():
        raise SystemExit(f"{dest} already exists; give a new folder.")
    dest.mkdir(parents=True)
    copied = []
    for pkg in PACKAGES:
        shutil.copytree(src / pkg, dest / pkg, ignore=IGNORE)
        copied.append(pkg + "/")
    for f in FILES:
        if (src / f).is_file():
            shutil.copy2(src / f, dest / f)
            copied.append(f)
    for t in TREES:
        if (src / t).is_dir():
            shutil.copytree(src / t, dest / t, ignore=IGNORE)
            copied.append(t + "/")
    if (src / "brand" / "favicon.ico").is_file():
        shutil.copy2(src / "brand" / "favicon.ico", dest / "brand" / "favicon.ico")
    return copied


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    print("\n".join(stage(Path(sys.argv[1]), Path(sys.argv[2]))))
