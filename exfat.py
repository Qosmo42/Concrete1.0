"""Minimal read-only exFAT parser: path -> physical extents.

Works on an image file, a whole-disk device (GPT/MBR) or a partition device.
All reads are 4 KiB-aligned (raw /dev/rdiskN requires sector alignment).
Never opens anything for writing.
"""
import os
import struct
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

ALIGN = 4096


class Dev:
    def __init__(self, path):
        self.fd = os.open(path, os.O_RDONLY)
        self.bytes_read = 0
        self.reads = 0

    def pread(self, off, n):
        """Aligned read of [off, off+n)."""
        a = off - off % ALIGN
        end = off + n
        b = end + (-end % ALIGN)
        buf = os.pread(self.fd, b - a, a)
        self.reads += 1
        self.bytes_read += len(buf)
        out = buf[off - a: off - a + n]
        if len(out) < n:  # past end of image file
            out += b"\0" * (n - len(out))
        return out

    def close(self):
        os.close(self.fd)


def find_volume_offset(dev):
    s0 = dev.pread(0, 4096)
    if s0[3:11] == b"EXFAT   ":
        return 0
    cands = []
    for lba in (512, 4096):  # GPT header at LBA1
        h = dev.pread(lba, 512)
        if h[:8] == b"EFI PART":
            ent_lba, n, esz = struct.unpack_from("<QII", h, 72)
            tbl = dev.pread(ent_lba * lba, n * esz)
            for i in range(n):
                e = tbl[i * esz:(i + 1) * esz]
                first = struct.unpack_from("<Q", e, 32)[0]
                if first:
                    cands.append(first * lba)
            break
    if not cands and s0[510:512] == b"\x55\xaa":  # MBR
        for i in range(4):
            lba = struct.unpack_from("<I", s0, 446 + 16 * i + 8)[0]
            if lba:
                cands.append(lba * 512)
    for off in cands:
        if dev.pread(off, 512)[3:11] == b"EXFAT   ":
            return off
    raise SystemExit("no exFAT volume found")


def exfat_time(ts, cs10, utc):
    if ts == 0:
        return 0.0
    try:
        dt = datetime(1980 + (ts >> 25), (ts >> 21) & 15, (ts >> 16) & 31,
                      (ts >> 11) & 31, (ts >> 5) & 63, (ts & 31) * 2)
    except ValueError:
        return 0.0
    dt += timedelta(milliseconds=cs10 * 10)
    if utc & 0x80:
        off = utc & 0x7F
        if off & 0x40:
            off -= 0x80
        return dt.replace(tzinfo=timezone(timedelta(minutes=15 * off))).timestamp()
    return dt.timestamp()  # local time


def norm(name):
    return unicodedata.normalize("NFC", name).casefold()


@dataclass
class Entry:
    name: str
    is_dir: bool
    size: int          # DataLength
    valid: int         # ValidDataLength (bytes past this read as zero)
    first_cluster: int
    no_fat_chain: bool
    mtime: float
    path: str = ""
    extents: list = field(default_factory=list)  # [(abs_byte_off, len)]


