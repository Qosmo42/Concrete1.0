#!/usr/bin/env python3
"""hashcmp.py A B          compare;  hashcmp.py --save out.json SRC   save manifest.
SRC/A/B: directory (hashed via mounted fs), .tar file, '-' (tar on stdin), or .json manifest.
Compares sha256 + size of every regular file (names NFC-normalized, `._*` and .DS_Store skipped).
Directory side: hashed via the mounted filesystem. Exit 0 if identical.
"""
import hashlib
import json
import os
import sys
import tarfile
import unicodedata

SKIP = lambda n: n.startswith("._") or n == ".DS_Store"


def from_tar(p):
    out = {}
    src = dict(fileobj=sys.stdin.buffer) if p == "-" else dict(name=p)
    with tarfile.open(mode="r|*", **src) as t:
        for m in t:
            if m.isfile() and not SKIP(os.path.basename(m.name)):
                h, f = hashlib.sha256(), t.extractfile(m)
                for b in iter(lambda: f.read(1 << 20), b""):
                    h.update(b)
                out[unicodedata.normalize("NFC", m.name.lstrip("./"))] = (m.size, h.hexdigest(), int(m.mtime))
    return out


def from_dir(p):
    out = {}
    root = os.path.dirname(os.path.abspath(p).rstrip("/"))
    for dp, dn, fn in os.walk(p):
        for f in fn:
            if SKIP(f):
                continue
            full = os.path.join(dp, f)
            h = hashlib.sha256()
            with open(full, "rb") as fh:
                for b in iter(lambda: fh.read(1 << 20), b""):
                    h.update(b)
            st = os.stat(full)
            out[unicodedata.normalize("NFC", os.path.relpath(full, root))] = (st.st_size, h.hexdigest(), int(st.st_mtime))
    return out


def load(p):
    if p.endswith(".json"):
        return {k: tuple(v) for k, v in json.load(open(p)).items()}
    return from_dir(p) if os.path.isdir(p) else from_tar(p)


if sys.argv[1] == "--save":
    m = load(sys.argv[3])
    json.dump(m, open(sys.argv[2], "w"), ensure_ascii=False)
    print(f"saved {len(m)} files, {sum(v[0] for v in m.values()) / 1e6:.1f}MB -> {sys.argv[2]}")
    sys.exit(0)
a, b = load(sys.argv[1]), load(sys.argv[2])
only_a, only_b = a.keys() - b.keys(), b.keys() - a.keys()
diff = [k for k in a.keys() & b.keys() if a[k][:2] != b[k][:2]]
mt = [k for k in a.keys() & b.keys() if abs(a[k][2] - b[k][2]) > 2]
print(f"A={len(a)} B={len(b)} only_A={len(only_a)} only_B={len(only_b)} hash_mismatch={len(diff)} mtime_mismatch={len(mt)}")
for k in sorted(only_a)[:5]: print("  only A:", k)
for k in sorted(only_b)[:5]: print("  only B:", k)
for k in sorted(diff)[:5]: print("  DIFF:", k, a[k][:2], b[k][:2])
for k in sorted(mt)[:5]: print("  MTIME:", k, a[k][2], b[k][2])
sys.exit(0 if not (only_a or only_b or diff) else 1)
