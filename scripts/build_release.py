"""Build the files attached to a GitHub release: vagaxcore.zip, the wheel and SHA256SUMS.txt."""
from __future__ import annotations

import argparse
import hashlib
import re
import shutil
import subprocess
import tomllib
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# Everything a person needs to run VagaXcore, without tests, CI and repository settings.
LEFT_OUT = ("tests/", ".github/", "scripts/", "docs/screenshots/", "site/", "cloudflare/", "wrangler.jsonc")


def tracked_files(root: Path) -> list[tuple[str, bool]]:
    """Tracked files and whether Git marks them as executable (Windows has no such bit)."""
    git = shutil.which("git") or "git"
    listing = subprocess.run(  # noqa: S603
        [git, "ls-files", "--stage", "-z"], cwd=root, check=True, capture_output=True, text=True, encoding="utf-8"
    ).stdout
    entries = [line.split("\t", 1) for line in listing.split("\0") if line]
    return [(name, meta.startswith("100755")) for meta, name in entries if not name.startswith(LEFT_OUT)]


def build_zip(root: Path, target: Path) -> None:
    """Zip the tracked files under a single ``vagaxcore/`` folder."""
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, executable in tracked_files(root):
            info = zipfile.ZipInfo(f"vagaxcore/{name}", date_time=(2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = (0o100755 if executable else 0o100644) << 16
            info.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(info, (root / name).read_bytes())


def release_notes(changelog: str, version: str) -> str:
    """Return the changelog section of ``version``."""
    match = re.search(rf"^## \[{re.escape(version)}\][^\n]*\n(.*?)(?=^## \[|\Z)", changelog, re.MULTILINE | re.DOTALL)
    if not match or not match.group(1).strip():
        raise SystemExit(f"CHANGELOG.md has no section for {version}")
    return match.group(1).strip() + "\n"


def build(root: Path, output: Path) -> list[Path]:
    """Build every release file into ``output``."""
    version = tomllib.loads((root / "pyproject.toml").read_text(encoding="utf-8"))["project"]["version"]
    if f'__version__ = "{version}"' not in (root / "src/vagaxcore/__init__.py").read_text(encoding="utf-8"):
        raise SystemExit("pyproject.toml and __init__.py have different versions")
    output.mkdir(parents=True, exist_ok=True)
    notes = release_notes((root / "CHANGELOG.md").read_text(encoding="utf-8"), version)
    (output / "NOTES.md").write_text(notes, encoding="utf-8")
    archive = output / "vagaxcore.zip"
    build_zip(root, archive)
    subprocess.run(  # noqa: S603
        [shutil.which("uv") or "uv", "build", "--quiet", "--wheel", "--out-dir", str(output)], cwd=root, check=True
    )
    files = [archive, output / f"vagaxcore-{version}-py3-none-any.whl"]
    sums = "".join(f"{hashlib.sha256(path.read_bytes()).hexdigest()}  {path.name}\n" for path in files)
    (output / "SHA256SUMS.txt").write_text(sums, encoding="utf-8", newline="\n")
    return [*files, output / "SHA256SUMS.txt"]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "dist")
    for path in build(ROOT, parser.parse_args().output.resolve()):
        print(path)
