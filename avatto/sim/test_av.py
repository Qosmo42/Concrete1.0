#!/usr/bin/env python3
"""AVATTO patch tests: the patched image runs in Unicorn with the real stock regulator, motor,
measurement and SDK DP code; hardware is stubbed (avsim.py)."""
import struct
from avsim import AvFw, A, SYM, USER, STROKE

fails = 0


def check(name, got, exp):
    global fails
    ok = got == exp
    fails += not ok
    print(f"[{'OK ' if ok else 'BAD'}] {name}: got {got}, expected {exp}")


def near(a, b, tol):
    return abs(a - b) <= tol


NIMH = [(3000, 0), (3450, 30), (3600, 176), (3720, 418), (3810, 612), (3900, 806), (4050, 952), (4170, 1000)]


def cap(mv, nimh):
    if not nimh:
        return 0 if mv <= 3000 else 1000 if mv >= 4500 else (mv - 3000) * 2 // 3
    if mv <= NIMH[0][0]:
        return 0
    for (m0, c0), (m1, c1) in zip(NIMH, NIMH[1:]):
        if mv < m1:
            return c0 + (mv - m0) * (c1 - c0) // (m1 - m0)
    return 1000


def pct(mv, cut, nimh=False):
    c0, c = cap(cut, nimh), cap(mv, nimh)
    return 0 if c <= c0 else (c - c0) * 100 // (1000 - c0)


def adc_mv(mv):
    return (round(mv * 4096 / 5000) * 5000) >> 12


def boot(params=None, temp=20.0, mv=4300, secs=45, **kw):
    fw = AvFw(params, **kw)
    fw.temp, fw.batt_mv = temp, mv
    fw.run(secs)
    return fw


# ---------------- PI positioning through the stock motor -------------------------
fw = boot()
check("PI: first output as soon as the temperature is valid (e = 1.0 C -> 34 %)", fw.st("cmd_pm"), 340)
check("PI: motor at that position (open code 3)", (fw.r8(A["code"]), fw.pos_pm()), (3, 340))
check("PI: stroke restored after the motor hook", fw.r32(A["stroke"]), STROKE)
check("PI: valve state DP3 = open", fw.r8(A["valve_open"]), 1)
check("mode = pi", fw.st8("mode"), 0)

fw.temp = 20.6; fw.run(40)
check("change before 5 min (min_interval): no move", fw.pos_pm(), 340)
fw.temp = 18.0; fw.run(70)                         # next PI computation (once a minute)
check("big opening demand (>= 10 %) moves at once", fw.pos_pm() > 500, True)
p1 = fw.pos_pm()
fw.w16(A["setp"], 230); fw.run(15)
check("setpoint change -> immediate move", fw.pos_pm() > p1, True)
fw.temp = 25.0; fw.run(620)
check("too warm: closed to the end stop (code 0, pos 0)", (fw.r8(A["code"]), fw.r32(A["pos"]), fw.r8(A["valve_open"])), (0, 0, 0))

# ---------------- temperature 0.1 C and heat compensation option ----------------
fw = boot(temp=20.3)
check("temperature in 0.1 C (stock rounds down to 20.0)", fw.r16(A["temp"]), 203)
fw.w16(A["comp"], 1200)                      # full compensation 1.7 C
fw.run(12)
check("comp off (default): DP5 = raw head temperature", fw.r16(A["temp"]), 203)
fw = boot({"comp": 1}, temp=20.3)
fw.w16(A["comp"], 1200); fw.run(12)
check("comp on: DP5 = head - 1.7 C", fw.r16(A["temp"]), 186)

# ---------------- stock branches stay stock --------------------------------------
fw = boot()
fw.w8(A["on"], 0); fw.w8(A["tick_reg"], 1); fw.run(10)
check("OFF: stock closes the valve", (fw.r8(A["code"]), fw.r32(A["pos"])), (0, 0))
check("OFF: mode = off", fw.st8("mode"), 1)
fw.temp = 4.0; fw.run(25)
check("OFF + frost (< 5.1 C): stock opens fully", (fw.r8(A["code"]), fw.pos_pm()), (4, 1000))
check("OFF + frost: mode = frost_protection", fw.st8("mode"), 2)
fw = boot()
fw.w8(A["window"], 1); fw.w16(0x200000ca, 200); fw.run(10)    # as the stock detection sets it
check("window: stock closes, mode = window_open", (fw.r8(A["code"]), fw.r32(A["pos"]), fw.st8("mode")), (0, 0, 3))
fw.w8(A["window"], 0); fw.run(15)
check("window closed again: PI resumes at once", fw.pos_pm(), 340)

