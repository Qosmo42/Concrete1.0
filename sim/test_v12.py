#!/usr/bin/env python3
"""v12 tests: shared regulator core (common/trv_core.h) - parameter numbering 26..29, re-zero, battery scale,
PI once a minute, a v11 snapshot carried over."""
import struct
from sim import Fw, PATCH_IMG, REG_ADDR, STROKE
from testlib import step, parse, inject, SYM, check, stf
import testlib

USER = 0xF800


def write_dp(fw, dp, value, seq=0x61):
    fw.tx.clear()
    inject(fw, 0, seq, dp, 2, value)
    fw.call_at(SYM["trv_rx_hook"])
    return [(parse(f)["cmd"], parse(f)["dp"], parse(f)["val"]) for f in fw.tx]


def pset(fw, i, v): return write_dp(fw, 148, (i << 16) | (v & 0xFFFF))
def ans(i, v): return [(5, 148, (i << 16) | (v & 0xFFFF))]
def cfg(fw, i):
    return struct.unpack_from("<H", fw.uc.mem_read(SYM["trv_cfg"] + 6 + 2 * i, 2))[0]


def boot(params=None, temp=205, setp=210):
    fw = Fw(PATCH_IMG, REG_ADDR, dict(params or {}))
    step(fw, temp, setp, now=0, event=1)
    return fw


# ---------------- numbering ---------------------------------------------------------------------
fw = boot()
check("defaults 26..29: rezero 24 h, head_offset 0, batt_cal 1000, sensor_comp 0",
      [cfg(fw, i) for i in range(26, 30)], [24, 0, 1000, 0])
check("DP 148 index 26 rezero = 48: accepted", (pset(fw, 26, 48), cfg(fw, 26)), (ans(26, 48), 48))
check("index 27 head_offset (TRV06 only): refused", pset(fw, 27, 20), ans(27, 0))
check("index 28 batt_cal = 1100: accepted", pset(fw, 28, 1100), ans(28, 1100))
check("index 29 sensor_comp (N-TRV16 only): refused", pset(fw, 29, 1), ans(29, 0))
fw.tx.clear()
for k in range(1, 8):
    step(fw, 205, 210, now=30 * k, net=1, mv=2900)
mv = [parse(f)["val"] for f in fw.tx if parse(f)["dp"] == 132]
check("battery scale 1.100: 2900 mV reported as 3190", mv[:1], [3190])

# ---------------- PI once a minute ----------------------------------------------------------------
fw = boot(temp=205, setp=210)
u0 = stf(fw, "u_pm")
step(fw, 205, 210, now=30)
c30 = stf(fw, "last_pi")
step(fw, 205, 210, now=60)
check("PI: not at 30 s, at 60 s (core clock)", (c30, stf(fw, "last_pi")), (0, 60))
step(fw, 205, 210, now=86390)                       # a jump counts at most 1 h
n0 = stf(fw, "now")
step(fw, 205, 210, now=20)                          # RTC day wrap: +30 s
check("core clock: +1 h at most per jump, monotonic across the RTC day wrap", (n0, stf(fw, "now")), (60 + 3600, 60 + 3600 + 30))

# ---------------- re-zero --------------------------------------------------------------------------
fw = boot(dict(rezero_h=1), temp=205, setp=210)
tg = []
for k in range(1, 2 * 120):
    tg.append(step(fw, 205, 210, now=30 * k))
first = next((i for i, t in enumerate(tg) if t == 0), None)
check("re-zero after 1 h open (not before)", first is not None and 115 <= first <= 122, True)
check("... closed to the stop once, then back to the PI position within a minute",
      (tg[first + 2] > 0 if first is not None else None, tg.count(0) <= 3), (True, True))
fw = boot(dict(rezero_h=0))
check("rezero 0: never", min(step(fw, 205, 210, now=30 * k) for k in range(1, 2 * 120)) > 0, True)
fw = boot(dict(rezero_h=1), temp=215, setp=210)
for k in range(1, 100):
    step(fw, 215 if k < 40 else 205, 210, now=30 * k)
check("a full close in between (room too warm) restarts the count", stf(fw, "last_closed") >= 30 * 30, True)

# ---------------- a v11 snapshot: same numbering 0..25, carried over --------------------------------
fw = boot()
pset(fw, 7, 600); pset(fw, 25, 0)
rec = bytes(fw.uc.mem_read(USER, 112))
n, ver = struct.unpack_from("<HH", rec, 36)
check("record: 30 values, written by v12", (n, ver), (30, 12))
vals = [cfg(fw, i) for i in range(26)]
mask = 1 << 7
x = struct.pack("<IHH4H", 0x58565254, 26, 11, mask, 0, 0, 0) + struct.pack("<26H", *vals)
x += struct.pack("<H", (0x5A5A + 26 + mask + sum(vals)) & 0xFFFF)
fw2 = Fw(PATCH_IMG, REG_ADDR, {})
fw2.uc.mem_write(USER, rec[:32] + x + b"\xff" * (0x200 - 32 - len(x)))
fw2.uc.mem_write(0x20001f00, b"\x00" * 0x100)
step(fw2, 205, 210, now=0, event=1)
check("v11 snapshot (26 values): min interval 600 s kept, rezero from the image", (cfg(fw2, 7), cfg(fw2, 26)), (600, 24))

print(f"FAILURES: {testlib.fails}")
raise SystemExit(1 if testlib.fails else 0)
