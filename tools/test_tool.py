#!/usr/bin/env python3
"""Offline tests of sea802_tool.py with a fake SWD device (needs stock/hc32_dump.bin)."""
import json, os, shutil, struct, sys, tempfile, threading, time, types, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import sea802_tool as T  # noqa: E402

STOCK = open(os.path.join(HERE, "..", "stock", "hc32_dump.bin"), "rb").read()
FAIL = 0


def check(name, got, exp=True):
    global FAIL
    ok = got == exp
    FAIL += not ok
    print(f"{'OK ' if ok else 'BAD'} {name}" + ("" if ok else f": got {got!r} expected {exp!r}"))


def bl(src, dst):
    off = (dst - (src + 4)) >> 1
    hi, lo = (off >> 11) & 0x7FF, off & 0x7FF
    return struct.pack("<HH", 0xF000 | hi, 0xF800 | lo)


def make_v1():
    """Older patch: params version 1, two hooks, different code."""
    img = bytearray(STOCK)
    code = bytes((i * 7 + 3) & 0xFF for i in range(1964))
    img[0xB900:0xB900 + len(code)] = code
    struct.pack_into("<IH", img, 0xB900, T.P_MAGIC, 1)
    img[0xAA94:0xAA98] = bl(0xAA94, 0xBF00)
    img[0xAB28:0xAB2C] = bl(0xAB28, 0xBC00)
    return bytes(img)


def ram_image(patched):
    r = bytearray(0x2000)
    struct.pack_into("<hh", r, 0x410, 213, 210)
    r[0x63] = 0
    struct.pack_into("<H", r, 0x64, 2874)
    r[0x17A] = 1
    struct.pack_into("<H", r, 0x9E, 1)
    struct.pack_into("<HH", r, 0xB0, 880, 0)
    struct.pack_into("<H", r, 0xB4, 150)
    if patched:
        st = T.PATCH["sym"]["state"] - 0x20000000
        struct.pack_into("<IIIihhhHHBBH2xIhBB", r, st, T.S_MAGIC, 100, 50, 150000, 174, 2, 213, 150, 12, 0, 0, 40, 0, 0, 0, 0)
        cfg = T.PATCH["sym"]["cfg"] - 0x20000000
        struct.pack_into("<IHHH", r, cfg, T.P_MAGIC, 2, 12, 150)
        struct.pack_into("<H", r, cfg + 6 + 28, 100)
    return bytes(r)


class Crash(Exception):
    pass


class FakeDev:
    """Flash/RAM model. fail_at=(n, how): crash at the n-th sector program; how='mid' leaves it erased."""

    def __init__(self, flash, mode="attach", fail_at=None, ram=None):
        self.flash = bytearray(flash)
        self.mode_used, self.desc = mode, "FakeProbe"
        self.fail_at, self.count, self.log = fail_at, 0, []
        self.ram = ram
        self.prepared = self.stopped = False

    def open(self):
        return self

    def prepare_flash(self, log):
        self.prepared = True

    def stop_in_reset(self):
        self.stopped = True
        return True

    def read(self, addr, n, progress=None):
        if progress:
            progress(1.0)
        if addr >= 0x20000000:
            return self.ram if self.ram is not None else bytes(n)
        return bytes(self.flash[addr:addr + n])

    def program(self, image, sectors, progress=None):
        assert self.prepared, "program without prepare_flash"
        self.log.append(list(sectors))
        for s in sectors:
            self.count += 1
            if self.fail_at and self.count == self.fail_at[0]:
                if self.fail_at[1] == "mid":
                    self.flash[s:s + T.SECTOR] = b"\xff" * T.SECTOR
                raise Crash(f"power lost at {s:#x}")
            self.flash[s:s + T.SECTOR] = image[s:s + T.SECTOR]
        if progress:
            progress(1.0)

    def reset_run(self):
        self.reset = True

    def close(self):
        pass


def quiet():
    ui = T.Ui()
    ui.log = lambda m: ui.lines.append(m)
    return ui


def bootable(img, old, target):
    """Boots like stock or like a complete patch (old or target). Since v6 the hooks sit in 3 sectors; each site is
    either stock or points into the complete code of one reference (the button/knob hooks fall back to stock until
    the main hooks have run, see trv_button_hook)."""
    if T.sha(T.unpatch(img)[:T.CODE_END]) != T.STOCK_CODE_SHA:
        return False
    hooked = [img[a:a + len(o)] != o for a, o, _ in T.sites()]
    if not any(hooked):
        return True
    for ref in (old, target):
        if all(not h or img[a:a + len(o)] == ref[a:a + len(o)] for h, (a, o, _) in zip(hooked, T.sites())) \
                and img[0xB884:T.CODE_END] == ref[0xB884:T.CODE_END]:
            return True
    return False


