#!/usr/bin/env python3
"""v4 tests: cut-off voltage per cell type (DP 143), exit hysteresis, user settings record v4 and v3 compatibility."""
import struct
from sim import Fw, PATCH_IMG, REG_ADDR, STROKE
import testlib
from testlib import step, parse, inject, SYM, A_NET, check

USER = 0xF800
OFF = {name: 6 + 2 * i for i, name in enumerate(
    ["kp", "ti", "open", "max", "close", "db", "step", "interval", "big", "iinit", "comp", "berr", "boost", "bper",
     "park", "bexit", "exttmo", "refresh", "iband", "batt", "npark", "nexit", "bpark"])}
PARK = STROKE // 10


def reset_ram(fw):
    fw.uc.mem_write(0x20001f00, b"\x00" * 0x80)


def cfg(fw, short):
    return struct.unpack_from("<H", fw.uc.mem_read(SYM["trv_cfg"] + OFF[short], 2))[0]


def write_dp(fw, dp, value, slot=0, seq=0x60):
    fw.tx.clear()
    inject(fw, slot, seq, dp, 2, value)
    fw.call_at(SYM["trv_rx_hook"])
    return [(parse(f)["cmd"], parse(f)["dp"], parse(f)["val"]) for f in fw.tx]


def reports(fw, mv=2900, cycles=6, t0=0):
    fw.tx.clear()
    for k in range(cycles):
        step(fw, 205, 210, now=t0 + 30 * (k + 1), net=1, mv=mv)
    return {parse(f)["dp"]: parse(f)["val"] for f in fw.tx}


def record(fw):
    return struct.unpack("<IHHHHHHHHHH", bytes(fw.uc.mem_read(USER, 24)))


def boot(img_params=None):
    fw = Fw(PATCH_IMG, REG_ADDR, img_params or {})
    fw.w8(A_NET, 1)
    step(fw, 205, 210, now=0, event=1, net=1)
    return fw


# ---------------- defaults and reports ---------------------------------------
fw = boot()
check("default: params v12, alkaline cut-off 2150 mV, exit 2300 mV",
      (struct.unpack_from("<H", fw.uc.mem_read(SYM["trv_cfg"] + 4, 2))[0], cfg(fw, "bpark"), cfg(fw, "bexit")), (12, 2150, 2300))
check("default: DP143 reports the alkaline cut-off", reports(fw).get(143), 2150)
fw = boot(dict(batt_type=1))
check("NiMH image: DP143 reports the NiMH cut-off", reports(fw).get(143), 2300)

# ---------------- alkaline with a raised cut-off -------------------------------
fw = Fw(PATCH_IMG, REG_ADDR, dict(batt_park_mv=2400))
step(fw, 200, 210, now=0, event=1)
r = [step(fw, 200, 210, now=30 * k, batt=0, mv=2380) for k in range(1, 4)]
check("alk 2.40 V: 3 readings below -> not parked yet", PARK in r, False)
check("alk 2.40 V: 4th reading below -> parked (stock level still 0)", step(fw, 200, 210, now=120, batt=0, mv=2380), PARK)
check("alk 2.40 V: 2540 mV < cut + 150 -> stays parked", step(fw, 150, 250, now=150, batt=0, mv=2540, event=1), PARK)
r = step(fw, 150, 250, now=180, batt=0, mv=2560, event=1)
check("alk 2.40 V: 2560 mV >= cut + 150 -> PI again", r > PARK, True)
fw = Fw(PATCH_IMG, REG_ADDR, dict(batt_park_mv=2400))
step(fw, 200, 210, now=0, event=1)
r = [step(fw, 200, 210, now=30 * k, batt=0, mv=2410) for k in range(1, 7)]
check("alk 2.40 V: 2410 mV keeps regulating", PARK in r, False)
fw = Fw(PATCH_IMG, REG_ADDR)
step(fw, 200, 210, now=0, event=1)
r = [step(fw, 200, 210, now=30 * k, batt=0, mv=2140) for k in range(1, 5)]
check("alk default: 4 readings < 2150 mV park even if stock level lags", r[-1], PARK)
check("alk default: 2290 mV (below exit 2300) stays parked", step(fw, 150, 250, now=150, batt=1, mv=2290, event=1), PARK)
fw = Fw(PATCH_IMG, REG_ADDR, dict(batt_park_mv=2150, batt_exit_mv=2700))
step(fw, 200, 210, now=0, event=1)
step(fw, 200, 210, now=30, batt=2, mv=2140)
check("explicit exit above the margin is kept (2.70 V)", step(fw, 150, 250, now=60, mv=2650, event=1), PARK)

