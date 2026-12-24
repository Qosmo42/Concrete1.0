#!/usr/bin/env python3
"""v6+ tests: external window (DP 145). (The v6 mode lock was dropped in v7.)"""
import struct
from sim import Fw, PATCH_IMG, REG_ADDR, STROKE
import testlib
from testlib import step, parse, inject, SYM, check, stf

USER = 0xF800
F9E = 0x2000009e
EV, DISP, SCHED_EN, SCHED, NET = 0x200000d3, 0x200000d1, 0x20000094, 0x2000009a, 0x20000109
UP, DN, SETP = 0x20000070, 0x20000074, 0x20000412
ON, AWAY, MAXON = 1, 2, 8


def r8(fw, a): return fw.uc.mem_read(a, 1)[0]
def r32(fw, a): return struct.unpack("<I", fw.uc.mem_read(a, 4))[0]
def s16(fw, a): return struct.unpack("<h", fw.uc.mem_read(a, 2))[0]


def write_dp(fw, dp, value, seq=0x61):
    fw.tx.clear()
    inject(fw, 0, seq, dp, 2, value)
    fw.call_at(SYM["trv_rx_hook"])
    return [(parse(f)["cmd"], parse(f)["dp"], parse(f)["val"]) for f in fw.tx]


def mode(fw):
    return stf(fw, "mode")


def boot(params=None, temp=200, setp=210):
    fw = Fw(PATCH_IMG, REG_ADDR, params or {})
    step(fw, temp, setp, now=0, event=1)
    return fw


# ---------------- DP 145: external window -------------------------------------
fw = boot()
p0 = step(fw, 200, 210, now=30)
check("PI open before the window", p0 > 0, True)
check("DP145 open for 30 min: answered with the minutes", write_dp(fw, 145, 30), [(5, 145, 30)])
t = step(fw, 200, 210, now=60)
check("window open: valve closed at once, mode window_external (9)", (t, mode(fw)), (0, 9))
integ = stf(fw, "integ")
for k in range(3, 40):
    t = step(fw, 200, 210, now=30 * k)
check("window open 18 min: still closed, integrator frozen",
      (t, stf(fw, "integ")), (0, integ))
fw.tx.clear()
for k in range(40, 66):
    t = step(fw, 200, 210, now=30 * k, net=1)
check("after 30 min: back to PI", (t > 0, mode(fw)), (True, 0))
check("... end of the window reported (DP145 = 0)", (6, 145, 0) in [(parse(f)["cmd"], parse(f)["dp"], parse(f)["val"]) for f in fw.tx], True)

fw = boot()
step(fw, 200, 210, now=30)
write_dp(fw, 145, 120)
step(fw, 200, 210, now=60)
check("DP145 = 0 (window closed): PI again at once", (write_dp(fw, 145, 0), step(fw, 200, 210, now=90) > 0, mode(fw)),
      ([(5, 145, 0)], True, 0))
check("DP145 above 24 h is clamped to 1440 min", write_dp(fw, 145, 5000), [(5, 145, 1440)])

fw = boot(temp=60)
write_dp(fw, 145, 600)
t = step(fw, 45, 210, now=60)
check("window open, 4.5 C with frost protection: fully open (mode frost)", (t, mode(fw)), (STROKE, 2))
t = step(fw, 70, 210, now=90)
check("... 7.0 C: still open (hysteresis)", t, STROKE)
t = step(fw, 80, 210, now=120)
check("... 8.0 C: closed again, window_external", (t, mode(fw)), (0, 9))


# ---------------- v8: control temperature (DP 141) reported when it changes ------------
def dps_sent(fw):
    return [(parse(f)["dp"], parse(f)["val"]) for f in fw.tx if parse(f)["cmd"] == 6]


fw = boot(temp=263, setp=210)
for k in range(1, 8):
    step(fw, 263, 210, now=30 * k, net=1)          # flush the start-up full report
fw.tx.clear()
step(fw, 263, 210, now=270, net=1)
check("steady head temperature: no DP 141", [d for d in dps_sent(fw) if d[0] == 141], [])
write_dp(fw, 136, 227)
fw.tx.clear()
step(fw, 263, 210, now=300, net=1)
step(fw, 263, 210, now=330, net=1)
sent = dps_sent(fw)
check("room sensor 22.7 C arrives: DP 141 = 22.7 within one cycle", (141, 227) in sent, True)
check("... together with mode pi_external", (134, 8) in sent, True)
fw.tx.clear()
for k in range(12, 16):
    step(fw, 265, 210, now=30 * k, net=1)
check("head sensor moves, room value unchanged: no DP 141", [d for d in dps_sent(fw) if d[0] == 141], [])
write_dp(fw, 136, 228)
fw.tx.clear()
for k in range(16, 19):
    step(fw, 265, 210, now=30 * k, net=1)
check("room +0.1 C: below the 0.2 C threshold, no DP 141", [d for d in dps_sent(fw) if d[0] == 141], [])
write_dp(fw, 136, 230)
fw.tx.clear()
for k in range(19, 22):
    step(fw, 265, 210, now=30 * k, net=1)
check("room 22.7 -> 23.0 C: DP 141 = 23.0", (141, 230) in dps_sent(fw), True)

print(f"\nFAILURES: {testlib.fails}")
