"""Rooms of a 2020 apartment block (WT 2017: walls U 0.23, windows U 1.1, concrete/silicate, gravity ventilation 0.5/h)
with a steel panel radiator type 22, 600 mm, weather-compensated supply (design 55/45 C at -18 C outside).

Two-node room in the spirit of ISO 13790 (5R1C, reduced):
  air node:  air + furniture, windows and ventilation losses, 70 % of the radiator output
  mass node: walls/slabs (heavy-ish, 200 kJ/m2K of floor), opaque walls losses, 30 % of the radiator output
Radiator: lumped water + steel, emission Q50 * (dT/50)^1.3, water flow set by the valve curve of sim.Plant.
Head sensor: room air + a * (radiator - room), 10 min lag (as sim.Plant).  Room sensor = air node.

The patched firmware runs in the emulator (sim.Fw), fed as in z2m/ha_external_temperature.yaml.
"""
import math, os, struct, subprocess
from sim import Fw, PATCH_IMG, REG_ADDR, STROKE

ELF = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "build", "trv_patch.elf")
LINK = {l.split()[2]: int(l.split()[0], 16) for l in subprocess.check_output(["arm-none-eabi-nm", ELF], text=True).splitlines()
        if len(l.split()) == 3}["trv_link"]

H = 2.65                      # room height, m
Q50_PER_M = 1658.0            # type 22, 600 mm: W per m length at dT 50 K (EN 442)
C_RAD_PER_M = 5.8 * 4186 + 28 * 460   # water + steel, J/K per m length
ROOMS = {                     # floor m2: external wall length m, window+door m2, people in the evening
    10: dict(wall_len=3.0, win=1.5, people=1),
    15: dict(wall_len=4.0, win=2.5, people=1),
    30: dict(wall_len=11.0, win=7.0, people=2),     # corner living room with a balcony door
}


def room_params(area):
    r = ROOMS[area]
    opaque = r["wall_len"] * H - r["win"]
    h_wall = opaque * 0.23 * 1.1                    # +10 % thermal bridges, from the mass node
    h_win = r["win"] * 1.1
    h_ve = area * H * 0.5 * 0.34                    # 0.5 air changes per hour
    return dict(area=area, h_wall=h_wall, h_air=h_win + h_ve, ua=h_wall + h_win + h_ve,
                c_air=(1.2 * area * H + 8.0 * area) * 1e3, c_mass=200e3 * area, h_am=9.1 * 3.0 * area,
                win=r["win"], people=r["people"])


class RoomPlant:
    def __init__(self, area, tout=0.0, oversize=1.2, supply="curve", x0=0.15, w=0.10, a=0.12, t0=21.0):
        p = room_params(area)
        self.__dict__.update(p)
        self.tout, self.supply, self.x0, self.w, self.a = tout, supply, x0, w, a
        q_design = self.ua * 38.0 * oversize          # radiator output at 55/45 C, room 20 C
        self.length = q_design / (Q50_PER_M * (30.0 / 50.0) ** 1.3)
        self.kn = Q50_PER_M * self.length / 50.0 ** 1.3
        self.c_rad = C_RAD_PER_M * self.length
        self.mcp = q_design / 10.0                       # design water flow (10 K drop), = valve fully open
        self.tau_h = 600.0
        # start near steady state at t0 so the first day is not a long warm-up
        self.ta = t0
        self.tm = (self.h_am * t0 + self.h_wall * tout) / (self.h_am + self.h_wall)
        self.tr = t0 + 5.0
        self.th = t0

    def flow(self, x):
        return 0.0 if x <= self.x0 else 1.0 - math.exp(-(x - self.x0) / self.w)

    def t_supply(self, t_out_mean):
        if self.supply == "curve":                     # mean water temperature follows the heat demand
            phi = max(0.0, min(1.2, (20.0 - t_out_mean) / 38.0))
            return 20.0 + 30.0 * phi ** (1 / 1.3) + 5.0 * phi
        return float(self.supply)                      # fixed supply temperature

    def step(self, dt, x, t_out, gains_air, gains_mass):
        ts = self.t_supply(self.tout)
        q_in = self.mcp * self.flow(x) * (ts - self.tr)
        dtr = max(self.tr - self.ta, 0.0)
        q_rad = self.kn * dtr ** 1.3
        self.tr += dt * (q_in - q_rad) / self.c_rad
        q_am = self.h_am * (self.ta - self.tm)
        self.ta += dt * (0.7 * q_rad + gains_air - q_am - self.h_air * (self.ta - t_out)) / self.c_air
        self.tm += dt * (0.3 * q_rad + gains_mass + q_am - self.h_wall * (self.tm - t_out)) / self.c_mass
        target_h = self.ta + self.a * (self.tr - self.ta)
        self.th += dt * (target_h - self.th) / self.tau_h
        return q_rad


