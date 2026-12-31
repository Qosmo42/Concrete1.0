#!/usr/bin/env python3
"""Generate the very-large-binary fixtures used by the loader stress test.

Nothing here is needed to build or test BINORYX normally; the files are
only for measuring the loader's memory behaviour.  Three artefacts:

  big1_5g.so              a real ~1.5 GiB ELF64 shared object: a small .so
                          with one very large SHF_ALLOC section appended
  many_sections.elf       70 000 sections, i.e. e_shnum == 0 with the real
                          count in section header 0 (ELF extended numbering)
  many_sections_xindex.elf the same, plus e_shstrndx == SHN_XINDEX
  offset_gt_4g.elf        a 5 GiB sparse ELF whose section data and section
                          header table both live past the 4 GiB mark

Usage:
    python3 scripts/test/gen_large_inputs.py <out-dir> [--size-gib 1.5]
SPDX-License-Identifier: MIT
"""
from __future__ import annotations

import argparse
import os
import random
import struct
import sys

EHDR = struct.Struct("<16sHHIQQQIHHHHHH")
SHDR = struct.Struct("<IIQQQQIIQQ")
ET_DYN, EM_X86_64 = 3, 62
SHT_PROGBITS, SHT_STRTAB = 1, 3
SHF_ALLOC, SHF_WRITE = 2, 1
SHN_XINDEX = 0xFFFF


class Elf:
    def __init__(self, path):
        with open(path, "rb") as f:
            self.raw = f.read()
        (self.ident, self.e_type, self.e_machine, self.e_version, self.e_entry,
         self.e_phoff, self.e_shoff, self.e_flags, self.e_ehsize, self.e_phentsize,
         self.e_phnum, self.e_shentsize, self.e_shnum, self.e_shstrndx) = \
            EHDR.unpack_from(self.raw, 0)
        assert self.e_shentsize == SHDR.size, "unexpected section header size"
        self.shdrs = []
        for i in range(self.e_shnum):
            self.shdrs.append(list(SHDR.unpack_from(
                self.raw, self.e_shoff + i * SHDR.size)))
        self.names = self._read_names()

    def _read_names(self):
        sh = self.shdrs[self.e_shstrndx]
        tab = self.raw[sh[4]:sh[4] + sh[5]]
        out = []
        for s in self.shdrs:
            off = s[0]
            end = tab.find(b"\0", off)
            out.append(tab[off:end].decode("latin-1") if off < len(tab) and end >= 0 else "")
        return out

    def write(self, path, extra_shdrs, strtab_names, strtab_slot=None, blob=None,
              blob_off=None, extended_count=False, xindex=False):
        """Emit a copy with `extra_shdrs` appended and a rebuilt .shstrtab.

        `strtab_names` is one name per emitted section header (old + extra).
        `strtab_slot` is the section index that becomes .shstrtab; when None a
        new header is appended at the end.
        """
        # rebuild the string table: index 0 is the empty name
        strtab = bytearray(b"\0")
        name_off = [0]
        for n in strtab_names:
            name_off.append(len(strtab))
            strtab += n.encode("latin-1") + b"\0"

        shdrs = []
        for i, s in enumerate(self.shdrs + extra_shdrs):
            s = list(s)
            s[0] = name_off[i]
            shdrs.append(s)
        if strtab_slot is None:
            shdrs.append([0, SHT_STRTAB, 0, 0, 0, 0, 0, 0, 1, 0])
            strtab_idx = len(shdrs) - 1
        else:
            strtab_idx = strtab_slot
        if strtab_idx > 0xFFFF and not xindex:
            raise SystemExit("section index %d needs SHN_XINDEX" % strtab_idx)

        # layout: [original file] [blob] [.shstrtab] [section header table]
        if blob is None:
            strtab_off = _align(len(self.raw), 8)
        else:
            strtab_off = _align(blob_off + blob, 8)
        table_off = _align(strtab_off + len(strtab), 8)
        shdrs[strtab_idx][4] = strtab_off
        shdrs[strtab_idx][5] = len(strtab)

        with open(path, "wb") as f:
            f.write(self.raw)
            if blob:
                f.seek(blob_off)
                _write_blob(f, blob)
                assert f.tell() == blob_off + blob
            f.seek(strtab_off)
            f.write(strtab)
            f.seek(table_off)
            for s in shdrs:
                f.write(SHDR.pack(*s))
            f.truncate(table_off + len(shdrs) * SHDR.size)

        eh = list(EHDR.unpack_from(self.raw, 0))
        eh[6] = table_off
        eh[12] = 0 if extended_count else len(shdrs)
        eh[13] = SHN_XINDEX if xindex else strtab_idx
        first = list(shdrs[0])
        if extended_count:
            first[5] = len(shdrs)      # e_shnum == 0: real count in shdr[0].sh_size
        if xindex:
            first[6] = strtab_idx      # e_shstrndx == SHN_XINDEX: real index in sh_link
        with open(path, "r+b") as f:
            f.seek(0)
            f.write(EHDR.pack(*eh))
            f.seek(table_off)
            f.write(SHDR.pack(*first))
        return len(shdrs)


