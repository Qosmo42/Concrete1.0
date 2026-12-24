#!/usr/bin/env python3
"""Patch Orbit Store orbit_store.elf to add PS5 14.00 kernel offsets.

The Orbit Store service ELF embeds ps5-payload-sdk's runtime __kernel_init,
whose firmware switch only accepts firmware values up to 0x13600000. On
PS5 14.00 (0x14000000), __kernel_init returns -0x4e (unsupported firmware),
so __crt_start jumps to its error cleanup and dies with SIGILL at 0x6e98ed
before reaching main(). The service never creates /data/orbit-store or binds
TCP 34177.

This script redirects the 13.60-only leaf's `jne 0x6ec43b` error branch to a
stub appended into the executable PT_LOAD segment (file gap after .text end,
still page-mapped by the HEN ELF loader). The stub accepts 0x14000000 and
installs the 14.00 offsets published by the newer ps5-payload-sdk runtime
(verified against locally built diag_klog.elf):
  TEXT_BASE      = DATA_BASE - 0xce0000
  ALLPROC        = DATA_BASE + 0x28d9ea0
  SECURITY_FLAGS = DATA_BASE + 0xda4064
  ROOTVNODE      = DATA_BASE + 0x315b510
  BUS_DATA_DEVICES = DATA_BASE + 0x20a8878
  VMSPACE_P_ROOT = 0x1d0, VMSPACE_VM_PMAP = 0x2e8 (set by common path 0x6ec261)

Usage: patch_orbit_store_1400.py ORIGINAL_ELF STUB_BIN OUTPUT_ELF
"""
import struct
import sys
from pathlib import Path

STUB_VA = 0x6F2A00
STUB_FILE_OFF = STUB_VA + 0x4000       # first LOAD: p_offset 0x4000, p_vaddr 0
JNE_VA = 0x6EB8B5                      # 0f 85 80 0b 00 00  jne 0x6ec43b
JNE_FILE_OFF = JNE_VA + 0x4000
JNE_NEXT_VA = JNE_VA + 6
NEW_FILESZ = 0x6F2A80                  # page still rounds to 0x6f4000, below next LOAD 0x6f4000
PHDR0_FILESZ_OFF = 64 + 32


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
    dst.write_bytes(bytes(d))
    print(f"wrote {dst} ({len(d)} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
