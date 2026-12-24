#!/usr/bin/env python3
"""Build a patched AVATTO TRV06 (HC32L130F8UA) image from a stock dump and the compiled patch ELF.

usage: patch_t6.py <stock_dump.bin> <trv_t6.elf> <out_prefix>

The code region (0x0000..0x7DFF) of the dump must be byte-identical to the analysed stock firmware
(MCU product hvaxb2tc, 1.0.0). 0x7E00 holds the patch settings; 0x8000.. (OTA staging, chip signature
at 0xF000, OTA flag at 0xF200) is never written.

Outputs:
  <out_prefix>_code.bin   0x0000..0x7DFF - flash THIS
  <out_prefix>_full.bin   64 KB image incl. 0x7E00.. of the given dump (reference, contains the chip signature)
"""
import hashlib, struct, subprocess, sys

STOCK_CODE_SHA256 = "3206c9252c21a143405a389628f2e802553910e86f4369d5c0f93ef04d204e65"   # 0x0000..0x7DFF
PATCH_BASE = 0x5A00
FLASH_END = 0x7E00

# (site, original bytes, replacement: list of ("bl", symbol) / ("lit", symbol))
SITES = [
    (0x3936, "01f0f3fb", [("bl", "t6_meas_hook")]),    # 50 ms task: bl 0x5120 (measurement)
    (0x393A, "00f057ff", [("bl", "t6_fsm_hook")]),     # 50 ms task: bl 0x47ec (motor FSM)
    (0x48C8, "00f0f0fc", [("bl", "t6_reg_hook")]),     # motor FSM state 3: bl 0x52ac (regulator)
    (0x3A7E, "01f0d3fc", [("bl", "t6_dp_hook")]),      # cmd 0x04 loop: bl 0x5428 (one DP download)
    (0x43EA, "00f095fc", [("bl", "t6_init_hook")]),    # main init: bl 0x4d18 (flash init, last)
    (0x3DC6, "00f049f8", [("bl", "t6_busy_hook")]),    # sleep check: bl 0x3e5c (reports pending)
    (0x39C4, "f94f0000", [("lit", "t6_rtc_hook")]),    # app init: RTC minute callback 0x4ff9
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
        out += bl(a, syms[arg]) if kind == "bl" else struct.pack("<I", syms[arg] | 1)
    return out



def main():
    dump, elf, prefix = sys.argv[1:4]
    img = bytearray(open(dump, "rb").read())
    if len(img) != 0x10000:
        sys.exit("dump must be exactly 64 KB")
    code_sha = hashlib.sha256(img[:FLASH_END]).hexdigest()
    if code_sha != STOCK_CODE_SHA256:
        sys.exit(f"code region sha256 {code_sha} does not match the analysed TRV06 firmware - refusing to patch")
    for a, orig, _ in SITES:
        assert img[a:a + len(bytes.fromhex(orig))] == bytes.fromhex(orig), hex(a)

    subprocess.check_call(["arm-none-eabi-objcopy", "-O", "binary", "--only-section=.text", elf, "/tmp/t6_text.bin"])
    blob = open("/tmp/t6_text.bin", "rb").read()
    syms = symbols(elf)
    if syms.get("t6_params") != PATCH_BASE:
        sys.exit("t6_params must sit at the start of the patch area")
    end = PATCH_BASE + len(blob)
    if end > FLASH_END:
        sys.exit("patch too large")
    img[PATCH_BASE:end] = blob
    for site, orig, parts in SITES:
        new = site_bytes(site, parts, syms)
        assert len(new) <= len(bytes.fromhex(orig))
        img[site:site + len(new)] = new
        print(f"  {site:#06x}: {new.hex()}  ({', '.join(a for k, a in parts)})")

    open(prefix + "_full.bin", "wb").write(img)
    open(prefix + "_code.bin", "wb").write(img[:FLASH_END])
    print(f"patch {PATCH_BASE:#x}..{end:#x} ({len(blob)} B), RAM state @ {syms['t6_state']:#x}")
    print(f"code image (0x0..{FLASH_END:#x}) sha256: {hashlib.sha256(img[:FLASH_END]).hexdigest()}")


if __name__ == "__main__":
    main()
