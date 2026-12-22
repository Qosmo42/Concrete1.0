"""Build the offline HTML, optional LAN server and original glTF models.

Only Python 3.11+ standard library is required. This script does not download
packages or start a server. The source tree remains untouched between builds.
"""
import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "assets"
MODELS = ("Yuzhong_Game.glb", "Yuzhong_Horizon.glb", "Yuzhong_Collision.glb")
LEVEL = ("airspace.bin", "nav.json", "chart.json")
CAST = ("frog", "mouse", "little", "pink", "soy")


def unpack(name, destination, manifest):
    """Verify a model or its navigation data while streaming it to the staging area."""
    spec = manifest["assets/" + name]
    digest = hashlib.sha256()
    size = 0
    with gzip.open(ASSETS / (name + ".gz"), "rb") as f, destination.open("wb") as g:
        while chunk := f.read(1 << 20):
            size += len(chunk)
            if size > spec["bytes"]:
                raise ValueError(f"{name} exceeds its declared size")
            g.write(chunk)
            digest.update(chunk)
    if size != spec["bytes"] or digest.hexdigest() != spec["sha256"]:
        raise ValueError(f"{name} is incomplete or has changed. Check assets/manifest.json.")
    print(f"OK  {name}  {size:,} bytes", flush=True)


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def build(options):
    output = options.out.resolve()
    if output == ROOT or any(output.is_relative_to(ROOT / p) for p in
                            ("assets", "game", "package", "network", ".git")):
        raise ValueError("Please select a separate build directory.")
    output.mkdir(parents=True, exist_ok=True)
    manifest = json.loads((ASSETS / "manifest.json").read_text(encoding="utf-8"))
    with tempfile.TemporaryDirectory(prefix=".campus-", dir=output) as tmp:
        staging = Path(tmp)
        game, built = staging / "game", staging / "build"
        built.mkdir()
        if not options.models_only:
            for folder in ("game", "package", "network"):
                shutil.copytree(ROOT / folder, staging / folder,
                                ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "*.log"))
            for name in LEVEL:
                unpack(name, game / name, manifest)
        for name in MODELS:
            if name == MODELS[2] and not options.models:
                continue
            unpack(name, built / name, manifest)
        if not options.models_only:
            env = dict(os.environ, PYTHONUTF8="1", XBMAP_OUT=str(built))
            for args in (["lan_pack.py"] + (["--lan"] if options.lan else []), ["pack.py"]):
                subprocess.run([sys.executable, "-B", *args], cwd=game, env=env, check=True)
            if options.lan:
                shutil.copytree(built / "lan", output / "lan", dirs_exist_ok=True)
                print("LAN   node", output / "lan" / "server.cjs")
            page = output / "index.html"
            (built / "index.html").replace(page)
            print("HTML ", page)
            print("SHA-256", digest(page))
        if options.models:
            target = output / "models"
            target.mkdir(exist_ok=True)
            for name in MODELS:
                (built / name).replace(target / name)
            for key in CAST:
                shutil.copyfile(ROOT / "game/actors" / (key + "_game.glb"), target / (key + ".glb"))
            print("GLB  ", target)
        for name in ("LICENSE", "NOTICE.md"):
            if (ROOT / name).exists():
                shutil.copyfile(ROOT / name, output / name)


def main():
    cli = argparse.ArgumentParser(description="构建《课间一局》校园游戏")
    cli.add_argument("--out", type=Path, default=ROOT / "dist", help="输出目录，默认为 dist")
    cli.add_argument("--lan", action="store_true", help="同时构建 Node.js 局域网房间")
    cli.add_argument("--models", action="store_true", help="同时导出校园、碰撞、远景和角色 GLB")
    cli.add_argument("--models-only", action="store_true", help="只还原 GLB 模型")
    options = cli.parse_args()
    if sys.version_info < (3, 11):
        cli.error("请使用 Python 3.11 或更高版本。")
    if options.lan and options.models_only:
        cli.error("--models-only 不能和 --lan 同时使用，请改用 --lan --models。")
    options.models = options.models or options.models_only
    build(options)


if __name__ == "__main__":
    main()

