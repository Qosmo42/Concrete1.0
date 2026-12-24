#!/usr/bin/env python3
"""Closed loop on the SEA802 plant model with the TRV06 image (stock or patched) in the emulator."""
import math, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "sim"))
from sim import Plant, schedule                      # noqa: E402
from sweep import met                                # noqa: E402
from t6sim import T6, A, STOCK_IMG                   # noqa: E402

PLANTS = [dict(x0=0.05, w=0.1, a=0.12), dict(x0=0.15, w=0.1, a=0.12), dict(x0=0.30, w=0.1, a=0.12),
          dict(x0=0.15, w=0.25, a=0.12), dict(x0=0.15, w=0.1, a=0.20), dict(x0=0.15, w=0.1, a=0.06),
          dict(x0=0.15, w=0.1, a=0.12, tout=-10), dict(x0=0.15, w=0.1, a=0.12, tout=10),
          dict(x0=0.30, w=0.1, a=0.20, tout=-10)]


def run(fw, plant, days=2, offset=3.0):
    """offset: what the head subtracts, so the plant head temperature maps to the setpoint the same way"""
    log, moves, travel, pos = [], 0, 0.0, fw.x
    for k in range(int(days * 1440)):
        t = k * 60
        h = (t / 3600) % 24
        day = int(t // 86400)
        t_out = plant.tout + 4.0 * math.sin(2 * math.pi * (h - 9) / 24)
        gains = (400.0 if day == 2 and 11 <= h < 14 else 0.0) + (120.0 if 18 <= h < 22 else 0.0)
        sp = int(round(schedule(t) * 10))
        if fw.r16(A["setp"]) != sp:
            fw.w16(A["setp"], sp)
        fw.temp = plant.th + offset
        fw.minute()
        new = fw.x
        if abs(new - pos) > 0.002:
            moves += 1
            travel += abs(new - pos)
        pos = new
        for _ in range(6):
            plant.step(10, pos, t_out, 55.0, gains)
        if k % 1 == 0:
            log.append((t, plant.th, plant.troom, schedule(t), pos))
    return log, moves, travel * 1000


if __name__ == "__main__":
    which = sys.argv[1] if len(sys.argv) > 1 else "pi"
    n = int(sys.argv[2]) if len(sys.argv) > 2 else len(PLANTS)
    for pk in PLANTS[:n]:
        t0 = time.time()
        fw = T6(img=STOCK_IMG) if which == "stock" else T6(dict(stock=1) if which == "pstock" else None)
        r = met(*run(fw, Plant(**pk)))
        print(f"{which:6s} {str(pk):48s} rms {r[0]:.2f} ({r[1]:+.2f}/{r[2]:+.2f}) moves/d {r[3]:.0f} runs {fw.motor_runs} [{time.time() - t0:.0f} s]", flush=True)
