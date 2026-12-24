#!/usr/bin/env python3
"""Unicorn harness for the AVATTO TRV06 image (stock or patched).

Runs the real code of the 50 ms task FUN_0000391C (measurement, motor FSM, sleep check), the RTC minute
callback, the app init FUN_00003948 and the DP handlers. Hardware is stubbed: ADC (instant conversion, values
from the model), GPIO (motor pins -> motor model with end stops and stall current), UART (frames captured),
flash erase/write (emulated), sleep entry, delays.
Time: every task call = 50 ms of awake time (10 x 5 ms ticks); one RTC callback per simulated minute.
"""
import os, struct, subprocess
from unicorn import Uc, UC_ARCH_ARM, UC_MODE_THUMB, UC_MODE_MCLASS, UC_HOOK_CODE, UC_HOOK_MEM_WRITE
from unicorn.arm_const import UC_ARM_REG_SP, UC_ARM_REG_LR, UC_ARM_REG_PC, UC_ARM_REG_R0, UC_ARM_REG_R1

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
PATCH_IMG = os.path.join(ROOT, "build", "trv06_full.bin")
ELF = os.path.join(ROOT, "build", "trv_t6.elf")
STOCK_IMG = os.path.join(ROOT, "stock", "trv06_dump.bin")
STOP = 0xFFF0
SYM = {l.split()[2]: int(l.split()[0], 16) & ~1
       for l in subprocess.check_output(["arm-none-eabi-nm", ELF], text=True).splitlines() if len(l.split()) == 3}
PARAMS = 0x5A00
USER = 0x7E00
PARAM_FIELDS = ["kp", "ti", "open", "max", "close", "db", "step", "interval", "big", "iinit", "comp", "berr", "boost",
                "bper", "park", "bexit", "exttmo", "refresh", "iband", "batt", "npark", "nexit", "bpark", "kd", "dper",
                "stock", "rezero", "hoff", "bcal", "scomp"]      # common/trv_core.h order

A = dict(temp=0x20000102, setp=0x20000104, mode=0x20000106, net=0x20000107, heating=0x20000108, flags=0x2000010B,
         window=0x2000010C, cal=0x2000010D, sched=0x20000110, meas=0x200000F8, f9=0x200000F9, adc=0x20000040,
         stroke_s=0x200001B8, endstop=0x200001BA, reg_min=0x200001C9, fsm=0x200001CA, pos_q=0x200001CC,
         seconds=0x20000060, subtick=0x20000064, rtc_cb=0x20000054, motor_on=0x20000100, rep=0x20000024)
NTC_TAB = None


def state_offsets():
    """offset and struct format of every t6_state_t field (core_t ones without "c."), from the C source"""
    import sys
    sys.path.insert(0, os.path.join(ROOT, "..", "common"))
    from sim_offsets import Offsets, struct_fields, CORE_STATE
    src = os.path.join(ROOT, "src", "trv_t6.c")
    return Offsets(src, "t6_state_t", struct_fields(src, "t6_state_t") + CORE_STATE + ["err", "tctrl", "cmd", "tgt"])