V2 = T.build_target(STOCK, "install")
V1 = make_v1()
with_user = bytearray(V2)
struct.pack_into("<IHHHH", with_user, 0xF800, T.U_MAGIC, 18, 200, 150, (0x5A5A + 18 + 200 + 150) & 0xFFFF)
with_user = bytes(with_user)

# ---------------------------------------------------------------- analysis
check("analyze stock", T.analyze(STOCK)["state"], "stock")
check("analyze v2", T.analyze(V2)["state"], "current")
check("v2 sha = build image", T.sha(V2[:T.CODE_END]), T.PATCH["target_code_sha"])
check("analyze v1", (T.analyze(V1)["state"], T.analyze(V1)["params"]["version"]), ("patched", 1))
custom = T.build_target(STOCK, "install", {"kp": 18})
a = T.analyze(custom)
check("analyze v2 custom params", (a["state"], a["custom_params"]), ("current", True))
hooks_only = bytearray(STOCK)
for ad, _, new in T.sites():
    hooks_only[ad:ad + 4] = new
check("hooks without code -> patched/incomplete", T.analyze(hooks_only)["state"], "patched")
bad = bytearray(STOCK); bad[0x1234] ^= 1
check("modified stock -> unknown", T.analyze(bad)["state"], "unknown")
check("blank", T.analyze(b"\xff" * 0x10000)["state"], "blank")
uc = T.analyze(with_user)["user_cfg"]
check("user cfg parsed", (uc["present"], uc["valid"], uc["kp"], uc["ti"], uc["park_pct"]), (True, True, 18, 200, 15.0))
check("v2 data sectors untouched by build", V2[0xF800:], STOCK[0xF800:])

live = T.decode_live(ram_image(True), T.analyze(V2))
check("live decode", (live["temp"], live["setpoint"], live["batt_mv"], live["net"], live["pos_pct"],
                      live["patch"]["mode"], live["patch"]["kp"], live["patch"]["park_pct"]),
      (21.3, 21.0, 2874, "w sieci", 17, "PI", 12, 10.0))
check("live on stock has no patch block", "patch" in T.decode_live(ram_image(False), T.analyze(STOCK)), False)

# ---------------------------------------------------------------- plans
p = T.plan_steps(STOCK, V2)
check("install: code then hooks", [s["name"] for s in p], ["kod łatki", "haki → docelowe"])
check("install: hooks sector only last", p[-1]["sectors"], [0xAA00])
check("install: code sectors", T.fmt_sectors(p[0]["sectors"]), "0xb800–0xd3ff")
p = T.plan_steps(V1, V2)
check("update v1: hooks to stock, code, hooks", [s["name"] for s in p], ["haki → stock", "kod łatki", "haki → docelowe"])
p = T.plan_steps(V2, T.build_target(V2, "restore_stock"))
check("restore: hooks first, then wipe", [s["name"] for s in p], ["haki → stock", "czyszczenie obszaru łatki"])
check("restore gives stock", T.build_target(V2, "restore_stock"), STOCK)
check("restore keeps user cfg unless asked", T.build_target(with_user, "restore_stock")[0xF800:0xF808], with_user[0xF800:0xF808])
check("restore+clear wipes 0xF800", T.build_target(with_user, "restore_stock", clear_user=True), STOCK)
check("keep params", T.build_target(custom, "install", keep_params=True), custom)
check("param check", T.check_params({"kp": 60, "ti": 5}) != [], True)

# ---------------------------------------------------------------- full flash runs
cases = [("stock->v2", STOCK, "install", {}, None), ("v1->v2", V1, "install", {}, None),
         ("v2->stock", V2, "restore_stock", {}, None), ("v2->custom kp", V2, "install", {"kp": 18, "ti": 240}, None),
         ("v2+user->stock clear", with_user, "restore_stock", {"clear": True}, None)]
for name, start, action, extra, _ in cases:
    clear = extra.pop("clear", False) if "clear" in extra else False
    dev = FakeDev(start, ram=ram_image(True))
    r = T.op_flash(lambda purpose: dev, quiet(), start, action, extra or None, False, clear)
    tgt = T.build_target(start, action, extra or None, False, clear)
    check(f"{name}: device == target", bytes(dev.flash), tgt)
    check(f"{name}: data sectors kept", dev.flash[0xFA00:], start[0xFA00:])
    check(f"{name}: reset", getattr(dev, "reset", False), True)

dev = FakeDev(V2)
r = T.op_flash(lambda purpose: dev, quiet(), V2, "install")
check("already current: nothing written", (r["changed"], dev.log), (False, []))
dev = FakeDev(V2)
try:
    T.op_flash(lambda purpose: dev, quiet(), STOCK, "install")
    check("other head detected", False)
except RuntimeError as e:
    check("other head detected", "różni się" in str(e))
dev = FakeDev(bad)
try:
    T.op_flash(lambda purpose: dev, quiet(), bad, "install")
    check("unknown fw blocked", False)
