"""Builds the Windows .ico and the macOS .icns from the brand PNGs (brand/png/app-icon). Standard library only.

    python packaging/common/make_icons.py --ico OUT.ico --icns OUT.icns

Both formats store the PNG files unchanged, so the icons are exactly the brand artwork.
"""
from __future__ import annotations

import argparse
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ICON_DIR = ROOT / "brand" / "png" / "app-icon"


def _png(size: int) -> bytes:
    data = (ICON_DIR / f"deciplain-{size}.png").read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"deciplain-{size}.png is not a PNG file")
    return data


def build_ico(sizes=(16, 24, 32, 48, 64, 128, 256)) -> bytes:
    images = [(s, _png(s)) for s in sizes]
    header = struct.pack("<HHH", 0, 1, len(images))
    offset = 6 + 16 * len(images)
    entries, blobs = b"", b""
    for size, data in images:
        dim = 0 if size >= 256 else size  # 0 means 256 in the ICO directory
        entries += struct.pack("<BBBBHHII", dim, dim, 0, 0, 1, 32, len(data), offset)
        blobs += data
        offset += len(data)
    return header + entries + blobs


# ICNS element types that hold PNG data, by pixel size.
_ICNS_TYPES = ((b"icp4", 16), (b"icp5", 32), (b"icp6", 64), (b"ic07", 128), (b"ic08", 256), (b"ic09", 512),
               (b"ic10", 1024))


def build_icns() -> bytes:
    body = b""
    for kind, size in _ICNS_TYPES:
        data = _png(size)
        body += kind + struct.pack(">I", len(data) + 8) + data
    return b"icns" + struct.pack(">I", len(body) + 8) + body


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--ico")
    ap.add_argument("--icns")
    a = ap.parse_args()
    if a.ico:
        Path(a.ico).write_bytes(build_ico())
    if a.icns:
        Path(a.icns).write_bytes(build_icns())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
