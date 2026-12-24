#!/usr/bin/env python3
"""Checks of the TRV06 patch on the emulated image (stock code + hooks). Prints [OK ]/[BAD] lines."""
import os, struct, sys, tempfile
from t6sim import T6, A, SYM, USER, STOCK_IMG

fails = 0


def check(name, got, exp):
    global fails
    ok = got == exp
    fails += not ok
    print(f"[{'OK ' if ok else 'BAD'}] {name}: got {got}, expected {exp}")


def near(name, got, exp, tol):
    check(f"{name} (+-{tol})", abs(got - exp) <= tol, True) if abs(got - exp) > tol else check(name, True, True)
    if abs(got - exp) > tol:
        print(f"      got {got}, expected {exp}")


def boot(params=None, temp=21.0, minutes=4, **kw):
    fw = T6(params, temp=temp, **kw)
    fw.run(minutes)
    return fw


def reboot(fw, **kw):
    """battery change: same flash (incl. 0x7E00), RAM cleared"""
    img = bytes(fw.uc.mem_read(0, 0x10000))
    f = tempfile.NamedTemporaryFile(delete=False, suffix=".bin")
    f.write(img)
    f.close()
    nf = T6(img=f.name, patched=True, temp=fw.temp, **kw)
    os.unlink(f.name)
    return nf


# ---------------- start: adaptation, temperature, first PI move -------------------------------
fw = boot(temp=21.0)
stroke = fw.st("stroke_ms")
check("adaptation: stock stroke time 41 s (40 s + stall detection)", fw.r16(A["stroke_s"]), 41)
near("adaptation: our stroke time in ms", stroke, 41000, 600)
check("temperature in 0.1 C: head 21.0 - 3.0 = 18.0, stock whole degrees 18", (fw.r16(A["temp"]), fw.st("stock_t")), (180, 180))
fw.temp = 21.37
fw.run(1)
check("21.37 C at the head: 18.3 (0.1 C, stock would show 18)", (fw.r16(A["temp"]), fw.st("stock_t")), (183, 180))
check("setpoint 25.0, 6.6 C below: valve fully open (to the stop)", (fw.st("pos"), round(fw.x, 3), fw.r8(A["endstop"])), (1000, 1.0, 1))
check("DP 3 heating = 0 (heat)", fw.r8(A["heating"]), 0)

# ---------------- positioning to 50 ms ---------------------------------------------------------
fw = boot(temp=27.0, minutes=3)                     # reads 24.0: 1.0 C under the setpoint 25.0
p = fw.st("pos")
check("PI first output (e = 1.0 C, Kp 12 %/C, integral 20 %): 3 % + 97 % x 32 % = 34 %", p, 340)
near("valve really at 34 % (time based, real stroke 40 s)", round(fw.x * 1000), 340, 15)
fw2 = boot(temp=25.0, minutes=3, stroke_s=60.0)
fw2.temp = 27.0
fw2.run(1)
near("60 s motor: position from the measured stroke, not 10 s per 25 %", round(fw2.x * 1000), fw2.st("pos"), 20)

# ---------------- calibration and head offset --------------------------------------------------
fw = boot(temp=21.0, minutes=2)
fw.dp_write(47, -1)
fw.run(1)
check("calibration -1 (stock DP 47): 17.0", fw.r16(A["temp"]), 170)
fw = boot(dict(hoff=0), temp=21.0, minutes=2)
check("head offset 0 (parameter 27): 21.0", fw.r16(A["temp"]), 210)

# ---------------- DP 148 / 149, Kp, room sensor, window -------------------------------------------
fw = boot(temp=24.0, minutes=3)
fw.w8(A["net"], 2)
fw.tx.clear()
fw.dp_write(137, 20)
check("DP 137 Kp 20 echoed", fw.reports(), [(137, 20)])
fw.dp_write(148, (7 << 16) | 600)
check("DP 148 min_interval 600 s echoed, applied", (fw.reports(), fw.cfg("interval")), ([(148, (7 << 16) | 600)], 600))
fw.dp_write(148, (0 << 16) | 30)
check("DP 148 index 0 (Kp has its own DP) refused: current value", fw.reports(), [(148, 20)])
fw.dp_write(149, 255)
check("DP 149 = 255: header v12, 30 parameters", fw.reports()[:1], [(148, (255 << 16) | (12 << 8) | 30)])
fw.dp_write(136, 195)
fw.run(1)
check("DP 136 room 19.5 C: mode pi_external, control 19.5", (fw.st("mode"), fw.st("tctrl")), (8, 195))

fw = boot(temp=24.0, minutes=3)
x0 = fw.x
fw.dp_write(145, 30)
fw.run(2)
check("DP 145 window 30 min: closed to the stop, stock window state set, mode window_external",
      (round(fw.x, 3), fw.r8(A["window"]) & 1, fw.st("mode")), (0.0, 1, 9))
