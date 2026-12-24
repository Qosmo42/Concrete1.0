#!/usr/bin/env python3
"""Closed loop on the SEA802 plant model with the patched AVATTO image in the emulator
(real stock regulator/motor/measurement + patch), compared with the AVATTO stock model."""
import math, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "sim"))
from sim import Plant, schedule                      # noqa: E402
from sweep import met                                # noqa: E402
from avsim import AvFw, A                            # noqa: E402

PLANTS = [dict(x0=0.05, w=0.1, a=0.12), dict(x0=0.15, w=0.1, a=0.12), dict(x0=0.30, w=0.1, a=0.12),
          dict(x0=0.15, w=0.25, a=0.12), dict(x0=0.15, w=0.1, a=0.20), dict(x0=0.15, w=0.1, a=0.06),
          dict(x0=0.15, w=0.1, a=0.12, tout=-10), dict(x0=0.15, w=0.1, a=0.12, tout=10),
          dict(x0=0.30, w=0.1, a=0.20, tout=-10)]
DAYS = 3


def run(fw, plant, days=DAYS):
    log, moves, travel, pos = [], 0, 0.0, 0.0
    fw.w16(A["setp"], int(schedule(0) * 10))
    for k in range(int(days * 86400 / 10)):
        t = k * 10
        h = (t / 3600) % 24
        day = int(t // 86400)
        t_out = plant.tout + 4.0 * math.sin(2 * math.pi * (h - 9) / 24)
        gains = (400.0 if day == 2 and 11 <= h < 14 else 0.0) + (120.0 if 18 <= h < 22 else 0.0)
        sp = int(schedule(t) * 10)
        if fw.r16(A["setp"]) != sp:
            fw.w16(A["setp"], sp)
        fw.temp = plant.th
        fw.run(10)
        new = fw.pos_pm() / 1000
        if abs(new - pos) > 0.002:
            moves += 1
            travel += abs(new - pos)
        pos = new
        plant.step(10, pos, t_out, 55.0, gains)
        if k % 6 == 0:
            log.append((t, plant.th, plant.troom, schedule(t), pos))
    return log, moves, travel * 1000


if __name__ == "__main__":
    plants = PLANTS[:int(sys.argv[1])] if len(sys.argv) > 1 else PLANTS
    res = []
    for pk in plants:
        t0 = time.time()
        r = met(*run(AvFw(stroke=1000), Plant(**pk)))
        res.append(r)
        print(f"{str(pk):48s} rms {r[0]:.2f} ({r[1]:+.2f}/{r[2]:+.2f}) moves/d {r[3]:.0f}  [{time.time() - t0:.0f} s]", flush=True)
    print("AVATTO+PI worst rms %.2f  max over %.2f  max under %.2f  moves/d avg %.0f max %.0f" % (
        max(x[0] for x in res), max(x[1] for x in res), min(x[2] for x in res),
        sum(x[3] for x in res) / len(res), max(x[3] for x in res)))
