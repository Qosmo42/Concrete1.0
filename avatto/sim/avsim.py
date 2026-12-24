#!/usr/bin/env python3
"""Unicorn harness for the patched AVATTO N-TRV16 image (HC32L136).

Runs the real stock code (1 s tick FUN_00004548, regulator, motor, measurement, SDK DP handling)
together with the patch hooks. Hardware access is stubbed: ADC, NTC conversion, motor end stop,
GPIO, UART frames (captured), flash (emulated), RTC.
"""
import os, struct, subprocess
from unicorn import Uc, UC_ARCH_ARM, UC_MODE_THUMB, UC_MODE_MCLASS, UC_HOOK_CODE
from unicorn.arm_const import UC_ARM_REG_SP, UC_ARM_REG_LR, UC_ARM_REG_PC, UC_ARM_REG_R0, UC_ARM_REG_R1, UC_ARM_REG_R2

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
PATCH_IMG = os.path.join(ROOT, "build", "avatto_trv_full.bin")
ELF = os.path.join(ROOT, "build", "trv_avatto.elf")
STOCK_IMG = os.path.join(ROOT, "stock", "avatto_dump.bin")
STOP = 0xFFF0
SYM = {l.split()[2]: int(l.split()[0], 16) & ~1
       for l in subprocess.check_output(["arm-none-eabi-nm", ELF], text=True).splitlines() if len(l.split()) == 3}

PARAMS = 0x8000
PARAM_FIELDS = ["kp", "ti", "open", "max", "close", "db", "step", "interval", "big", "iinit", "hcomp", "berr", "boost",
                "bper", "park", "bexit", "exttmo", "refresh", "iband", "batt", "npark", "nexit", "bpark", "kd", "dper",
                "stock", "rezero", "hoff", "bcal", "comp"]       # common/trv_core.h order (v9)
USER = 0xFA00

# RAM
A = dict(tick_reg=0x20000027, tick_motor=0x2000002a, tick_meas=0x2000002b, window=0x2000002c, motor_fault=0x2000002f,
         startup=0x20000032, valve_open=0x20000035, ntc_err=0x2000003e, batt_dead=0x20000056, bars=0x2000005b,
         pct=0x2000005d, code=0x2000005e, comp=0x2000006c, fault=0x20000090, report=0x20000094, delay=0x2000009e,
         dir=0x200000a2, adapt=0x200000a3, special=0x200000a5, pos=0x200000ac, temp=0x200000c6, setp=0x200000c8,
         antiscale=0x200000ce, on=0x20000128, mode=0x20000129, thr=0x2000012c, cal=0x2000012d, frost=0x2000012e,
         stroke=0x20000378, txbuf=0x2000066a)
STROKE = 2000