except RuntimeError as e:
    check("unknown fw blocked", "zablokowane" in str(e) and dev.log == [])
dev = FakeDev(V2)
T.op_flash(lambda purpose: dev, quiet(), V2, "restore_stock", confirm=lambda *a: False)
check("confirm=no writes nothing", (dev.log, bytes(dev.flash) == V2), ([], True))


# ---------------------------------------------------------------- damaged head (interrupted erase) and repair
dmg = bytearray(STOCK); dmg[0xB800:0xBA00] = b"\xff" * 0x200          # the real failure: 0xB800 erased
a = T.analyze(dmg)
check("erased 0xB800 -> damaged", (a["state"], a["damaged"]), ("damaged", [0xB800]))
dmg2 = bytearray(V2); dmg2[0xAA00:0xAC00] = b"\xff" * 0x200
check("erased hook sector of v2 -> damaged", T.analyze(dmg2)["state"], "damaged")
check("repair ok from own backup", T.repair_ok(bytes(dmg), STOCK)[0], True)
check("repair ok from a v2 image of any head", T.repair_ok(bytes(dmg), V2)[0], True)
dmg3 = bytearray(dmg); dmg3[0x1234] ^= 1
check("damage plus other change -> repair refused", T.repair_ok(bytes(dmg3), STOCK)[0], False)
check("repair refused from damaged backup", T.repair_ok(bytes(dmg), bytes(dmg))[0], False)
dev = FakeDev(dmg, ram=ram_image(False))
r = T.op_read(lambda purpose: dev, quiet(), tempfile.mkdtemp(), "x")
check("read of damaged head stops MCU in reset", (r["analysis"]["state"], dev.stopped, r["live"]), ("damaged", True, None))
dev = FakeDev(dmg)
T.op_flash(lambda purpose: dev, quiet(), None, "install", backup=STOCK)
check("repair + install -> exact v2", bytes(dev.flash), V2)
dev = FakeDev(dmg)
T.op_flash(lambda purpose: dev, quiet(), None, "restore_stock", backup=STOCK)
check("repair -> stock", bytes(dev.flash), STOCK)
dev = FakeDev(dmg)
try:
    T.op_flash(lambda purpose: dev, quiet(), None, "install")
    check("damaged without backup refused", False)
except RuntimeError as e:
    check("damaged without backup refused", "naprawa niemożliwa" in str(e) and dev.log == [])
bdir = tempfile.mkdtemp()
T.save_backup(STOCK, T.analyze(STOCK), bdir, "glowica"); time.sleep(0.02)
T.save_backup(bytes(dmg), T.analyze(dmg), bdir, "glowica")
check("CLI finds the good backup, skips the damaged one", T.find_repair_backup(bdir, bytes(dmg)).endswith("_stock.bin"), True)
shutil.rmtree(bdir)


# ---------------------------------------------------------------- another head's firmware (e.g. AVATTO, HC32L136)
check("fingerprints match stock", T.stock_sector_check(STOCK), ([], []))
check("fingerprints match v2 (hooks restored)", T.stock_sector_check(V2), ([], []))
other = bytearray(b"\xff" * 0x10000)
struct.pack_into("<II", other, 0, 0x20002000, 0x00000101)
other[0x100:0x100 + 0x5000] = bytes((i * 13 + 7) & 0xFF for i in range(0x5000))     # 20 KB code, rest blank
other[0xFC00:0xFC40] = bytes(range(64))                                              # some settings
a = T.analyze(bytes(other))
check("other firmware with blank space -> unknown, not damaged", (a["state"], a["damaged"]), ("unknown", []))
dev = FakeDev(bytes(other), ram=bytes(0x2000))
r = T.op_read(lambda purpose: dev, quiet(), tempfile.mkdtemp(), "avatto")
check("reading other firmware leaves it running", (r["analysis"]["state"], dev.stopped), ("unknown", False))
try:
    T.op_flash(lambda purpose: FakeDev(bytes(other)), quiet(), None, "install", backup=STOCK)
    check("other firmware: install refused even with a backup", False)
except RuntimeError as e:
    check("other firmware: install refused even with a backup", "zablokowane" in str(e))
half = bytearray(dmg); half[0x2000:0x2200] = b"\x00" * 0x200
check("stock with erased sector AND foreign sector -> unknown", T.analyze(bytes(half))["state"], "unknown")


# ---------------------------------------------------------------- v4: update from the real v2, battery options
import base64, zlib, builtins  # noqa: E402
FIX = json.load(open(os.path.join(HERE, "fixtures", "patch_v2.json")))
V2REAL = bytearray(STOCK)
_p = zlib.decompress(base64.b64decode(FIX["payload"]))
V2REAL[FIX["base"]:FIX["base"] + len(_p)] = _p
for _a, _o, _n in FIX["sites"]:
    V2REAL[_a:_a + 4] = bytes.fromhex(_n)
