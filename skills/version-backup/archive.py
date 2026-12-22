#!/usr/bin/env python3
"""Archive the previous version of a deliverable and push it to a GitHub storage repo.

Reads spec.toml from the project directory (see spec.example.toml):

    python3 archive.py [project-dir]
"""
import fnmatch
import re
import shutil
import subprocess
import sys
import tempfile
import tomllib
import zipfile
from pathlib import Path

DEFAULTS = {
    "repo": None,
    "zip_name": None,
    "version_glob": None,
    "keep_files": ["*.pdf"],
    "delete_previous": "ask",
    "cache_dir": ".cache/storage",
}

def load_spec(base):
    cfg = dict(DEFAULTS)
    spec = base / "spec.toml"
    if spec.exists():
        raw = tomllib.loads(spec.read_text(encoding="utf-8"))
        cfg.update(raw)
        # Old key: keep_pdf = true/false. Still honoured so older spec.toml files work.
        if "keep_pdf" in raw and "keep_files" not in raw:
            cfg["keep_files"] = ["*.pdf"] if raw["keep_pdf"] else []
    missing = [k for k in ("repo", "zip_name", "version_glob") if not cfg[k]]
    if missing:
        raise SystemExit("spec.toml missing: " + ", ".join(missing))
    return cfg

def versions(base, cfg):
    """[(N, path)] for every file matching version_glob, ascending by N."""
    pat = re.compile(re.escape(cfg["version_glob"]).replace(r"\*", r"(\d+)"))
    return sorted((int(m.group(1)), f) for f in base.glob(cfg["version_glob"])
                  if (m := pat.fullmatch(f.name)))

def companion_files(docx, keep_files):
    """Files sharing the version number, e.g. v3.docx -> v3.pdf, v3.md."""
    stem = re.sub(r"\d+$", "", docx.stem)      # e.g. Group15_Report_v
    n = re.search(r"(\d+)$", docx.stem).group(1)
    out = []
    for f in docx.parent.glob(f"{stem}{n}.*"):
        if f == docx or not f.is_file():
            continue
        if any(fnmatch.fnmatch(f.name, pat) for pat in keep_files):
            out.append(f)
    return sorted(out)

def zip_previous(base, cfg):
    """Zip the version before the newest one; None when there is none."""
    vs = versions(base, cfg)
    if len(vs) < 2:
        return None
    n, docx = vs[-2]
    files = [docx] + companion_files(docx, cfg["keep_files"])
    zip_path = Path(tempfile.gettempdir()) / cfg["zip_name"]
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as z:
        for f in files:
            z.write(f, f.name)
    return zip_path, n

def push_to_storage(base, cfg, zip_path):
    """Push the zip as '<zip> [n]'; return n, or None on failure."""
    cache = (base / cfg["cache_dir"]).resolve()
    url = f"https://github.com/{cfg['repo']}"
    if not (cache / ".git").exists():
        cache.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["git", "clone", "--depth", "1", "-q", url, str(cache)])
    elif subprocess.run(["git", "-C", str(cache), "pull", "--ff-only", "-q"]).returncode:
        shutil.rmtree(cache)
        subprocess.run(["git", "clone", "--depth", "1", "-q", url, str(cache)])
    if not (cache / ".git").exists():
        return None
    shutil.copy2(zip_path, cache / cfg["zip_name"])
    hist = subprocess.run(
        ["gh", "api", f"repos/{cfg['repo']}/commits?path={cfg['zip_name']}&per_page=100"],
        capture_output=True, text=True)
    if hist.returncode:
        print(hist.stderr.strip())
        return None
    stt = max((int(k) for k in re.findall(
        re.escape(cfg["zip_name"]) + r" \[(\d+)\]", hist.stdout)), default=0) + 1
    for cmd in (["add", cfg["zip_name"]],
                ["commit", "-q", "-m", f"{cfg['zip_name']} [{stt}]"],
                ["push", "-q", "origin", "HEAD"]):
        if subprocess.run(["git", "-C", str(cache)] + cmd).returncode:
            return None
    return stt

def archive_previous(base=Path(".")):
    """Back up the previous version; ask before deleting only after a good push."""
    base = Path(base).resolve()
    cfg = load_spec(base)
    z = zip_previous(base, cfg)
    if not z:
        return
    zip_path, n = z
    stt = push_to_storage(base, cfg, zip_path)
    if stt is None:
        print(f"push {cfg['zip_name']} failed: keeping v{n}")
        return
    print(f"pushed {cfg['zip_name']} [{stt}] (v{n}) to {cfg['repo']}")
    mode = cfg["delete_previous"]
    if mode == "never":
        return
    ans = ""
    if mode == "ask":
        try:
            ans = input(f"Delete v{n}? (y/N) ").strip()
        except EOFError:
            return
    if mode == "always" or ans[:1] in "yY":
        docx = next(f for m, f in versions(base, cfg) if m == n)
        for f in [docx] + companion_files(docx, cfg["keep_files"]):
            f.unlink(missing_ok=True)
        print(f"deleted v{n}")

if __name__ == "__main__":
    archive_previous(sys.argv[1] if len(sys.argv) > 1 else Path("."))
