#!/usr/bin/env python3
"""v5 tests: valve held closed after start / raised setpoint while the room is warmer than the
setpoint (integrator frozen meanwhile), lowered setpoint keeps the PI landing, new motor limits."""
import struct
from sim import Fw, PATCH_IMG, REG_ADDR, STROKE
import testlib
from testlib import step, SYM, check, stf

ST = SYM["trv_state"]
OPEN, SPAN = 30, 970                     # open_pm, max - open (stroke 1000)


def st(fw):
    return {k: stf(fw, k) for k in ("integ", "u", "hold", "last_setp", "moves")}


def cfg(fw, i):
    return struct.unpack_from("<H", fw.uc.mem_read(SYM["trv_cfg"] + 4 + 2 * i, 2))[0]


def run(fw, temp, setp, t0, secs, **kw):
    t = None
    for k in range(secs // 30):
        t = step(fw, temp, setp, now=t0 + 30 * (k + 1), **kw)
    return t


# ---------------- defaults -------------------------------------------------------
fw = Fw(PATCH_IMG, REG_ADDR, {})
step(fw, 205, 210, now=0, event=1)
check("params v12: min step 2 %, interval 5 min, big step 10 %",
      (cfg(fw, 0), cfg(fw, 7), cfg(fw, 8), cfg(fw, 9)), (12, 20, 300, 100))

# ---------------- the reported case: 20 -> 22 C with 23 C in the room --------------
fw = Fw(PATCH_IMG, REG_ADDR, {})
t = step(fw, 230, 200, now=0, event=1)
check("start at 23.0 C, setpoint 20.0: closed, hold", (t, st(fw)["hold"]), (0, 1))
run(fw, 230, 200, 0, 3600)
i0 = st(fw)["integ"]
t = step(fw, 229, 220, now=3630, event=1)
s = st(fw)
check("setpoint raised to 22.0 at 22.9 C: valve stays closed", t, 0)
check("... hold set, demand reported 0", (s["hold"], s["u"]), (1, 0))
t = run(fw, 229, 220, 3630, 3600)
check("an hour at 22.9 C: still closed", t, 0)
check("... integrator frozen while held", st(fw)["integ"], i0)
t = run(fw, 225, 220, 7230, 600)
check("22.5 C: still closed", t, 0)
step(fw, 220, 220, now=7860)
t = step(fw, 220, 220, now=7890)                    # PI once a minute (shared core)
check("cooled to 22.0 C: hold released", st(fw)["hold"], 0)
check("... opens with the learned demand (integrator 20 % -> 22.4 %)", t, OPEN + SPAN * (i0 // 1000) // 1000)

# ---------------- cold room: raised setpoint heats at once --------------------------
fw = Fw(PATCH_IMG, REG_ADDR, {})
step(fw, 190, 200, now=0, event=1)
run(fw, 190, 200, 0, 600)
t = step(fw, 190, 220, now=630, event=1)
check("cold room, setpoint raised 20 -> 22 at 19.0 C: no hold", st(fw)["hold"], 0)
check("... opens at once (P 36 % + I ~20 %)", t > 500, True)

# ---------------- raised setpoint, room between old and new --------------------------
fw = Fw(PATCH_IMG, REG_ADDR, {})
step(fw, 210, 200, now=0, event=1)
run(fw, 210, 200, 0, 600)
t = step(fw, 210, 220, now=630, event=1)
check("21.0 C, setpoint 20 -> 22: no hold, heats", (st(fw)["hold"], t > 0), (0, True))

# ---------------- lowered setpoint keeps the normal PI landing -----------------------
fw = Fw(PATCH_IMG, REG_ADDR, {})
step(fw, 220, 220, now=0, event=1)
run(fw, 220, 220, 0, 600)
t = step(fw, 215, 210, now=630, event=1)
check("setpoint lowered 22 -> 21 at 21.5 C: no hold (PI landing, I 20 % - P 6 %)", (st(fw)["hold"], t > 0), (0, True))

# ---------------- first readings invalid (0) at start ---------------------------------
fw = Fw(PATCH_IMG, REG_ADDR, {})
step(fw, 0, 220, now=0, event=1)
check("temperature not measured yet: no hold, setpoint not latched", (st(fw)["hold"], st(fw)["last_setp"]), (0, 0))
t = step(fw, 230, 220, now=30)
check("first valid reading 23.0 C > 22.0: hold, closed", (st(fw)["hold"], t), (1, 0))

# ---------------- motor limits: 2 % steps, 5 min apart --------------------------------
fw = Fw(PATCH_IMG, REG_ADDR, {})
t0 = step(fw, 210, 210, now=0, event=1)
t1 = run(fw, 208, 210, 0, 270)
check("demand +2.4 % within 5 min: waits", t1, t0)
t2 = step(fw, 208, 210, now=300)
check("after 5 min: moves by >= 2 %", t2 - t0 >= 20, True)
t3 = run(fw, 207, 210, 300, 600)
check("+1.2 % (< 2 %) after 5 more min: no move", t3, t2)
t4 = run(fw, 210 - 12, 210, 900, 60)
check("big demand (>= 10 %) moves without waiting", t4 - t3 >= 100, True)

print(f"\nFAILURES: {testlib.fails}")