def _align(v, a):
    return (v + a - 1) // a * a


def _write_blob(f, size, chunk=8 << 20):
    """Write `size` bytes of deterministic, binary-looking data.

    Shaped like a real large .rodata: mostly non-printable bytes with a
    sprinkling of short ASCII strings, so the data scanners see a realistic
    amount of recoverable text rather than a pathological string-dense blob.
    """
    rnd = random.Random(0x5253)
    block = bytearray()
    while len(block) < (1 << 20):
        block += bytes(rnd.getrandbits(8) for _ in range(1024))  # high-entropy noise
        n = rnd.randint(12, 40)
        block += b"binoryx_" + bytes(rnd.choice(b"abcdefghijklmnopqrstuvwxyz_0123456789")
                                 for _ in range(n))
        block += b"\0"
    written = 0
    while written < size:
        n = min(len(block), size - written)
        f.write(block[:n])
        written += n


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("outdir")
    ap.add_argument("--base", default="small.so", help="small ELF64 .so to extend")
    ap.add_argument("--size-gib", type=float, default=1.5)
    args = ap.parse_args(argv)
    os.makedirs(args.outdir, exist_ok=True)

    blob_size = int(args.size_gib * (1 << 30))

    # --- 1. the real multi-gigabyte ELF -----------------------------------
    base = Elf(args.base)
    blob_off = _align(len(base.raw), 4096)
    big = [0, SHT_PROGBITS, SHF_ALLOC, 0x100000, blob_off, blob_size, 0, 0, 4096, 0]
    names = list(base.names) + [".bigdata"]
    path = os.path.join(args.outdir, "big1_5g.so")
    n = base.write(path, [big], names, blob=blob_size, blob_off=blob_off)
    print(f"wrote {path}: {os.path.getsize(path)} bytes, {n} sections")

    # --- 2. many sections, ELF extended numbering -------------------------
    count = 70000
    base = Elf(args.base)
    text = base.shdrs[base.names.index(".text")]
    extra, names = [], list(base.names)
    for i in range(count):
        extra.append([0, SHT_PROGBITS, SHF_ALLOC, 0x100000 + i * 16, text[4], 16, 0, 0, 16, 0])
        names.append(f".pad{i:05d}")
    # a) .shstrtab stays at its original (small) index, count in shdr[0].sh_size
    path = os.path.join(args.outdir, "many_sections.elf")
    n = base.write(path, extra, names, strtab_slot=base.e_shstrndx, extended_count=True)
    print(f"wrote {path}: {os.path.getsize(path)} bytes, {n} sections")
    # b) same, but the string table header is past 0xffff so e_shstrndx is SHN_XINDEX
    path = os.path.join(args.outdir, "many_sections_xindex.elf")
    n = base.write(path, extra, names, extended_count=True, xindex=True)
    print(f"wrote {path}: {os.path.getsize(path)} bytes, {n} sections")

    # --- 3. a section and its data past the 4 GiB mark --------------------
    base = Elf(args.base)
    far = 5 * (1 << 30) + 0x1000        # > 4 GiB
    big = [0, SHT_PROGBITS, SHF_ALLOC, 0x200000, far, 0x2000, 0, 0, 4096, 0]
    names = list(base.names) + [".fardata"]
    path = os.path.join(args.outdir, "offset_gt_4g.elf")
    n = base.write(path, [big], names, blob=None)
    with open(path, "r+b") as f:
        f.seek(far)
        f.write(b"far-section-payload\0" * 64)
    st = os.stat(path)
    print(f"wrote {path}: {st.st_size} bytes, {n} sections, "
          f"{st.st_blocks * 512} bytes actually allocated")
    return 0


if __name__ == "__main__":
    sys.exit(main())