class T6:
    def __init__(self, params=None, img=PATCH_IMG, stroke_s=40.0, temp=20.0, batt_raw=2900, patched=None, avcc_mv=3300):
        global NTC_TAB
        self.patched = (img != STOCK_IMG) if patched is None else patched
        self.uc = uc = Uc(UC_ARCH_ARM, UC_MODE_THUMB | UC_MODE_MCLASS)
        uc.mem_map(0, 0x10000)
        data = bytearray(open(img, "rb").read())
        uc.mem_write(0, bytes(data))
        NTC_TAB = struct.unpack_from("<51H", data, 0x56F4)
        uc.mem_map(0x20000000, 0x2000)
        uc.mem_write(0x20000000, bytes(data[0x57D0:0x57D0 + 0x94]))     # stock RW init (scatter table 0x57B0)
        uc.mem_map(0x40000000, 0x100000)
        uc.mem_map(0xE0000000, 0x100000)
        uc.mem_map(0x00100000, 0x1000)                                  # UID area (not used: anti-clone not run)
        self.tx = []                 # UART bytes
        self.flash_ops = []
        self.temp = temp             # head NTC temperature, C
        self.batt_raw = batt_raw     # battery ADC PA02 against AVCC (stock: < 0xA53 low)
        self.avcc_mv = avcc_mv       # supply; 1/3 of it is converted against the internal 1.5 V reference
        self.sgl = []                # single conversions: (SGLMUX, Ref, Buf, InRefEn, BGR)
        uc.hook_add(UC_HOOK_MEM_WRITE, self._sglstart, begin=0x400024C0, end=0x400024C3)
        self.stroke_s = stroke_s     # real full stroke time of the motor
        self.x = 0.0                 # valve position 0..1
        self.pins = {2: 0, 3: 0}
        self.asleep = False
        self.minutes = 0
        self.calls = 0
        self.awake_s = 0.0
        self.motor_runs = 0
        self.f9_cnt = 0
        for addr, fn in ((0x2E98, self._adc), (0x326C, self._pin), (0x3770, self._uart), (0x3B28, None),
                         (0x2F98, self._adc_start), (0x190C, self._erase), (0x53FC, self._word), (0x4D18, None),
                         (0x3376, self._sleep), (0x33E8, self._rtc_init), (0x2E20, self._adc_init),
                         (0x3AD8, None), (0x3B78, None), (0x3B80, None), (0x3B88, None)):
            self._stub(addr, fn or (lambda uc: 0))
        if params:
            self.set_params(params)
        self.call(0x3948)                                               # app init (defaults, RTC callback)
        if self.patched:
            self.call(SYM["t6_init_hook"])
        self.w8(A["f9"], 0)

    # ---------------------------------------------------------------- stubs
    def _sglstart(self, uc, access, addr, size, value, user):
        """ADC single conversion: result and done flag at once (AVCC/3 vs 1.5 V; AIN2 vs AVCC)"""
        if not value & 1:
            return
        cr0 = struct.unpack("<I", uc.mem_read(0x40002404, 4))[0]
        bgr = struct.unpack("<I", uc.mem_read(0x40002400, 4))[0]
        mux, ref = (cr0 >> 4) & 31, (cr0 >> 9) & 3
        self.sgl.append((mux, ref, (cr0 >> 11) & 1, (cr0 >> 14) & 1, bgr & 1))
        if mux == 27 and ref == 0:
            r = min(4095, int(self.avcc_mv / 3 / 1500 * 4096))
        else:
            r = self.batt_raw
        uc.mem_write(0x400024A0, struct.pack("<I", r))
        ifr = struct.unpack("<I", uc.mem_read(0x400024B0, 4))[0]
        uc.mem_write(0x400024B0, struct.pack("<I", ifr | 1))

    def _stub(self, addr, fn):
        def cb(uc, address, size, user):
            ret = fn(uc)
            uc.reg_write(UC_ARM_REG_R0, (ret or 0) & 0xFFFFFFFF)
            uc.reg_write(UC_ARM_REG_PC, uc.reg_read(UC_ARM_REG_LR) | 1)
        self.uc.hook_add(UC_HOOK_CODE, cb, begin=addr, end=addr)

    def ntc_adc(self, t):
        t = max(0.0, min(49.99, t))
        i = int(t)
        f = t - i
        return int(round(NTC_TAB[i] - f * (NTC_TAB[i] - NTC_TAB[i + 1])))

    def _adc(self, uc):
        ch = uc.reg_read(UC_ARM_REG_R0)
        if ch == 0:
            return self.ntc_adc(self.temp)
        if ch == 1:
            return self.batt_raw
        # motor current: stalls against an end stop
        stall = (self.pins[2] and self.x >= 1.0) or (self.pins[3] and self.x <= 0.0)
        return 1500 if stall else (300 if (self.pins[2] or self.pins[3]) else 50)

    def _adc_start(self, uc):
        self.w8(A["adc"], 3)
        return 0

    def _adc_init(self, uc):
        self.w8(A["adc"], 1)
        return 0

    def _pin(self, uc):
        pid, v = uc.reg_read(UC_ARM_REG_R0), uc.reg_read(UC_ARM_REG_R1)
        if pid in (2, 3):
            if v and not self.pins[pid]:
                self.motor_runs += 1
            self.pins[pid] = 1 if v else 0
        return 5

    def _uart(self, uc):
        self.tx.append(uc.reg_read(UC_ARM_REG_R0) & 0xFF)
        return 0

    def _erase(self, uc):
        a = uc.reg_read(UC_ARM_REG_R0) & ~0x1FF
        uc.mem_write(a, b"\xff" * 0x200)
        self.flash_ops.append(("erase", a))
        return 0

    def _word(self, uc):
        a, w = uc.reg_read(UC_ARM_REG_R0), uc.reg_read(UC_ARM_REG_R1)
        uc.mem_write(a, struct.pack("<I", w))
        self.flash_ops.append(("word", a))
        return 0

    def _sleep(self, uc):
        self.asleep = True
        return 0

    def _rtc_init(self, uc):
        self.w32(A["rtc_cb"], uc.reg_read(UC_ARM_REG_R0))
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
            self.uc.mem_write(PARAMS + 6 + 2 * PARAM_FIELDS.index(k), struct.pack("<h", v))

    def cfg(self, short):
        return struct.unpack("<h", self.uc.mem_read(SYM["t6_cfg"] + 6 + 2 * PARAM_FIELDS.index(short), 2))[0]

    ST_OFF = None

    def st(self, field):
        if T6.ST_OFF is None:
            T6.ST_OFF = state_offsets()
        off, fmt = T6.ST_OFF[field]
        return struct.unpack(fmt, self.uc.mem_read(SYM["t6_state"] + off, struct.calcsize(fmt)))[0]

    def call(self, addr, r0=None):
        if r0 is not None:
            self.uc.reg_write(UC_ARM_REG_R0, r0)
        self.uc.reg_write(UC_ARM_REG_SP, 0x20000C38)
        self.uc.reg_write(UC_ARM_REG_LR, STOP | 1)
        self.uc.emu_start(addr | 1, STOP, count=5000000)
        self.calls += 1
        return self.uc.reg_read(UC_ARM_REG_R0)

    # ---------------------------------------------------------------- time
    def task(self):
        """50 ms of awake time: 10 timer ticks, motor model, then the 50 ms task."""
        for _ in range(10):
            self.call(0x1DF0)
        dx = 0.05 / self.stroke_s
        if self.pins[2] and not self.pins[3]:
            self.x = min(1.0, self.x + dx)
        elif self.pins[3] and not self.pins[2]:
            self.x = max(0.0, self.x - dx)
        self.awake_s += 0.05
        self.call(0x391C)
        if self.r8(A["f9"]) and not self.r8(A["motor_on"]):     # display / button task: off after 10 s
            self.f9_cnt += 1
            if self.f9_cnt >= 200:
                self.w8(A["f9"], 0)
                self.f9_cnt = 0

    def minute(self, max_calls=12000):
        """RTC minute (callback in 'IRQ'), then the task until the MCU sleeps."""
        self.minutes += 1
        cb = self.r32(A["rtc_cb"])
        if cb:
            self.call(cb & ~1)
        self.asleep = False
        self.w8(A["f9"], 0)
        n = 0
        while not self.asleep and n < max_calls:
            self.task()
            n += 1
        return n

    def run(self, minutes):
        for _ in range(minutes):
            self.minute()

    # ---------------------------------------------------------------- Zigbee
    def dp_write(self, dp, value, typ=2):
        rec = bytes([dp, typ, 0, 4]) + struct.pack(">i", value) if typ == 2 else bytes([dp, typ, 0, 1, value & 0xFF])
        self.uc.mem_write(0x20001F80, rec)
        return self.call(SYM["t6_dp_hook"] if self.patched else 0x5428, 0x20001F80)

    def frames(self, clear=True):
        out, b, i = [], bytes(self.tx), 0
        while i + 7 <= len(b):
            if b[i] != 0x55 or b[i + 1] != 0xAA:
                i += 1
                continue
            cmd, ln = b[i + 5], (b[i + 6] << 8) | b[i + 7]
            payload = b[i + 8:i + 8 + ln]
            out.append((cmd, payload))
            i += 9 + ln
        if clear:
            self.tx.clear()
        return out

    def reports(self, clear=True):
        out = []
        for cmd, p in self.frames(clear):
            if cmd != 6:
                continue
            i = 0
            while i + 4 <= len(p):
                dp, typ, ln = p[i], p[i + 1], (p[i + 2] << 8) | p[i + 3]
                raw = p[i + 4:i + 4 + ln]
                val = struct.unpack(">i", raw)[0] if ln == 4 else (raw[0] if ln == 1 else raw)
                out.append((dp, val))
                i += 4 + ln
        return out

    def valve_pct(self):
        return self.x * 100.0
