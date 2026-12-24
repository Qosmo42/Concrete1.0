#!/usr/bin/env python3
"""v11 tests: stock_thermostat (parameter 25 over DP 148) - the original regulator FUN_0000a07c runs again,
battery park (our cut-off and park opening), reports and the external window stay ours."""
import struct
from sim import Fw, Plant, run, PATCH_IMG, STOCK_IMG, REG_ADDR, STROKE
from testlib import step, parse, inject, SYM, check, A_TGT, stf
import testlib

ST = SYM["trv_state"]
IDX = 25
MODE_PI, MODE_STOCK, MODE_PARK, MODE_WINDOW_EXT = 0, 10, 7, 9
PARK = 100                                   # default park opening 10 % of the stroke (1000)


def write_dp(fw, dp, value, seq=0x61):
    fw.tx.clear()
    inject(fw, 0, seq, dp, 2, value)
    fw.call_at(SYM["trv_rx_hook"])
    return [(parse(f)["cmd"], parse(f)["dp"], parse(f)["val"]) for f in fw.tx]


def mode(fw): return stf(fw, "mode")
def integ(fw): return stf(fw, "integ")
def cmd_pos(fw): return stf(fw, "cmd_pm")              # stroke 1000 in the emulator
def cfg(fw, i): return struct.unpack_from("<H", fw.uc.mem_read(SYM["trv_cfg"] + 6 + 2 * i, 2))[0]


fw = Fw(PATCH_IMG, REG_ADDR, {})
step(fw, 205, 210, now=0, event=1)
check("default: stock_thermostat 0, PI", (cfg(fw, IDX), mode(fw)), (0, MODE_PI))
check("DP 148: stock_thermostat = 1 answered", write_dp(fw, 148, (IDX << 16) | 1), [(5, 148, (IDX << 16) | 1)])
step(fw, 205, 210, now=30)
check("regulator_mode = stock (10)", mode(fw), MODE_STOCK)
check("value 2: refused (0/1 only)", write_dp(fw, 148, (IDX << 16) | 2), [(5, 148, (IDX << 16) | 1)])

# ---------------- closed loop: identical to the stock image -----------------------------------------
for pk in [dict(), dict(x0=0.05), dict(x0=0.30, w=0.25)]:
    lp, mvp, trp = run(Fw(PATCH_IMG, REG_ADDR, dict(stock_thermostat=1)), Plant(**pk), days=2)
    ls, mvs, trs = run(Fw(STOCK_IMG, 0xA07C), Plant(**pk), days=2)
    same = [a[4] for a in lp] == [b[4] for b in ls]
    check(f"2 days closed loop {pk or 'base'}: same valve positions as the stock firmware ({mvs} moves)",
          (same, mvp, trp), (True, mvs, trs))

# ---------------- battery: our park, not the stock 100 % ---------------------------------------------
fw = Fw(PATCH_IMG, REG_ADDR, dict(stock_thermostat=1, batt_park_mv=2400))
r = [step(fw, 200, 210, now=30 * k, batt=0, mv=2380) for k in range(1, 5)]
check("stock + 4 readings below our cut-off 2.40 V: parked at 10 %", (r[-1], mode(fw)), (PARK, MODE_PARK))
r = step(fw, 150, 250, now=200, batt=0, mv=2600, event=1)
check("fresh cells: the original regulator again", mode(fw), MODE_STOCK)

fs = Fw(STOCK_IMG, 0xA07C)
s100 = step(fs, 230, 210, now=30, batt=2, mv=2100)
fw = Fw(PATCH_IMG, REG_ADDR, dict(stock_thermostat=1, batt_park_mv=2000))
p = step(fw, 230, 210, now=30, batt=2, mv=2100)
check("stock firmware at its critical level (2.10 V, room too warm): forced 100 %", s100, STROKE)
check("stock_thermostat, cut-off lowered to 2.00 V: no forced 100 %, valve closed as the room needs", (p, mode(fw)), (0, MODE_STOCK))
check("... stock critical level kept for the rest of the firmware", fw.uc.mem_read(testlib.A_BATT, 1)[0], 2)

# ---------------- reports follow the original regulator ---------------------------------------------
fw = Fw(PATCH_IMG, REG_ADDR, dict(stock_thermostat=1))
fw.tx.clear()
tgt = [step(fw, 180, 210, now=30 * k, net=1, event=(k == 1)) for k in range(1, 12)][-1]
rep = {parse(f)["dp"]: parse(f)["val"] for f in fw.tx}
check("cold room: the original regulator opens", tgt > 0, True)
check("DP 131 position = the stock target, DP 134 = stock",
      (rep.get(131), rep.get(134)), (round(tgt * 100 / STROKE), MODE_STOCK))

# ---------------- back to the PI: from the position the stock left ---------------------------------
pos = fw.r16(A_TGT)
write_dp(fw, 148, (IDX << 16) | 0)
step(fw, 208, 210, now=400)
u0 = integ(fw) // 1000
exp = (pos - 30) * 1000 // (1000 - 30)
check("back to PI: mode pi, integrator from the stock position (bumpless)", (mode(fw), abs(u0 - exp) <= 1), (MODE_PI, True))

# ---------------- external window (DP 145) still closes ------------------------------------------------
fw = Fw(PATCH_IMG, REG_ADDR, dict(stock_thermostat=1))
[step(fw, 180, 210, now=30 * k, event=(k == 1)) for k in range(1, 4)]
write_dp(fw, 145, 30)
t = step(fw, 180, 210, now=150)
check("stock + DP 145 window: closed, window_external", (t, mode(fw)), (0, MODE_WINDOW_EXT))
write_dp(fw, 145, 0)
step(fw, 180, 210, now=180)
check("window over: the original regulator again", mode(fw), MODE_STOCK)

# ---------------- kept across a reset (snapshot) ------------------------------------------------------
fw = Fw(PATCH_IMG, REG_ADDR, {})
step(fw, 205, 210, now=0, event=1)
write_dp(fw, 148, (IDX << 16) | 1)
fw.uc.mem_write(0x20001f00, b"\x00" * 0x100)
step(fw, 205, 210, now=0, event=1)
check("after reset: still the original regulator", (cfg(fw, IDX), mode(fw)), (1, MODE_STOCK))

print(f"FAILURES: {testlib.fails}")
