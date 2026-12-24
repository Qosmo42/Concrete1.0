"""Room sensor mode (v9): PI vs PI + derivative term on the room temperature, 9 rooms incl. a cast-iron radiator
and 70 C supply. HA feed as in z2m/ha_external_temperature.yaml: checked every minute, sent on a change >= THR
(0.1 C units, default 2), forced every FORCE s (1800), sensor + delivery lag LAG s (120).
  python3 plant_ext.py [kd ...]        default: 0 10"""
import math, os, struct, subprocess, sys
from sim import Fw, Plant, PATCH_IMG, REG_ADDR, STROKE, schedule
from sweep import met

ELF = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "build", "trv_patch.elf")
LINK = {l.split()[2]: int(l.split()[0], 16) for l in subprocess.check_output(["arm-none-eabi-nm", ELF], text=True).splitlines()
        if len(l.split()) == 3}["trv_link"]
THR, FORCE, LAG = (int(os.environ.get(k, d)) for k, d in (("THR", 2), ("FORCE", 1800), ("LAG", 120)))


class Room(Plant):
    def __init__(self, crad=40e3, tw=55.0, **kw):
        super().__init__(**kw)
        self.C_rad, self.tw = crad, tw


def run(params, pk, days=3):
    fw = Fw(PATCH_IMG, REG_ADDR, params); plant = Room(**pk)
    dt = 10; pos = 0; last = None; moves = travel = 0; log = []; hist = []; sent = None; reach = []; t6 = None
    for k in range(int(days * 86400 / dt)):
        t = k * dt; h = (t / 3600) % 24; day = int(t // 86400)
        t_out = plant.tout + 4 * math.sin(2 * math.pi * (h - 9) / 24)
        gains = (400 if day == 2 and 11 <= h < 14 else 0) + (120 if 18 <= h < 22 else 0)
        hist.append(plant.troom)
        if k >= LAG // dt:
            room = math.floor(hist[-(LAG // dt)] * 10 + 0.5)
            if t % 60 == 0 and (sent is None or abs(room - sent) >= THR or t % FORCE == 0):
                fw.uc.mem_write(LINK, struct.pack("<IhB", t % 86400, room, 1)); sent = room
        if k % 3 == 0:
            sp = schedule(t); ev = sp != last; last = sp
            new = fw.step(math.floor(plant.th * 10 + .5) / 10, sp, t, ev)
            if new != pos: moves += 1; travel += abs(new - pos); pos = new
        plant.step(dt, pos / STROKE, t_out, plant.tw, gains)
        if day >= 1 and abs(h - 6) < 1e-6: t6 = t
        if t6 is not None and plant.troom >= 20.8: reach.append((t - t6) / 60); t6 = None
        if k % 6 == 0: log.append((t, plant.troom, plant.troom, schedule(t), pos / STROKE))
    r = met(log, moves, travel)
    mo = max(tr - 21 for (t, _, tr, sp, x) in log if t >= 86400 and 6 <= (t / 3600) % 24 < 11)
    return dict(rms=r[0], over=r[1], under=r[2], mv=r[3], mo=mo, reach=sum(reach) / len(reach))


PLANTS = [("x0 5 %", dict(x0=0.05, w=0.1, a=0.12)), ("base", dict(x0=0.15, w=0.1, a=0.12)),
          ("x0 30 %", dict(x0=0.30, w=0.1, a=0.12)), ("w 0.25", dict(x0=0.15, w=0.25, a=0.12)),
          ("a 0.20", dict(x0=0.15, w=0.1, a=0.20)), ("-10 C", dict(x0=0.15, w=0.1, a=0.12, tout=-10)),
          ("cast iron", dict(x0=0.15, w=0.1, a=0.12, crad=120e3)), ("supply 70", dict(x0=0.15, w=0.1, a=0.12, tw=70.0)),
          ("cast+70", dict(x0=0.15, w=0.1, a=0.12, crad=120e3, tw=70.0))]

if __name__ == "__main__":
    for kd in [int(a) for a in sys.argv[1:]] or [0, 10]:
        res = []
        for name, pk in PLANTS:
            r = run(dict(kd_pm=kd), pk); res.append(r)
            print(f"kd {kd:2d} {name:10s} rms {r['rms']:.2f} over {r['over']:+.2f} morning {r['mo']:+.2f} "
                  f"under {r['under']:+.2f} moves/d {r['mv']:.0f} to 20.8 C {r['reach']:.0f} min")
        avg = lambda k: sum(r[k] for r in res) / len(res)
        print(f"kd {kd:2d} ALL  rms avg {avg('rms'):.3f} max {max(r['rms'] for r in res):.2f} | morning over avg {avg('mo'):+.2f} "
              f"max {max(r['mo'] for r in res):+.2f} | under min {min(r['under'] for r in res):+.2f} | moves/d {avg('mv'):.0f} "
              f"| to 20.8 C {avg('reach'):.0f} min")
