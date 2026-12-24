"""Room sensor feed policies from HA: fixed period vs. 'send on change >= thr, checked every minute, forced every N min'.
Closed loop on the current patch build; metric on ROOM temperature (same as ext_check.py)."""
import math, struct, sys, time
from sim import Fw, Plant, PATCH_IMG, REG_ADDR, STROKE, schedule
from sweep import met, DAYS
import os, subprocess
ELF = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "build", "trv_patch.elf")
LINK = {l.split()[2]: int(l.split()[0], 16) for l in subprocess.check_output(["arm-none-eabi-nm", ELF], text=True).splitlines() if len(l.split()) == 3}["trv_link"]

def run(fw, plant, days, period_s=None, thr=None, force_s=1800, check_s=60, lag_s=120):
    dt = 10; n = int(days * 86400 / dt); pos = 0; last_set = None; moves = travel = 0; log = []
    hist = []; sent = None; last_send = -1e9; msgs = 0
    for k in range(n):
        t = k * dt; h = (t / 3600) % 24; day = int(t // 86400)
        t_out = plant.tout + 4 * math.sin(2 * math.pi * (h - 9) / 24)
        gains = (400 if day == 2 and 11 <= h < 14 else 0) + (120 if 18 <= h < 22 else 0)
        hist.append(plant.troom)
        L = lag_s // dt
        if k >= L:
            room = math.floor(hist[-L] * 10 + 0.5)
            if period_s:
                go = t % period_s == 0
            else:
                go = t % check_s == 0 and (sent is None or abs(room - sent) >= thr or t % force_s == 0)
            if go:
                fw.uc.mem_write(LINK, struct.pack("<IhB", t % 86400, room, 1)); sent = room; msgs += 1
        if k % 3 == 0:
            sp = schedule(t); ev = sp != last_set; last_set = sp
            new = fw.step(math.floor(plant.th * 10 + .5) / 10, sp, t, ev)
            if new != pos: moves += 1; travel += abs(new - pos); pos = new
        plant.step(dt, pos / STROKE, t_out, 55.0, gains)
        if k % 6 == 0: log.append((t, plant.troom, plant.troom, schedule(t), pos / STROKE))
    return log, moves, travel, msgs / days

variants = {"co 10 min": dict(period_s=600), "co 5 min": dict(period_s=300),
            "1 min / 0.2 / 30 min": dict(thr=2), "1 min / 0.1 / 30 min": dict(thr=1)}
plants = [dict(x0=0.05,w=0.1,a=0.12), dict(x0=0.15,w=0.1,a=0.12), dict(x0=0.30,w=0.1,a=0.12), dict(x0=0.15,w=0.25,a=0.12),
          dict(x0=0.15,w=0.1,a=0.20), dict(x0=0.15,w=0.1,a=0.12,tout=-10), dict(x0=0.15,w=0.1,a=0.12,tout=10)]
sel = (sys.argv[1] if len(sys.argv) > 1 else None) if __name__ == "__main__" else "NONE"   # imported: nothing runs
for name, kw in variants.items():
    if sel and sel != name: continue
    rows = []
    for pk in plants:
        log, mv, tr, msgs = run(Fw(PATCH_IMG, REG_ADDR, {}), Plant(**pk), DAYS, **kw)
        r = met(log, mv, tr); rows.append((r[0], r[1], r[2], r[3], msgs, pk))
    for r in rows: print(f"{name:22s} {str(r[5]):48s} rms {r[0]:.2f} ({r[1]:+.2f}/{r[2]:+.2f}) mv/d {r[3]:.0f} msg/d {r[4]:.0f}", flush=True)