V2REAL = bytes(V2REAL)
check("fixture: rebuilt v2 = flashed v2 (c1d8037e)", T.sha(V2REAL[:T.CODE_END]), FIX["target_code_sha"])
a = T.analyze(V2REAL)
check("v2 head -> older patch, update offered", (a["state"], a["params"]["version"]), ("patched", 2))
check("v2 -> v4 plan: hooks to stock, code, hooks", [x["name"] for x in T.plan_steps(V2REAL, V2)],
      ["haki → stock", "kod łatki", "haki → docelowe"])
check("v4 defaults: park 10 %, alkaline, cut-offs 2,15 / 2,30 V",
      (T.battery_settings(V2)["park_pct"], T.battery_settings(V2)["batt"], T.battery_settings(V2)["cut"]),
      (10.0, 0, {0: 2150, 1: 2300}))
rec_v2 = struct.pack("<IHHHH", T.U_MAGIC, 20, 200, 150, (0x5A5A + 370) & 0xFFFF)
v2user = bytearray(V2REAL); v2user[0xF800:0xF800 + len(rec_v2)] = rec_v2; v2user = bytes(v2user)
uc = T.user_cfg(v2user)
check("v2 Zigbee record parsed (no battery type)", (uc["valid"], uc["park_pct"], uc["batt"]), (True, 15.0, None))
tgt = T.build_target(v2user, "install", dict(park=0, batt=1), user_set={"park_pm": 0, "batt": 1})
uc = T.user_cfg(tgt)
check("install with choice rewrites the record: kp/ti kept, park/batt chosen",
      (uc["valid"], uc["kp"], uc["ti"], uc["park_pct"], uc["batt"]), (True, 20, 200, 0.0, 1))
check("rewritten record keeps the v2 checksum valid", struct.unpack_from("<H", tgt, 0xF800 + 10)[0], (0x5A5A + 20 + 200 + 0) & 0xFFFF)
check("choice visible as effective setting", (T.battery_settings(tgt)["park_pct"], T.battery_settings(tgt)["batt"],
                                              T.battery_settings(tgt)["src"]["park"]), (0.0, 1, "Zigbee (0xF800)"))
tgt = T.build_target(V2REAL, "install", dict(park=200, batt=1, npark=2400),
                     user_set={"park_pm": 200, "batt": 1, "cut_nimh": 2400})
check("no Zigbee record -> 0xF800 untouched, choice in the image",
      (tgt[0xF800:0xFA00] == V2REAL[0xF800:0xFA00], T.battery_settings(tgt)["park_pct"], T.battery_settings(tgt)["batt"],
       T.battery_settings(tgt)["cut"], T.battery_settings(tgt)["src"]["cut_nimh"]),
      (True, 20.0, 1, {0: 2150, 1: 2400}, "obraz"))
tgt = T.build_target(v2user, "install", dict(batt=1, npark=2450), user_set={"batt": 1, "cut_nimh": 2450})
uc = T.user_cfg(tgt)
check("v2 record + cut-off chosen -> record v4: chosen NiMH, alkaline from image, park/kp/ti kept",
      (uc["kp"], uc["ti"], uc["park_pct"], uc["batt"], uc["cut_alk"], uc["cut_nimh"]), (20, 200, 15.0, 1, 2150, 2450))
check("v2 record: no Kd -> nothing written at offset 28", (uc.get("kd"), tgt[0xF800 + 28:0xF800 + 32]), (None, b"\xff" * 4))
rec9 = T.user_record(20, 200, 150, 0, 2150, 2300, kd=30)
check("record v9 (SEA802): reserved words, then Kd + sum at offset 28 (firmware layout)",
      struct.unpack_from("<HHHHH", rec9, 22), (0xFFFF, 0xFFFF, 0xFFFF, 30, (0xA55A + 30) & 0xFFFF))
img9 = bytearray(V2REAL); img9[0xF800:0xFA00] = rec9; img9 = bytes(img9)
tgt9 = T.build_target(img9, "install", dict(batt=1), user_set={"batt": 1})
check("choice when flashing keeps Kd from the record", (T.user_cfg(tgt9)["kd"], T.user_cfg(tgt9)["batt"]), (30, 1))
check("defaults: Kd 10, D sampling 600 s", (T.default_params()["kd"], T.default_params()["dper"]), (10, 600))
# v10: snapshot of the parameters set over Zigbee (DP 148) after the record
fi = T.field_index
vals = [T.default_params()[f[1]] & 0xFFFF for f in T.FIELDS]
vals[fi("step")], vals[fi("interval")], vals[fi("hcomp")], vals[fi("kp")] = 30, 900, (-20) & 0xFFFF, 40
sn = {"n": len(T.FIELDS), "ver": 10, "mask": (1 << fi("step")) | (1 << fi("hcomp")) | (1 << fi("kp")), "vals": vals}
_sb = T.snapshot_bytes(sn); img10 = bytearray(img9); img10[0xF820:0xF820 + len(_sb)] = _sb; img10 = bytes(img10)
check("snapshot parsed like the firmware: masked, non-legacy, signed (kp masked but has its own field)",
      T.snapshot_of(img10)["params"], {"step": 30, "hcomp": -20})