class AvFw:
    def __init__(self, params=None, img=PATCH_IMG, stroke=STROKE):
        self.uc = uc = Uc(UC_ARCH_ARM, UC_MODE_THUMB | UC_MODE_MCLASS)
        uc.mem_map(0, 0x10000)
        uc.mem_write(0, open(img, "rb").read())
        uc.mem_map(0x20000000, 0x2000)
        uc.mem_write(0x20000000, bytes(uc.mem_read(0x680, 0x18)))     # stock RW init
        uc.mem_map(0x40000000, 0x100000)
        uc.mem_map(0xE0000000, 0x100000)
        self.tx = []                 # (cmd, payload) frames sent through tuya_send_frame
        self.flash_ops = []
        self.temp = 20.0             # head NTC temperature, C
        self.batt_mv = 4300          # battery voltage
        self.calls = 0
        for addr in (0x0A10, 0x2C1C, 0x1BB8, 0x4538, 0x44D4, 0x46F4, 0x4944, 0x28B8, 0x28EC, 0x288C):
            self._stub(addr, (lambda uc: 1) if addr == 0x4538 else (lambda uc: 0))
        self._stub(0x14C0, self._adc)
        self._stub(0x3FCC, lambda uc: int(round(self.temp * 10)))
        self._stub(0x3D8C, self._stall)
        self._stub(0x7998, self._send)
        self._stub(0x292C, self._erase)
        self._stub(0x2A18, self._prog)
        if params:
            self.set_params(params)
        # stock settings as after a normal start (normally loaded from 0xFC00)
        self.w8(A["on"], 1); self.w8(A["mode"], 0); self.w8(A["thr"], 10); self.w8(A["cal"], 100)
        self.w8(A["frost"], 1); self.w8(0x2000012f, 1)            # frost protection, window detection on
        self.w16(A["setp"], 210); self.w32(A["stroke"], stroke)
        self.w8(A["motor_fault"], 0); self.w8(A["startup"], 0); self.w32(A["pos"], 0)
        self.call(SYM["av_init_hook"])
        self.now = 0

    # ---------------------------------------------------------------- stubs
    def _stub(self, addr, fn):
        def cb(uc, address, size, user):
            ret = fn(uc)
            uc.reg_write(UC_ARM_REG_R0, (ret or 0) & 0xFFFFFFFF)
            uc.reg_write(UC_ARM_REG_PC, uc.reg_read(UC_ARM_REG_LR) | 1)
        self.uc.hook_add(UC_HOOK_CODE, cb, begin=addr, end=addr)

    def _adc(self, uc):
        dst, ch = uc.reg_read(UC_ARM_REG_R0), uc.reg_read(UC_ARM_REG_R1)
        if ch == 0:          # battery: (v << 13) >> 16 = v >> 3, 4096 = 5.00 V
            v = int(round(self.batt_mv * 4096 / 5000)) << 3
        else:                # NTC: any value inside 0x50..0xF7B (FUN_00003FCC is stubbed)
            v = 2000 << 3
        uc.mem_write(dst, struct.pack("<I", v))
        return 0

    def _stall(self, uc):
        # end stop only when closing at the bottom
        return 1 if self.r8(A["dir"]) == 2 and self.r32(A["pos"]) <= 1 else 0

    def _send(self, uc):
        cmd, n = uc.reg_read(UC_ARM_REG_R0) & 0xFF, uc.reg_read(UC_ARM_REG_R1) & 0xFFFF
        self.tx.append((cmd, bytes(uc.mem_read(A["txbuf"], n))))
        return 0

    def _erase(self, uc):
        a = uc.reg_read(UC_ARM_REG_R0)
        uc.mem_write(a & ~0x1FF, b"\xff" * 0x200)
        self.flash_ops.append(("erase", a))
        return 0

    def _prog(self, uc):
        a, src, n = uc.reg_read(UC_ARM_REG_R0), uc.reg_read(UC_ARM_REG_R1), uc.reg_read(UC_ARM_REG_R2)
        uc.mem_write(a, bytes(uc.mem_read(src, n)))
        self.flash_ops.append(("prog", a, n))
        return 0

    # ---------------------------------------------------------------- memory
    def w8(self, a, v): self.uc.mem_write(a, bytes([v & 0xFF]))
    def w16(self, a, v): self.uc.mem_write(a, struct.pack("<H", v & 0xFFFF))
    def w32(self, a, v): self.uc.mem_write(a, struct.pack("<I", v & 0xFFFFFFFF))
    def r8(self, a): return self.uc.mem_read(a, 1)[0]
    def r16(self, a): return struct.unpack("<H", self.uc.mem_read(a, 2))[0]
    def r32(self, a): return struct.unpack("<I", self.uc.mem_read(a, 4))[0]

    def set_params(self, params):
        for k, v in params.items():
            self.uc.mem_write(PARAMS + 6 + 2 * PARAM_FIELDS.index(k), struct.pack("<H", v))

    def call(self, addr, r0=None, r1=None):
        if r0 is not None: self.uc.reg_write(UC_ARM_REG_R0, r0)
        if r1 is not None: self.uc.reg_write(UC_ARM_REG_R1, r1)
        self.uc.reg_write(UC_ARM_REG_SP, 0x20000DD0)
        self.uc.reg_write(UC_ARM_REG_LR, STOP | 1)
        self.uc.emu_start(addr | 1, STOP, count=2000000)
        self.calls += 1
        return self.uc.reg_read(UC_ARM_REG_R0)

    # ---------------------------------------------------------------- time
    def _fast_timers(self):
        """What FUN_00004F08 does every 100 fast ticks (~0.1 s): count down the start delays."""
        for name in (0x20000064, 0x2000004b, 0x2000008f):
            v = self.r8(name)
            if v:
                self.w8(name, v - 1)

    def second(self, fast_ticks=1000):
        """One second: RTC tick, main loop pass (regulator), ~1 ms fast ticks for the motor, measurement."""
        self.now += 1
        self.call(0x4548)                       # stock 1 s tick (flags, compensation counter, lock-outs)
        self.call(SYM["av_reg_hook"])
        for i in range(fast_ticks):
            if i % 100 == 0:
                self._fast_timers()
            self.w8(A["tick_motor"], 1)
            self.call(SYM["av_motor_hook"])
            if i > 2 and self.r8(A["dir"]) == 0 and self.r16(A["delay"]) == 0 and self.r8(0x20000064) == 0:
                break
        self.call(SYM["av_meas_hook"])

    def run(self, seconds, **kw):
        for _ in range(seconds):
            self.second(**kw)

    # ---------------------------------------------------------------- Zigbee
    def dp_write(self, dp, value, typ=2):
        """DP download as the SDK hands it to FUN_000078B4 (via our hook at 0x642C)."""
        rec = bytes([dp, typ, 0, 4]) + struct.pack(">i", value)
        self.uc.mem_write(0x20001E00, rec)
        return self.call(SYM["av_dp_hook"], 0x20001E00, 0)

    def reports(self, clear=True):
        out = []
        for cmd, p in self.tx:
            i = 0
            while i + 4 <= len(p):
                dp, typ, ln = p[i], p[i + 1], (p[i + 2] << 8) | p[i + 3]
                raw = p[i + 4:i + 4 + ln]
                val = struct.unpack(">i", raw)[0] if ln == 4 else (raw[0] if ln == 1 else raw)
                out.append((cmd, dp, val))
                i += 4 + ln
        if clear:
            self.tx.clear()
        return out

    # ---------------------------------------------------------------- state
    ST_OFF = None

    def _off(self, name):
        if AvFw.ST_OFF is None:
            import sys
            sys.path.insert(0, os.path.join(ROOT, "..", "common"))
            from sim_offsets import Offsets, struct_fields, CORE_STATE
            src = os.path.join(ROOT, "src", "trv_avatto.c")
            AvFw.ST_OFF = Offsets(src, "av_state_t", struct_fields(src, "av_state_t") + CORE_STATE + ["tctrl"])
        return AvFw.ST_OFF[name]

    def st(self, name):
        off, fmt = self._off(name)
        return struct.unpack(fmt, self.uc.mem_read(SYM["av_state"] + off, struct.calcsize(fmt)))[0]

    st8 = st

    def cfg(self, short):
        return self.r16(SYM["av_cfg"] + 6 + 2 * PARAM_FIELDS.index(short))

    def pos_pm(self):
        return self.r32(A["pos"]) * 1000 // self.r32(A["stroke"])
