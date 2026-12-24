#!/usr/bin/env python3
"""Build a patched AVATTO N-TRV16 (HC32L136) image from a stock dump and the compiled patch ELF.

usage: patch_av.py <stock_dump.bin> <trv_avatto.elf> <out_prefix>

The code region (0x0000..0xF9FF) of the dump must be byte-identical to the analysed stock
firmware (MCU PID vjpaih9f). Sectors 0xFA00.. hold Zigbee settings of the patch and the
unit's stock settings / schedule and may differ.

Outputs:
  <out_prefix>_code.bin   0x0000..0xF9FF - flash THIS; keeps 0xFA00 (Zigbee settings) and the stock data
  <out_prefix>_full.bin   64 KB image incl. data sectors of the given dump (reference)
"""
import hashlib, struct, subprocess, sys

STOCK_CODE_SHA256 = "18348f6a9b77b3b9d8fc7e14513063f3347a272604cd3702f1d7cc89ad639e98"
PATCH_BASE = 0x8000
FLASH_END = 0xFA00          # region written by *_code.bin (0xFA00 = Zigbee settings sector, kept)


def b_n(src, dst):
    off = dst - (src + 4)
    assert -2048 <= off < 2048 and off % 2 == 0
    return struct.pack("<H", 0xE000 | ((off >> 1) & 0x7FF))


NOP = bytes.fromhex("00bf")

# (site, original bytes, replacement: list of ("bl", symbol) / ("raw", bytes) / ("b", target address))
SITES = [
    (0x6D7C, "fdf7e2fd", [("bl", "av_init_hook")]),            # main: bl 0x4944 (init)
    (0x6D9A, "fef767fe", [("bl", "av_reg_hook")]),             # main: bl 0x5a6c (regulator)
    (0x6D9E, "fcf7dffd", [("bl", "av_motor_hook")]),           # main: bl 0x3960 (motor)
    (0x6DA6, "fbf757f8", [("bl", "av_meas_hook")]),            # main: bl 0x1e58 (measurement)
    (0x642C, "01f042fa", [("bl", "av_dp_hook")]),              # sdk: bl 0x78b4 (DP download)
    (0x647A, "fff7a9fe", [("bl", "av_all_dp_hook")]),          # sdk: bl 0x61d0 (all-DP query)
    (0x5BB2, "844800780028", [("bl", "av_pi_branch"), ("b", 0x5C3E)]),   # heating branch -> PI
    (0x2162, "fef7b3fd81004018", [("bl", "av_temp_hook"), ("raw", NOP), ("raw", NOP)]),  # no 0.5 C rounding
    (0x1FC6, "9c48", [("b", 0x2038)]),                         # stock "battery dead" detection off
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


def site_bytes(site, parts, syms):
    out = b""
    for kind, arg in parts:
        a = site + len(out)
        out += bl(a, syms[arg]) if kind == "bl" else b_n(a, arg) if kind == "b" else arg
    return out


def main():
    dump, elf, prefix = sys.argv[1:4]
    img = bytearray(open(dump, "rb").read())
    if len(img) != 0x10000:
        sys.exit("dump must be exactly 64 KB")
    code_sha = hashlib.sha256(img[:FLASH_END]).hexdigest()
    if code_sha != STOCK_CODE_SHA256:
        sys.exit(f"code region sha256 {code_sha} does not match the analysed AVATTO firmware - refusing to patch")
    for a, orig, _ in SITES:
        assert img[a:a + len(bytes.fromhex(orig))] == bytes.fromhex(orig), hex(a)

    subprocess.check_call(["arm-none-eabi-objcopy", "-O", "binary", "--only-section=.text", elf, "/tmp/av_text.bin"])
    blob = open("/tmp/av_text.bin", "rb").read()
    syms = symbols(elf)
    if syms.get("av_params") != PATCH_BASE:
        sys.exit("av_params must sit at the start of the patch area")
    end = PATCH_BASE + len(blob)
    if end > FLASH_END:
        sys.exit("patch too large")
    img[PATCH_BASE:end] = blob
    for site, orig, parts in SITES:
        new = site_bytes(site, parts, syms)
        assert len(new) <= len(bytes.fromhex(orig))
        img[site:site + len(new)] = new
        print(f"  {site:#06x}: {new.hex()}  ({', '.join(str(a) if k != 'b' else f'b {a:#x}' for k, a in parts if k != 'raw')})")

    open(prefix + "_full.bin", "wb").write(img)
    open(prefix + "_code.bin", "wb").write(img[:FLASH_END])
    print(f"patch {PATCH_BASE:#x}..{end:#x} ({len(blob)} B), RAM state @ {syms['av_state']:#x}")
    print(f"code image (0x0..{FLASH_END:#x}) sha256: {hashlib.sha256(img[:FLASH_END]).hexdigest()}")


if __name__ == "__main__":
    main()