# ---------------- battery: % from the cut-off, park, frost, NiMH -----------------
fw = boot(mv=4050)
check("alkaline 4.05 V, cut-off 3.45 V: % = (700-300)/700", fw.r8(A["pct"]), pct(adc_mv(4050), 3450))
check("battery mV sampled at rest (ADC 4096 = 5.00 V)", fw.st("mv"), adc_mv(4050))
check("LCD bars from our %", fw.r8(A["bars"]), 2)
fw = boot(mv=3400, secs=40)
check("below cut-off: not parked before 4 resting samples", fw.st8("park"), 0)
fw.run(100)
check("4 samples below 3.45 V -> parked at 10 %", (fw.st8("park"), fw.r8(A["code"]), fw.pos_pm()), (1, 3, 100))
check("park: stock 'battery dead' flag set for DP35 / display", (fw.r8(A["batt_dead"]), fw.r8(A["fault"])), (1, 4))
check("park: mode = battery_park, % = 0", (fw.st8("mode"), fw.r8(A["pct"])), (7, 0))
fw.w16(A["setp"], 300); fw.temp = 15.0; fw.run(40)
check("park holds against a big error", fw.pos_pm(), 100)
fw.temp = 4.5; fw.run(30)
check("park + frost (< 5.1 C) -> fully open", fw.pos_pm(), 1000)
fw.temp = 13.5; fw.run(30)
check("park + frost over 12.9 C -> back to park", fw.pos_pm(), 100)
fw.batt_mv = 3600; fw.run(40)
check("3.60 V (< exit 3.75 V) stays parked", fw.st8("park"), 1)
fw.batt_mv = 4400; fw.run(40)
check("fresh cells -> PI again, stock flag cleared", (fw.st8("park"), fw.r8(A["batt_dead"])), (0, 0))
fw = boot({"park": 0}, mv=3300, secs=160)
check("park position configurable: 0 % = closed", (fw.st8("park"), fw.r8(A["code"]), fw.r32(A["pos"])), (1, 0, 0))
fw = boot({"bpark": 3000}, mv=3300, secs=160)
check("cut-off 3.00 V: 3.30 V keeps regulating (stock would switch off)", (fw.st8("park"), fw.r8(A["batt_dead"])), (0, 0))
check("cut-off 3.00 V: % from 3.00 V", fw.r8(A["pct"]), pct(adc_mv(3300), 3000))
fw = boot({"batt": 1}, mv=3810)
check("NiMH 3.81 V (cut-off 3.45): % from the NiMH curve", fw.r8(A["pct"]), pct(adc_mv(3810), 3450, True))
fw = boot({"batt": 1}, mv=3420, secs=160)
check("NiMH below 3.45 V -> parked", fw.st8("park"), 1)

# ---------------- our DPs ----------------------------------------------------------
fw = boot()
fw.tx.clear()
check("DP 143 = 3333 mV -> 3350 (rounded), reported", (fw.dp_write(143, 3333), fw.reports()), (1, [(6, 143, 3350)]))
check("cut-off of the alkaline type changed", (fw.cfg("bpark"), fw.cfg("npark")), (3350, 3450))
rec = struct.unpack("<IHHHHHHHHHHHHHH", bytes(fw.uc.mem_read(USER, 32)))
m, kp, ti, park, s1, bt, s3, ca, cn, s4, comp, s5, rsv, kd, skd = rec
check("record written to 0xFA00", (hex(m), kp, ti, park, bt, ca, cn, comp, rsv),
      ("0x55565254", 12, 150, 100, 0, 3350, 3450, 0, 0xFFFF))