# ---------------- cut-off below the stock critical level (2.00..2.10 V) -------
fw = Fw(PATCH_IMG, REG_ADDR, dict(batt_park_mv=2000))
step(fw, 200, 210, now=0, event=1)
r = [step(fw, 200, 210, now=30 * k, batt=2, mv=2100) for k in range(1, 7)]
check("alk 2.00 V: stock level 2 at 2100 mV ignored, keeps regulating", PARK in r, False)
r = [step(fw, 200, 210, now=200 + 30 * k, batt=2, mv=1990) for k in range(1, 5)]
check("alk 2.00 V: 4 readings < 2000 mV -> parked", r[-1], PARK)
check("alk 2.00 V: 2200 mV (exit = bexit 2300) -> stays parked", step(fw, 150, 250, now=400, batt=1, mv=2200, event=1), PARK)
r = step(fw, 150, 250, now=430, batt=0, mv=2950, event=1)
check("alk 2.00 V: new batteries -> PI again", r > PARK, True)
fw = Fw(PATCH_IMG, REG_ADDR, dict(batt_park_mv=2000, batt_exit_mv=2100))
step(fw, 200, 210, now=0, event=1)
[step(fw, 200, 210, now=30 * k, batt=2, mv=1990) for k in range(1, 5)]
r = step(fw, 150, 250, now=150, batt=2, mv=2160, event=1)
check("alk 2.00 V, bexit 2100: exit at cut + 150 = 2150 even while stock still says level 2", r > PARK, True)
fw = Fw(PATCH_IMG, REG_ADDR, dict(batt_type=1, nimh_park_mv=2100))
step(fw, 200, 210, now=0, event=1)
r = [step(fw, 200, 210, now=30 * k, batt=2, mv=2120) for k in range(1, 7)]
check("NiMH 2.10 V: stock level 2 ignored above the cut-off", PARK in r, False)
fw = Fw(PATCH_IMG, REG_ADDR, dict(batt_park_mv=2150))
step(fw, 200, 210, now=0, event=1)
check("alk 2.15 V: stock level 2 still parks at once (old behaviour)", step(fw, 200, 210, now=30, batt=2, mv=2149), PARK)

# ---------------- battery % counted from the cut-off ----------------------------
def pct(params, mv):
    fw = Fw(PATCH_IMG, REG_ADDR, params)
    step(fw, 205, 210, now=0, event=1)
    return reports(fw, mv).get(140)


