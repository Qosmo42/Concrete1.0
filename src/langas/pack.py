#!/usr/bin/env python3
"""The pictures of langas: ten H.264 pieces -> one file langas-<language>.bin, in the order langas.c reads them.

  python3 src/langas/pack.py <folder with the ten .h264 pieces> <langas-xx.bin>     packs
  python3 src/langas/pack.py --list <langas-xx.bin>                                 shows what a packed file holds and checks it

A piece is 1280x480, 24 pictures/s, Constrained Baseline 3.1, an access unit delimiter before every picture and a key picture (IDR)
every 16th picture, all pieces equally long (112 pictures: a loop of 4.7 s). Five stages and the five changes between them that a
session can make; a change shows the text of one stage turning into the next one over the same background.
The pieces were made from a background video that is not in this repository, with the texts drawn in (src/langas/README.md)."""
import struct, sys
from pathlib import Path
# piece file names, in the order of langas.c: SEARCH, WIFI, CABLE, CARPLAY, TRUST, then its table mix[]
PIECES = ["2-ieskoma", "3-wifi", "3-laidu", "4-carplay", "7-pasitiketi", "perejimas_2-ieskoma_3-wifi", "perejimas_3-wifi_4-carplay",
          "perejimas_3-laidu_7-pasitiketi", "perejimas_7-pasitiketi_3-laidu", "perejimas_3-laidu_4-carplay"]
SHOWN = ["search", "wifi", "cable", "carplay", "trust", "search>wifi", "wifi>carplay", "cable>trust", "trust>cable", "cable>carplay"]
GOP, AUD, MAGIC = 16, b"\0\0\0\1\x09", b"NBL1"


def pictures(d):
    """where each picture begins (its access unit delimiter)"""
    c = []; i = d.find(AUD)
    while i >= 0: c.append(i); i = d.find(AUD, i + 5)
    return c


def pack(src, out):
    n = len(pictures((Path(src) / (PIECES[0] + ".h264")).read_bytes()))
    loop = {112: 0, 240: 128}[n]              # 112: the whole piece loops; 240 (an older kind, with an introduction): from picture 128 on
    body, table, pos = [], b"", 16 + len(PIECES) * (n + 1) * 4
    for s in PIECES:
        d = (Path(src) / (s + ".h264")).read_bytes(); c = pictures(d)
        assert c[0] == 0 and len(c) == n, (s, len(c))
        p = [d[a:b] for a, b in zip(c, c[1:] + [len(d)])]
        for k, x in enumerate(p): assert (b"\0\0\1\x65" in x) == (k % GOP == 0), (s, k)      # a key picture every 16th, and only there
        for x in p: table += struct.pack("<I", pos); body.append(x); pos += len(x)
        table += struct.pack("<I", pos)
    Path(out).write_bytes(struct.pack("<4sIII", MAGIC, len(PIECES), n, loop) + table + b"".join(body))
    print("%s: %d B, largest picture %d B" % (out, pos, max(map(len, body))))


def show(path):
    b = Path(path).read_bytes(); magic, segs, n, loop = struct.unpack_from("<4sIII", b)
    if magic != MAGIC or segs != len(PIECES) or n % GOP or loop % GOP or loop >= n: sys.exit("%s: not a langas file" % path)
    print("%s: %d B, %d pieces of %d pictures, loops from picture %d" % (path, len(b), segs, n, loop))
    for s in range(segs):
        at = struct.unpack_from("<%dI" % (n + 1), b, 16 + s * (n + 1) * 4)
        if at[-1] > len(b) or any(y < x for x, y in zip(at, at[1:])): sys.exit("  %s: damaged or cut off" % SHOWN[s])
        keys = sum(b[at[k]:at[k + 1]].find(b"\0\0\1\x65") >= 0 for k in range(n))
        print("  %-14s %8d B  %d key pictures" % (SHOWN[s], at[-1] - at[0], keys))


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) == 2 and a[0] == "--list": show(a[1])
    elif len(a) == 2: pack(*a)
    else: sys.exit(__doc__)
