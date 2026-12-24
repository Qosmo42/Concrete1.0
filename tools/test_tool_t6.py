#!/usr/bin/env python3
"""Offline checks of sea802_tool.py with the AVATTO TRV06 profile (needs trv06/stock/trv06_dump.bin)."""
import os, struct, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import sea802_tool as T  # noqa: E402

FAIL = 0


def check(name, got, exp=True):
    global FAIL
    ok = got == exp
    FAIL += not ok
    print(f"{'OK ' if ok else 'BAD'} {name}" + ("" if ok else f": got {got!r} expected {exp!r}"))


ST = open(os.path.join(HERE, "..", "trv06", "stock", "trv06_dump.bin"), "rb").read()
check("payload of the TRV06 patch embedded, v12", T.PATCHES["trv06"] is not None and T.PATCHES["trv06"]["version"], 12)
check("TRV06 dump recognised (read as hc32l130)", T.detect_profile(ST), "trv06")
T.set_profile("trv06")
a = T.analyze(ST)
check("state stock", a["state"], "stock")
V = T.build_target(ST, "install")
check("install: current", T.analyze(V)["state"], "current")
check("install: bootloader 0x0000..0x0FFF unchanged", V[:0x1000], ST[:0x1000])
check("install: 0x7E00.. (settings, OTA area, chip signature 0xF000, OTA flag 0xF200) unchanged", V[0x7E00:], ST[0x7E00:])
check("install: stock data-init sector 0x5800 unchanged", V[0x5800:0x5A00], ST[0x5800:0x5A00])
steps = T.plan_steps(ST, V)
secs = sorted(x for s in steps for x in s["sectors"])
check("written sectors only below 0x7E00", all(x < 0x7E00 for x in secs), True)
check("order: patch code first, then hooks", [s["name"] for s in steps], ["kod łatki", "haki → docelowe"])
check("restore stock = dump", T.build_target(V, "restore_stock"), ST)
D = T.default_params()
check("defaults: stock_thermostat 0, head offset 3.0 C, cut-off 2.00 V, rezero 24 h",
      (D["stock"], D["hoff"], D["bpark"], D["rezero"]), (0, 30, 2000, 24))
V2 = T.build_target(ST, "install", {"stock": 1, "park": 0, "bpark": 2100})
p = T.params_of(V2)["values"]
check("overrides at flashing: stock 1, park 0, cut-off 2.10 V", (p["stock"], p["park"], p["bpark"]), (1, 0, 2100))
# a record written by the head: patch settings + stock settings block at +128 kept on re-install with user_set
img = bytearray(V)
rec = bytearray(b"\xff" * 512)
kp, ti, park = 12, 150, 100
struct.pack_into("<IHHHH", rec, 0, T.U_MAGIC, kp, ti, park, (0x5A5A + kp + ti + park) & 0xFFFF)
rec[128:132] = b"T6SB"
img[0x7E00:0x8000] = rec
V3 = T.build_target(bytes(img), "install", {"park": 200}, user_set={"park_pm": 200})
check("re-install with a new park opening: head settings block at 0x7E80 kept", V3[0x7E80:0x8000], bytes(img[0x7E80:0x8000]))
check("... record updated (park 20 %)", T.user_cfg(V3)["park_pm"], 200)
other = bytearray(ST)
other[0x4E10:0x4E15] = b"1.0.1"
check("TRV06 with another firmware: read only", T.analyze(bytes(other))["state"], "unknown")
# v2: shared numbering; a v1 snapshot (26 hoff, 27 bcal, 28 rezero) read and rewritten in it
check("shared table: 30 fields, rezero 26, hoff 27 (0..60), bcal 28, comp 29 not used here",
      (len(T.FIELDS), T.field_index("rezero"), T.FIELDS[27][1:5], T.field_index("bcal"), T.FIELDS[29][3:5]),
      (30, 26, ("hoff", True, 0, 60), 28, (0, 0)))
img = bytearray(V)
struct.pack_into("<IHHHH", img, 0x7E00, T.U_MAGIC, 12, 150, 100, (0x5A5A + 12 + 150 + 100) & 0xFFFF)
v1 = [D[f[1]] & 0xFFFF for f in T.FIELDS[:26]] + [20, 1100, 12]
sn1 = {"n": 29, "ver": 1, "mask": (1 << 26) | (1 << 27) | (1 << 28), "vals": v1}
b = T.snapshot_bytes(sn1); img[0x7E20:0x7E20 + len(b)] = b
check("TRV06 v1 snapshot in the shared order", T.snapshot_of(bytes(img))["params"], {"hoff": 20, "bcal": 1100, "rezero": 12})
V4 = T.build_target(bytes(img), "install", {})
x = T.snapshot_of(V4)
check("... written back as v12 with the same settings", (x["ver_read"], x["params"]), (12, {"hoff": 20, "bcal": 1100, "rezero": 12}))
ram = bytearray(0x2000)
st = T.PATCH["sym"]["state"] - 0x20000000
struct.pack_into("<I", ram, st, T.S_MAGIC)
for k, v in dict(integ=230000, u_pm=250, err_dc=5, tctrl_dc=205, cmd_pm=273, moves=12, mode=8, mv=2810, raw_ntc=235,
                 pos=273, stroke_ms=41000).items():
    o, fmt = T.PATCH["off"][k]
    struct.pack_into(fmt, ram, st + o, v)
cfg = T.PATCH["sym"]["cfg"] - 0x20000000
struct.pack_into("<IH" + "H" * len(T.FIELDS), ram, cfg, T.P_MAGIC, 2, *[D[f[1]] & 0xFFFF for f in T.FIELDS])
lk = T.PATCH["sym"]["link"] - 0x20000000
o, fmt = T.PATCH["off"]["ext_temp"]; struct.pack_into(fmt, ram, lk + o, 205)
o, fmt = T.PATCH["off"]["ext_valid"]; struct.pack_into(fmt, ram, lk + o, 1)
live = T.decode_live_t6(bytes(ram), T.analyze(V))
pt = live["patch"]
check("live decode TRV06 (offsets from the build)", (live["pos_pct"], live["batt_mv"], pt["mode"], pt["demand_pct"],
                                                     pt["valve_pct"], pt["ext_temp"], pt["rezero_h"], pt["head_raw"]),
      (27, 2810, "PI, czujnik zewn.", 25.0, 27, 20.5, 24, 23.5))
print("FAILURES:", FAIL)
