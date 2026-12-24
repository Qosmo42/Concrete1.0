#!/usr/bin/env python3
"""AVATTO in room sensor mode (v6): PI vs PI + derivative term, same rooms and HA feed as sim/plant_ext.py
(checked every minute, sent on a change >= 0.2 C, forced every 30 min, 2 min lag).
  python3 plant_ext_av.py [n_plants] [kd ...]"""
import math, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "sim"))
from sim import schedule                              # noqa: E402
from sweep import met                                 # noqa: E402
from plant_ext import Room, PLANTS                    # noqa: E402
from avsim import AvFw, A                             # noqa: E402


def run(kd, pk, days=3, thr=2, force=1800, lag=120):
    fw = AvFw(dict(kd=kd), stroke=1000); plant = Room(**pk)
    log, moves, pos, hist, sent, reach, t6 = [], 0, 0.0, [], None, [], None
    fw.w16(A["setp"], int(schedule(0) * 10))
    for k in range(int(days * 86400 / 10)):
        t = k * 10; h = (t / 3600) % 24; day = int(t // 86400)
        t_out = plant.tout + 4.0 * math.sin(2 * math.pi * (h - 9) / 24)
        gains = (400.0 if day == 2 and 11 <= h < 14 else 0.0) + (120.0 if 18 <= h < 22 else 0.0)
        sp = int(schedule(t) * 10)
        if fw.r16(A["setp"]) != sp:
            fw.w16(A["setp"], sp)
        hist.append(plant.troom)
        if k >= lag // 10:
            room = math.floor(hist[-(lag // 10)] * 10 + 0.5)
            if t % 60 == 0 and (sent is None or abs(room - sent) >= thr or t % force == 0):
                fw.dp_write(136, room); sent = room
        fw.temp = plant.th
        fw.run(10)
        new = fw.pos_pm() / 1000
        if abs(new - pos) > 0.002:
            moves += 1
        pos = new
        plant.step(10, pos, t_out, plant.tw, gains)
        if day >= 1 and abs(h - 6) < 1e-6: t6 = t
        if t6 is not None and plant.troom >= 20.8: reach.append((t - t6) / 60); t6 = None
        if k % 6 == 0:
            log.append((t, plant.troom, plant.troom, schedule(t), pos))
    r = met(log, moves, 0)
    mo = max((tr - 21 for (t, _, tr, sp, x) in log if t >= 86400 and 6 <= (t / 3600) % 24 < 11), default=0)
    return dict(rms=r[0], over=r[1], under=r[2], mv=r[3], mo=mo, reach=sum(reach) / len(reach) if reach else -1)


if __name__ == "__main__":
    n = int(sys.argv[1]) if len(sys.argv) > 1 else len(PLANTS)
    for kd in [int(a) for a in sys.argv[2:]] or [0, 10]:
        res = []
        for name, pk in PLANTS[:n]:
            t0 = time.time()
            r = run(kd, pk); res.append(r)
            print(f"kd {kd:2d} {name:10s} rms {r['rms']:.2f} over {r['over']:+.2f} morning {r['mo']:+.2f} under {r['under']:+.2f} "
                  f"moves/d {r['mv']:.0f} to 20.8 C {r['reach']:.0f} min  [{time.time() - t0:.0f} s]", flush=True)
        avg = lambda k: sum(r[k] for r in res) / len(res)
        print(f"kd {kd:2d} ALL  rms avg {avg('rms'):.3f} max {max(r['rms'] for r in res):.2f} | morning over avg {avg('mo'):+.2f} "
              f"max {max(r['mo'] for r in res):+.2f} | under min {min(r['under'] for r in res):+.2f} | moves/d {avg('mv'):.0f} "
              f"| to 20.8 C {avg('reach'):.0f} min", flush=True)
