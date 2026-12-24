# SPDX-License-Identifier: AGPL-3.0-only
"""Materialize pinned, hash-verified upstream sources. No pip installs or model downloads."""

from pathlib import Path, PurePosixPath
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import sysconfig
import tempfile
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / ".work"
LOCK = json.loads((ROOT / "sources.json").read_text(encoding="utf8"))


def sha(p):
    with p.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def fetch(url, path, expected, offline):
    if not path.exists():
        if offline:
            raise FileNotFoundError(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        print("Downloading", path.name, flush=True)
        with urllib.request.urlopen(url, timeout=90) as r, path.open("xb") as w:
            shutil.copyfileobj(r, w)
    if sha(path) != expected:
        raise ValueError(f"SHA-256 mismatch. Inspect the cached download at {path}")


def unpack(name, spec, offline):
    target = WORK / name
    if name == "release":
        import torch

        key = "cp%d%d-" % sys.version_info[:2] + sysconfig.get_platform().replace("-", "_")
        if (
            key not in spec["variants"]
            or torch.__version__.split("+")[0] != "2.10.0"
            or torch.version.cuda != "12.8"
        ):
            raise RuntimeError("Wheel mode requires CPython 3.12/3.13 x64 and torch 2.10.0+cu128")
        variant = spec["variants"][key]
        url = variant["url"]
        archive = WORK / url.rsplit("/", 1)[-1]
        fetch(url, archive, variant["sha256"], offline)
    else:
        archive = WORK / (name + ".zip")
        fetch(
            f"https://codeload.github.com/{spec['repo']}/zip/{spec['commit']}",
            archive,
            spec["sha256"],
            offline,
        )
    overlay = ROOT / "overlay" / name
    with tempfile.TemporaryDirectory(dir=WORK) as tmp:
        stage = Path(tmp)
        with zipfile.ZipFile(archive) as z:
            for file in z.infolist():
                prefix, *parts = PurePosixPath(file.filename).parts
                if name == "release":
                    if prefix != "exllamav3" and not (
                        prefix.startswith("exllamav3_ext.") and prefix.endswith((".pyd", ".so"))
                    ):
                        continue
                    parts = [prefix, *parts]
                if not parts or file.is_dir():
                    continue
                if name == "src" and parts[0] not in {
                    "exllamav3",
                    "setup.py",
                    "requirements.txt",
                    "pyproject.toml",
                    "LICENSE",
                    "README.md",
                }:
                    continue
                if name == "tabby" and parts[0] not in {
                    "main.py",
                    "common",
                    "backends",
                    "endpoints",
                    "templates",
                    "LICENSE",
                    "pyproject.toml",
                }:
                    continue
                dest = stage.joinpath(*parts)
                if (
                    (name != "release" and not prefix.endswith(spec["commit"]))
                    or not dest.resolve().is_relative_to(stage)
                    or any(x in (".", "..") or "\\" in x or ":" in x for x in parts)
                ):
                    raise ValueError("Unexpected source archive path")
                dest.parent.mkdir(parents=True, exist_ok=True)
                with z.open(file) as f, dest.open("xb") as out:
                    shutil.copyfileobj(f, out)
        patch = ROOT / "patches" / (name + ".patch")
        subprocess.run(
            [
                "git",
                "-c",
                "core.autocrlf=false",
                "apply",
                "--whitespace=nowarn",
                "--directory=" + stage.relative_to(ROOT).as_posix(),
                str(patch),
            ],
            cwd=ROOT,
            check=True,
        )
        for rel, digest in spec["patched"].items():
            if sha(stage / rel) != digest:
                raise ValueError(f"Post-patch mismatch in {rel}")
        if overlay.is_dir():
            shutil.copytree(overlay, stage, dirs_exist_ok=True)
        if name == "tabby":
            for d in ("logs", "loras", "models", "sampler_overrides", "templates"):
                (stage / d).mkdir(exist_ok=True)
        # Only replace materialized source files. Keep local config, keys and compiled modules.
        for p in stage.rglob("*"):
            rel = p.relative_to(stage)
            dest = target / rel
            if not dest.resolve().is_relative_to(WORK):
                raise ValueError("Path leaves build directory")
            if p.is_dir():
                dest.mkdir(parents=True, exist_ok=True)
            elif not dest.exists() or sha(dest) != sha(p):
                dest.parent.mkdir(parents=True, exist_ok=True)
                os.replace(p, dest)
    print(name, spec.get("commit", "v1.7.5 official wheel"), "ready")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--offline", action="store_true", help="Only use existing verified archives"
    )
    parser.add_argument(
        "--backend",
        choices=("src", "release"),
        default="src",
        help="Pinned PR817 source or official 1.7.5 wheel",
    )
    args = parser.parse_args()
    WORK.mkdir(exist_ok=True)
    for name in (args.backend, "tabby"):
        unpack(name, LOCK[name], args.offline)
    for url, digest in LOCK["http"].items():
        fetch(url, WORK / "http" / url.rsplit("/", 1)[1], digest, args.offline)
    (WORK / "backend").write_text(args.backend, encoding="ascii")
    print("cpp-httplib ready")


if __name__ == "__main__":
    main()
