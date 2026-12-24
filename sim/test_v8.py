#!/usr/bin/env python3
"""v10/v11 tests: every parameter over Zigbee (DP 148 write, DP 149 read / dump), snapshot record at 0xF820."""
import struct
from sim import Fw, PATCH_IMG, REG_ADDR, PARAM_FIELDS
from testlib import step, parse, inject, SYM, check
import testlib

USER, SNAP = 0xF800, 0xF820
NP = 30
LEGACY = {0, 1, 14, 19, 20, 22, 23}
X_MAGIC = 0x58565254


def write_dp(fw, dp, value, seq=0x61):
    fw.tx.clear()
    inject(fw, 0, seq, dp, 2, value)
    fw.call_at(SYM["trv_rx_hook"])
    return [(parse(f)["cmd"], parse(f)["dp"], parse(f)["val"]) for f in fw.tx]


def pset(fw, i, v): return write_dp(fw, 148, (i << 16) | (v & 0xFFFF))
def cfg(fw, i, signed=False):
    return struct.unpack_from("<h" if signed else "<H", fw.uc.mem_read(SYM["trv_cfg"] + 6 + 2 * i, 2))[0]
def reset_ram(fw): fw.uc.mem_write(0x20001f00, b"\x00" * 0x100)
def reboot(fw): reset_ram(fw); step(fw, 205, 210, now=0, event=1)
def ans(i, v): return [(5, 148, (i << 16) | (v & 0xFFFF))]


def snap(vals, mask=None, n=None, magic=X_MAGIC, ver=11, bad_sum=False):
    n = len(vals) if n is None else n
    mask = (1 << n) - 1 if mask is None else mask
    mw = [(mask >> (16 * k)) & 0xFFFF for k in range(4)]
    s = (0x5A5A + n + sum(mw) + sum(v & 0xFFFF for v in vals)) & 0xFFFF
    return struct.pack("<IHH4H", magic, n, ver, *mw) + b"".join(struct.pack("<H", v & 0xFFFF) for v in vals) + \
        struct.pack("<H", s ^ (1 if bad_sum else 0))


def boot_with(rec):
    fw = Fw(PATCH_IMG, REG_ADDR, {})
    fw.uc.mem_write(USER, rec + b"\xff" * (0x200 - len(rec)))
    reset_ram(fw); step(fw, 205, 210, now=0, event=1)
    return fw


fw = Fw(PATCH_IMG, REG_ADDR, {})
step(fw, 205, 210, now=0, event=1)
defaults = [cfg(fw, i) for i in range(NP)]
check("index order = PARAM_FIELDS (step = 6, comp = 10, dper = 24)",
      (PARAM_FIELDS.index("min_step_pm"), PARAM_FIELDS.index("head_comp_dc"), PARAM_FIELDS.index("d_sample_s")), (6, 10, 24))

# ---------------- DP 148 write ------------------------------------------------------
n0 = len(fw.flash_writes)
check("step = 30 (3 %): answered with the value applied", pset(fw, 6, 30), ans(6, 30))
check("... active at once", cfg(fw, 6), 30)
check("... saved once", len(fw.flash_writes) - n0, 1)
check("same value again: answered, no flash write", (pset(fw, 6, 30), len(fw.flash_writes) - n0), (ans(6, 30), 1))
check("step = 5 (below 10): refused, current value", (pset(fw, 6, 5), cfg(fw, 6)), (ans(6, 30), 30))
check("interval = 3601 (above 3600): refused", pset(fw, 7, 3601), ans(7, 300))
check("head compensation = -2.0 C (signed)", (pset(fw, 10, -20), cfg(fw, 10, True)), (ans(10, -20), -20))
check("exttmo = 14400 s (top of range)", pset(fw, 16, 14400), ans(16, 14400))
for i, name in [(0, "Kp"), (14, "park"), (22, "alkaline cut-off"), (23, "Kd")]:
    check(f"{name} (own DP) refused here, current value", pset(fw, i, defaults[i] + 1 if i != 22 else 2300), ans(i, defaults[i]))
check("index 40 (none): answered with the header", pset(fw, 40, 1), ans(255, (12 << 8) | NP))

# ---------------- snapshot record ---------------------------------------------------------
m, n, ver, *mw = struct.unpack("<IHH4H", bytes(fw.uc.mem_read(SNAP, 16)))
vals = struct.unpack("<" + "H" * (NP + 1), bytes(fw.uc.mem_read(SNAP + 16, 2 * (NP + 1))))
check("snapshot at 0xF820: TRVX, 30 parameters, v12", (hex(m), n, ver), (hex(X_MAGIC), NP, 12))
check("snapshot mask = only what was set over Zigbee (step, compensation, exttmo)",
      mw[0] | (mw[1] << 16), (1 << 6) | (1 << 10) | (1 << 16))
check("snapshot values and sum", (vals[6], vals[10], vals[16], vals[NP]),
      (30, 0xFFEC, 14400, (0x5A5A + NP + sum(mw) + sum(vals[:NP])) & 0xFFFF))