bad = bytearray(img10); bad[0xF820 + 16] ^= 1
check("snapshot with a bad sum: ignored", T.snapshot_of(bytes(bad)), None)
tgt10 = T.build_target(img10, "install", dict(batt=1), user_set={"batt": 1})
check("record rewritten for a choice when flashing: snapshot kept", (T.user_cfg(tgt10)["batt"], T.snapshot_of(tgt10)["params"]),
      (1, {"step": 30, "hcomp": -20}))
check("analysis of the flashed image shows them with the Zigbee settings", T.analyze(tgt10)["user_cfg"]["params"],
      {"step": 30, "hcomp": -20})
tgt10 = T.build_target(img10, "install", dict(step=30, hcomp=-20, interval=600))
check("same values as on the head (GUI shows them): snapshot unchanged",
      tgt10[0xF800:0xFA00] == img10[0xF800:0xFA00], True)
tgt10 = T.build_target(img10, "install", dict(step=50))
check("value changed when flashing: replaces the one from z2m", T.snapshot_of(tgt10)["params"], {"step": 50, "hcomp": -20})
tgt10 = T.build_target(img10, "install", {}, clear_user=True)
check("clearing the Zigbee settings removes the snapshot too", T.snapshot_of(tgt10), None)
m, kp, ti, pk, s1, bt, s3, ca, cn, s4, rsv = struct.unpack_from("<IHHHHHHHHHH", tgt, 0xF800)
check("record v4 layout matches the firmware (sums, reserved 0xFFFF)",
      (s3, s4, rsv), ((0xA5A5 + kp + ti + pk + bt) & 0xFFFF, (0x5AA5 + kp + ti + pk + bt + ca + cn) & 0xFFFF, 0xFFFF))
tgt2 = T.build_target(tgt, "install", dict(batt=0, bpark=2300), user_set={"batt": 0, "cut_alk": 2300})
check("second change keeps the other cut-off from the record", (T.user_cfg(tgt2)["cut_alk"], T.user_cfg(tgt2)["cut_nimh"],
                                                                T.battery_settings(tgt2)["src"]["cut_nimh"]),
      (2300, 2450, "Zigbee (0xF800)"))
bad4 = bytearray(tgt); struct.pack_into("<H", bad4, 0xF800 + 20, 0x1234)
check("bad v4 sum -> cut-offs from the image (like the firmware)", T.user_cfg(bytes(bad4))["cut_nimh"], None)
check("exit = max(exit parameter, cut-off + 150 mV)",
      (T.exit_mv(T.default_params(), 0), T.exit_mv(dict(T.default_params(), bpark=2400), 0), T.exit_mv(T.default_params(), 1)),
      (2300, 2550, 2600))
check("params: steps 10 % and 0,05 V enforced",
      (T.check_params({"park": 150}) != [], T.check_params({"bpark": 2160}) != [], T.check_params({"npark": 2450, "park": 0})),
      (True, True, []))
check("parse_volt formats", [T.parse_volt(x) for x in ("2,35", "2.35 V", "2350", "2,6")], [2350, 2350, 2350, 2600])
bad_v = []
for x in ("2,36", "1,95", "2,65", "abc"):
    try:
        T.parse_volt(x)
    except ValueError:
        bad_v.append(x)
check("parse_volt rejects off-grid / out of range", bad_v, ["2,36", "1,95", "2,65", "abc"])
check("parse_volt accepts the 2,00 V floor", (T.parse_volt("2"), T.parse_volt("2,05")), (2000, 2050))
tgt = T.build_target(v2user, "install", dict(park=0), clear_user=True, user_set={"park_pm": 0})
check("clear Zigbee settings wins over rewrite", set(tgt[0xF800:0xFA00]), {0xFF})
tgt = T.build_target(v2user, "install", dict(park=0), user_set={"park_pm": 0})
check("only park chosen: batt from image default", T.user_cfg(tgt)["batt"], 0)

def ns(**kw):
    return types.SimpleNamespace(**dict(dict(park=None, battery=None, cutoff=None, yes=False), **kw))


answers = iter(["", "2", ""])
_inp = builtins.input
builtins.input = lambda q: next(answers)
try:
    check("CLI prompts: Enter = 10 %, '2' = NiMH, Enter = 2,30 V", T.choose_battery(ns(), T.analyze(V2REAL)), (10, 1, 2300, None))
    answers = iter(["150", "15", "0", "x", "1", "1,9", "2,33", "2,40"])
    check("CLI prompts re-ask on bad input (off-grid % and V)", T.choose_battery(ns(), T.analyze(V2REAL)), (0, 0, 2400, None))
