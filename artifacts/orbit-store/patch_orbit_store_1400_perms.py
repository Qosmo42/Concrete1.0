#!/usr/bin/env python3
"""Patch Orbit Store orbit_store.elf for PS5 14.00 and 0777 folder permissions.

1) PS5 14.00 kernel-init support: the embedded older Payload SDK runtime
   rejected firmware 0x14000000. Redirect the 13.60 leaf's error branch at
   VA 0x6eb8b5 to a stub at VA 0x6f2a00 that accepts 0x14000000, installs the
   14.00 kernel offsets, then jumps to the common path. Extend PT_LOAD 0
   filesz/memsz to 0x6f2a80 (still rounds to 0x6f4000).

2) Automatic 0777 permissions: Orbit's extractor hardcodes mkdirat(0755) and
   openat(..., 0644), so folder dumps fail PS5 launch with CE-107750-0.
   Patch extraction/copy creation mode immediates from 0755/0644/0600 to 0777.
   HEN launches payloads with umask 0000 (verified with diag_umask.elf), so
   requested 0777 survives. Do NOT call umask() in the early __kernel_init
   stub; an earlier attempt doing that made Orbit hang before main.

Usage: patch_orbit_store_1400_perms.py ORIGINAL_ELF STUB_BIN OUTPUT_ELF
"""
import struct
import sys
from pathlib import Path

STUB_VA = 0x6F2A00
STUB_FILE_OFF = STUB_VA + 0x4000
JNE_VA = 0x6EB8B5
JNE_FILE_OFF = JNE_VA + 0x4000
JNE_NEXT_VA = JNE_VA + 6
NEW_FILESZ = 0x6F2A80
PHDR0_FILESZ_OFF = 64 + 32

# (immediate VA, expected u32, new u32) in the first LOAD segment.
MODE_PATCHES = [
    # extract.c directory creation: 0755 -> 0777
    (0x20113, 0x1ED, 0x1FF),  # extract_archive root/output dir
    (0x20791, 0x1ED, 0x1FF),  # extract_archive entry dir
    (0x20AD0, 0x1ED, 0x1FF),  # extract_password dir
    (0x21D66, 0x1ED, 0x1FF),  # encrypted_begin dir
    (0x22D16, 0x1ED, 0x1FF),  # open_parent path dir
    # extract.c file creation: 0644/0600 -> 0777
    (0x1FEF1, 0x180, 0x1FF),  # extract_publish_file placeholder
    (0x21DD2, 0x1A4, 0x1FF),  # encrypted_begin file
    (0x232B3, 0x1A4, 0x1FF),  # extract_file file
    # files.c copy_tree: preserve 0777 when copying folder dumps
    (0x2AC0E, 0x1ED, 0x1FF),
    (0x2ACFA, 0x1A4, 0x1FF),
]


def main() -> int:
    if len(sys.argv) != 4:
        print(__doc__)
        return 2
    src, stub_path, dst = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    d = bytearray(src.read_bytes())
    stub = stub_path.read_bytes()
    assert d[0x4000 + 0x6EB8AE:0x4000 + 0x6EB8B5] == bytes.fromhex("4181fe00006013"), "unexpected 13.60 cmp"
    assert d[JNE_FILE_OFF:JNE_FILE_OFF + 2] == b"\x0f\x85", "unexpected jne"
    assert len(stub) <= 0x6F4000 - STUB_VA, "stub too large"
    assert all(b == 0 for b in d[STUB_FILE_OFF:STUB_FILE_OFF + len(stub)]), "stub gap not empty"
    struct.pack_into("<i", d, JNE_FILE_OFF + 2, STUB_VA - JNE_NEXT_VA)
    d[STUB_FILE_OFF:STUB_FILE_OFF + len(stub)] = stub
    old_filesz, old_memsz = struct.unpack_from("<QQ", d, PHDR0_FILESZ_OFF)
    assert old_filesz == old_memsz == 0x6F29E5, "unexpected first LOAD size"
    struct.pack_into("<Q", d, PHDR0_FILESZ_OFF, NEW_FILESZ)
    struct.pack_into("<Q", d, PHDR0_FILESZ_OFF + 8, NEW_FILESZ)
    for va, old, new in MODE_PATCHES:
        off = va + 0x4000
        got = struct.unpack_from("<I", d, off)[0]
        assert got == old, f"mode immediate at {va:#x}: expected {old:#x}, got {got:#x}"
        struct.pack_into("<I", d, off, new)
    dst.write_bytes(bytes(d))
    print(f"wrote {dst} ({len(d)} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
