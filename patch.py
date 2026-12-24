#!/usr/bin/env python3
"""Build a patched SEA802-Z01 HC32L130 image from a stock dump and the compiled patch ELF.

usage: patch.py <stock_dump.bin> <trv_patch.elf> <out_prefix>

The code region (0x0000..0xF9FF) of the dump must be byte-identical to the analysed
stock firmware "CLAP801-APP 1.0.0". Data sectors (0xFA00, 0xFC00, 0xFE00) may differ
between units - they hold that unit's history, schedule and settings.

Outputs:
  <out_prefix>_code.bin   0x0000..0xF7FF - flash THIS; keeps 0xF800 (Zigbee settings) and the unit's data sectors
  <out_prefix>_full.bin   64 KB image incl. data sectors of the given dump (reference)
"""
import hashlib, struct, subprocess, sys

STOCK_CODE_SHA256 = "df3bd78beef8dc7cc57154ca37c2b8ed4c49e91f7e338a214938c34c5d01a6ca"
PATCH_BASE = 0xB900
CODE_END = 0xFA00          # stock code region checked by hash
FLASH_END = 0xF800         # region written by *_code.bin (0xF800 = Zigbee settings sector, kept)

# (site, original bytes, new target symbol)
SITES = [
    (0xAA94, bytes.fromhex("fef7aefb"), "trv_init_hook"),   # main: bl 0x91f4
    (0xAAD2, bytes.fromhex("faf735fb"), "trv_rx_hook"),     # main: bl 0x5140
    (0xAB28, bytes.fromhex("fff7a8fa"), "trv_regulator"),   # main: bl 0xa07c
]


def bl(src, dst):
    off = dst - (src + 4)
    assert -(1 << 24) <= off < (1 << 24) and off % 2 == 0
    s = (off >> 24) & 1
    i1, i2 = (off >> 23) & 1, (off >> 22) & 1
    imm10, imm11 = (off >> 12) & 0x3FF, (off >> 1) & 0x7FF
    j1, j2 = (~i1 ^ s) & 1, (~i2 ^ s) & 1
    return struct.pack("<HH", 0xF000 | (s << 10) | imm10, 0xD000 | (j1 << 13) | (j2 << 11) | imm11)


def symbols(elf):
    out = subprocess.check_output(["arm-none-eabi-nm", elf], text=True)
    return {p[2]: int(p[0], 16) & ~1 for p in (l.split() for l in out.splitlines()) if len(p) == 3}


def main():
    dump, elf, prefix = sys.argv[1:4]
    img = bytearray(open(dump, "rb").read())
    if len(img) != 0x10000:
        sys.exit("dump must be exactly 64 KB")
    code_sha = hashlib.sha256(img[:CODE_END]).hexdigest()
    if code_sha != STOCK_CODE_SHA256:
        sys.exit(f"code region sha256 {code_sha} does not match CLAP801-APP 1.0.0 - refusing to patch")
    for a, orig, *_ in SITES:
        assert img[a:a + 4] == orig

    subprocess.check_call(["arm-none-eabi-objcopy", "-O", "binary", "--only-section=.text", elf, "/tmp/patch_text.bin"])
    blob = open("/tmp/patch_text.bin", "rb").read()
    syms = symbols(elf)
    if syms.get("trv_params") != PATCH_BASE:
        sys.exit("trv_params must sit at the start of the patch area")
    end = PATCH_BASE + len(blob)
    if end > FLASH_END:
        sys.exit("patch too large")
    img[PATCH_BASE:end] = blob
    for site, _, sym, *kind in SITES:
        if kind and kind[0] == "lit":
            img[site:site + 4] = struct.pack("<I", syms[sym] | 1)
            print(f"  {site:#06x}: .word {sym}+1 @ {syms[sym]:#06x}")
        else:
            img[site:site + 4] = bl(site, syms[sym])
            print(f"  {site:#06x}: bl {sym} @ {syms[sym]:#06x}")

    open(prefix + "_full.bin", "wb").write(img)
    open(prefix + "_code.bin", "wb").write(img[:FLASH_END])
    print(f"patch {PATCH_BASE:#x}..{end:#x} ({len(blob)} B), RAM state @ {syms['trv_state']:#x}")
    print(f"code image (0x0..{FLASH_END:#x}) sha256: {hashlib.sha256(img[:FLASH_END]).hexdigest()}")


if __name__ == "__main__":
    main()
