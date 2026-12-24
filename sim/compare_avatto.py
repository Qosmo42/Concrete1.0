"""Same plant, three regulators: SEA802 stock, SEA802 patched (PI v2), AVATTO model.
Errors on the head sensor (what the regulator sees) and on the room temperature."""
import math, sys
from sim import Fw, Plant, schedule, STOCK_IMG, PATCH_IMG, REG_ADDR, STROKE
from sweep import met, DAYS
from avatto_model import Avatto

PLANTS = [dict(x0=0.05, w=0.1, a=0.12), dict(x0=0.15, w=0.1, a=0.12), dict(x0=0.30, w=0.1, a=0.12),
          dict(x0=0.15, w=0.25, a=0.12), dict(x0=0.15, w=0.1, a=0.20), dict(x0=0.15, w=0.1, a=0.06),
          dict(x0=0.15, w=0.1, a=0.12, tout=-10), dict(x0=0.15, w=0.1, a=0.12, tout=10),
          dict(x0=0.30, w=0.1, a=0.20, tout=-10)]


def run_any(ctrl, plant, days):
    dt, pos, last_set, moves, travel = 10, 0.0, None, 0, 0.0
    log_h, log_r = [], []
    for k in range(int(days * 86400 / dt)):
        t = k * dt
        h = (t / 3600) % 24
        day = int(t // 86400)
        t_out = plant.tout + 4.0 * math.sin(2 * math.pi * (h - 9) / 24)
        gains = (400.0 if day == 2 and 11 <= h < 14 else 0.0) + (120.0 if 18 <= h < 22 else 0.0)
        sp = schedule(t)
        ev = sp != last_set
        last_set = sp
        if isinstance(ctrl, Avatto):
            for s in range(10):
                new = ctrl.tick(plant.th, sp, ev and s == 0)
                ctrl.tick_slow()
        elif k % 3 == 0:
            new = ctrl.step(math.floor(plant.th * 10 + 0.5) / 10.0, sp, t, ev) / STROKE
        else:
            new = pos
        if new != pos:
            moves += 1
            travel += abs(new - pos)
            pos = new
        plant.step(dt, pos, t_out, 55.0, gains)
        if k % 6 == 0:
            log_h.append((t, plant.th, plant.troom, sp, pos))
            log_r.append((t, plant.troom, plant.troom, sp, pos))
    return log_h, log_r, moves, travel * STROKE


def main():
    make = {"SEA802 stock": lambda: Fw(STOCK_IMG, 0xA07C), "SEA802 PI v2": lambda: Fw(PATCH_IMG, REG_ADDR),
            "AVATTO": lambda: Avatto(), "AVATTO bez komp.": lambda: Avatto(comp=False)}
    agg = {k: {"head": [], "room": []} for k in make}
    for pk in PLANTS:
        line = f"{str(pk):46s}"
        for name, mk in make.items():
            lh, lr, mv, tr = run_any(mk(), Plant(**pk), DAYS)
            h, r = met(lh, mv, tr), met(lr, mv, tr)
            agg[name]["head"].append(h)
            agg[name]["room"].append(r)
            line += f" | {name[:12]:12s} głow {h[0]:.2f} pok {r[0]:.2f} ({r[1]:+.1f}/{r[2]:+.1f}) mv {h[3]:3.0f}"
        print(line)
    print()
    for name, v in agg.items():
        for which in ("head", "room"):
            x = v[which]
            print(f"{name:18s} {which:4s}: RMS {min(e[0] for e in x):.2f}–{max(e[0] for e in x):.2f}  "
                  f"przestrzał max {max(e[1] for e in x):+.2f}  niedogrzanie max {min(e[2] for e in x):+.2f}  "
                  f"ruchy/dobę {min(e[3] for e in x):.0f}–{max(e[3] for e in x):.0f}")


if __name__ == "__main__":
    main()