def schedule_setback(t):
    h = (t / 3600.0) % 24
    return 21.0 if 6 <= h < 22 else 18.0


def schedule_const(t):
    return 21.0


def run(params, plant, days=4, sched=schedule_setback, ext=True, thr=2, force_s=1800, lag_s=120):
    fw = Fw(PATCH_IMG, REG_ADDR, params)
    dt = 10; pos = 0; last = None; moves = 0; hist = []; sent = None; log = []
    for k in range(int(days * 86400 / dt)):
        t = k * dt; h = (t / 3600) % 24; day = int(t // 86400)
        t_out = plant.tout + 4 * math.sin(2 * math.pi * (h - 9) / 24)
        g_int = 3.0 * plant.area + (80.0 * plant.people if 18 <= h < 22 else 0.0)
        g_sun = 150.0 * plant.win if day == 2 and 11 <= h < 14 else 0.0
        hist.append(plant.ta)
        if ext and k >= lag_s // dt:
            room = math.floor(hist[-(lag_s // dt)] * 10 + 0.5)
            if t % 60 == 0 and (sent is None or abs(room - sent) >= thr or t % force_s == 0):
                fw.uc.mem_write(LINK, struct.pack("<IhB", t % 86400, room, 1)); sent = room
        if k % 3 == 0:
            sp = sched(t); ev = sp != last; last = sp
            new = fw.step(math.floor(plant.th * 10 + .5) / 10, sp, t, ev)
            if new != pos:
                if t >= 86400: moves += 1
                pos = new
        plant.step(dt, pos / STROKE, t_out, 0.5 * g_int + 0.5 * g_sun, 0.5 * g_int + 0.5 * g_sun)
        if k % 6 == 0:
            log.append((t, plant.ta, sched(t)))
    return metrics(log, moves, days)


def metrics(log, moves, days):
    """room air error from day 2 on; after a setpoint change counted only once the room got there;
    sun window (day 3, 11-18 h) excluded; morning overshoot = max(room - 21) between 6 and 11 h"""
    err, over, under, mo = [], 0.0, 0.0, 0.0
    last_sp, settled, direction = None, False, 0
    for t, ta, sp in log:
        if sp != last_sp:
            direction = 0 if last_sp is None else (1 if sp > last_sp else -1)
            settled = last_sp is None
            last_sp = sp
        if not settled and ((direction >= 0 and ta >= sp - 0.1) or (direction < 0 and ta <= sp + 0.1)):
            settled = True
        h = (t / 3600) % 24; day = int(t // 86400)
        if t < 86400 or (day == 2 and 11 <= h < 18):
            continue
        if 6 <= h < 11:
            mo = max(mo, ta - 21.0)
        if not settled:
            continue
        e = ta - sp; err.append(e); over = max(over, e); under = min(under, e)
    rms = math.sqrt(sum(e * e for e in err) / len(err)) if err else 9.0
    return dict(rms=rms, over=over, under=under, mo=mo, mv=moves / (days - 1))


if __name__ == "__main__":
    for area in ROOMS:
        p = RoomPlant(area)
        print(f"{area:2d} m2: UA {p.ua:5.1f} W/K, design load {p.ua * 38:5.0f} W, radiator 22/600 x {p.length * 1000:4.0f} mm, "
              f"tau room {p.c_mass / p.ua / 3600:4.0f} h, air->mass {p.c_air / p.h_am / 60:3.0f} min, radiator {p.c_rad / 1e3:4.0f} kJ/K")
        for kd in (0, 10):
            r = run(dict(kd_pm=kd), RoomPlant(area))
            print(f"   kd {kd:2d}: rms {r['rms']:.2f} over {r['over']:+.2f} under {r['under']:+.2f} morning {r['mo']:+.2f} moves/d {r['mv']:.0f}")
