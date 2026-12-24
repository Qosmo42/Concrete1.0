"""Build a reproducible Decky installation ZIP, separate from the source tree."""
from __future__ import annotations

import hashlib
import json
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "release"
NAME = "frosted-fluorite"


def main() -> None:
    manifest = json.loads((ROOT / "plugin.json").read_text())
    package = json.loads((ROOT / "package.json").read_text())
    assert manifest["name"] == "Frosted Fluorite"
    assert manifest["api_version"] == 1
    assert not manifest["flags"], "The plugin must not require root."
    assert package["repository"] == "https://github.com/andy10115/frosted-fluorite", "DeckyHub requires the canonical repository identity."
    lock = json.loads((ROOT / "package-lock.json").read_text())
    assert package["version"] == lock["version"] == lock["packages"][""]["version"], "Package versions must match."
    assert (ROOT / "dist/index.js").stat().st_size > 0
    assert any((ROOT / "dist/assets").glob("*.svg")), "Bundled branding is missing."
    OUTPUT.mkdir(exist_ok=True)
    archive = OUTPUT / f"{NAME}-{package['version']}.zip"
    paths = [ROOT / path for path in ("main.py", "plugin.json", "package.json", "README.md", "LICENSE", "assets/NOTICE.md")]
    paths.extend(path for path in (ROOT / "dist").rglob("*") if path.is_file())
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as output:
        for path in sorted(paths):
            target = f"{NAME}/{path.relative_to(ROOT).as_posix()}"
            info = zipfile.ZipInfo(target, date_time=(2026, 1, 1, 0, 0, 0))
            info.external_attr = 0o644 << 16
            output.writestr(info, path.read_bytes(), compress_type=zipfile.ZIP_DEFLATED)
    with zipfile.ZipFile(archive) as result:
        assert result.testzip() is None
        assert all(not name.startswith("/") and ".." not in Path(name).parts for name in result.namelist())
        for required in ("plugin.json", "main.py", "package.json", "dist/index.js"):
            assert f"{NAME}/{required}" in result.namelist()
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    archive.with_suffix(".zip.sha256").write_text(f"{digest}  {archive.name}\n")
    print(f"Built {archive.name} ({archive.stat().st_size:,} bytes)")
    print(f"SHA-256: {digest}")


if __name__ == "__main__":
    main()
