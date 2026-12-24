#!/usr/bin/env python3
"""The same regulator on every head: SEA802-Z01 v12, AVATTO N-TRV16 v9 and AVATTO TRV06 v2 (each one its real
patched image in its own emulator) get the same room temperature over Zigbee (DP 136) and the same setpoint;
the PI demand, the target and the integrator must come out the same.

Room temperature in 60-minute blocks, sent every 10 min. Compared at the end of each block (by then every head
has run ~60 PI steps on the same input; the start of a block may fall one PI step apart between the heads).
"""
import os, struct, sys

HERE = os.path.dirname(os.path.abspath(__file__))
for d in ("../sim", "../avatto/sim", "../trv06/sim"):
    sys.path.insert(0, os.path.join(HERE, d))

from sim import Fw, PATCH_IMG, REG_ADDR                      # noqa: E402  SEA802-Z01
import testlib                                                # noqa: E402
from testlib import step, inject, SYM as SYM_SEA, stf          # noqa: E402
from avsim import AvFw, A as A_AV                             # noqa: E402  N-TRV16
from t6sim import T6, A as A_T6                               # noqa: E402  TRV06

SETP = 210
BLOCKS = [190, 205, 212, 209, 210, 220, 207]                    # room temperature, 0.1 C, one per hour
FIELDS = ("u_pm", "tgt_pm", "integ", "mode", "closed", "hold")
fails = 0


class Sea:
    name = "SEA802-Z01"

    def __init__(self):
        self.fw = Fw(PATCH_IMG, REG_ADDR, {})
        self.t = 0
        step(self.fw, 230, SETP, now=0, event=1)

    def ext(self, v):
        inject(self.fw, 0, 0x61, 136, 2, v)
        self.fw.call_at(SYM_SEA["trv_rx_hook"])

    def advance(self, s):                         # regulator every 30 s, motor follows at once
        for _ in range(s // 30):
            self.t += 30
            step(self.fw, 230, SETP, now=self.t % 86400)

    def st(self, k):
        return stf(self.fw, k)


class Av:
    name = "N-TRV16"

    def __init__(self):
        self.fw = AvFw()
        self.fw.temp, self.fw.batt_mv = 23.0, 4300
        self.fw.w16(A_AV["setp"], SETP)
        self.fw.run(45)

    def ext(self, v):
        self.fw.dp_write(136, v)

    def advance(self, s):
        self.fw.run(s)

    def st(self, k):
        return self.fw.st(k)


class Trv06:
    name = "TRV06"

    def __init__(self):
        self.fw = T6(temp=26.0)                    # head 23.0 C after the stock 3.0 C offset
        self.fw.w16(A_T6["setp"], SETP)
        self.fw.run(4)

    def ext(self, v):
        self.fw.dp_write(136, v)

    def advance(self, s):
        self.fw.w16(A_T6["setp"], SETP)
        self.fw.run(s // 60)

    def st(self, k):
        return self.fw.st(k)


heads = [Sea(), Av(), Trv06()]
print("hour  room   " + "   ".join(f"{h.name:>10s} u/tgt/I" for h in heads))
for b, room in enumerate(BLOCKS):
    for _ in range(6):
        for h in heads:
            h.ext(room)
            h.advance(600)
    vals = [{k: h.st(k) for k in FIELDS} for h in heads]
    row = "   ".join(f"{v['u_pm']:5d}/{v['tgt_pm']:4d}/{v['integ'] // 1000:4d}" for v in vals)
    print(f"{b + 1:4d}  {room / 10:4.1f}   {row}")
    ref = vals[0]
    for h, v in zip(heads[1:], vals[1:]):
        same = (v["mode"], v["closed"], v["hold"]) == (ref["mode"], ref["closed"], ref["hold"]) \
            and abs(v["u_pm"] - ref["u_pm"]) <= 3 and abs(v["tgt_pm"] - ref["tgt_pm"]) <= 3 \
            and abs(v["integ"] - ref["integ"]) <= 3000
        if not same:
            fails += 1
            print(f"      [BAD] {h.name} differs from {heads[0].name}: {v} vs {ref}")
print(f"\n{'[OK ]' if not fails else '[BAD]'} same demand, target, integrator and mode on all three heads (±0.3 %)")
print("FAILURES:", fails)
raise SystemExit(1 if fails else 0)
