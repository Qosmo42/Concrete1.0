#!/usr/bin/env python3
"""stock_thermostat = 1 against the unpatched TRV06 image, closed loop on the plant model (fresh batteries):
the patched image must move the valve exactly like the stock one. usage: test_t6_stock.py [days, default 1]"""
import os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "sim"))
from sim import Plant                                # noqa: E402
from plant_t6 import run, PLANTS                     # noqa: E402
from t6sim import T6, STOCK_IMG                      # noqa: E402

if __name__ == "__main__":
    days = float(sys.argv[1]) if len(sys.argv) > 1 else 1.0
    fails = 0
    for pk in [PLANTS[1], PLANTS[6], PLANTS[8]]:
        t0 = time.time()
        a = run(T6(img=STOCK_IMG), Plant(**pk), days=days)
        b = run(T6(dict(stock=1)), Plant(**pk), days=days)
        same = sum(1 for x, y in zip(a[0], b[0]) if x[4] == y[4])
        ok = same == len(a[0]) and a[1] == b[1]
        fails += not ok
        print(f"[{'OK ' if ok else 'BAD'}] {str(pk):48s} moves {a[1]}/{b[1]} positions equal {same}/{len(a[0])}"
              f"  [{time.time() - t0:.0f} s]", flush=True)
    print("\nFAILURES:", fails)