finally:
    builtins.input = _inp
check("CLI --yes without flags keeps current values (record 15 % -> 20 %)",
      T.choose_battery(ns(yes=True), T.analyze(v2user)), (20, 0, 2150, None))
check("CLI --yes after a choice", T.choose_battery(ns(yes=True), T.analyze(tgt2)), (20, 0, 2300, None))
check("CLI flags", T.choose_battery(ns(park=20, battery="nimh", cutoff="2,35", yes=True), T.analyze(V2REAL)), (20, 1, 2350, None))

# ---------------------------------------------------------------- v7: v6 hooks (mode lock, dropped) are undone
V6LIKE = bytearray(V2)
V6LIKE[0x2AD4:0x2AD8] = bytes.fromhex("99c80000")      # v6: button pointer into the patch
V6LIKE[0x4002:0x4006] = bytes.fromhex("08f07bfc")      # v6: bl trv_encoder_hook
V6LIKE = bytes(V6LIKE)
check("head with v6 hooks: stock underneath recognised (not damaged)", T.analyze(V6LIKE)["state"] in ("patched", "current"), True)
pv = T.plan_steps(V6LIKE, V2)
check("v6 -> v7: hooks to stock first (incl. 0x2a00, 0x4000)", (pv[0]["name"], pv[0]["sectors"]), ("haki → stock", [0x2A00, 0x4000, 0xAA00]))
check("v6 -> v7: button/knob back to stock in the end", (pv[-1]["image"] == V2, V2[0x2AD4:0x2AD8].hex(), V2[0x4002:0x4006].hex()),
      (True, "59400000", "00f0cbf8"))
dev = FakeDev(v2user)
T.op_flash(lambda purpose: dev, quiet(), v2user, "install", dict(park=0, batt=1), user_set={"park_pm": 0, "batt": 1})
check("flash v2+record -> v4 with chosen battery settings",
      (T.analyze(bytes(dev.flash))["state"], T.user_cfg(bytes(dev.flash))["batt"], T.user_cfg(bytes(dev.flash))["park_pct"]),
      ("current", 1, 0.0))
check("data sectors 0xFA00.. untouched", dev.flash[0xFA00:], v2user[0xFA00:])

# ---------------------------------------------------------------- power loss at every sector
for name, start, action in [("install", STOCK, "install"), ("update v1", V1, "install"), ("restore", V2, "restore_stock")]:
    tgt = T.build_target(start, action)
    total = sum(len(s["sectors"]) for s in T.plan_steps(start, tgt))
    between_ok = mid_bad = recovered = mid_total = 0
    for k in range(1, total + 1):
        for how in ("between", "mid"):
            dev = FakeDev(start, fail_at=(k, how))
            try:
                T.op_flash(lambda purpose: dev, quiet(), start, action)
            except RuntimeError as e:
                assert "ZAPIS PRZERWANY" in str(e) and dev.stopped, e
            img = bytes(dev.flash)
            if how == "between":
                between_ok += bootable(img, start, tgt)
                # rerun from what is on the device now
                dev2 = FakeDev(img)
                T.op_flash(lambda purpose: dev2, quiet(), None, action)
                check(f"{name}: rerun after loss at #{k} reaches target", bytes(dev2.flash), tgt) if not k % 4 else None
                if bytes(dev2.flash) != tgt:
                    check(f"{name}: rerun after loss at #{k}", False)
            else:
                mid_total += 1
                if not bootable(img, start, tgt):
                    mid_bad += 1
                    # recovery from the backup taken before (start image)
                    check(f"{name}: loss inside #{k} detected as damaged", T.analyze(img)["state"], "damaged")
                    dev3 = FakeDev(img)
                    T.op_flash(lambda purpose: dev3, quiet(), None, action, backup=start)
                    recovered += bytes(dev3.flash) == tgt
    check(f"{name}: boots after loss between any two sectors ({total})", between_ok, total)
    print(f"    {name}: loss inside a sector bricks {mid_bad}/{mid_total} (stock-shared sectors 0xAA00/0xB800)")
    check(f"{name}: every brick repaired from backup straight to target", recovered, mid_bad)

# ---------------------------------------------------------------- SwdDevice against a mocked pyOCD
import pyocd.core.helpers as H  # noqa: E402
import pyocd.flash.loader as L  # noqa: E402
calls = {"modes": [], "added": [], "paout": [0xC0, 0x00]}


class FTarget:
    def read_memory_block8(self, a, n): return list(STOCK[a:a + n]) if a < 0x10000 else [0] * n
    def read32(self, a):
        if a == 0x4: return struct.unpack_from("<I", STOCK, 4)[0]
        if a == T.NVIC_ISER: return calls.get("iser", 0)
        return calls["paout"].pop(0) if calls["paout"] else 0
    def write32(self, a, v): calls.setdefault("w32", []).append((a, v))
    def resume(self): calls.setdefault("resume", 0); calls["resume"] += 1
    def halt(self): pass
    def reset(self, rt=None): calls["reset"] = rt
    def reset_and_halt(self, rt=None): calls["rah"] = rt
    def read_core_register(self, r): return (struct.unpack_from("<I", STOCK, 4)[0] & ~1) if r == "pc" else 0
    def write_core_register(self, r, v): calls.setdefault("creg", {})[r] = v