fw.run(20)
check("... 22 min later still closed (stock 48 min / +3 C rules held off)", round(fw.x, 3), 0.0)
fw.dp_write(145, 0)
fw.run(2)
check("window OFF: PI back, valve open again", fw.x > 0.2, True)

# ---------------- battery ---------------------------------------------------------------------------
# The MCU runs from the cells: PA02 against AVCC is full scale, the supply comes from 1/3 AVCC vs the 1.5 V reference.
fw = boot(temp=24.0, minutes=3, batt_raw=4095, avcc_mv=2870)
check("cells = supply (PA02/AVCC full scale): voltage from 1/3 AVCC vs 1.5 V: 2.87 V (v1: always 3.30 V)",
      abs(fw.st("mv") - 2870) <= 3, True)
c = fw.sgl[-1]
check("... single conversion of channel 27 (1/3 AVCC), internal 1.5 V reference, buffer and reference on, BGR on",
      c, (27, 0, 1, 1, 1))
fw.w32(0x40002404, 0xBE01); fw.w32(0x40002408, 0x8400); fw.w32(0x40002400, 0x1)   # stock: scan, AVCC ref, IE
n0 = len(fw.sgl)
fw.run(1)
check("... stock ADC setup restored after it (CR0, CR1, BGR), conversions done meanwhile",
      (hex(fw.r32(0x40002404)), hex(fw.r32(0x40002408)), fw.r32(0x40002400), len(fw.sgl) > n0), ("0xbe01", "0x8400", 1, True))
fw.avcc_mv = 2600
fw.run(2)
check("discharged cells: 2.60 V reported", abs(fw.st("mv") - 2600) <= 3, True)
fw = boot(temp=24.0, minutes=3)
check("supply above the cells (PA02 below full scale): PA02 x AVCC / 4096 = 2900 x 3.3 V = 2.34 V",
      abs(fw.st("mv") - 2336) <= 2, True)
fw.batt_raw = 2400                                  # 1933 mV < 2.00 V cut-off
fw.run(3)
check("3 low readings: not yet parked", fw.st("park"), 0)
fw.run(2)
check("4 low readings: parked at 10 %, mode battery_park",
      (fw.st("park"), fw.st("pos"), fw.st("mode")), (1, 100, 7))
near("... valve at 10 %", round(fw.x * 1000), 100, 15)
fw.temp = 30.0
fw.run(10)
check("parked: no more moves even when warm", fw.st("pos"), 100)
fw.batt_raw = 3700                                  # fresh cells 2.98 V
fw.run(2)
check("fresh cells (>= exit 2.30 V): PI again", fw.st("park"), 0)

# ---------------- settings survive a battery change -----------------------------------------------
fw = boot(temp=24.0, minutes=3)
fw.dp_write(4, 225)                                 # stock DP 4 setpoint
fw.dp_write(7, 1, typ=1)                            # child lock
fw.dp_write(36, 1, typ=1)                           # frost protection
fw.dp_write(47, -2)
fw.dp_write(148, (6 << 16) | 30)                    # min step 3 %
fw.run(4)
nf = reboot(fw)
check("after reboot: setpoint 22.5, lock, frost, calibration -2 restored",
      (nf.r16(A["setp"]), nf.r8(A["flags"]) & 0x24, struct.unpack("b", bytes([nf.r8(A["cal"])]))[0]), (225, 0x24, -2))
check("... parameter from DP 148 restored", nf.cfg("step"), 30)
check("stock image would come back with 25.0 and nothing else", T6(img=STOCK_IMG).r16(A["setp"]), 250)

# ---------------- reports ---------------------------------------------------------------------------
fw = boot(temp=24.0, minutes=3)
fw.w8(A["net"], 3)
fw.run(1)
fw.w8(A["net"], 2)
fw.tx.clear()
fw.run(1)
rep = fw.reports()
r = dict(rep)
check("joined: our DPs reported (valve %, mode, battery %, temperature x10)",
      all(k in r for k in (131, 134, 140, 5, 132)), True)
params = sorted(set(v >> 16 for d, v in rep if d == 148))
check("... and the header + all 30 parameters in the same wake-up", params, list(range(30)) + [255])
fw.temp = 24.35
fw.run(1)
check("DP 5 sent at a 0.3 C change, in 0.1 C, in the same minute", [v for d, v in fw.reports() if d == 5], [213])

# ---------------- sleep ------------------------------------------------------------------------------
fw = boot(temp=24.0, minutes=5)
n = fw.minute()
check("idle minute: awake for one measurement only (<= 8 task calls)", n <= 8, True)

# ---------------- re-zero ------------------------------------------------------------------------------
fw = boot(dict(rezero=1), temp=23.0, minutes=3)
closes = []
for _ in range(70):
    fw.minute()
    closes.append(fw.x == 0.0)
check("re-zero after 1 h open: closed to the stop once, then open again", (any(closes), fw.x > 0.1), (True, True))

