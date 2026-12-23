#!/usr/bin/env python3
"""Capture every page of a generated report from the Power BI Desktop that has it open, cropped to the report canvas.

  python scripts/capture_pages.py --pbip C:/pbv-poc/synth/Synthetic-Validacion.pbip --out C:/pbv-poc/shots --names validation-page,records-page

What it does (and nothing else):
  1. finds the running Power BI Desktop whose open file is --pbip (it never opens, saves or publishes anything);
  2. optionally asks Desktop to reload the file from disk (``powerbi-desktop reload``), so a regenerated report is what gets captured;
  3. captures all pages with ``powerbi-desktop screenshot-all``;
  4. crops each picture to the report canvas, found by the colour of the header band, so no window frame is left;
  5. writes one PNG per page in --out, in page order, named by --names (default ``page-1``, ``page-2`` ...).

It is a visual aid, not a test: a person still has to look at the pictures (see docs/testing.md). Standard library only: the PNG is
decoded and re-encoded here with ``zlib``. Pictures taken from a report built on a real model show that model's data: do not publish them.
"""
from __future__ import annotations

import argparse
import json
import os
import struct
import sys
import tempfile
import zlib
from typing import Any, Dict, List, Optional, Tuple

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from pbv import common  # noqa: E402

LAYOUT = os.path.join(HERE, "..", "templates", "validation-report", "layout.json")
PNG_SIG = b"\x89PNG\r\n\x1a\n"


# ------------------------------------------------------------------------------------------------ minimal PNG codec
def read_png(path: str) -> Tuple[int, int, int, List[bytearray]]:
    """-> (width, height, bytes per pixel, rows). 8-bit RGB / RGBA, not interlaced; anything else raises ValueError."""
    with open(path, "rb") as fh:
        data = fh.read()
    if not data.startswith(PNG_SIG):
        raise ValueError("not a PNG file")
    pos, idat, header = len(PNG_SIG), [], None
    while pos < len(data):
        (length,) = struct.unpack(">I", data[pos:pos + 4])
        kind = data[pos + 4:pos + 8]
        body = data[pos + 8:pos + 8 + length]
        pos += 12 + length
        if kind == b"IHDR":
            header = struct.unpack(">IIBBBBB", body)
        elif kind == b"IDAT":
            idat.append(body)
        elif kind == b"IEND":
            break
    if header is None:
        raise ValueError("PNG without IHDR")
    width, height, depth, ctype, _comp, _filt, interlace = header
    if depth != 8 or ctype not in (2, 6) or interlace != 0:
        raise ValueError(f"unsupported PNG (bit depth {depth}, colour type {ctype}, interlace {interlace})")
    bpp = 3 if ctype == 2 else 4
    raw = zlib.decompress(b"".join(idat))
    stride = width * bpp
    rows: List[bytearray] = []
    prev = bytearray(stride)
    for y in range(height):
        start = y * (stride + 1)
        ftype = raw[start]
        line = bytearray(raw[start + 1:start + 1 + stride])
        if ftype == 1:      # Sub
            for i in range(bpp, stride):
                line[i] = (line[i] + line[i - bpp]) & 255
        elif ftype == 2:    # Up
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 255
        elif ftype == 3:    # Average
            for i in range(stride):
                left = line[i - bpp] if i >= bpp else 0
                line[i] = (line[i] + ((left + prev[i]) >> 1)) & 255
        elif ftype == 4:    # Paeth
            for i in range(stride):
                a = line[i - bpp] if i >= bpp else 0
                b = prev[i]
                c = prev[i - bpp] if i >= bpp else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pred = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
                line[i] = (line[i] + pred) & 255
        elif ftype != 0:
            raise ValueError(f"unknown PNG filter {ftype}")
        rows.append(line)
        prev = line
    return width, height, bpp, rows


def write_png(path: str, width: int, height: int, bpp: int, rows: List[bytearray]) -> None:
    def chunk(kind: bytes, body: bytes) -> bytes:
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body) & 0xFFFFFFFF)

    raw = b"".join(b"\x00" + bytes(r) for r in rows)
    ctype = 2 if bpp == 3 else 6
    with open(path, "wb") as fh:
        fh.write(PNG_SIG + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, ctype, 0, 0, 0))
                 + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def hex_rgb(h: str) -> Tuple[int, int, int]:
    h = h.lstrip("#")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def crop_to_canvas(src: str, dst: str, band: Tuple[int, int, int], aspect: float, tol: int = 3) -> Optional[Tuple[int, int, int, int]]:
    """Crop to the report canvas. The header band spans exactly the canvas width, so its colour gives the left/right edges and the top.
    ``aspect`` = page height / page width. Returns (x, y, w, h) of the crop, or None when the band is not found (picture copied as is)."""
    width, height, bpp, rows = read_png(src)

    def near(row: bytearray, x: int) -> bool:
        i = x * bpp
        return all(abs(row[i + k] - band[k]) <= tol for k in range(3))

    best = None
    for y in range(min(height, 400)):  # first row crossing the band: the one with the longest run of the band colour
        xs = [x for x in range(width) if near(rows[y], x)]
        if len(xs) > width * 0.4:
            best = (y, xs[0], xs[-1])
            break
    if best is None:
        with open(src, "rb") as a, open(dst, "wb") as b:
            b.write(a.read())
        return None
    y0, xl, xr = best
    while y0 > 0 and near(rows[y0 - 1], xl + 2):  # the band's real top edge
        y0 -= 1
    w = xr - xl + 1
    h = min(height - y0, int(round(w * aspect)))
    write_png(dst, w, h, bpp, [bytearray(r[xl * bpp:(xl + w) * bpp]) for r in rows[y0:y0 + h]])
    return xl, y0, w, h


