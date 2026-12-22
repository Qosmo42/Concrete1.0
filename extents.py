#!/usr/bin/env python3
"""extents.py <device|image> <path in volume> [--csv]
Emits JSON lines: {"path","dir","size","valid","mtime","nofat","extents":[[off,len],...]}
"""
import argparse
import json
import sys

from exfat import ExFAT


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("dev")
    ap.add_argument("path")
    ap.add_argument("--csv", action="store_true")
    ap.add_argument("--vol-offset", type=int)
    a = ap.parse_args()
    fs = ExFAT(a.dev, a.vol_offset)
    w = sys.stdout.write
    if a.csv:
        w("path,size,extents\n")
    for e in fs.walk(a.path):
        if a.csv:
            if not e.is_dir:
                ex = ";".join(f"{o}:{l}" for o, l in e.extents)
                w(f'"{e.path}",{e.size},{ex}\n')
        else:
            w(json.dumps({"path": e.path, "dir": e.is_dir, "size": e.size, "valid": e.valid,
                          "mtime": e.mtime, "nofat": e.no_fat_chain,
                          "extents": e.extents}, ensure_ascii=False) + "\n")
    print(f"# reads={fs.dev.reads} bytes={fs.dev.bytes_read}", file=sys.stderr)


if __name__ == "__main__":
    main()
