"""Package tracked release files. Use a new output path. Verify bytes before any extraction."""

import hashlib, zipfile, subprocess, sys, json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
prefix = "dataguard-ai/"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def sources():
    paths = sorted(
        subprocess.check_output(["git", "ls-files", "-z"], cwd=root).decode().strip("\0").split("\0")
    )
    for path in paths:
        p = root / path
        assert not p.is_symlink() and p.is_file() and p.resolve().is_relative_to(root)
        assert not set(Path(path).parts) & {
            ".data",
            ".env",
            "build",
            "dist",
            ".work",
            ".venv",
            "node_modules",
            "__pycache__",
            ".git",
            "credentials",
        }
        assert p.suffix.lower() not in {".pem", ".key", ".log", ".pyc", ".tar", ".gz"}
        if p.suffix == ".zip":
            assert p.parent == root / "artifacts"
            with zipfile.ZipFile(p) as z:
                assert not z.testzip()
            assert (
                sha(p.read_bytes())
                == json.loads((p.parent / "checksums.json").read_bytes())[p.stem]["sha256"]
            )
    return paths


def build(target):
    paths = sources()
    with zipfile.ZipFile(target, "x") as z:
        for path in paths:
            i = zipfile.ZipInfo(prefix + path, (2026, 1, 1, 0, 0, 0))
            i.create_system = 3
            i.external_attr = 0o100644 << 16
            z.writestr(
                i, (root / path).read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=7
            )
    verify(target)


def verify(target):
    with zipfile.ZipFile(target) as z:
        assert z.testzip() is None
        assert z.namelist() == [prefix + p for p in sources()]
        for k in z.namelist():
            assert z.read(k) == (root / k[len(prefix) :]).read_bytes()
        print(
            "Verified",
            len(z.namelist()),
            "entries",
            target.stat().st_size,
            "bytes",
            sha(target.read_bytes()),
        )


if __name__ == "__main__":
    path = Path(sys.argv[1])
    (verify if path.exists() else build)(path)
    if len(sys.argv) > 2:
        dest = Path(sys.argv[2])
        dest.mkdir(exist_ok=False)
        with zipfile.ZipFile(path) as z:
            z.extractall(dest)
