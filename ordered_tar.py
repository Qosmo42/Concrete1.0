#!/usr/bin/env python3
"""ordered_tar.py <device|image> <path in volume> > out.tar

Reads every file under <path> in ascending physical offset order, coalescing
nearby extents into multi-MB reads, and writes a PAX tar to stdout.
Skips AppleDouble `._*` files. Read-only.
Stats go to stderr.
"""
import argparse
import io
import os
import sys
import tarfile
import time

from exfat import ExFAT


class LargeReader(io.RawIOBase):
    """File-like over a large file's extents; unreadable chunks become zeros (logged)."""

    CHUNK = 8 << 20

    def __init__(self, fs, e, log):
        self.fs, self.e, self.log = fs, e, log
        self.ext = clip(e.extents, e.valid)
        self.i, self.pos, self.done = 0, 0, 0

    def readable(self):
        return True

    def read(self, n=-1):
        if self.done >= self.e.size:
            return b""
        if self.i >= len(self.ext):  # past ValidDataLength
            k = min(n if n > 0 else self.CHUNK, self.e.size - self.done)
            self.done += k
            return b"\0" * k
        o, l = self.ext[self.i]
        k = min(l - self.pos, self.CHUNK, n if n > 0 else self.CHUNK)
        try:
            b = self.fs.dev.pread(o + self.pos, k)
        except OSError as err:
            self.log(f"READ ERROR {self.e.path} @{o + self.pos}+{k}: {err} (zero-filled)")
            b = b"\0" * k
        self.pos += k
        self.done += k
        if self.pos >= l:
            self.i, self.pos = self.i + 1, 0
        return b


def clip(extents, n):
    out, t = [], 0
    for o, l in extents:
        l = min(l, n - t)
        if l <= 0:
            break
        out.append((o, l))
        t += l
    return out


def tarinfo(e):
    ti = tarfile.TarInfo(e.path)
    ti.mtime = e.mtime
    if e.is_dir:
        ti.type, ti.mode = tarfile.DIRTYPE, 0o755
    else:
        ti.size, ti.mode = e.size, 0o644
    return ti


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("dev")
    ap.add_argument("path")
    ap.add_argument("--gap", type=float, default=1.0, help="max gap (MiB) to read through")
    ap.add_argument("--max-read", type=float, default=8.0, help="max coalesced read (MiB)")
    ap.add_argument("--large", type=float, default=16.0, help="files above this (MiB) stream directly")
    ap.add_argument("--vol-offset", type=int)
    ap.add_argument("--plan-only", action="store_true", help="print read plan stats, no data reads")
    a = ap.parse_args()
    GAP, MAXR, LARGE = (int(x * (1 << 20)) for x in (a.gap, a.max_read, a.large))
    log = lambda m: print(m, file=sys.stderr, flush=True)

    t0 = time.monotonic()
    fs = ExFAT(a.dev, a.vol_offset)
    ents = [e for e in fs.walk(a.path) if not e.name.startswith("._")]
    dirs = sorted((e for e in ents if e.is_dir), key=lambda e: e.path)
    files = [e for e in ents if not e.is_dir]
    t_meta = time.monotonic() - t0
    meta_reads = fs.dev.reads

    # items: (offset, kind, idx, filepos, len); kind 0 = piece of small file, 1 = large file start
    items, zero = [], []
    for idx, e in enumerate(files):
        ext = clip(e.extents, e.valid)
        if not ext:
            zero.append(idx)
        elif e.size > LARGE:
            items.append((ext[0][0], 1, idx, 0, 0))
        else:
            p = 0
            for o, l in ext:
                items.append((o, 0, idx, p, l))
                p += l
    items.sort()

    # group small pieces into coalesced reads; large files break groups
    groups, cur = [], None
    for it in items:
        o, kind, idx, fp, l = it
        if kind == 1:
            if cur:
                groups.append(cur)
                cur = None
            groups.append(("L", idx))
            continue
        if cur and o - cur[1] <= GAP and o + l - cur[0] <= MAXR and o >= cur[0]:
            cur[1] = max(cur[1], o + l)
            cur[2].append(it)
        else:
            if cur:
                groups.append(cur)
            cur = [o, o + l, [it]]
    if cur:
        groups.append(cur)
    nreads = sum(1 for g in groups if g[0] != "L")
    rd_bytes = sum(g[1] - g[0] for g in groups if g[0] != "L")
    log(f"[plan] files={len(files)} dirs={len(dirs)} small_reads={nreads} "
        f"small_read_bytes={rd_bytes / 1e6:.1f}MB large_files={sum(1 for g in groups if g[0] == 'L')} "
        f"meta={t_meta:.2f}s meta_reads={meta_reads}")
    if a.plan_only:
        return

    remaining = {}
    for _, kind, idx, _, l in items:
        if kind == 0:
            remaining[idx] = remaining.get(idx, 0) + 1
    bufs = {}
    bad = set()
    out = tarfile.open(fileobj=sys.stdout.buffer, mode="w|", format=tarfile.PAX_FORMAT)
    for d in dirs:
        out.addfile(tarinfo(d))
    for idx in zero:
        out.addfile(tarinfo(files[idx]), io.BytesIO(b"\0" * files[idx].size))
    payload = 0

    def emit_small(idx):
        nonlocal payload
        e = files[idx]
        b = bufs.pop(idx)
        out.addfile(tarinfo(e), io.BytesIO(b))
        payload += e.size

    for g in groups:
        if g[0] == "L":
            e = files[g[1]]
            out.addfile(tarinfo(e), LargeReader(fs, e, log))
            payload += e.size
            continue
        start, end, pieces = g
        try:
            data = fs.dev.pread(start, end - start)
            get = lambda o, l: data[o - start:o - start + l]
        except OSError as err:
            log(f"group read error @{start}+{end - start}: {err}; retrying per piece")
            def get(o, l):
                return fs.dev.pread(o, l)
        for o, _, idx, fp, l in pieces:
            if idx in bad:
                continue
            try:
                chunk = get(o, l)
            except OSError as err:
                log(f"READ ERROR {files[idx].path} @{o}+{l}: {err} (file skipped)")
                bad.add(idx)
                bufs.pop(idx, None)
                continue
            b = bufs.get(idx)
            if b is None:
                b = bufs[idx] = bytearray(files[idx].size)  # tail past valid stays zero
            b[fp:fp + l] = chunk
            remaining[idx] -= 1
            if remaining[idx] == 0:
                emit_small(idx)
    out.close()
    sys.stdout.buffer.flush()
    dt = time.monotonic() - t0
    log(f"[done] {payload / 1e6:.1f}MB payload in {dt:.2f}s = {payload / 1e6 / dt:.1f}MB/s; "
        f"reads={fs.dev.reads} read_bytes={fs.dev.bytes_read / 1e6:.1f}MB skipped_bad={len(bad)}")
    for idx in bad:
        log(f"SKIPPED {files[idx].path}")


if __name__ == "__main__":
    main()
