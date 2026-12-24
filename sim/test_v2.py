#!/usr/bin/env python3
"""v2-v4 tests: battery park, Zigbee reports, DP writes through the RX hook (patched image in Unicorn)."""
import struct
import testlib
from testlib import *  # noqa: F401,F403

# ---------------- battery park -------------------------------------------
fw = Fw(PATCH_IMG, REG_ADDR)
p0 = step(fw, 200, 210, now=0, event=1)
check("park: normal PI first", p0 > 0 and p0 != STROKE // 10, True)
check("park: enter at level 2 -> 10 %", step(fw, 200, 210, now=30, batt=2, mv=2140), STROKE // 10)
check("park: hold on big error", step(fw, 150, 250, now=60, batt=2, mv=2140, event=1), STROKE // 10)
check("park: frost 4.0 C -> open", step(fw, 40, 210, now=90, batt=2, mv=2140), STROKE)
check("park: frost band 6.0 C -> stay open", step(fw, 60, 210, now=120, batt=2, mv=2140), STROKE)
check("park: frost over 8.5 C -> back to park", step(fw, 85, 210, now=150, batt=2, mv=2140), STROKE // 10)
check("park: rested battery 2200 mV (level 1) -> stay parked", step(fw, 150, 250, now=180, batt=1, mv=2200), STROKE // 10)
check("park: mode = 7", stf(fw, "mode"), 7)
r = step(fw, 150, 250, now=210, batt=0, mv=2950, event=1)
check("park: new batteries -> PI again (opens)", r > STROKE // 10, True)
fw = Fw(PATCH_IMG, REG_ADDR)
fw.w8(A_ANTISCALE, 1); fw.w16(0x20000102, 0)
check("park: no anti-scaling exercise", step(fw, 200, 210, batt=2, mv=2100, event=1), STROKE // 10)
fw = Fw(PATCH_IMG, REG_ADDR, dict(batt_park_pm=0))
check("park: configurable (0 %)", step(fw, 200, 210, batt=2, mv=2100, event=1), 0)

# ---------------- reports --------------------------------------------------
fw = Fw(PATCH_IMG, REG_ADDR)
step(fw, 195, 210, now=0, event=1, net=0)
check("reports: nothing while offline", len(fw.tx), 0)
for k in range(1, 6):
    step(fw, 195, 210, now=30 * k, net=1)
check("reports: max 3 frames per cycle, 15 after 5 cycles", len(fw.tx), 15)
for k in range(6, 17):
    step(fw, 195, 210, now=30 * k, net=1)
allf = [parse(f) for f in fw.tx]
frames = [f for f in allf if f["dp"] != 148]
pdump = [f for f in allf if f["dp"] == 148]
check("reports: 16 regular + 31 parameter frames (dump after start) in 16 cycles", (len(frames), len(pdump)), (16, 31))
check("reports: regular ones first (dump only fills the free slots)", [f["dp"] for f in allf[:15]].count(148), 0)
check("reports: dump = header (index 255, v12, 30 params) then indices 0..29",
      [f["val"] >> 16 for f in pdump], [255] + list(range(30)))
check("reports: dump header value", pdump[0]["val"] & 0xFFFF, (12 << 8) | 30)
dps = sorted(f["dp"] for f in frames)
check("reports: DP set", dps, [3, 131, 132, 133, 134, 135, 136, 137, 138, 139, 140, 141, 142, 143, 145, 147])
d = {f["dp"]: f for f in frames}
pos = fw.r16(A_TGT)
check("reports: all cmd 0x06", {f["cmd"] for f in allf}, {6})
check("reports: heating bool", (d[3]["type"], d[3]["val"]), (1, 1 if pos else 0))
check("reports: valve %", d[131]["val"], round(pos * 100 / STROKE))
check("reports: battery mV / %", (d[132]["val"], d[140]["val"]), (2900, (2900 - 2150) * 100 // 850))
check("reports: kp/ti/park/kd", (d[137]["val"], d[138]["val"], d[139]["val"], d[147]["val"]), (12, 150, 10, 10))
check("reports: seq outside stock range", all(0x0E00 <= f["seq"] < 0x0E40 for f in allf), True)
n = len(fw.tx)
step(fw, 195, 210, now=510, net=1)
check("reports: quiet when nothing changes", len(fw.tx), n)
step(fw, 150, 210, now=510, net=1, event=1)       # big error -> valve moves
new = [parse(f)["dp"] for f in fw.tx[n:]]
check("reports: valve change reported", 131 in new and 135 in new or 131 in new, True)

# ---------------- DP writes via RX hook ------------------------------------
fw = Fw(PATCH_IMG, REG_ADDR)
fw.w8(A_NET, 1)
step(fw, 195, 210, now=0, event=1, net=1)
fw.tx.clear()
inject(fw, 0, 0x0042, 136, 2, 205)                 # external temperature 20.5 C
fw.call_at(SYM["trv_rx_hook"])
resp = [parse(f) for f in fw.tx]
check("rx: ext temp answered with cmd 05 same seq", [(r["cmd"], r["seq"], r["dp"], r["val"]) for r in resp][:1], [(5, 0x42, 136, 205)])
check("rx: slot consumed", fw.uc.mem_read(RXQ + 0x33, 1)[0], 0)
step(fw, 230, 210, now=30, net=0)                  # head says 23.0, room says 20.5
check("rx: regulator uses external temp (mode 8, tctrl 205)", (stf(fw, "mode"), stf(fw, "tctrl")), (8, 205))
step(fw, 230, 210, now=30 + 2701, net=0)
check("rx: external temp times out after 45 min", (stf(fw, "mode"), stf(fw, "tctrl")), (0, 230))
fw.tx.clear()
for k in range(5):
    step(fw, 230, 210, now=2731 + 30 * (k + 1), net=1)
ext = [(r["dp"], r["val"]) for r in map(parse, fw.tx) if r["dp"] == 136]
check("rx: timeout reported as DP136 = 0", ext[:1], [(136, 0)])
inject(fw, 6, 0x0046, 136, 2, -35)                 # -3.5 C (negative value, two's complement)
fw.tx.clear(); fw.call_at(SYM["trv_rx_hook"])
check("rx: negative ext temp accepted", [(parse(f)["dp"], parse(f)["val"]) for f in fw.tx][:1], [(136, -35)])
inject(fw, 7, 0x0047, 136, 2, 0)                   # 0 = stop using external temp
fw.tx.clear(); fw.call_at(SYM["trv_rx_hook"])
check("rx: ext temp 0 disables", [(parse(f)["dp"], parse(f)["val"]) for f in fw.tx][:1], [(136, 0)])

fw.tx.clear()
inject(fw, 3, 0x0043, 137, 2, 20)                  # Kp = 20
inject(fw, 4, 0x0044, 139, 2, 15)                  # park 15 %
fw.call_at(SYM["trv_rx_hook"])
check("rx: kp/park answered", sorted((parse(f)["dp"], parse(f)["val"]) for f in fw.tx), [(137, 20), (139, 15)])
check("rx: persisted to 0xF800", [hex(a) for a, _ in fw.flash_writes], ["0xf800", "0xf800"])
fw.tx.clear()
inject(fw, 5, 0x0045, 138, 2, 5)                   # Ti = 5 -> out of range, rejected
fw.call_at(SYM["trv_rx_hook"])
check("rx: invalid Ti rejected, current value echoed", parse(fw.tx[0])["val"], 150)
fw.tx.clear()
inject(fw, 6, 0x0046, 137, 2, 30, bad_sum=True)
fw.call_at(SYM["trv_rx_hook"])
check("rx: bad checksum ignored", (len(fw.tx), fw.uc.mem_read(RXQ + 6 * SLOT + 0x33, 1)[0]), (0, 0))

# persistence across reset (RAM cleared, cfg reloaded from 0xF800)
fw.uc.mem_write(0x20001f00, b"\x00" * 0x80)
step(fw, 200, 210, now=0, event=1)
cfg = fw.uc.mem_read(SYM["trv_cfg"], 44)
check("persist: kp/park after reset", (struct.unpack_from("<H", cfg, 6)[0], struct.unpack_from("<H", cfg, 34)[0]), (20, 150))

# stock DP still handled by stock dispatcher (setpoint write, device paired)
fw = Fw(PATCH_IMG, REG_ADDR)
step(fw, 200, 210, now=0, event=1)
fw.w8(A_PAIRED, 1); fw.tx.clear()
inject(fw, 0, 0x0050, 0x67, 2, 235)
fw.call_at(SYM["trv_rx_hook"])
check("stock DP 0x67 still processed (setpoint 23.5)", fw.r16(A_SET), 235)
check("stock answered 0x67", [(parse(f)["cmd"], parse(f)["dp"], parse(f)["val"]) for f in fw.tx][:1], [(5, 0x67, 235)])

print("\nFAILURES:", testlib.fails)
raise SystemExit(1 if testlib.fails else 0)
