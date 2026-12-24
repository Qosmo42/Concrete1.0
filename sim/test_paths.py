#!/usr/bin/env python3
"""Unit tests of the non-PI paths, executed on the real patched image in Unicorn,
compared against the stock regulator where behaviour must be identical."""
import struct
from sim import Fw, PATCH_IMG, STOCK_IMG, REG_ADDR, STROKE
from sim import A_TEMP, A_SET, A_9E, A_9C, A_TGT, A_POS, A_EVENT, A_FROST, A_WIN, A_13C, A_BATT, A_ANTISCALE, A_RTCSEC

ON, AWAY, MAXON = 1, 2, 8
fails = 0


def mk(which):
    return Fw(PATCH_IMG, REG_ADDR) if which == "new" else Fw(STOCK_IMG, 0xA07C)


def call(fw, temp, setp, f9e, now=1000, **kw):
    fw.w16(A_TEMP, temp); fw.w16(A_SET, setp); fw.w16(A_9E, f9e); fw.w32(A_RTCSEC, now)
    for k, v in kw.items():
        fw.w8({"frost": A_FROST, "win": A_WIN, "m13c": A_13C, "batt": A_BATT, "event": A_EVENT, "antiscale": A_ANTISCALE}[k], v)
    fw.call()
    t = fw.r16(A_TGT)
    fw.w16(A_POS, t)
    return t


def check(name, got, exp):
    global fails
    ok = got == exp
    fails += not ok
    print(f"[{'OK ' if ok else 'BAD'}] {name}: got {got}, expected {exp}")


# OFF + frost protection - must match stock
for which in ("stock", "new"):
    fw = mk(which)
    a = call(fw, 40, 200, 0, frost=1)            # 4.0 C -> open
    b = call(fw, 60, 200, 0, now=1030)           # 6.0 C -> hold (open)
    c = call(fw, 85, 200, 0, now=1060)           # 8.5 C -> close
    d = call(fw, 60, 200, 0, now=1090)           # 6.0 C -> hold (closed)
    check(f"{which}: OFF+frost 4.0/6.0/8.5/6.0", (a, b, c, d), (STROKE, STROKE, 0, 0))
    fw = mk(which)
    check(f"{which}: OFF, frost disabled, 3.0 C", call(fw, 30, 200, 0, frost=0), 0)

# frost flag in 0x9C bit6
fw = mk("new"); call(fw, 40, 200, 0, frost=1)
check("new: frost flag set", (fw.r16(A_9C) >> 6) & 1, 1)
call(fw, 85, 200, 0, now=1030)
check("new: frost flag cleared", (fw.r16(A_9C) >> 6) & 1, 0)

# window open -> closed
fw = mk("new"); call(fw, 150, 220, ON, event=1)  # cold room: opens
check("new: window open closes valve", call(fw, 150, 220, ON, now=1030, win=1), 0)
check("new: window closed reopens", call(fw, 150, 220, ON, now=1060, win=0, event=1) > 0, True)

# "On" (ring > 30 C) -> full open, also in stock
for which in ("stock", "new"):
    fw = mk(which)
    check(f"{which}: On mode", call(fw, 200, 300, ON | MAXON, event=1), STROKE)
fw = mk("new")
check("new: On ignored in away mode -> PI", call(fw, 250, 160, ON | MAXON | AWAY, event=1), 0)

# critical battery: stock forces full open, new does not
fw = mk("stock"); check("stock: critical battery forces 100 %", call(fw, 230, 200, ON, batt=2, event=1), STROKE)
fw = mk("new");   check("new: critical battery -> parked at 10 %", call(fw, 230, 200, ON, batt=2, event=1), STROKE // 10)

# mode 0x13C identical to stock
for which in ("stock", "new"):
    fw = mk(which)
    a = call(fw, 200, 210, ON, m13c=1)
    b = call(fw, 200, 210, 0, now=1030, m13c=1)
    check(f"{which}: mode13C on->open, off->closed", (a, b), (STROKE, 0))

# PI direction sanity
fw = mk("new")
cold = call(fw, 180, 210, ON, event=1)
fw = mk("new")
warm = call(fw, 230, 210, ON, event=1)
check("new: cold opens more than warm", cold > warm, True)
check("new: 2 C too warm -> closed", warm, 0)

# rate limit: small change inside 10 min must not move
fw = mk("new")
p0 = call(fw, 205, 210, ON, now=0, event=1)
p1 = call(fw, 204, 210, ON, now=60)
check("new: no move within min interval", p1, p0)

# anti-scaling path executes (countdown expired)
fw = mk("new")
fw.w8(A_ANTISCALE, 1); fw.w16(0x20000102, 0)
r = call(fw, 230, 200, ON, event=1)
check("new: anti-scaling exercise opens fully", r, STROKE)

# RTC wrap at midnight
fw = mk("new")
call(fw, 200, 210, ON, now=86390, event=1)
call(fw, 200, 210, ON, now=20)
st = fw.uc.mem_read(0x20001f00, 8)
check("new: last_sec after wrap", struct.unpack("<I", st[4:8])[0], 20)

print("\nFAILURES:", fails)
raise SystemExit(1 if fails else 0)