rec = struct.unpack("<IHHHHHHHHHHHHHH", bytes(fw.uc.mem_read(USER, 32)))
check("v9 part of the record still valid (sums v2/v3/v4, Kd)", (rec[4], rec[14]),
      ((0x5A5A + rec[1] + rec[2] + rec[3]) & 0xFFFF, (0xA55A + rec[13]) & 0xFFFF))
check("record size 112 B (stock flash write takes <= 256)", len(fw.flash_writes[-1][1]), 112)
reboot(fw)
check("after reset: step / compensation / exttmo from the snapshot, Kp from its own field",
      (cfg(fw, 6), cfg(fw, 10, True), cfg(fw, 16), cfg(fw, 0)), (30, -20, 14400, 12))

v9rec = bytes(fw.uc.mem_read(USER, 32))
fw2 = boot_with(v9rec)
check("v9 record (no snapshot): image defaults", [cfg(fw2, i) for i in range(NP)], defaults)
s = list(defaults); s[0] = 40; s[6] = 50; s[14] = 500
fw2 = boot_with(v9rec + snap(s))
check("snapshot cannot override fields with their own record entry (Kp 40, park 50 % ignored)",
      (cfg(fw2, 0), cfg(fw2, 14), cfg(fw2, 6)), (12, 100, 50))
fw2 = boot_with(v9rec + snap(s, bad_sum=True))
check("bad snapshot sum: ignored", cfg(fw2, 6), defaults[6])
s = list(defaults); s[6] = 5; s[7] = 120
fw2 = boot_with(v9rec + snap(s))
check("out-of-range value in a valid snapshot: that one ignored, others applied", (cfg(fw2, 6), cfg(fw2, 7)), (defaults[6], 120))
s = list(defaults) + [111, 222]; s[8] = 70
fw2 = boot_with(v9rec + snap(s))
check("snapshot from a later version (27 values): known ones applied", cfg(fw2, 8), 70)
s = list(defaults[:10]); s[9] = 300
fw2 = boot_with(v9rec + snap(s))
check("shorter snapshot (10 values): those applied, the rest from the image", (cfg(fw2, 9), cfg(fw2, 24)), (300, 600))
s = list(defaults); s[6] = 40; s[7] = 900
fw2 = boot_with(v9rec + snap(s, mask=1 << 7))
check("only masked entries count: interval 900 applied, step 40 (not set over Zigbee) ignored",
      (cfg(fw2, 7), cfg(fw2, 6)), (900, defaults[6]))
fw2 = boot_with(b"\xff" * 32 + snap(s))
check("snapshot without a valid v2 part: ignored like the rest of the record", cfg(fw2, 9), defaults[9])

# ---------------- reset to the image default (DP 149 = 0x100 + index / 0x1FF) ------------------
fw = boot_with(v9rec + snap([30 if i == 6 else 900 if i == 7 else d for i, d in enumerate(defaults)], mask=(1 << 6) | (1 << 7)))
check("boot: step 30, interval 900 from the snapshot", (cfg(fw, 6), cfg(fw, 7)), (30, 900))
check("DP149 = 0x106: step back to the image default, answered", (write_dp(fw, 149, 0x106), cfg(fw, 6)), (ans(6, defaults[6]), defaults[6]))
mw = struct.unpack("<4H", bytes(fw.uc.mem_read(SNAP + 8, 8)))
check("... removed from the mask, interval still set", mw[0] | (mw[1] << 16), 1 << 7)
reboot(fw)
check("... after reset too", (cfg(fw, 6), cfg(fw, 7)), (defaults[6], 900))
n0 = len(fw.flash_writes)
check("DP149 = 0x106 again (nothing set): no flash write", (write_dp(fw, 149, 0x106), len(fw.flash_writes) - n0), (ans(6, defaults[6]), 0))
check("DP149 = 0x1FF: everything back to the image, header", (write_dp(fw, 149, 0x1FF), cfg(fw, 7)), (ans(255, (12 << 8) | NP), defaults[7]))
reboot(fw)
check("... after reset: image defaults", [cfg(fw, i) for i in range(NP)], defaults)

# ---------------- DP 149 read / dump -------------------------------------------------------
fw = Fw(PATCH_IMG, REG_ADDR, {})
step(fw, 205, 210, now=0, event=1, net=1)
for k in range(1, 16):
    step(fw, 205, 210, now=30 * k, net=1)                    # start-up reports and dump done
fw.tx.clear()
step(fw, 205, 210, now=480, net=1)
check("quiet afterwards", len(fw.tx), 0)
check("DP149 = 7: interval at once", write_dp(fw, 149, 7), ans(7, 300))
check("DP149 = 99: header", write_dp(fw, 149, 99), ans(255, (12 << 8) | NP))
check("DP149 = 255: header at once ...", write_dp(fw, 149, 255), ans(255, (12 << 8) | NP))
fw.tx.clear()
for k in range(17, 30):
    step(fw, 205, 210, now=30 * k, net=1)
got = [parse(f) for f in fw.tx]
check("... then all 25 parameters, 3 per cycle, as reports", ([g["val"] >> 16 for g in got], {g["cmd"] for g in got}),
      (list(range(NP)), {6}))
check("... values = current", [g["val"] & 0xFFFF for g in got], defaults)

print(f"FAILURES: {testlib.fails}")
