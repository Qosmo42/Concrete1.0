#!/usr/bin/env python3
"""v9 tests: derivative term on the room temperature (DP 147 Kd), user record v9."""
import struct
from sim import Fw, PATCH_IMG, REG_ADDR, PARAM_FIELDS
from testlib import step, parse, inject, SYM, check, stf
import testlib

USER = 0xF800
ST = SYM["trv_state"]
MODE_PI, MODE_PI_EXT = 0, 8


def write_dp(fw, dp, value, seq=0x61):
    fw.tx.clear()
    inject(fw, 0, seq, dp, 2, value)
    fw.call_at(SYM["trv_rx_hook"])
    return [(parse(f)["cmd"], parse(f)["dp"], parse(f)["val"]) for f in fw.tx]


def cfg(fw, name):
    return struct.unpack_from("<H", fw.uc.mem_read(SYM["trv_cfg"] + 6 + 2 * PARAM_FIELDS.index(name), 2))[0]


def u_pm(fw): return stf(fw, "u_pm")
def mode(fw): return stf(fw, "mode")
def reset_ram(fw): fw.uc.mem_write(0x20001f00, b"\x00" * 0x100)


def boot(params=None, kd=None, temp=205, setp=210):
    p = dict(params or {})
    if kd is not None:
        p["kd_pm"] = kd
    fw = Fw(PATCH_IMG, REG_ADDR, p)
    step(fw, temp, setp, now=0, event=1)
    return fw


def run(fw, room, setp=210, head=230, t0=30, dt=30, ext=True):
    """room: list of room temperatures (0.1 C), one per regulator cycle; returns PI demand per cycle"""
    out = []
    for k, r in enumerate(room):
        now = t0 + k * dt
        fw.w32(testlib.A_RTCSEC, now)
        if ext:
            write_dp(fw, 136, r)
        step(fw, head if ext else r, setp, now=now)
        out.append(u_pm(fw))
    return out


# ---------------- parameters, DP 147, record ----------------------------------
fw = boot()
check("default: params v12, Kd 10, sample 600 s",
      (struct.unpack_from("<H", fw.uc.mem_read(SYM["trv_cfg"] + 4, 2))[0], cfg(fw, "kd_pm"), cfg(fw, "d_sample_s")), (12, 10, 600))
check("DP147 = 25: answered", write_dp(fw, 147, 25), [(5, 147, 25)])
check("... active at once", cfg(fw, "kd_pm"), 25)
rec = struct.unpack("<IHHHHHHHHHHHHHH", bytes(fw.uc.mem_read(USER, 32)))
check("record v9: reserved words, Kd at offset 28, Kd sum", rec[10:], (0xFFFF, 0xFFFF, 0xFFFF, 25, (0xA55A + 25) & 0xFFFF))
check("record v9: older parts still valid (kp/ti/park sum)", rec[4], (0x5A5A + rec[1] + rec[2] + rec[3]) & 0xFFFF)
check("DP147 = 51 (out of range): rejected, current echoed", write_dp(fw, 147, 51), [(5, 147, 25)])
check("DP147 = 0: Kd off", (write_dp(fw, 147, 0), cfg(fw, "kd_pm")), ([(5, 147, 0)], 0))
write_dp(fw, 147, 25)
reset_ram(fw); step(fw, 205, 210, now=0, event=1)
check("persist: Kd after reset", cfg(fw, "kd_pm"), 25)

v8rec = bytes(fw.uc.mem_read(USER, 24))                    # same record as v8 wrote it: nothing after rsv
fw2 = Fw(PATCH_IMG, REG_ADDR, {})
fw2.uc.mem_write(USER, v8rec + b"\xff" * 10)
reset_ram(fw2); step(fw2, 205, 210, now=0, event=1)
check("compat: v8 record -> Kd from the image (10)", cfg(fw2, "kd_pm"), 10)
fw2 = Fw(PATCH_IMG, REG_ADDR, {})
fw2.uc.mem_write(USER, v8rec + struct.pack("<HHHHH", 0xFFFF, 0xFFFF, 0xFFFF, 30, 0x1234))
reset_ram(fw2); step(fw2, 205, 210, now=0, event=1)
check("compat: bad Kd sum -> Kd from the image", cfg(fw2, "kd_pm"), 10)

# ---------------- reports -----------------------------------------------------------
fw = boot(kd=17)
fw.tx.clear()
for k in range(1, 8):
    step(fw, 205, 210, now=30 * k, net=1)
check("full report includes DP 147 = Kd", [parse(f)["val"] for f in fw.tx if parse(f)["dp"] == 147], [17])

# ---------------- derivative term ---------------------------------------------------
# room rises 0.1 C every 2.5 min (2.4 C/h) from 19.0 C, setpoint 21.0 C, 40 min
ramp = [190 + k // 5 for k in range(80)]
a, b = boot(kd=0), boot(kd=10)
ua, ub = run(a, ramp), run(b, ramp)
check("room sensor: mode pi_external", mode(b), MODE_PI_EXT)
check("first 20 min (less than 3 samples): no D", ua[:39] == ub[:39], True)
diff = ua[-1] - ub[-1]
check("room rising 2.4 C/h: demand lower by Kd x rise over the last 20-30 min (0.8-1.2 C -> 8-12 %)",
      80 <= diff <= 120, True)
print(f"      (difference {diff / 10:.1f} %)")

flat = [200] * 80
a, b = boot(kd=0), boot(kd=10)
check("steady room: same demand with and without D", run(a, flat) == run(b, flat), True)

fall = [205 - k // 5 for k in range(80)]
a, b = boot(kd=0), boot(kd=10)
ua, ub = run(a, fall), run(b, fall)
check("room falling: demand higher with D", ub[-1] - ua[-1] >= 80, True)

a, b = boot(kd=0), boot(kd=10)
ua, ub = run(a, flat, setp=210), run(b, flat, setp=210)
ua += run(a, [200] * 10, setp=220, t0=30 + 80 * 30)
ub += run(b, [200] * 10, setp=220, t0=30 + 80 * 30)
check("setpoint 21 -> 22 with a steady room: no derivative kick", ua == ub, True)

a, b = boot(kd=0), boot(kd=10)
ua, ub = run(a, ramp, ext=False), run(b, ramp, ext=False)
check("head sensor only (no room sensor): Kd has no effect", (ua == ub, mode(b)), (True, MODE_PI))

# a gap longer than 2 sample periods (window, OFF, MAX: regulator not in PI) restarts the history
a, b = boot(kd=0), boot(kd=10)
run(a, ramp[:60]); run(b, ramp[:60])
t_gap = 30 + 60 * 30 + 1500                                # 25 min later
ua = run(a, [230] * 6, t0=t_gap)
ub = run(b, [230] * 6, t0=t_gap)
check("after a 25 min gap: old samples dropped, no D from the 1.2 C jump", ua == ub, True)

print(f"FAILURES: {testlib.fails}")