for prm, mv, exp in [({}, 2900, (2900 - 2150) * 100 // 850),            # default alkaline: old scale
                     (dict(batt_park_mv=2000), 2500, 50), (dict(batt_park_mv=2000), 2000, 0),
                     (dict(batt_park_mv=2400), 2700, 50), (dict(batt_park_mv=2400), 2400, 0),
                     (dict(batt_park_mv=2400), 2390, 0), (dict(batt_park_mv=2400), 3100, 100),
                     (dict(batt_type=1), 2600, 80),                       # default NiMH: old curve
                     (dict(batt_type=1, nimh_park_mv=2400), 2400, 0), (dict(batt_type=1, nimh_park_mv=2400), 2600, 76),
                     (dict(batt_type=1, nimh_park_mv=2000), 2300, 3), (dict(batt_type=1, nimh_park_mv=2000), 2780, 100),
                     (dict(batt_type=1, nimh_park_mv=2600), 2700, 75)]:
    check(f"battery %: {prm or 'default'} at {mv} mV -> {exp} %", pct(prm, mv), exp)
fw = boot()
reports(fw, mv=2575, cycles=6)
write_dp(fw, 143, 2400)
check("DP143 change re-sends battery % at once (same voltage)", reports(fw, mv=2575, cycles=2, t0=200).get(140),
      (2575 - 2400) * 100 // 600)

# ---------------- DP 143 writes ---------------------------------------------
fw = boot()
check("rx: 2333 mV -> rounded to 2350, answered with cmd 05", write_dp(fw, 143, 2333), [(5, 143, 2350)])
check("rx: alkaline cut-off changed, NiMH untouched", (cfg(fw, "bpark"), cfg(fw, "npark")), (2350, 2300))
m, kp, ti, park, s1, bt, s3, ca, cn, s4, rsv = record(fw)
check("rx: record v4 written", (hex(m), kp, ti, park, bt, ca, cn, rsv), ("0x55565254", 12, 150, 100, 0, 2350, 2300, 0xFFFF))
check("rx: record checksums v2/v3/v4",
      (s1, s3, s4), ((0x5A5A + kp + ti + park) & 0xFFFF, (0xA5A5 + kp + ti + park + bt) & 0xFFFF,
                     (0x5AA5 + kp + ti + park + bt + ca + cn) & 0xFFFF))
for v, exp in [(2174, 2150), (2175, 2200), (2000, 2000), (2024, 2000), (2600, 2600)]:
    check(f"rx: {v} mV -> {exp}", write_dp(fw, 143, v)[0][2], exp)
n = len(fw.flash_writes)
for v in (1999, 2601, 0, -5):
    check(f"rx: {v} mV out of range -> current value echoed", write_dp(fw, 143, v)[0][2], 2600)
check("rx: rejected values do not write flash", len(fw.flash_writes), n)
write_dp(fw, 143, 2600)
check("rx: same value again -> no flash write", len(fw.flash_writes), n)

# per cell type
fw = boot()
reports(fw, cycles=6)                              # flush the full report after joining
write_dp(fw, 143, 2250)
write_dp(fw, 142, 1)
d = reports(fw, cycles=2, t0=200)
check("type change -> DP143 re-reported with the NiMH value", d.get(143), 2300)
check("NiMH: DP143 = 2450 sets the NiMH cut-off only", (write_dp(fw, 143, 2450), cfg(fw, "npark"), cfg(fw, "bpark")),
      ([(5, 143, 2450)], 2450, 2250))
write_dp(fw, 142, 0)
check("back to alkaline: its own value is kept", reports(fw, cycles=2, t0=300).get(143), 2250)
reset_ram(fw); step(fw, 205, 210, now=0, event=1)
check("persist: both cut-offs and type after reset", (cfg(fw, "bpark"), cfg(fw, "npark"), cfg(fw, "batt")), (2250, 2450, 0))
fw2 = Fw(PATCH_IMG, REG_ADDR, dict(batt_type=1))
fw2.uc.mem_write(USER, bytes(fw.uc.mem_read(USER, 24)))
step(fw2, 200, 210, now=0, event=1)
write_dp(fw2, 142, 1)
r = [step(fw2, 200, 210, now=30 * k, mv=2440) for k in range(1, 5)]
check("NiMH cut-off from the record (2.45 V) is used for parking", r[-1], PARK)

# ---------------- record compatibility ------------------------------------
def with_record(rec, params=None):
    fw = Fw(PATCH_IMG, REG_ADDR, params or {})
    fw.uc.mem_write(USER, rec + b"\xff" * (24 - len(rec)))
    reset_ram(fw); step(fw, 205, 210, now=0, event=1)
    return fw


v3 = struct.pack("<IHHHHHH", 0x55565254, 20, 200, 150, (0x5A5A + 370) & 0xFFFF, 1, (0xA5A5 + 370 + 1) & 0xFFFF)
fw = with_record(v3, dict(batt_park_mv=2300))
check("compat: v3 record -> kp/type applied, cut-offs from image",
      (cfg(fw, "kp"), cfg(fw, "batt"), cfg(fw, "bpark"), cfg(fw, "npark")), (20, 1, 2300, 2300))
bad4 = v3 + struct.pack("<HHHH", 2500, 2500, 0x1234, 0xFFFF)
fw = with_record(bad4)
check("compat: bad v4 checksum -> cut-offs ignored, v3 fields applied", (cfg(fw, "batt"), cfg(fw, "bpark"), cfg(fw, "npark")),
      (1, 2150, 2300))
oor = v3 + struct.pack("<HHHH", 1950, 2550, (0x5AA5 + 370 + 1 + 1950 + 2550) & 0xFFFF, 0xFFFF)
fw = with_record(oor)
check("compat: out-of-range cut-off in a valid record ignored, the other one applied",
      (cfg(fw, "bpark"), cfg(fw, "npark")), (2150, 2550))

print("\nFAILURES:", testlib.fails)
raise SystemExit(1 if testlib.fails else 0)