check("record sums v2/v3/v4/v5", (s1, s3, s4, s5),
      ((0x5A5A + kp + ti + park) & 0xFFFF, (0xA5A5 + kp + ti + park + bt) & 0xFFFF,
       (0x5AA5 + kp + ti + park + bt + ca + cn) & 0xFFFF, (0x55AA + kp + ti + park + bt + ca + cn + comp) & 0xFFFF))
check("record v6: Kd at offset 28 with its sum", (kd, skd), (10, 0xA55A + 10))
check("flash sequence: erase + program 0xFA00", fw.flash_ops[-2:], [("erase", 0xFA00), ("prog", 0xFA00, 112)])
for v, exp in [(2999, 3350), (3901, 3350), (3000, 3000), (3900, 3900)]:
    fw.dp_write(143, v)
    check(f"DP 143 = {v} -> {exp}", fw.reports()[-1], (6, 143, exp))
fw.dp_write(142, 1)
check("DP 142 = 1 (NiMH) answered", fw.reports(), [(6, 142, 1)])
fw.run(25)
check("type change -> DP 143 re-reported with the NiMH cut-off", (6, 143, 3450) in fw.reports(), True)
fw.dp_write(143, 3600)
check("NiMH: DP 143 changes the NiMH cut-off only", (fw.cfg("npark"), fw.cfg("bpark")), (3600, 3900))
fw.reports()
fw.dp_write(144, 1); fw.dp_write(137, 20); fw.dp_write(139, 30)
check("DP 144 / 137 / 139 answered", fw.reports(), [(6, 144, 1), (6, 137, 20), (6, 139, 30)])
fw.dp_write(138, 5)
check("DP 138 out of range -> current value", fw.reports(), [(6, 138, 150)])
# persistence: RAM of the patch cleared (reset), settings back from 0xFA00
fw.call(SYM["av_init_hook"]); fw.run(2)
check("after reset: settings from 0xFA00",
      (fw.cfg("kp"), fw.cfg("park"), fw.cfg("batt"), fw.cfg("npark"), fw.cfg("bpark"), fw.cfg("comp")), (20, 300, 1, 3600, 3900, 1))
# external temperature
fw = boot(temp=22.0)
fw.dp_write(136, 195); fw.run(35)
check("DP 136: room temperature used (mode pi_external, control 19.5 C)", (fw.st8("mode"), fw.st("tctrl")), (8, 195))
# stock DP still goes to the SDK (setpoint DP 4)
fw = boot()
fw.dp_write(4, 235)
check("stock DP 4 (setpoint) handled by the SDK", fw.r16(A["setp"]), 235)
check("SDK answered DP 4", (6, 4, 235) in fw.reports(), True)
# all-DP query adds ours
fw = boot(); fw.tx.clear()
fw.call(SYM["av_all_dp_hook"]); fw.run(100)
dps = {d for _, d, _ in fw.reports()}
check("all-DP query: our DPs follow", {131, 132, 133, 134, 135, 136, 137, 138, 139, 141, 142, 143, 144, 147} <= dps, True)

# ---------------- reports on their own -------------------------------------------
fw = boot(secs=200)
dps = sorted({d for _, d, _ in fw.reports()})
check("full report after start", dps, [131, 132, 133, 134, 135, 136, 137, 138, 139, 141, 142, 143, 144, 145, 147])