# ------------------------------------------------------------------------------------------------ capture
def find_captures(obj: Any) -> List[Dict[str, Any]]:
    """The CLI wraps its answer in an envelope whose exact shape may change: take every dict that carries an ``outputPath``."""
    out: List[Dict[str, Any]] = []
    if isinstance(obj, dict):
        if "outputPath" in obj:
            out.append(obj)
        for v in obj.values():
            out += find_captures(v)
    elif isinstance(obj, list):
        for v in obj:
            out += find_captures(v)
    return out


def norm(p: str) -> str:
    return os.path.normcase(os.path.abspath(p))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--pbip", required=True, help="the .pbip that is open in Power BI Desktop")
    ap.add_argument("--out", required=True, help="folder for the pictures (its previous .png files are replaced)")
    ap.add_argument("--names", help="comma-separated file names, one per page in page order (without .png)")
    ap.add_argument("--pid", type=int, help="Power BI Desktop process; by default the one that has --pbip open")
    ap.add_argument("--no-reload", action="store_true", help="do not ask Desktop to reload the file from disk first")
    ap.add_argument("--settle", type=int, default=3000, help="ms to wait before the first capture (default 3000)")
    ap.add_argument("--scale", type=float, default=1.0, help="capture scale 1-3 (default 1)")
    ap.add_argument("--layout", default=LAYOUT, help="layout whose header-band colour and page proportions are used to crop")
    ap.add_argument("--no-crop", action="store_true", help="keep the pictures as Desktop produces them")
    args = ap.parse_args()

    exe = common.find_npm_cli("powerbi-desktop")
    if not exe:
        print("powerbi-desktop CLI not found (npm i -g @microsoft/powerbi-desktop-bridge-cli)", file=sys.stderr)
        return 2
    pbip = norm(args.pbip)
    if not os.path.isfile(pbip):
        print(f"not a file: {args.pbip}", file=sys.stderr)
        return 2
    insts = common.desktop_instances()["instances"]
    if args.pid:
        match = [i for i in insts if i.get("pid") == args.pid]
    else:
        match = [i for i in insts if i.get("currentFilePath") and norm(i["currentFilePath"]) == pbip]
    if len(match) != 1:
        print(json.dumps({"error": "Power BI Desktop must have exactly this file open", "pbip": args.pbip,
                          "open": [{"pid": i.get("pid"), "file": i.get("currentFilePath")} for i in insts]}, ensure_ascii=False), file=sys.stderr)
        return 3
    pid = str(match[0]["pid"])
    if match[0].get("currentFilePath") and norm(match[0]["currentFilePath"]) != pbip:
        print("--pid points to a Desktop that has another file open; refusing", file=sys.stderr)
        return 3

    layout = common.read_json(args.layout)
    band = hex_rgb(layout["design"]["colors"]["primary"])
    aspect = layout["page"]["height"] / layout["page"]["width"]

    warnings: List[str] = []
    if not args.no_reload:
        try:
            r = common.run_cli([exe, "reload", "--pid", pid], timeout=180)
            if r["code"] != 0:  # seen on a slow machine: the bridge answers late but the reload still happens
                warnings.append("reload reported an error (the capture continues): " + (r["stdout"] or r["stderr"]).strip().replace("\n", " ")[:160])
        except Exception as exc:  # noqa: BLE001
            warnings.append(f"reload failed: {exc}")

    os.makedirs(args.out, exist_ok=True)
    for f in os.listdir(args.out):
        if f.lower().endswith(".png"):
            os.remove(os.path.join(args.out, f))
    with tempfile.TemporaryDirectory(prefix="pbv-shots-") as tmp:
        r = common.run_cli([exe, "screenshot-all", "--pid", pid, "--output-dir", tmp, "--scale", str(args.scale),
                            "--settle", str(args.settle), "--wait-seconds", "90"], timeout=300)
        try:
            caps = find_captures(json.loads(r["stdout"]))
        except ValueError:
            caps = []
        if r["code"] != 0 or not caps:
            print("screenshot-all failed: " + (r["stdout"] or r["stderr"]).strip()[:400], file=sys.stderr)
            return 4
        names = [n.strip() for n in args.names.split(",")] if args.names else []
        if names and len(names) != len(caps):
            warnings.append(f"{len(names)} names for {len(caps)} pages: missing ones are called page-N")
        written = []
        for n, cap in enumerate(caps, 1):
            name = names[n - 1] if n <= len(names) and names[n - 1] else f"page-{n}"
            dst = os.path.join(args.out, name + ".png")
            if args.no_crop:
                with open(cap["outputPath"], "rb") as a, open(dst, "wb") as b:
                    b.write(a.read())
                crop = None
            else:
                try:
                    crop = crop_to_canvas(cap["outputPath"], dst, band, aspect)
                    if crop is None:
                        warnings.append(f"{name}: header band not found, picture left uncropped")
                except ValueError as exc:
                    with open(cap["outputPath"], "rb") as a, open(dst, "wb") as b:
                        b.write(a.read())
                    crop = None
                    warnings.append(f"{name}: not cropped ({exc})")
            written.append({"page": cap.get("pageDisplayName"), "file": dst, "crop": crop})
    print(json.dumps({"pid": int(pid), "pages": len(written), "files": written, "warnings": warnings}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