# ---------------- stock_thermostat ---------------------------------------------------------------------
fw = boot(temp=24.0, minutes=3)
fw.dp_write(148, (25 << 16) | 1)
fw.run(2)
check("stock_thermostat on: mode stock, temperature in whole degrees", (fw.st("mode"), fw.r16(A["temp"])), (10, 210))
fw.dp_write(148, (25 << 16) | 0)
fw.run(2)
check("off again: PI, 0.1 C", (fw.st("mode"), fw.r16(A["temp"])), (0, 210))

# ---------------- v2: shared parameter numbering -----------------------------------------------------
fw = boot(temp=23.0, minutes=2)
fw.dp_write(148, (27 << 16) | 25)                    # head offset 2.5 C (v1: index 26)
fw.dp_write(148, (26 << 16) | 48)                    # re-zero 48 h (v1: index 28)
fw.dp_write(148, (28 << 16) | 1050)                  # battery scale (v1: index 27)
fw.reports()
fw.run(2)
check("DP 148 on the shared indices: hoff 27, rezero 26, bcal 28", (fw.cfg("hoff"), fw.cfg("rezero"), fw.cfg("bcal")), (25, 48, 1050))
check("... head offset applied: 23.0 - 2.5 = 20.5", fw.r16(A["temp"]), 205)
fw.dp_write(148, (29 << 16) | 1)
check("sensor_comp (29, N-TRV16 only) refused here", fw.cfg("scomp"), 0)
fw2 = reboot(fw)
fw2.run(2)
check("snapshot survives a battery change", (fw2.cfg("hoff"), fw2.cfg("rezero"), fw2.cfg("bcal")), (25, 48, 1050))

# a snapshot written by v1 (26 hoff, 27 bcal, 28 rezero)
fw = boot(temp=23.0, minutes=1)
rec = bytearray(fw.uc.mem_read(USER, 0x80))
vals = [fw.cfg(k) for k in ["kp", "ti", "open", "max", "close", "db", "step", "interval", "big", "iinit", "comp", "berr",
                            "boost", "bper", "park", "bexit", "exttmo", "refresh", "iband", "batt", "npark", "nexit",
                            "bpark", "kd", "dper", "stock"]] + [15, 1100, 12]
mask = (1 << 26) | (1 << 27) | (1 << 28)
x = struct.pack("<IHH4H", 0x58565254, 29, 1, mask & 0xFFFF, mask >> 16, 0, 0) + struct.pack("<29H", *vals)
x += struct.pack("<H", (0x5A5A + 29 + (mask & 0xFFFF) + (mask >> 16) + sum(vals)) & 0xFFFF)
if rec[0:4] != struct.pack("<I", 0x55565254):          # no TRVU record yet: a minimal valid one
    rec[0:32] = struct.pack("<I3HH", 0x55565254, 12, 150, 100, (0x5A5A + 12 + 150 + 100) & 0xFFFF) + b"\xff" * 22
rec[32:32 + len(x)] = x
fw.uc.mem_write(USER, bytes(rec))
fw2 = reboot(fw)
fw2.run(1)
check("v1 snapshot carried over: hoff 1.5 C, bcal 1100, rezero 12 h", (fw2.cfg("hoff"), fw2.cfg("bcal"), fw2.cfg("rezero")), (15, 1100, 12))

# v12: a snapshot written by v2 (shared numbering already) is taken as it is
fw = boot(temp=23.0, minutes=1)
rec = bytearray(fw.uc.mem_read(USER, 0x80))
cur = ["kp", "ti", "open", "max", "close", "db", "step", "interval", "big", "iinit", "comp", "berr", "boost", "bper",
       "park", "bexit", "exttmo", "refresh", "iband", "batt", "npark", "nexit", "bpark", "kd", "dper", "stock", "rezero",
       "hoff", "bcal", "scomp"]
vals = [fw.cfg(k) for k in cur]
for k, v in dict(rezero=6, hoff=25, bcal=950).items():
    vals[cur.index(k)] = v
mask = (1 << 26) | (1 << 27) | (1 << 28)
x = struct.pack("<IHH4H", 0x58565254, 30, 2, mask & 0xFFFF, mask >> 16, 0, 0) + struct.pack("<30H", *vals)
x += struct.pack("<H", (0x5A5A + 30 + (mask & 0xFFFF) + (mask >> 16) + sum(vals)) & 0xFFFF)
if rec[0:4] != struct.pack("<I", 0x55565254):
    rec[0:32] = struct.pack("<I3HH", 0x55565254, 12, 150, 100, (0x5A5A + 12 + 150 + 100) & 0xFFFF) + b"\xff" * 22
rec[32:32 + len(x)] = x
fw.uc.mem_write(USER, bytes(rec))
fw2 = reboot(fw)
fw2.run(1)
check("v2 snapshot taken unchanged by v12: rezero 6 h, hoff 2.5 C, bcal 950", (fw2.cfg("rezero"), fw2.cfg("hoff"), fw2.cfg("bcal")), (6, 25, 950))

print("\nFAILURES:", fails)
