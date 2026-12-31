"""Build the self-contained Snapthyr console with Python 3.14 x64 on Windows."""

import hashlib
import importlib.metadata as md
import platform
import subprocess
import sys
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
from snapthyr import __version__  # noqa: E402


def build():
    if sys.platform != "win32" or platform.machine().lower() not in ("amd64", "x86_64"):
        raise SystemExit("Use a Windows x64 build host.")
    subprocess.run(
        [
            sys.executable,
            "-m",
            "PyInstaller",
            "--onefile",
            "--console",
            "--noupx",
            "--noconfirm",
            "--log-level",
            "WARN",
            "--name",
            "Snapthyr",
            "--icon",
            "snapthyr/static/snapthyr.ico",
            "--add-data",
            "snapthyr/templates;snapthyr/templates",
            "--add-data",
            "snapthyr/static;snapthyr/static",
            "--hidden-import",
            "sqlalchemy.dialects.mysql.pymysql",
            "--hidden-import",
            "sqlalchemy.dialects.sqlite.pysqlite",
            "--exclude-module",
            "pytest",
            "--exclude-module",
            "playwright",
            "--exclude-module",
            "tkinter",
            "portable.py",
        ],
        cwd=root,
        check=True,
    )


def package():
    path = root / "dist" / f"Snapthyr-{__version__}-windows-x64.zip"
    packages = """Flask waitress Werkzeug Jinja2 click colorama itsdangerous blinker MarkupSafe numpy
        boto3 botocore jmespath s3transfer python-dateutil tzdata urllib3 SQLAlchemy PyMySQL typing_extensions
        greenlet qrcode pyotp cryptography cffi pycparser zstandard packaging setuptools PyInstaller pyrage""".split()
    versions = ["Python " + sys.version.split()[0]]
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.write(root / "dist" / "Snapthyr.exe", "Snapthyr.exe", compress_type=zipfile.ZIP_STORED)
        for name in (
            "LICENSE.md",
            "NOTICE",
            "CONTRIBUTORS.md",
            "START HERE.txt",
            "docs/RUNBOOKS.md",
            "docs/snapthyr.png",
        ):
            z.write(root / name, name)
        for file in (root / "snapthyr" / "static").glob("*-license.txt"):
            z.write(file, "Licenses/" + file.name)
        z.write(Path(sys.base_prefix) / "LICENSE.txt", "Licenses/Python.txt")
        for package in packages:
            dist = md.distribution(package)
            versions.append(package + " " + dist.version)
            files = 0
            for item in dist.files or []:
                if any(p.endswith(".dist-info") for p in item.parts) and any(
                    s in item.name.lower()
                    for s in ("license", "copying", "notice", "copyright", "authors")
                ):
                    z.write(item.locate(), "Licenses/" + package + "/" + "/".join(item.parts[1:]))
                    files += 1
            if not files and dist.metadata.get("License"):
                z.writestr("Licenses/" + package + "/LICENSE.txt", dist.metadata["License"])
        z.writestr("Licenses/Versions.txt", "\r\n".join(versions))
    with zipfile.ZipFile(path) as z:
        if z.testzip() or len(z.namelist()) != len(set(z.namelist())):
            raise RuntimeError("Unexpected ZIP contents")
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    path.with_suffix(".zip.sha256").write_text(f"{digest}  {path.name}\n", encoding="ascii")
    print(path, digest)


if __name__ == "__main__":
    if "--package-only" not in sys.argv:
        build()
    if "--build-only" not in sys.argv:
        package()
