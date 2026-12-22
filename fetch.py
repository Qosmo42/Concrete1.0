import argparse
import concurrent.futures
import hashlib
import json
import subprocess
from pathlib import Path


def get(url):
    return subprocess.check_output(["curl", "-fsSL", "--retry", "4", url])


def download(task):
    repo, ref, d, entry = task
    name = entry["rfilename"]
    assert Path(name).name == name and name not in (".", "..")
    p = d / name
    temp = p.with_suffix(p.suffix + ".part")
    if not p.exists() and (not temp.exists() or temp.stat().st_size < entry["size"]):
        subprocess.run(
            [
                "curl",
                "-fsSL",
                "--retry",
                "5",
                "-C",
                "-",
                "-o",
                str(temp),
                f"https://huggingface.co/{repo}/resolve/{ref}/{name}",
            ],
            check=True,
        )
    t = p if p.exists() else temp
    assert t.stat().st_size == entry["size"], name
    if "lfs" in entry:
        with open(t, "rb") as f:
            assert (
                hashlib.file_digest(f, "sha256").hexdigest() == entry["lfs"]["sha256"]
            ), name
    else:
        data = t.read_bytes()
        assert (
            hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()
            == entry["blobId"]
        ), name
    if t != p:
        t.rename(p)
    print(p, "verified", flush=True)


if not __debug__:
    raise RuntimeError("Checksums require assertions enabled")
parser = argparse.ArgumentParser()
parser.add_argument(
    "--abl", action="store_true", help="Fetch the edited checkpoint instead of stock"
)
args = parser.parse_args()


def entries(repo, revision, suffix):
    manifest = root / ("manifest" + suffix + ".json")
    if not manifest.exists():
        manifest.write_bytes(
            get(
                f"https://huggingface.co/api/models/{repo}/revision/{revision}?blobs=true"
            )
        )
    m = json.loads(manifest.read_bytes())
    if m["sha"] != revision or m["id"] != repo:
        raise ValueError("Unexpected manifest " + str(manifest))
    print(repo, revision, flush=True)
    return {x["rfilename"]: x for x in m["siblings"]}


root = Path(__file__).resolve().parent / ".runtime"
(root / "models").mkdir(parents=True, exist_ok=True)
stock = root / "models/stock"
meta = "meta-models/Muse-Glimmer-1.5-30B-NVFP4"
revision = "10be8b0abc62ea899ac715f7d9ad29517b203604"  # pragma: allowlist secret
tasks = []
if args.abl:
    original = entries(meta, revision, "")
    repo = "Bzzimmy/Muse-Glimmer-1.5-30B-NVFP4-Uncensored"
    ref = "68330ef0ef16e86511b56b780a9f02885960f5d3"  # pragma: allowlist secret
    edited = entries(repo, ref, "-abl")
    dest = root / "models/abl"
    dest.mkdir(exist_ok=True)
    # Ignore extra community files. Keep the template, config and index identical.
    for name, base in original.items():
        assert Path(name).name == name
        e = edited[name]
        same = base["blobId"] == e["blobId"]
        if name != "README.md" and not name.endswith(".safetensors"):
            assert same, name
        tasks.append((repo, ref, dest, e))
    assert sum(t[-1]["rfilename"].endswith(".safetensors") for t in tasks) == 5
else:
    stock.mkdir(exist_ok=True)
    for e in entries(meta, revision, "").values():
        tasks.append((meta, revision, stock, e))
repo = meta + "-assistant"
ref = "29586efd3008f8df8f0c6fd573ec283e3cd85e43"  # pragma: allowlist secret
draft = root / "models/draft"
draft.mkdir(exist_ok=True)
for e in entries(repo, ref, "-assistant").values():
    tasks.append((repo, ref, draft, e))
with concurrent.futures.ThreadPoolExecutor(8) as pool:
    list(pool.map(download, sorted(tasks, key=lambda x: x[-1]["size"])))
