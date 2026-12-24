"""Closed loop with an external room sensor pushed over Zigbee (every 5 min, 0.1 C resolution, 2 min lag)."""
import math, struct, subprocess, os, sys
from sim import Fw, Plant, PATCH_IMG, STOCK_IMG, REG_ADDR, STROKE, schedule
from sweep import met, DAYS
ELF = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "build", "trv_patch.elf")
SYM = {l.split()[2]: int(l.split()[0], 16) for l in subprocess.check_output(["arm-none-eabi-nm", ELF], text=True).splitlines() if len(l.split()) == 3}
LINK = SYM["trv_link"]
PERIOD = int(os.environ.get("EXT_PERIOD_S", "300")) // 10

def run_ext(fw, plant, days, use_ext=True):
    dt = 10; n = int(days * 86400 / dt); pos = 0; last_set = None; moves = travel = 0; log = []
    hist = []
    for k in range(n):
        t = k * dt; h = (t / 3600) % 24; day = int(t // 86400)
        t_out = plant.tout + 4 * math.sin(2 * math.pi * (h - 9) / 24)
        gains = (400 if day == 2 and 11 <= h < 14 else 0) + (120 if 18 <= h < 22 else 0)
        hist.append(plant.troom)
        if use_ext and k % PERIOD == 0 and k >= 12:      # every PERIOD*10 s, value from 2 min ago
            room = math.floor(hist[-12] * 10 + 0.5)
            fw.uc.mem_write(LINK, struct.pack("<IhB", t % 86400, room, 1))
        if k % 3 == 0:
            sp = schedule(t); ev = sp != last_set; last_set = sp
            new = fw.step(math.floor(plant.th * 10 + .5) / 10, sp, t, ev)
            if new != pos: moves += 1; travel += abs(new - pos); pos = new
        plant.step(dt, pos / STROKE, t_out, 55.0, gains)
        if k % 6 == 0: log.append((t, plant.troom, plant.troom, schedule(t), pos / STROKE))  # metric on ROOM temp
    return log, moves, travel

P = eval(sys.argv[1]) if len(sys.argv) > 1 else {}
plants = [dict(x0=0.05,w=0.1,a=0.12), dict(x0=0.15,w=0.1,a=0.12), dict(x0=0.30,w=0.1,a=0.12), dict(x0=0.15,w=0.25,a=0.12),
          dict(x0=0.15,w=0.1,a=0.20), dict(x0=0.15,w=0.1,a=0.12,tout=-10), dict(x0=0.15,w=0.1,a=0.12,tout=10)]
worst = {}
for pk in plants:
    r_head = met(*run_ext(Fw(PATCH_IMG, REG_ADDR, P), Plant(**pk), DAYS, use_ext=False))
    r_ext = met(*run_ext(Fw(PATCH_IMG, REG_ADDR, P), Plant(**pk), DAYS, use_ext=True))
    print(f"{str(pk):48s} ROOM err, head-sensor control: rms {r_head[0]:.2f} ({r_head[1]:+.2f}/{r_head[2]:+.2f}) mv {r_head[3]:.0f} | ext-sensor: rms {r_ext[0]:.2f} ({r_ext[1]:+.2f}/{r_ext[2]:+.2f}) mv {r_ext[3]:.0f}")
