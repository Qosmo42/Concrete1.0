#!/usr/bin/env python3
"""Closed-loop simulation: stock regulator (FUN_0000a07c) vs patched regulator, both executed
from the real firmware images in Unicorn, against a simple room/radiator/head-sensor model.

The plant is a rough model - it is for comparing controllers and checking robustness
to an unknown valve characteristic, not for predicting exact temperatures.
"""
import math, struct, sys, json
from unicorn import Uc, UcError, UC_ARCH_ARM, UC_MODE_THUMB, UC_MODE_MCLASS, UC_HOOK_CODE
from unicorn.arm_const import UC_ARM_REG_SP, UC_ARM_REG_LR, UC_ARM_REG_PC, UC_ARM_REG_R0, UC_ARM_REG_R1, UC_ARM_REG_R2

import os
HERE = os.path.dirname(os.path.abspath(__file__))
STOCK_IMG = os.path.join(HERE, "..", "stock", "hc32_dump.bin")
PATCH_IMG = os.path.join(HERE, "..", "build", "sea802_trv_full.bin")
DATA_INIT = os.path.join(HERE, "ram_data_init.bin")   # made from your stock dump on first use (not in the repository)


def data_init():
    """Initialised RAM of the stock firmware (its scatter-loaded data, 484 B): run the stock reset code in the
    emulator once and keep the result next to this file."""
    if not os.path.exists(DATA_INIT):
        img = open(STOCK_IMG, "rb").read()
        u = Uc(UC_ARCH_ARM, UC_MODE_THUMB | UC_MODE_MCLASS)
        u.mem_map(0, 0x10000); u.mem_write(0, img)
        u.mem_map(0x20000000, 0x2000)
        u.mem_map(0x40000000, 0x22000); u.mem_map(0x00100000, 0x1000); u.mem_map(0xE0000000, 0x100000)
        sp, rv = struct.unpack_from("<II", img, 0)
        u.reg_write(UC_ARM_REG_SP, sp)
        try:
            u.emu_start(rv | 1, 0xAA94, count=2_000_000)
        except UcError:
            pass
        open(DATA_INIT, "wb").write(bytes(u.mem_read(0x20000000, 484)))
    return open(DATA_INIT, "rb").read()