# ---------------- re-zero ----------------------------------------------------------
fw = boot({"rezero": 1}, temp=20.0, secs=60)
p0 = fw.pos_pm()
saw_zero = False
for _ in range(3700 // 20):
    fw.run(20)
    if fw.r32(A["pos"]) == 0:
        saw_zero = True
check("re-zero after 1 h without a full close: valve went to the end stop", saw_zero, True)
check("re-zero: back to the PI position afterwards", near(fw.pos_pm(), p0, 60), True)

# ---------------- v2: hold after start / raised setpoint in a warm room ------------------
fw = boot()
check("params v12: min step 2 %, interval 5 min, big step 10 %",
      (fw.r16(SYM["av_cfg"] + 4), fw.cfg("step"), fw.cfg("interval"), fw.cfg("big")), (12, 20, 300, 100))

fw = boot(temp=23.0)                               # setpoint 21.0 in the harness
check("start at 23.0 C (setpoint 21.0): closed, hold", (fw.pos_pm(), fw.st8("hold")), (0, 1))
fw.w16(A["setp"], 200); fw.run(15)
check("setpoint lowered 21 -> 20 while held: still held", fw.st8("hold"), 1)
fw.run(3600)
i0 = fw.st("integ")
fw.temp = 22.9; fw.w16(A["setp"], 220); fw.run(15)
check("setpoint raised 20 -> 22 at 22.9 C: valve stays closed", (fw.pos_pm(), fw.r8(A["valve_open"])), (0, 0))
check("... hold, demand 0", (fw.st8("hold"), fw.st("u_pm")), (1, 0))
fw.run(3600)
check("an hour at 22.9 C: still closed, integrator frozen", (fw.pos_pm(), fw.st("integ")), (0, i0))
fw.temp = 22.0; fw.run(70)                         # PI once a minute (shared core)
check("cooled to 22.0 C: hold released, opens with the learned demand", (fw.st8("hold"), fw.pos_pm()),
      (0, 30 + 970 * (i0 // 1000) // 1000))

fw = boot(temp=19.0)
fw.run(600)
fw.w16(A["setp"], 220); fw.run(15)
check("cold room, setpoint raised 21 -> 22 at 19.0 C: no hold, opens wide", (fw.st8("hold"), fw.pos_pm() > 500), (0, True))

fw = boot(temp=21.0)
fw.run(600)
fw.temp = 20.5; fw.w16(A["setp"], 200); fw.run(15)
check("setpoint lowered 21 -> 20 at 20.5 C: no hold (PI landing)", (fw.st8("hold"), fw.pos_pm() > 0), (0, True))

# ---------------- v2 motor limits: 2 % steps, 5 min apart --------------------------------
fw = boot(temp=21.0)
p0 = fw.pos_pm()
fw.temp = 20.8; fw.run(200)
check("demand +2.4 % within 5 min: waits", fw.pos_pm(), p0)
fw.run(120)
p1 = fw.pos_pm()
check("after 5 min: moves by >= 2 %", p1 - p0 >= 20, True)
fw.temp = 20.7; fw.run(330)
check("+1.2 % (< 2 %) 5 min later: no move", fw.pos_pm(), p1)

# ---------------- v3: external window (DP 145) ------------------------------------------
fw = boot()
fw.run(60)
check("window: PI open before", fw.pos_pm() > 0, True)
fw.reports()
check("DP 145 = 30 min answered", (fw.dp_write(145, 30), fw.reports()), (1, [(6, 145, 30)]))
fw.run(15)
check("window open: closed at once, mode window_external (9)", (fw.pos_pm(), fw.st8("mode")), (0, 9))
fw.run(20 * 60)
check("20 min later: still closed", fw.pos_pm(), 0)
fw.run(11 * 60)
check("after 30 min: PI again", (fw.pos_pm() > 0, fw.st8("mode")), (True, 0))
check("... end reported (DP 145 = 0)", (6, 145, 0) in fw.reports(), True)
fw.dp_write(145, 600); fw.run(15)
fw.dp_write(145, 0); fw.run(15)
check("DP 145 = 0: PI again at once", fw.pos_pm() > 0, True)
fw.dp_write(145, 9999); fw.reports()
fw.dp_write(145, 9999)
check("DP 145 clamped to 1440 min", fw.reports(), [(6, 145, 1440)])
fw = boot(temp=8.0)
fw.dp_write(145, 600); fw.temp = 4.8; fw.run(45)
check("window + 4.8 C, frost protection on: fully open", (fw.pos_pm(), fw.st8("mode")), (1000, 2))
fw.temp = 12.0; fw.run(45)
check("... 12.0 C: still open (stock hysteresis 5.1 / 12.9 C)", fw.pos_pm(), 1000)
fw.temp = 13.0; fw.run(45)
check("... 13.0 C: closed again", (fw.pos_pm(), fw.st8("mode")), (0, 9))

# ---------------- v5: control temperature (DP 141) reported when it changes --------------
fw = boot(temp=26.3)
fw.run(120)
fw.reports()
fw.run(60)
check("steady: no DP 141", [r for r in fw.reports() if r[1] == 141], [])
fw.dp_write(136, 227)
fw.run(45)
r = fw.reports()
check("room sensor 22.7 C: DP 141 = 22.7 soon after", (6, 141, 227) in r, True)
fw.dp_write(136, 228); fw.run(45)
check("room +0.1 C: no DP 141", [x for x in fw.reports() if x[1] == 141], [])
fw.dp_write(136, 230); fw.run(45)
check("room 23.0 C: DP 141 = 23.0", (6, 141, 230) in fw.reports(), True)

# ---------------- v6: derivative term on the room temperature (DP 147) ------------------------
fw = boot()
check("default: params v12, Kd 10, sample 600 s", (fw.r16(SYM["av_cfg"] + 4), fw.cfg("kd"), fw.cfg("dper")), (12, 10, 600))
fw.reports()
check("DP 147 = 25 answered", (fw.dp_write(147, 25), fw.reports()), (1, [(6, 147, 25)]))
check("DP 147 = 51 rejected, current value", (fw.dp_write(147, 51), fw.reports()), (1, [(6, 147, 25)]))
fw.call(SYM["av_init_hook"]); fw.run(2)
check("after reset: Kd from 0xFA00", fw.cfg("kd"), 25)
v5rec = bytes(fw.uc.mem_read(USER, 28))
fw = AvFw(); fw.uc.mem_write(USER, v5rec + b"\xff" * 4); fw.call(SYM["av_init_hook"]); fw.run(2)
check("v5 record (no Kd): Kd from the image, rest from the record", (fw.cfg("kd"), fw.cfg("kp"), fw.cfg("dper")), (10, 12, 600))


def ramp_run(kd, room, ext=True, head=23.0):
    """room temperature (0.1 C) for each minute; returns PI demand at the end of each minute"""
    fw = boot(dict(kd=kd), temp=head if ext else room[0] / 10)
    out = []
    for r in room:
        if ext:
            fw.dp_write(136, r)
        else:
            fw.temp = r / 10
        fw.run(60, fast_ticks=50)
        out.append(fw.st("u_pm"))
    return fw, out


ramp = [190 + k // 3 for k in range(40)]                  # +0.1 C every 3 min (2 C/h)
fa, ua = ramp_run(0, ramp)
fb, ub = ramp_run(10, ramp)
check("room sensor: mode pi_external", fb.st8("mode"), 8)
check("first 20 min: no D yet", ua[:19] == ub[:19], True)
print(f"      (demand at 40 min without / with D: {ua[-1] / 10:.1f} / {ub[-1] / 10:.1f} %)")
check("room rising 2 C/h: demand lower by Kd x rise over 20-30 min (7-10 %)", 70 <= ua[-1] - ub[-1] <= 100, True)
fa, ua = ramp_run(0, [200] * 30)
fb, ub = ramp_run(10, [200] * 30)
check("steady room: same demand with and without D", ua == ub, True)
fa, ua = ramp_run(0, ramp, ext=False)
fb, ub = ramp_run(10, ramp, ext=False)
check("head sensor only: Kd has no effect", (ua == ub, fb.st8("mode")), (True, 0))


# ---------------- v7: every parameter (DP 148 write, DP 149 read / dump) -----------------------
from avsim import PARAM_FIELDS
NP, LEG = 30, {0, 1, 14, 19, 20, 22, 23, 29}
def pv(r): return [(c, d, v >> 16, v & 0xFFFF) for c, d, v in r if d == 148]
fw = boot()
defaults = [fw.cfg(f) for f in PARAM_FIELDS[:NP]]
check("index order = avsim PARAM_FIELDS = shared core (step 6, dper 24, rezero 26, comp 29)",
      (PARAM_FIELDS.index("step"), PARAM_FIELDS.index("dper"), PARAM_FIELDS.index("rezero"), PARAM_FIELDS.index("comp")), (6, 24, 26, 29))
fw.reports()
fw.dp_write(148, (6 << 16) | 30)
check("DP 148: step = 30 answered and active", (pv(fw.reports()), fw.cfg("step")), ([(6, 148, 6, 30)], 30))
fw.dp_write(148, (26 << 16) | 200)
check("rezero = 200 h (> 168): refused, current value", pv(fw.reports()), [(6, 148, 26, 24)])
fw.dp_write(148, (15 << 16) | 4000)
check("alkaline exit 4.00 V: accepted", (pv(fw.reports()), fw.cfg("bexit")), ([(6, 148, 15, 4000)], 4000))
for i in sorted(LEG):
    fw.dp_write(148, (i << 16) | ((defaults[i] + 1) & 0xFFFF))
    check(f"index {i} ({PARAM_FIELDS[i]}, own DP) refused", pv(fw.reports()), [(6, 148, i, defaults[i])])
fw.dp_write(148, (60 << 16) | 1)
check("unknown index: header (v12, 30)", pv(fw.reports()), [(6, 148, 255, (12 << 8) | NP)])
snap = bytes(fw.uc.mem_read(USER + 32, 16 + 2 * (NP + 1)))
m, n, ver, *mw = struct.unpack_from("<IHH4H", snap)
vals = struct.unpack_from("<" + "H" * (NP + 1), snap, 16)
check("snapshot at 0xFA20: TRVX, 30, v12, mask = step + alkaline exit, values, sum",
      (hex(m), n, ver, mw[0] | (mw[1] << 16), vals[6], vals[15], vals[NP]),
      (hex(0x58565254), NP, 12, (1 << 6) | (1 << 15), 30, 4000, (0x5A5A + NP + sum(mw) + sum(vals[:NP])) & 0xFFFF))
fw.call(SYM["av_init_hook"]); fw.run(2)
check("after reset: step / exit from the snapshot, Kp from its own field",
      (fw.cfg("step"), fw.cfg("bexit"), fw.cfg("kp")), (30, 4000, 12))
fw.dp_write(149, 0x10F)
check("DP 149 = 0x10F: alkaline exit back to the image default", (pv(fw.reports()), fw.cfg("bexit")), ([(6, 148, 15, 3750)], 3750))
fw.call(SYM["av_init_hook"]); fw.run(2)
check("... after reset: exit default, step still 30", (fw.cfg("bexit"), fw.cfg("step")), (3750, 30))
fw.dp_write(149, 0x1FF)
check("DP 149 = 0x1FF: all back, header", (pv(fw.reports()), fw.cfg("step")), ([(6, 148, 255, (12 << 8) | NP)], 20))
v6rec = bytes(fw.uc.mem_read(USER, 32))
fw = AvFw(); fw.uc.mem_write(USER, v6rec + b"\xff" * 64); fw.call(SYM["av_init_hook"]); fw.run(2)
check("v6 record (no snapshot): image defaults", [fw.cfg(f) for f in PARAM_FIELDS[:NP]], defaults)
fw = boot(); fw.run(30); fw.reports()
fw.dp_write(149, 16)
check("DP 149 = 16: exttmo at once", pv(fw.reports()), [(6, 148, 16, 2700)])
fw.dp_write(149, 255)
check("DP 149 = 255: header at once", pv(fw.reports()), [(6, 148, 255, (12 << 8) | NP)])
fw.run(240)
got = pv(fw.reports())
check("... then all 30 parameters, 2 per 10 s", [g[2] for g in got], list(range(NP)))
check("... with the current values", [g[3] for g in got], defaults)
fw = boot(); fw.run(30); fw.reports()
fw.call(SYM["av_all_dp_hook"]); fw.run(250)
r = fw.reports()
check("all-DP query (join / module start): reports, then header + all parameters",
      [x[2] for x in pv(r)], [255] + list(range(NP)))

# ---------------- v8: stock_thermostat (parameter 25 since v9) = the original heating branch ---------------
SIDX, M_STOCK = 25, 10
def stock_code(diff, thr):                        # stock FUN_00005a6c: setpoint - temperature, 0.1 C
    return 4 if diff >= thr + 20 else 2 if diff >= thr + 10 else 1 if diff >= thr else 0
fw = boot()
check("default: stock_thermostat 0, PI (open code 3)", (fw.cfg("stock"), fw.r8(A["code"])), (0, 3))
fw.reports()
fw.dp_write(148, (SIDX << 16) | 1)
check("DP 148: stock_thermostat = 1 answered", pv(fw.reports()), [(6, 148, SIDX, 1)])
thr = fw.r8(A["thr"])
for t, name in [(20.0, "20.0 C"), (17.0, "17.0 C"), (19.4, "19.4 C"), (20.3, "20.3 C -> 20.0"), (21.4, "21.4 C -> 21.0")]:
    fw.temp = t; fw.run(60)
    diff = max(0, fw.r16(A["setp"]) - (int(round(t * 10)) // 5) * 5)
    check(f"stock, {name}: open code of the original branch (thr {thr / 10} C), mode stock",
          (fw.r8(A["code"]), fw.st8("mode")), (stock_code(diff, thr), M_STOCK))
check("stock: temperature in 0.5 C steps again", fw.r16(A["temp"]), 210)
fw.temp = 17.0; fw.run(60)
check("stock, 17.0 C: valve fully open", fw.pos_pm(), 1000)
fw.reports(); fw.run(60)
r = {d: v for c, d, v in fw.reports()}
fw.call(SYM["av_all_dp_hook"]); fw.run(150)
r.update({d: v for c, d, v in fw.reports() if d != 148})
check("reports: position 100 %, demand 100 %, mode stock", (r.get(131), r.get(133), r.get(134)), (100, 100, M_STOCK))
fw.temp = 20.2; fw.run(60)
pos = fw.pos_pm()
check("stock, 20.2 C (-> 20.0): stock code 1, 60 %", (fw.r8(A["code"]), pos), (1, 600))
fw.dp_write(148, (SIDX << 16) | 0); fw.run(5)
integ = fw.st("integ") // 1000
check("back to PI: open code 3, mode pi, temperature in 0.1 C again", (fw.r8(A["code"]), fw.st8("mode"), fw.r16(A["temp"])), (3, 0, 202))
check(f"... integrator from the position the stock left (bumpless): {integ} vs {(pos - 30) * 1000 // 970}",
      abs(integ - (pos - 30) * 1000 // 970) <= 15, True)
fw.run(60)
check(f"... valve continues from there plus the P term (e 0.8 C): {fw.pos_pm()} permille", 600 <= fw.pos_pm() <= 900, True)
fw = boot(dict(stock=1))
fw.dp_write(145, 30); fw.run(10)
check("stock + DP 145 window: closed, window_external", (fw.pos_pm(), fw.st8("mode")), (0, 9))
fw.dp_write(145, 0); fw.run(60)
check("window over: the original branch again", fw.st8("mode"), M_STOCK)
fw.batt_mv = 3400; fw.run(200)
check("stock + below our cut-off 3.45 V: parked at 10 % (not stock)", (fw.st8("park"), fw.st8("mode"), fw.pos_pm()), (1, 7, 100))

fw = boot()
fw.dp_write(148, (SIDX << 16) | 1); fw.run(5)
fw.call(SYM["av_init_hook"]); fw.run(30)
check("after reset: stock_thermostat set over Zigbee kept (snapshot), original branch", (fw.cfg("stock"), fw.st8("mode")), (1, M_STOCK))
snap = bytes(fw.uc.mem_read(USER + 32, 112 - 32))
check("record 112 B: 30 values + sum + 1 free slot, mask bit 25",
      (len(snap) == 16 + 2 * (NP + 2), (struct.unpack_from("<I", snap, 8)[0] >> SIDX) & 1), (True, 1))
fw.reports(); fw.dp_write(149, 0x100 + SIDX); fw.run(30)
check("DP 149 = 0x119: stock_thermostat back to the image default 0 -> PI", (pv(fw.reports())[:1], fw.cfg("stock"), fw.st8("mode")),
      ([(6, 148, SIDX, 0)], 0, 0))
fw = boot(dict(stock=1))
check("stock_thermostat = 1 in the image (tool, Tuya gateways): original branch from the start", fw.st8("mode"), M_STOCK)

# ---------------- v9: shared core numbering, v8 snapshots carried over -----------------------------------
fw = boot()
fw.reports()
fw.dp_write(148, (10 << 16) | 15)
check("DP 148 index 10 = head_comp (new on N-TRV16 in v9): 1.5 C accepted", (pv(fw.reports()), fw.cfg("hcomp")), ([(6, 148, 10, 15)], 15))
fw.dp_write(148, (27 << 16) | 20)
check("index 27 head_offset (TRV06 only): refused", (pv(fw.reports()), fw.cfg("hoff")), ([(6, 148, 27, 0)], 0))
fw.dp_write(148, (28 << 16) | 1100)
check("index 28 batt_cal: accepted", fw.cfg("bcal"), 1100)
rec = bytearray(fw.uc.mem_read(USER, 112))
# a v8 snapshot: old order, berr 10 = 5, bexit 14 = 4000, rezero 23 = 48, dper 25 = 900, stock 26 = 1
old = ["kp", "ti", "open", "max", "close", "db", "step", "interval", "big", "iinit", "berr", "boost", "bper", "park",
       "bexit", "exttmo", "refresh", "iband", "batt", "npark", "nexit", "bpark", "comp", "rezero", "kd", "dper", "stock"]
base = boot()
vals = [base.cfg(k) for k in old]
for k, v in dict(berr=5, bexit=4000, rezero=48, dper=900, stock=1).items():
    vals[old.index(k)] = v
mask = sum(1 << old.index(k) for k in ("berr", "bexit", "rezero", "dper", "stock"))
x = struct.pack("<IHH4H", 0x58565254, 27, 8, mask & 0xFFFF, mask >> 16, 0, 0) + struct.pack("<27H", *vals)
x += struct.pack("<H", (0x5A5A + 27 + (mask & 0xFFFF) + (mask >> 16) + sum(vals)) & 0xFFFF)
rec[32:32 + len(x)] = x
fw = AvFw(); fw.uc.mem_write(USER, bytes(rec) + b"\xff" * 16); fw.call(SYM["av_init_hook"]); fw.run(30)
check("v8 snapshot mapped to the shared numbering: berr 5, bexit 4000, rezero 48, dper 900, stock 1",
      [fw.cfg(k) for k in ("berr", "bexit", "rezero", "dper", "stock")], [5, 4000, 48, 900, 1])
check("... the original branch (stock_thermostat from the old snapshot)", fw.st8("mode"), M_STOCK)

# ---------------- v12: one version on every head; a v9 snapshot (same numbering) is taken as it is ----------
base = boot()
cur = ["kp", "ti", "open", "max", "close", "db", "step", "interval", "big", "iinit", "hcomp", "berr", "boost", "bper",
       "park", "bexit", "exttmo", "refresh", "iband", "batt", "npark", "nexit", "bpark", "kd", "dper", "stock", "rezero",
       "hoff", "bcal", "comp"]
vals = [base.cfg(k) for k in cur]
for k, v in dict(berr=6, rezero=36, bcal=1050, dper=1200).items():
    vals[cur.index(k)] = v
mask = sum(1 << cur.index(k) for k in ("berr", "rezero", "bcal", "dper"))
x = struct.pack("<IHH4H", 0x58565254, 30, 9, mask & 0xFFFF, mask >> 16, 0, 0) + struct.pack("<30H", *vals)
x += struct.pack("<H", (0x5A5A + 30 + (mask & 0xFFFF) + (mask >> 16) + sum(vals)) & 0xFFFF)
rec[32:32 + len(x)] = x
fw = AvFw(); fw.uc.mem_write(USER, bytes(rec) + b"\xff" * 16); fw.call(SYM["av_init_hook"]); fw.run(30)
check("v9 snapshot (shared numbering) taken unchanged by v12: berr 6, rezero 36, bcal 1050, dper 1200",
      [fw.cfg(k) for k in ("berr", "rezero", "bcal", "dper")], [6, 36, 1050, 1200])

print("\nFAILURES:", fails)
raise SystemExit(1 if fails else 0)