class FSession:
    def __init__(self, mode):
        self.mode, self.target, self.probe = mode, FTarget(), types.SimpleNamespace(description="Fake J-Link")
        self.options = types.SimpleNamespace(set=lambda k, v: calls.setdefault("opts", {}).__setitem__(k, v))
    def open(self):
        if self.mode == "halt" and calls.get("halt_fail"):
            raise RuntimeError("Memory transfer fault")
    def close(self): pass


def fake_session(**kw):
    calls["modes"].append(kw["options"]["connect_mode"])
    if calls.get("sleep_fails", 0) > 0:
        calls["sleep_fails"] -= 1
        return types.SimpleNamespace(open=lambda: (_ for _ in ()).throw(RuntimeError("Failed to power up DAP")),
                                     close=lambda: None)
    assert kw["options"]["target_override"] in ("hc32l130", "hc32l136") and kw["auto_open"] is False
    return FSession(kw["options"]["connect_mode"])


class FLoader:
    def __init__(self, session, progress=None, chip_erase=None, smart_flash=None, keep_unwritten=None):
        calls["loader"] = (chip_erase, smart_flash)
    def add_data(self, a, d): calls["added"].append((a, len(d)))
    def commit(self): calls["commit"] = True


orig = (H.ConnectHelper.session_with_chosen_probe, L.MemoryLoader)
H.ConnectHelper.session_with_chosen_probe = staticmethod(fake_session)
L.MemoryLoader = FLoader
T.time.sleep = lambda s: None
try:
    d = T.SwdDevice(purpose="read", log=lambda m: None).open()
    check("read connects with attach first", (calls["modes"], d.mode_used), (["attach"], "attach"))
    check("auto never uses under-reset", "under-reset" in T.SwdDevice.open.__code__.co_consts, False)
    calls["modes"].clear()
    d = T.SwdDevice(purpose="flash", log=lambda m: None).open()
    check("flash connects with attach", d.mode_used, "attach")
    try:
        d.program(V2, [0xAA00])
        check("program refuses without reset", False)
    except RuntimeError:
        check("program refuses without reset", True)
    calls["paout"] = [0xC4]; logs = []
    d.prepare_flash(logs.append)
    from pyocd.core.target import Target
    check("prepare: SYSRESETREQ reset-and-halt", calls["rah"], Target.ResetType.SYSRESETREQ)
    check("prepare: motor pins cleared, primask set", (calls["w32"][-1], calls["creg"]), ((T.GPIO_PAOUT, 0x04), {"primask": 1}))
    d.program(V2, [0xAA00, 0xB800, 0xBA00, 0xBC00])
    check("loader args and merged ranges", (calls["loader"], calls["added"]), (("sector", False), [(0xAA00, 0x200), (0xB800, 0x600)]))
    d.reset_run()
    check("final reset is software", calls["reset"], Target.ResetType.SYSRESETREQ)
    d2 = T.SwdDevice(purpose="flash", log=lambda m: None).open()
    calls["iser"] = 0x10
    try:
        d2.prepare_flash(lambda m: None)
        check("prepare refuses when NVIC not cleared (no real reset)", False)
    except RuntimeError as e:
        check("prepare refuses when NVIC not cleared (no real reset)", "nie zadziałał" in str(e) and not d2.prepared)
    calls["iser"] = 0
    check("stop_in_reset keeps MCU halted after disconnect", (d2.stop_in_reset(), calls["opts"]), (True, {"resume_on_disconnect": False}))
    calls["paout"] = [0xC0, 0xC0, 0xC0, 0xC0]; calls["resume"] = 0
    d3 = T.SwdDevice(mode="halt", purpose="read", log=lambda m: None).open()
    check("halt read: motor wait bounded, no exception", (d3.mode_used, calls["resume"]), ("halt", 3))
    calls["modes"].clear(); calls["sleep_fails"] = 5; calls["paout"] = [0xC0] * 5; calls["resume"] = 0
    msgs = []
    d4 = T.SwdDevice(purpose="read", log=msgs.append, target="hc32l136", wait_s=30).open()
    check("--wait: retries halt until MCU awake, no SEA802 motor check on L136",
          (d4.mode_used, calls["modes"], calls["resume"], sum("MCU śpi" in m for m in msgs)), ("halt", ["halt"] * 6, 0, 1))
    calls["sleep_fails"] = 10**6
    t0 = T.time.time
    clock = [0.0]
    T.time.time = lambda: clock[0]
    T.time.sleep = lambda s: clock.__setitem__(0, clock[0] + s + 0.3)
    try:
        T.SwdDevice(purpose="read", log=lambda m: None, wait_s=5).open()
        check("--wait gives up after the deadline", False)
    except RuntimeError as e:
        check("--wait gives up after the deadline", "--wait" in str(e) and "B0" in str(e))
    finally:
        T.time.time = t0; T.time.sleep = lambda s: None; calls["sleep_fails"] = 0
