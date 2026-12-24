"""Builds the self-contained Windows folder that the installer ships: Deciplain plus its own Python.

    python packaging/windows/build_bundle.py SOURCE_TREE OUT_DIR [--python-zip PATH]

Runs on Windows or Linux (pip fetches the Windows wheels either way). SOURCE_TREE needs the built interface
(frontend/dist), as in a release tree. OUT_DIR receives:

    OUT_DIR/Deciplain/runtime/   the official Python embeddable package (python.org), checked against a pinned SHA-256,
                                 with the Python packages from requirements.txt in runtime/Lib/site-packages
    OUT_DIR/Deciplain/runtime/WebView2Loader.dll   Microsoft's signed WebView2 loader, for Deciplain's own window, from the
                                 WebView2 SDK package on nuget.org (pinned SHA-256), with its license
    OUT_DIR/Deciplain/app/       the application (packaging/common/stage_app.py)
    OUT_DIR/Deciplain/Deciplain.ico

Users never install Python themselves: the Start-menu entry runs runtime/pythonw.exe. Standard library only.
"""
from __future__ import annotations

import argparse
import hashlib
import shutil
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "common"))

import make_icons  # noqa: E402
import stage_app  # noqa: E402

PYTHON_VERSION = "3.13.17"
PYTHON_TAG = "313"
PYTHON_URL = f"https://www.python.org/ftp/python/{PYTHON_VERSION}/python-{PYTHON_VERSION}-embed-amd64.zip"
# SHA-256 of the file above, downloaded from python.org over HTTPS on 20 December 2026. A different file is refused.
PYTHON_SHA256 = "9e35319bffedab8b36ad44d8f377cb4f1733bcec257a0b6d04d94f01486ddb38"

WEBVIEW2_VERSION = "1.0.4402.50"
WEBVIEW2_URL = (f"https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/{WEBVIEW2_VERSION}/"
                f"microsoft.web.webview2.{WEBVIEW2_VERSION}.nupkg")
# SHA-256 of the package above, downloaded from nuget.org over HTTPS on 23 December 2026. A different file is refused.
WEBVIEW2_SHA256 = "ce932a5fc2e49a050839434eec3d31f8ff0b7cb8e2ffcc79cb541b256f4b1f2b"
WEBVIEW2_FILES = {"build/native/x64/WebView2Loader.dll": "WebView2Loader.dll", "LICENSE.txt": "WebView2Loader.LICENSE.txt"}

# The interpreter's search path inside the bundle. `import site` lets packages' .pth files work; the user's own
# site-packages and PYTHON* variables are ignored because the launcher runs Python with -I.
PTH = f"""python{PYTHON_TAG}.zip
.
Lib\\site-packages
..\\app
import site
"""


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _fetch(url: str, sha256: str, path: Path) -> Path:
    if not path.is_file():
        path.parent.mkdir(parents=True, exist_ok=True)
        print(f"downloading {url}")
        with urllib.request.urlopen(url, timeout=120) as r, path.open("wb") as fh:
            shutil.copyfileobj(r, fh)
    digest = _sha256(path)
    if digest != sha256:
        raise SystemExit(f"{path.name}: SHA-256 {digest} does not match the pinned {sha256}")
    return path


def fetch_python(cache: Path, given: Path | None) -> Path:
    return _fetch(PYTHON_URL, PYTHON_SHA256, given or cache / f"python-{PYTHON_VERSION}-embed-amd64.zip")


def add_webview2_loader(cache: Path, runtime: Path) -> None:
    with zipfile.ZipFile(_fetch(WEBVIEW2_URL, WEBVIEW2_SHA256, cache / f"webview2-{WEBVIEW2_VERSION}.nupkg")) as z:
        for name, dest in WEBVIEW2_FILES.items():
            (runtime / dest).write_bytes(z.read(name))


def install_packages(requirements: Path, target: Path) -> None:
    cmd = [sys.executable, "-m", "pip", "install", "--disable-pip-version-check", "--no-input", "--quiet",
           "--only-binary=:all:", "--platform", "win_amd64", "--python-version", PYTHON_VERSION.rsplit(".", 1)[0],
           "--implementation", "cp", "--target", str(target), "-r", str(requirements)]
    subprocess.run(cmd, check=True)  # each package's license and metadata stay in its *.dist-info folder
    bin_dir = target / "bin"
    if bin_dir.is_dir():  # console scripts generated for the build machine; Deciplain never uses them
        shutil.rmtree(bin_dir)


def build(src: Path, out: Path, python_zip: Path | None) -> Path:
    root = out / "Deciplain"
    if root.exists():
        raise SystemExit(f"{root} already exists; give a new OUT_DIR.")
    runtime = root / "runtime"
    runtime.mkdir(parents=True)
    with zipfile.ZipFile(fetch_python(out.parent / ".cache", python_zip)) as z:
        z.extractall(runtime)
    add_webview2_loader(out.parent / ".cache", runtime)
    (runtime / f"python{PYTHON_TAG}._pth").write_text(PTH, encoding="ascii", newline="\r\n")
    site = runtime / "Lib" / "site-packages"
    site.mkdir(parents=True)
    install_packages(src / "requirements.txt", site)
    stage_app.stage(src, root / "app")
    (root / "Deciplain.ico").write_bytes(make_icons.build_ico())
    version = (src / "VERSION").read_text(encoding="utf-8").strip()
    (root / "BUILD-INFO.txt").write_text(
        f"Deciplain {version}\r\nPython {PYTHON_VERSION} (python.org embeddable package, SHA-256 {PYTHON_SHA256})\r\n"
        f"WebView2Loader.dll from Microsoft.Web.WebView2 {WEBVIEW2_VERSION} (nuget.org, package SHA-256 {WEBVIEW2_SHA256})\r\n",
        encoding="utf-8")
    return root


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("source_tree")
    ap.add_argument("out_dir")
    ap.add_argument("--python-zip", help="use this copy of the embeddable package instead of downloading it")
    a = ap.parse_args()
    root = build(Path(a.source_tree), Path(a.out_dir).resolve(), Path(a.python_zip) if a.python_zip else None)
    print(f"built {root}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
