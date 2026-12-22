#!/usr/bin/env python3
"""Build a portable plugin ZIP from the explicitly allowed release tree."""
from pathlib import Path
import hashlib
import sys
import zipfile

root = Path(__file__).resolve().parents[1]
output = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else root / "dist"
output.mkdir(parents=True, exist_ok=True)
name = "WebTecnologie-PAY-0.6.7-community.zip"
docs = (
    "README.md", "INSTALLATION.md", "SECURITY.md", "CHANGELOG.md", "CONTRIBUTING.md",
    "LICENSE", "readme.txt", "webtecnologie-pay.php", "package.json", "package-lock.json",
    "CODE_OF_CONDUCT.md", "SUPPORT.md", "docs/dependency-licenses.md", "docs/testing.md",
)
files = [root / path for path in docs]
for directory in ("src", "assets", "src-js"):
    files.extend(path for path in (root / directory).rglob("*") if path.is_file())
files = sorted(files)
with zipfile.ZipFile(output / name, "w") as archive:
    for path in files:
        assert path.is_file() and not path.is_symlink()
        relative = path.relative_to(root)
        assert not any(part.startswith(".") for part in relative.parts)
        assert path.suffix not in {".pem", ".key", ".sql", ".zip", ".log"}
        info = zipfile.ZipInfo("webtecnologie-pay-community/" + relative.as_posix(), (2026, 12, 20, 0, 0, 0))
        info.create_system, info.external_attr = 3, 0o100644 << 16
        archive.writestr(info, path.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)

with zipfile.ZipFile(output / name) as archive:
    assert archive.testzip() is None and len(archive.namelist()) == len(files)
digest = hashlib.sha256((output / name).read_bytes()).hexdigest()
(output / "SHA256SUMS").write_text(f"{digest}  {name}\n")
print(f"{name}: {len(files)} files")
print(digest)
