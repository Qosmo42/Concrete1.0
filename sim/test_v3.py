#!/usr/bin/env python3
"""v3 tests: NiMH cells (percentage curve, park/exit thresholds), DP 142, user settings format v3 and v2 compatibility."""
import struct
from sim import Fw, PATCH_IMG, REG_ADDR, STROKE
import testlib
from testlib import step, parse, inject, SYM, A_NET, check

USER = 0xF800
BT_OFF = 6 + 2 * 19            # trv_params_t.batt_type inside trv_cfg


def reset_ram(fw):
    fw.uc.mem_write(0x20001f00, b"\x00" * 0x80)


def cfg_u16(fw, off):
    return struct.unpack_from("<H", fw.uc.mem_read(SYM["trv_cfg"] + off, 2))[0]


def reports(fw, mv, cycles=6, **kw):
    fw.tx.clear()
    for k in range(cycles):
        step(fw, 205, 210, now=30 * (k + 1), net=1, mv=mv, **kw)
    return {parse(f)["dp"]: parse(f)["val"] for f in fw.tx}


# ---------------- battery type and percentage ------------------------------
fw = Fw(PATCH_IMG, REG_ADDR)
step(fw, 205, 210, now=0, event=1)
d = reports(fw, 2900)
check("default: DP142 = 0 (alkaline), DP140 alkaline curve", (d[142], d[140]), (0, (2900 - 2150) * 100 // 850))
for mv, pct in [(2300, 0), (2350, 7), (2440, 27), (2510, 50), (2600, 80), (2740, 97), (2780, 100), (2900, 100)]:
    fw = Fw(PATCH_IMG, REG_ADDR, dict(batt_type=1))
    step(fw, 205, 210, now=0, event=1)
    check(f"NiMH: {mv} mV -> {pct} %", reports(fw, mv)[140], pct)

# ---------------- NiMH park thresholds --------------------------------------
fw = Fw(PATCH_IMG, REG_ADDR, dict(batt_type=1))
step(fw, 200, 210, now=0, event=1)
r = [step(fw, 200, 210, now=30 * k, batt=0, mv=2280) for k in range(1, 4)]
check("NiMH: 3 readings < 2300 mV -> not yet parked", r[-1] != STROKE // 10, True)
check("NiMH: 4th reading -> parked at 10 %", step(fw, 200, 210, now=120, batt=0, mv=2280), STROKE // 10)
check("NiMH: 2550 mV (rested, still not charged) -> stays parked", step(fw, 150, 250, now=150, batt=0, mv=2550, event=1), STROKE // 10)
r = step(fw, 150, 250, now=180, batt=0, mv=2620, event=1)
check("NiMH: 2620 mV (charged cells) -> PI again", r > STROKE // 10, True)
fw = Fw(PATCH_IMG, REG_ADDR, dict(batt_type=1))
step(fw, 200, 210, now=0, event=1)
r = [step(fw, 200, 210, now=30 * k, batt=0, mv=0) for k in range(1, 8)]
check("NiMH: 0 mV (not measured yet) never parks", STROKE // 10 in r and all(x == STROKE // 10 for x in r[-3:]), False)
fw = Fw(PATCH_IMG, REG_ADDR, dict(batt_type=1))
step(fw, 200, 210, now=0, event=1)
r = [step(fw, 200, 210, now=30 * k, batt=0, mv=2280 if k % 2 else 2350) for k in range(1, 10)]
check("NiMH: alternating readings do not park (needs 4 in a row)", STROKE // 10 in r, False)
fw = Fw(PATCH_IMG, REG_ADDR)
step(fw, 200, 210, now=0, event=1)
r = [step(fw, 200, 210, now=30 * k, batt=0, mv=2180) for k in range(1, 7)]
check("alkaline: 2180 mV without stock level 2 -> no park (stock decides)", STROKE // 10 in r, False)
fw = Fw(PATCH_IMG, REG_ADDR, dict(batt_type=1))
step(fw, 200, 210, now=0, event=1)
r = [step(fw, 200, 210, now=30 * k, batt=0, mv=2350) for k in range(1, 7)]
check("NiMH: 2350 mV (~7 %) keeps regulating", STROKE // 10 in r, False)
fw = Fw(PATCH_IMG, REG_ADDR, dict(batt_type=1))
step(fw, 200, 210, now=0, event=1)
check("NiMH: stock level 2 still parks at once", step(fw, 200, 210, now=30, batt=2, mv=2140), STROKE // 10)
fw = Fw(PATCH_IMG, REG_ADDR, dict(batt_type=1, batt_park_pm=0))
step(fw, 200, 210, now=0, event=1)
[step(fw, 200, 210, now=30 * k, mv=2250) for k in range(1, 5)]
check("NiMH: park position configurable (0 % = closed)", step(fw, 200, 210, now=150, mv=2250), 0)

# ---------------- DP 142 write, persistence, settings format ---------------
fw = Fw(PATCH_IMG, REG_ADDR)
fw.w8(A_NET, 1); step(fw, 205, 210, now=0, event=1)
fw.tx.clear()
inject(fw, 2, 0x0052, 142, 2, 1)
fw.call_at(SYM["trv_rx_hook"])
check("rx: DP142 = 1 answered", [(parse(f)["cmd"], parse(f)["dp"], parse(f)["val"]) for f in fw.tx], [(5, 142, 1)])
rec = bytes(fw.uc.mem_read(USER, 16))
magic, kp, ti, park, s1, bt, s3 = struct.unpack("<IHHHHHH", rec)
check("rx: record v3 written", (hex(magic), kp, ti, park, bt), ("0x55565254", 12, 150, 100, 1))
check("rx: v2-compatible checksum", s1, (0x5A5A + kp + ti + park) & 0xFFFF)
check("rx: v3 checksum", s3, (0xA5A5 + kp + ti + park + bt) & 0xFFFF)
d = reports(fw, 2900, cycles=2)                     # same voltage: only the type change can trigger DP140
check("rx: battery % re-sent with the NiMH curve right away", d.get(140), 100)   # 2900 mV: above the top point
fw.tx.clear()
inject(fw, 3, 0x0053, 142, 2, 2)
fw.call_at(SYM["trv_rx_hook"])
check("rx: invalid DP142 value rejected, current echoed", parse(fw.tx[0])["val"], 1)
reset_ram(fw); step(fw, 205, 210, now=0, event=1)
check("persist: battery type after reset", cfg_u16(fw, BT_OFF), 1)

fw = Fw(PATCH_IMG, REG_ADDR)
old = struct.pack("<IHHHH", 0x55565254, 20, 200, 150, (0x5A5A + 20 + 200 + 150) & 0xFFFF) + b"\xff" * 4
fw.uc.mem_write(USER, old)
reset_ram(fw); step(fw, 205, 210, now=0, event=1)
check("compat: v2 record -> kp/ti/park applied, battery type from image",
      (cfg_u16(fw, 6), cfg_u16(fw, 8), cfg_u16(fw, 6 + 2 * 14), cfg_u16(fw, BT_OFF)), (20, 200, 150, 0))
fw = Fw(PATCH_IMG, REG_ADDR, dict(batt_type=1))
fw.uc.mem_write(USER, old)
reset_ram(fw); step(fw, 205, 210, now=0, event=1)
check("compat: v2 record keeps image NiMH setting", cfg_u16(fw, BT_OFF), 1)
fw = Fw(PATCH_IMG, REG_ADDR)
bad = struct.pack("<IHHHHHH", 0x55565254, 20, 200, 150, (0x5A5A + 370) & 0xFFFF, 1, 0x1234)
fw.uc.mem_write(USER, bad)
reset_ram(fw); step(fw, 205, 210, now=0, event=1)
check("compat: bad v3 checksum -> battery type ignored, rest applied", (cfg_u16(fw, 6), cfg_u16(fw, BT_OFF)), (20, 0))

print("\nFAILURES:", testlib.fails)
raise SystemExit(1 if testlib.fails else 0)
