#!/usr/bin/env python3
"""Shared helpers for the emulator tests of the patched image."""
import struct, subprocess, os
from sim import Fw, PATCH_IMG, REG_ADDR, STROKE
from sim import A_TEMP, A_SET, A_9E, A_9C, A_TGT, A_POS, A_EVENT, A_FROST, A_WIN, A_BATT, A_ANTISCALE, A_RTCSEC

ELF = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "build", "trv_patch.elf")
SYM = {l.split()[2]: int(l.split()[0], 16) & ~1 for l in subprocess.check_output(["arm-none-eabi-nm", ELF], text=True).splitlines() if len(l.split()) == 3}
A_MV, A_NET, A_PAIRED = 0x20000064, 0x2000017a, 0x20000184
RXQ, SLOT = 0x2000048c, 0x34
ON = 1
fails = 0


_OFF = None


def stf(fw, name):
    """a trv_state_t field (core_t fields without "c."), offsets from the C source"""
    global _OFF
    if _OFF is None:
        import sys
        here = os.path.dirname(os.path.abspath(__file__))
        sys.path.insert(0, os.path.join(here, "..", "common"))
        from sim_offsets import Offsets, struct_fields, CORE_STATE
        src = os.path.join(here, "..", "src", "trv_patch.c")
        _OFF = Offsets(src, "trv_state_t", struct_fields(src, "trv_state_t") + CORE_STATE + ["tctrl", "u"])
    off, fmt = _OFF[name]
    return struct.unpack(fmt, bytes(fw.uc.mem_read(SYM["trv_state"] + off, struct.calcsize(fmt))))[0]


def check(name, got, exp):
    global fails
    ok = got == exp
    fails += not ok
    print(f"[{'OK ' if ok else 'BAD'}] {name}: got {got}, expected {exp}")


def step(fw, temp, setp, f9e=ON, now=0, batt=0, mv=2900, net=0, event=0, frost=1):
    fw.w16(A_TEMP, temp); fw.w16(A_SET, setp); fw.w16(A_9E, f9e); fw.w32(A_RTCSEC, now)
    fw.w8(A_BATT, batt); fw.w16(A_MV, mv); fw.w8(A_NET, net); fw.w8(A_FROST, frost)
    if event: fw.w8(A_EVENT, 1)
    fw.call()
    t = fw.r16(A_TGT); fw.w16(A_POS, t)
    return t


def parse(fr):
    assert fr[0:3] == b"\x55\xaa\x02", fr.hex()
    assert sum(fr[:-1]) & 0xFF == fr[-1], "checksum " + fr.hex()
    seq, cmd, ln = struct.unpack(">HBH", fr[3:8])
    dp, typ, vl = fr[8], fr[9], struct.unpack(">H", fr[10:12])[0]
    raw = fr[12:12 + vl]
    val = struct.unpack(">i", raw)[0] if vl == 4 else raw[0]
    return dict(seq=seq, cmd=cmd, dp=dp, type=typ, val=val)


def inject(fw, slot, seq, dp, typ, value, bad_sum=False):
    body = b"\x55\xaa\x02" + struct.pack(">HBH", seq, 4, 8) + bytes([dp, typ]) + struct.pack(">H", 4) + struct.pack(">i", value)
    chk = (sum(body) + (1 if bad_sum else 0)) & 0xFF
    a = RXQ + slot * SLOT
    fw.uc.mem_write(a, body + bytes([chk]))
    fw.w8(a + 0x33, 1)


