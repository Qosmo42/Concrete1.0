"""Same plant, all stock regulators side by side: SEA802 stock (emulated image), SEA802 + PI (emulated, current patch),
AVATTO N-TRV16 stock (avatto_model), AVATTO TRV06 stock (trv06_model, with and without its fixed -3 C offset).
Errors on the head sensor and on the room temperature, motor moves per day."""
import math, statistics as st, sys
from sim import Fw, Plant, schedule, STOCK_IMG, PATCH_IMG, REG_ADDR, STROKE
from sweep import met, DAYS
from avatto_model import Avatto
from trv06_model import Trv06
from compare_avatto import PLANTS, run_any


def run06(ctrl, plant, days):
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
        new = ctrl.tick(plant.th, sp, ev)
        if abs(new - pos) > 1e-9:
            moves += 1
            travel += abs(new - pos)
            pos = new
        plant.step(dt, pos, t_out, 55.0, gains)
        if k % 6 == 0:
            log_h.append((t, plant.th, plant.troom, sp, pos))
            log_r.append((t, plant.troom, plant.troom, sp, pos))
    return log_h, log_r, moves, travel * STROKE


MAKE = {"SEA802-Z01 stock": lambda: Fw(STOCK_IMG, 0xA07C), "SEA802-Z01 + PI": lambda: Fw(PATCH_IMG, REG_ADDR),
        "N-TRV16 stock": lambda: Avatto(), "TRV06 stock": lambda: Trv06(), "TRV06 bez -3 C": lambda: Trv06(offset_dc=0)}

if __name__ == "__main__":
    sel = sys.argv[1:] or list(MAKE)
    for name in sel:
        H, R = [], []
        for pk in PLANTS:
            ctrl = MAKE[name]()
            lh, lr, mv, tr = (run06 if isinstance(ctrl, Trv06) else run_any)(ctrl, Plant(**pk), DAYS)
            H.append(met(lh, mv, tr))
            R.append(met(lr, mv, tr))
        print(f"{name:18s} | głowica RMS mediana {st.median(x[0] for x in H):.2f} ({min(x[0] for x in H):.2f}–{max(x[0] for x in H):.2f})"
              f" | pokój RMS mediana {st.median(x[0] for x in R):.2f} ({min(x[0] for x in R):.2f}–{max(x[0] for x in R):.2f})"
              f" przestrzał maks {max(x[1] for x in R):+.2f} niedogrzanie maks {min(x[2] for x in R):+.2f}"
              f" | ruchy/dobę {min(x[3] for x in H):.0f}–{max(x[3] for x in H):.0f} (mediana {st.median(x[3] for x in H):.0f})", flush=True)