finally:
    H.ConnectHelper.session_with_chosen_probe, L.MemoryLoader = orig

# ---------------------------------------------------------------- web API
tmp = tempfile.mkdtemp()
board = {"flash": bytearray(STOCK)}


def factory(uid, mode, freq):
    def mk(purpose, ui):
        d = FakeDev(board["flash"], ram=ram_image(T.analyze(bytes(board["flash"]))["state"] == "current"))
        d.program_orig = d.program

        def prog(image, sectors, progress=None):
            d.program_orig(image, sectors, progress)
            board["flash"][:] = d.flash
        d.program = prog
        return d
    return mk


args = types.SimpleNamespace(backup_dir=tmp, port=0, no_browser=True)
srv, url, ws = T.web(args, factory, serve=False)
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = url.split("/?")[0]
token = url.split("t=")[1]


def call(path, body=None, tok=token, host=None):
    req = urllib.request.Request(base + path, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"X-Token": tok, "Content-Type": "application/json"} | ({"Host": host} if host else {}))
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


def wait():
    for _ in range(100):
        st, j = call("/api/job")
        if not j["running"]:
            return j
        time.sleep(0.05)


check("web: bad token rejected", call("/api/job", tok="x")[0], 403)
check("web: foreign Host rejected", call("/api/job", host="evil.example")[0], 403)
with urllib.request.urlopen(url) as r:
    html = r.read().decode()
check("web: page served with token", token in html and "__TOKEN__" not in html, True)
check("web: plan before read refused", call("/api/plan", {"action": "install"})[0], 400)
call("/api/read", {"label": "salon"})
j = wait()
check("web: read ok", (j["error"], j["state"]["analysis"]["state"], j["state"]["live"]["temp"]), (None, "stock", 21.3))
check("web: backup listed", any(b.startswith("salon_") for b in j["state"]["backups"]), True)
st, p = call("/api/plan", {"action": "install", "overrides": {"kp": 12, "park": 100, "batt": 0, "bpark": 2150, "npark": 2300},
                           "user_set": {"park_pm": 100, "batt": 0, "cut_alk": 2150, "cut_nimh": 2350}})
check("web: plan", (st, [s["name"] for s in p["steps"]], p["sha"]), (200, ["kod łatki", "haki → docelowe"], T.PATCH["target_code_sha"]))
check("web: bad param refused", call("/api/plan", {"action": "install", "overrides": {"kp": 99}})[0], 400)
check("web: bad battery value refused", call("/api/plan", {"action": "install", "user_set": {"batt": 5}})[0], 400)
check("web: no lock checkbox any more", 'id="lock"' in html, False)
check("web: off-grid park / cut-off refused",
      [call("/api/plan", {"action": "install", "user_set": u})[0] for u in ({"park_pm": 150}, {"cut_alk": 2160}, {"cut_nimh": 2650},
                                                                         {"cut_alk": 1950})],
      [400, 400, 400, 400])
check("web: off-grid cut-off in overrides refused", call("/api/plan", {"action": "install", "overrides": {"npark": 2310}})[0], 400)
call("/api/flash", {"action": "install", "overrides": {}})
j = wait()
check("web: flash ok", (j["error"], j["state"]["analysis"]["state"], bytes(board["flash"]) == V2), (None, "current", True))
call("/api/live", {})
j = wait()
check("web: live after flash", (j["error"], j["state"]["live"]["patch"]["running"]), (None, True))
bk = [b for b in j["state"]["backups"] if b.startswith("salon_")][0]
with urllib.request.urlopen(f"{base}/api/backup?t={token}&f={bk}") as r:
    check("web: backup download", r.read(), STOCK)
call("/api/flash", {"action": "restore_backup", "backup": bk})
j = wait()
check("web: restore from backup", (j["error"], bytes(board["flash"]) == STOCK), (None, True))
srv.shutdown()
shutil.rmtree(tmp)

# v11: stock_thermostat
T.set_profile("sea802")
check("v11: stock_thermostat field (index 25 of the shared table), default 0", (T.field_index("stock"), T.default_params()["stock"]), (25, 0))
st11 = T.build_target(STOCK, "install", {"stock": 1})
check("v11: --stock on -> image parameter 1", T.params_of(st11)["values"]["stock"], 1)
check("v11: mode 10 named", T.PROF["modes"][10], "oryginalny algorytm (stock)")

print("FAILURES:", FAIL)
sys.exit(1 if FAIL else 0)