STOP = 0xFFF0
import subprocess
REG_ADDR = int([l.split()[0] for l in subprocess.check_output(["arm-none-eabi-nm",os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","build","trv_patch.elf")],text=True).splitlines() if l.endswith(" trv_regulator")][0],16) & ~1

A_TEMP, A_SET, A_9E, A_9C = 0x20000410, 0x20000412, 0x2000009e, 0x2000009c
A_STROKE, A_POS, A_TGT = 0x200000b0, 0x200000b4, 0x200000f4
A_EVENT, A_FROST, A_WIN, A_13C, A_BATT, A_ANTISCALE = 0x200000e5, 0x200000ce, 0x200000ff, 0x2000013c, 0x20000063, 0x200000cf
A_RTCSEC = 0x200001c4
PARAMS = 0xB900
PARAM_FIELDS = ["kp_pm_per_dc", "ti_min", "open_pm", "max_pm", "close_pm", "deadband_dc",
                "min_step_pm", "min_interval_s", "big_step_pm", "i_init_pm", "head_comp_dc",
                "boost_err_dc", "boost_pm", "boost_period_s",
                "batt_park_pm", "batt_exit_mv", "ext_timeout_s", "report_full_min", "int_band_dc",
                "batt_type", "nimh_park_mv", "nimh_exit_mv", "batt_park_mv", "kd_pm", "d_sample_s", "stock_thermostat",
                "rezero_h", "head_offset_dc", "batt_cal_pm", "sensor_comp"]          # common/trv_core.h order
STROKE = 1000


class Fw:
    def __init__(self, img_path, entry, params=None):
        img = bytearray(open(img_path, "rb").read())
        self.uc = uc = Uc(UC_ARCH_ARM, UC_MODE_THUMB | UC_MODE_MCLASS)
        uc.mem_map(0, 0x10000)
        uc.mem_write(0, bytes(img))
        uc.mem_map(0x20000000, 0x2000)
        uc.mem_write(0x20000000, data_init())
        uc.mem_map(0x40000000, 0x22000)
        uc.mem_map(0x00100000, 0x1000)
        uc.mem_map(0xE0000000, 0x100000)
        self.entry = entry
        self.tx = []          # frames written to the Zigbee UART
        self.flash_writes = []
        self._stub(0x35F8, self._uart_write)
        self._stub(0xA3DC, lambda uc: None)          # delay_ms
        self._stub(0x4668, self._flash_write)
        if params:
            self.set_params(params)
        self.w8(A_FROST, 1); self.w8(A_WIN, 0); self.w8(A_13C, 0); self.w8(A_BATT, 0)
        self.w8(A_ANTISCALE, 0)
        self.w16(A_STROKE, STROKE); self.w16(A_POS, 0); self.w16(A_TGT, 0)
        self.w16(A_9E, 1)  # ON

    def _stub(self, addr, fn):
        def cb(uc, address, size, user):
            ret = fn(uc)
            uc.reg_write(UC_ARM_REG_R0, ret or 0)
            uc.reg_write(UC_ARM_REG_PC, uc.reg_read(UC_ARM_REG_LR) | 1)
        self.uc.hook_add(UC_HOOK_CODE, cb, begin=addr, end=addr)

    def _uart_write(self, uc):
        n, buf = uc.reg_read(UC_ARM_REG_R0), uc.reg_read(UC_ARM_REG_R1)
        self.tx.append(bytes(uc.mem_read(buf, n)))

    def _flash_write(self, uc):
        a, src, n = uc.reg_read(UC_ARM_REG_R0), uc.reg_read(UC_ARM_REG_R1), uc.reg_read(UC_ARM_REG_R2)
        data = bytes(uc.mem_read(src, n))
        uc.mem_write(a & ~0x1FF, b"\xff" * 0x200)   # sector erase
        uc.mem_write(a, data)
        self.flash_writes.append((a, data))
        return 0

    def call_at(self, addr):
        self.uc.reg_write(UC_ARM_REG_SP, 0x20001700)
        self.uc.reg_write(UC_ARM_REG_LR, STOP | 1)
        self.uc.emu_start(addr | 1, STOP, count=400000)

    def set_params(self, params):
        raw = bytearray(self.uc.mem_read(PARAMS, 6 + 2 * len(PARAM_FIELDS)))
        for i, f in enumerate(PARAM_FIELDS):
            if f in params:
                struct.pack_into("<h" if f == "head_comp_dc" else "<H", raw, 6 + 2 * i, params[f])
        self.uc.mem_write(PARAMS, bytes(raw))

    def w8(self, a, v): self.uc.mem_write(a, bytes([v & 0xFF]))
    def w16(self, a, v): self.uc.mem_write(a, struct.pack("<H", v & 0xFFFF))
    def w32(self, a, v): self.uc.mem_write(a, struct.pack("<I", v & 0xFFFFFFFF))
    def r16(self, a): return struct.unpack("<H", self.uc.mem_read(a, 2))[0]

    def call(self):
        self.uc.reg_write(UC_ARM_REG_SP, 0x20001700)
        self.uc.reg_write(UC_ARM_REG_LR, STOP | 1)
        self.uc.emu_start(self.entry | 1, STOP, count=200000)

    def step(self, t_head, t_set, now_s, event):
        self.w16(A_TEMP, int(round(t_head * 10)))
        self.w16(A_SET, int(round(t_set * 10)))
        self.w32(A_RTCSEC, int(now_s) % 86400)
        if event:
            self.w8(A_EVENT, 1)
        self.call()
        tgt = self.r16(A_TGT)
        self.w16(A_POS, tgt)  # motor modelled as instant
        return tgt


class Plant:
    """room + radiator + head sensor"""
    def __init__(self, x0=0.15, w=0.10, a=0.12, t0=18.0, tout=2.0):
        self.x0, self.w, self.a, self.tout = x0, w, a, tout
        self.tr = self.troom = self.th = t0
        self.C_room, self.UA = 800e3, 15.0
        self.C_rad, self.K_rad, self.Kf = 40e3, 20.0, 100.0
        self.tau_h = 600.0

    def flow(self, x):
        if x <= self.x0:
            return 0.0
        return 1.0 - math.exp(-(x - self.x0) / self.w)

    def step(self, dt, x, t_out, t_water, gains):
        f = self.flow(x)
        q_in = self.Kf * f * (t_water - self.tr)
        q_rad = self.K_rad * (self.tr - self.troom)
        self.tr += dt * (q_in - q_rad) / self.C_rad
        self.troom += dt * (q_rad + gains - self.UA * (self.troom - t_out)) / self.C_room
        target_h = self.troom + self.a * (self.tr - self.troom)
        self.th += dt * (target_h - self.th) / self.tau_h


def schedule(t):
    h = (t / 3600.0) % 24
    return 21.0 if 6 <= h < 22 else 18.0


def run(ctrl, plant, days=4, seed_events=True):
    dt = 10
    n = int(days * 86400 / dt)
    pos = 0
    last_set = None
    moves, travel = 0, 0
    log = []
    for k in range(n):
        t = k * dt
        h = (t / 3600.0) % 24
        t_out = plant.tout + 4.0 * math.sin(2 * math.pi * (h - 9) / 24)
        gains = 0.0
        day = int(t // 86400)
        if day == 2 and 11 <= h < 14:
            gains += 400.0           # sun on day 3
        if 18 <= h < 22:
            gains += 120.0           # people
        if k % 3 == 0:               # regulator every 30 s
            sp = schedule(t)
            ev = (sp != last_set)
            last_set = sp
            th_meas = math.floor(plant.th * 10 + 0.5) / 10.0
            new = ctrl.step(th_meas, sp, t, ev)
            if new != pos:
                moves += 1
                travel += abs(new - pos)
                pos = new
        plant.step(dt, pos / STROKE, t_out, 55.0, gains)
        if k % 6 == 0:
            log.append((t, plant.th, plant.troom, schedule(t), pos / STROKE))
    return log, moves, travel


def metrics(log, moves, travel, days):
    # skip 90 min after every setpoint change and the first 6 h
    err, over, under = [], 0.0, 0.0
    last_sp, t_change = None, 0
    for t, th, tr, sp, x in log:
        if sp != last_sp:
            last_sp, t_change = sp, t
        if t < 6 * 3600 or t - t_change < 90 * 60:
            continue
        e = th - sp
        err.append(e)
        over = max(over, e)
        under = min(under, e)
    rms = math.sqrt(sum(e * e for e in err) / len(err))
    return {"rms": round(rms, 2), "over": round(over, 2), "under": round(under, 2),
            "moves_day": round(moves / days, 1), "travel_day_pct": round(travel / STROKE * 100 / days)}


def compare(plant_kw, params=None, days=4):
    out = {}
    for name, img, entry in [("stock", STOCK_IMG, 0xA07C), ("patched", PATCH_IMG, REG_ADDR)]:
        fw = Fw(img, entry, params if name == "patched" else None)
        log, mv, tr = run(fw, Plant(**plant_kw), days)
        out[name] = (metrics(log, mv, tr, days), log)
    return out


if __name__ == "__main__":
    for kw in [dict(x0=0.05, w=0.10), dict(x0=0.15, w=0.10), dict(x0=0.30, w=0.10), dict(x0=0.15, w=0.25)]:
        r = compare(kw)
        print(kw, "stock:", r["stock"][0], "\n", " " * len(str(kw)), "patch:", r["patched"][0])