class ExFAT:
    def __init__(self, path, vol_offset=None):
        self.dev = Dev(path)
        self.vol = find_volume_offset(self.dev) if vol_offset is None else vol_offset
        b = self.dev.pread(self.vol, 512)
        if b[3:11] != b"EXFAT   ":
            raise SystemExit("not exFAT at offset %d" % self.vol)
        fat_off, fat_len, heap_off, self.ncluster, self.root = struct.unpack_from("<IIIII", b, 80)
        self.bps = 1 << b[108]
        self.cs = self.bps << b[109]
        self.fat_base = self.vol + fat_off * self.bps
        self.heap = self.vol + heap_off * self.bps
        self._fat = {}
        self.fat_reads = 0

    # --- FAT -------------------------------------------------------------
    FATBLK = 1 << 20

    def fat_next(self, c):
        off = self.fat_base + 4 * c
        blk = off - (off - self.fat_base) % self.FATBLK
        d = self._fat.get(blk)
        if d is None:
            d = self._fat[blk] = self.dev.pread(blk, self.FATBLK)
            self.fat_reads += 1
        return struct.unpack_from("<I", d, off - blk)[0]

    def coff(self, c):
        return self.heap + (c - 2) * self.cs

    def runs(self, first, length, no_fat_chain):
        """Cluster runs as [(abs_off, nbytes)], truncated to length (None = whole chain)."""
        if first < 2:
            return []
        if no_fat_chain:
            return [(self.coff(first), length)] if length else []
        out = []
        c, run_start, run_len = first, first, 0
        seen = 0
        while True:
            run_len += 1
            seen += 1
            if seen > self.ncluster:
                raise RuntimeError("FAT loop at cluster %d" % first)
            if length is not None and seen * self.cs >= length:
                break
            n = self.fat_next(c)
            if n >= 0xFFFFFFF7 or n < 2:
                break
            if n != c + 1:
                out.append((self.coff(run_start), run_len * self.cs))
                run_start, run_len = n, 0
            c = n
        out.append((self.coff(run_start), run_len * self.cs))
        if length is not None:
            total, trimmed = 0, []
            for o, l in out:
                l = min(l, length - total)
                if l > 0:
                    trimmed.append((o, l))
                    total += l
            out = trimmed
        return out

    def read_runs(self, runs):
        return b"".join(self.dev.pread(o, l) for o, l in runs)

    # --- directories -----------------------------------------------------
    def list_dir(self, d):
        """d: Entry for a directory, or None for root."""
        if d is None:
            data = self.read_runs(self.runs(self.root, None, False))
        else:
            data = self.read_runs(self.runs(d.first_cluster, d.size, d.no_fat_chain))
        out = []
        i, n = 0, len(data) // 32
        while i < n:
            t = data[i * 32]
            if t == 0:
                break
            if t != 0x85:
                i += 1
                continue
            e = data[i * 32:(i + 1) * 32]
            sec = e[1]
            attr, = struct.unpack_from("<H", e, 4)
            mts, = struct.unpack_from("<I", e, 12)
            m10, mutc = e[21], e[23]
            group = [data[(i + k) * 32:(i + k + 1) * 32] for k in range(1, sec + 1)]
            i += 1 + sec
            if not group or group[0][0] != 0xC0:
                continue
            s = group[0]
            flags, nlen = s[1], s[3]
            valid, = struct.unpack_from("<Q", s, 8)
            first, = struct.unpack_from("<I", s, 20)
            size, = struct.unpack_from("<Q", s, 24)
            name = b"".join(g[2:32] for g in group[1:] if g[0] == 0xC1)
            name = name[:nlen * 2].decode("utf-16-le", "replace")
            out.append(Entry(name, bool(attr & 0x10), size, valid, first,
                             bool(flags & 2), exfat_time(mts, m10, mutc)))
        return out

    def lookup(self, path):
        d = None
        for part in [p for p in path.strip("/").split("/") if p]:
            want = norm(part)
            for e in self.list_dir(d):
                if norm(e.name) == want:
                    d = e
                    break
            else:
                raise SystemExit("not found: %s" % part)
        return d

    def walk(self, path):
        """Yield Entries (dirs and files) under path, with .path relative to it and .extents set."""
        top = self.lookup(path)
        if top is not None and not top.is_dir:
            top.path = top.name
            top.extents = self.runs(top.first_cluster, top.size, top.no_fat_chain)
            yield top
            return
        base = top.name if top is not None else ""
        if top is not None:
            top.path = base
            yield top
        stack = [(top, base)]
        while stack:
            d, rel = stack.pop()
            for e in self.list_dir(d):
                e.path = f"{rel}/{e.name}" if rel else e.name
                if e.is_dir:
                    yield e
                    stack.append((e, e.path))
                else:
                    e.extents = self.runs(e.first_cluster, e.size, e.no_fat_chain)
                    yield e
