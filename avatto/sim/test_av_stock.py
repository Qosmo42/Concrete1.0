#!/usr/bin/env python3
"""v8: stock_thermostat = 1 against the unpatched AVATTO image, closed loop on the plant model.
The stock image runs with the original main-loop calls (regulator 0x5A6C, motor 0x3960, measurement 0x1E58);
the patched image with stock_thermostat = 1 must move the valve exactly the same way (fresh batteries).
usage: test_av_stock.py [days, default 1]"""
import sys, time
from avsim import AvFw, STOCK_IMG, SYM
from plant_av import run, Plant, PLANTS

MAP = {SYM["av_init_hook"]: 0x4944, SYM["av_reg_hook"]: 0x5A6C, SYM["av_motor_hook"]: 0x3960,
       SYM["av_meas_hook"]: 0x1E58}


class StockFw(AvFw):
    """The unpatched image: our hook symbols mapped back to the original calls of the main loop."""
    def call(self, addr, r0=None, r1=None):
        return AvFw.call(self, MAP.get(addr, addr), r0, r1)


if __name__ == "__main__":
    days = float(sys.argv[1]) if len(sys.argv) > 1 else 1.0
    fails = 0
    for pk in [PLANTS[1], PLANTS[6], PLANTS[8]]:
        t0 = time.time()
        rs = run(StockFw(img=STOCK_IMG, stroke=1000), Plant(**pk), days=days)
        rp = run(AvFw(dict(stock=1), stroke=1000), Plant(**pk), days=days)
        same = sum(1 for a, b in zip(rs[0], rp[0]) if a[4] == b[4])
        ok = same == len(rs[0]) and (rs[1], rs[2]) == (rp[1], rp[2])
        fails += not ok
        print(f"[{'OK ' if ok else 'BAD'}] {str(pk):48s} moves {rs[1]}/{rp[1]} travel {rs[2]:.0f}/{rp[2]:.0f} permille "
              f"positions equal {same}/{len(rs[0])}  [{time.time() - t0:.0f} s]", flush=True)
    print("\nFAILURES:", fails)
