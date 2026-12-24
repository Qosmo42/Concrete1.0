#!/usr/bin/env python3
"""Offline tests of the AVATTO profile in sea802_tool.py (needs avatto/stock/avatto_dump.bin and stock/hc32_dump.bin)."""
import os, shutil, struct, sys, tempfile, threading, time, types, urllib.request, json, builtins

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import sea802_tool as T  # noqa: E402

AV = open(os.path.join(HERE, "..", "avatto", "stock", "avatto_dump.bin"), "rb").read()
SEA = open(os.path.join(HERE, "..", "stock", "hc32_dump.bin"), "rb").read()
AV_CODE = os.path.join(HERE, "..", "avatto", "build", "avatto_trv_code.bin")
FAIL = 0


def check(name, got, exp=True):
    global FAIL
    ok = got == exp
    FAIL += not ok
    print(f"{'OK ' if ok else 'BAD'} {name}" + ("" if ok else f": got {got!r} expected {exp!r}"))


class Crash(Exception):
    pass


class FakeDev:
    def __init__(self, flash, fail_at=None, ram=None, target="hc32l136"):
        self.flash = bytearray(flash)
        self.mode_used, self.desc, self.target = "halt", "FakeProbe", target
        self.fail_at, self.count, self.ram = fail_at, 0, ram
        self.prepared = False

    def open(self):
        return self

    def prepare_flash(self, log):
        self.prepared = True

    def stop_in_reset(self):
        return True

    def read(self, addr, n, progress=None):
        if addr >= 0x20000000:
            return self.ram if self.ram is not None else bytes(n)
        return bytes(self.flash[addr:addr + n])

    def program(self, image, sectors, progress=None):
        assert self.prepared
        for s in sectors:
            self.count += 1
            if self.fail_at and self.count == self.fail_at:
                self.flash[s:s + T.SECTOR] = b"\xff" * T.SECTOR
                raise Crash(f"power lost at {s:#x}")
            self.flash[s:s + T.SECTOR] = image[s:s + T.SECTOR]

    def reset_run(self):
        pass

    def close(self):
        pass


def quiet():
    ui = T.Ui()
    ui.log = lambda m: ui.lines.append(m)
    return ui


def ns(**kw):
    return types.SimpleNamespace(**dict(dict(park=None, battery=None, cutoff=None, comp=None, yes=False), **kw))


# ---------------------------------------------------------------- detection
check("payload of the AVATTO patch embedded", T.PATCHES["avatto"] is not None and T.PATCHES["avatto"]["version"], 12)
check("detect: AVATTO stock -> avatto", T.detect_profile(AV), "avatto")
check("detect: SEA802 stock -> sea802", T.detect_profile(SEA), "sea802")
check("detect: random image -> None", T.detect_profile(bytes(range(256)) * 256), None)
T.set_profile("avatto")
a = T.analyze(AV)
check("AVATTO stock analysed", (a["state"], a["profile"], a["data_sectors"]), ("stock", "avatto", {"0xfc00": 512, "0xfe00": 85}))
check("SEA802 image seen with the AVATTO profile is unknown", T.analyze(SEA)["state"], "unknown")

# ---------------------------------------------------------------- build / plan
V = T.build_target(AV, "install")
check("install image = make output (avatto_trv_code.bin)", V[:T.CODE_END], open(AV_CODE, "rb").read())
check("install image sha = embedded target", T.sha(V[:T.CODE_END]), T.PATCH["target_code_sha"])
check("installed: current", T.analyze(V)["state"], "current")
steps = T.plan_steps(AV, V)
check("install plan: code, then hooks", [s["name"] for s in steps], ["kod łatki", "haki → docelowe"])
check("hook sectors", T.fmt_sectors(steps[1]["sectors"]), "0x1e00–0x21ff, 0x5a00, 0x6400, 0x6c00")
check("code sectors", T.fmt_sectors(steps[0]["sectors"]), "0x8000–0x99ff")
check("restore = stock code", T.build_target(V, "restore_stock")[:T.CODE_END], AV[:T.CODE_END])
check("restore plan: hooks first, then code", [s["name"] for s in T.plan_steps(V, T.build_target(V, "restore_stock"))],
      ["haki → stock", "czyszczenie obszaru łatki"])
check("data sectors untouched by install", V[T.CODE_END:], AV[T.CODE_END:])


def safe(img, target):
    """Stock underneath; any non-stock hook points into complete patch code."""
    if T.sha(T.unpatch(img)[:T.CODE_END]) != T.STOCK_CODE_SHA:
        return False
    hooked = any(img[a:a + len(o)] != o for a, o, _ in T.sites())
    return not hooked or img[0x8000:T.CODE_END] == target[0x8000:T.CODE_END]


for name, start, action in [("install", AV, "install"), ("restore", V, "restore_stock")]:
    tgt = T.build_target(start, action)
    n = sum(len(s["sectors"]) for s in T.plan_steps(start, tgt))
    ok = True
    for k in range(1, n + 1):
        dev = FakeDev(start, fail_at=k)
        try:
            T.op_flash(lambda p: dev, quiet(), start, action)
        except RuntimeError:
            pass
        img = bytes(dev.flash)
        # an erased sector = damaged; otherwise every intermediate state must be safe
        if T.analyze(img)["state"] == "damaged":
            continue
        ok &= safe(img, tgt)
    check(f"power loss at every sector ({name}, {n}): safe or detected as damaged", ok)
dmg = bytearray(V); dmg[0x5A00:0x5C00] = b"\xff" * 0x200
check("erased hook sector -> damaged", T.analyze(bytes(dmg))["state"], "damaged")
check("repair from the stock backup allowed", T.repair_ok(bytes(dmg), AV), (True, ""))
rep = T.build_target(bytes(dmg), "install", backup=AV)
check("repair + install = normal install", rep[:T.CODE_END], V[:T.CODE_END])

# ---------------------------------------------------------------- settings record v5 (heat compensation)
rec_v4 = T.user_record(20, 200, 150, 1, 3300, 3500, comp=1)
m, kp, ti, park, s1, bt, s3, ca, cn, s4, comp, s5, rsv = struct.unpack_from("<IHHHHHHHHHHHH", rec_v4)
check("record v5 layout = firmware (comp, sum5, reserved)", (comp, s5, rsv),
      (1, (0x55AA + kp + ti + park + bt + ca + cn + comp) & 0xFFFF, 0xFFFF))
img = bytearray(V); img[0xFA00:0xFC00] = rec_v4; img = bytes(img)
uc = T.user_cfg(img)
check("record parsed", (uc["kp"], uc["park_pct"], uc["batt"], uc["cut_alk"], uc["cut_nimh"], uc["comp"]), (20, 15.0, 1, 3300, 3500, 1))
bs = T.battery_settings(img)
check("effective settings from the record", (bs["batt"], bs["cut"], bs["comp"], bs["src"]["comp"]),
      (1, {0: 3300, 1: 3500}, 1, "Zigbee (0xFA00)"))
tgt = T.build_target(img, "install", dict(comp=0, npark=3450), user_set={"comp": 0, "cut_nimh": 3450})
uc = T.user_cfg(tgt)
check("choice when flashing rewrites the record (comp off, NiMH 3,45 V, rest kept)",
      (uc["kp"], uc["ti"], uc["batt"], uc["cut_alk"], uc["cut_nimh"], uc["comp"]), (20, 200, 1, 3300, 3450, 0))
check("v5 record: no Kd", uc.get("kd"), None)
# Kd (v6): kept when the tool rewrites the record, read like the firmware (offset 28 + sum)
rec_kd = T.user_record(20, 200, 150, 1, 3300, 3500, comp=1, kd=25)
check("record v6: Kd at offset 28 with its sum", struct.unpack_from("<HH", rec_kd, 28), (25, (0xA55A + 25) & 0xFFFF))
img = bytearray(V); img[0xFA00:0xFC00] = rec_kd; img = bytes(img)
check("Kd parsed", T.user_cfg(img)["kd"], 25)
tgt = T.build_target(img, "install", dict(comp=0), user_set={"comp": 0})
check("choice when flashing keeps Kd from the record", (T.user_cfg(tgt)["kd"], T.user_cfg(tgt)["comp"]), (25, 0))
bad = bytearray(img); struct.pack_into("<H", bad, 0xFA00 + 30, 0x1234)
check("bad Kd sum: ignored", T.user_cfg(bytes(bad))["kd"], None)
check("defaults: Kd 10, D sampling 600 s", (T.default_params()["kd"], T.default_params()["dper"]), (10, 600))
fi = T.field_index
vals = [T.default_params()[f[1]] & 0xFFFF for f in T.FIELDS]
vals[fi("rezero")], vals[fi("comp")] = 48, 1
sn = {"n": len(T.FIELDS), "ver": 9, "mask": (1 << fi("rezero")) | (1 << fi("comp")), "vals": vals}
_sb = T.snapshot_bytes(sn); img7 = bytearray(img); img7[0xFA20:0xFA20 + len(_sb)] = _sb; img7 = bytes(img7)
check("AVATTO snapshot: rezero from Zigbee, comp (own DP 144) not taken from it", T.snapshot_of(img7)["params"], {"rezero": 48})
tgt = T.build_target(img7, "install", dict(comp=0), user_set={"comp": 0})
check("AVATTO: choice when flashing keeps the snapshot", (T.user_cfg(tgt)["comp"], T.snapshot_of(tgt)["params"]), (0, {"rezero": 48}))
# v8 snapshot (own numbering: 10 berr .. 23 rezero, 24 kd, 25 dper, 26 stock): read in the shared order, written so
old = ["kp", "ti", "open", "max", "close", "db", "step", "interval", "big", "iinit", "berr", "boost", "bper", "park",
       "bexit", "exttmo", "refresh", "iband", "batt", "npark", "nexit", "bpark", "comp", "rezero", "kd", "dper", "stock"]
ov = [T.default_params()[k] & 0xFFFF for k in old]
ov[old.index("rezero")], ov[old.index("dper")], ov[old.index("berr")] = 48, 900, 5
sn8 = {"n": 27, "ver": 8, "mask": sum(1 << old.index(k) for k in ("rezero", "dper", "berr")), "vals": ov}
_sb = T.snapshot_bytes(sn8); img8 = bytearray(img); img8[0xFA20:0xFA20 + len(_sb)] = _sb; img8 = bytes(img8)
check("AVATTO v8 snapshot read in the shared order", T.snapshot_of(img8)["params"], {"rezero": 48, "dper": 900, "berr": 5})
tgt8 = T.build_target(img8, "install", {}, user_set={"comp": 0})
x = T.snapshot_of(tgt8)
check("... rewritten on install as v12, 30 values, same settings", (x["ver_read"], x["n"], x["params"]),
      (12, 30, {"rezero": 48, "dper": 900, "berr": 5}))
v3 = bytearray(V); v3[0x6D8A:0x6D8E] = bytes.fromhex("02f033f8"); v3 = bytes(v3)     # v3: bl av_key_hook
pv = T.plan_steps(v3, V)
check("v3 -> v4: key hook back to stock", (pv[0]["name"], pv[-1]["image"][0x6D8A:0x6D8E].hex()), ("haki → stock", "fcf76df9"))
check("defaults: cut-offs 3,45 V, comp off", (T.default_params()["bpark"], T.default_params()["npark"],
                                              T.default_params()["comp"]), (3450, 3450, 0))
check("exit = max(exit, cut-off + 200)", (T.exit_mv(T.default_params(), 0), T.exit_mv(dict(T.default_params(), bpark=3700), 0)),
      (3750, 3900))
check("params: 0,05 V grid from 3,00 V; comp 0..1",
      (T.check_params({"bpark": 3025}) != [], T.check_params({"npark": 3500, "comp": 1}), T.check_params({"comp": 2}) != []),
      (True, [], True))
check("parse_volt AVATTO range", ([T.parse_volt(x) for x in ("3,45", "3", "3.9")]), [3450, 3000, 3900])
try:
    T.parse_volt("2,15")
    check("2,15 V rejected for AVATTO", False)
except ValueError:
    check("2,15 V rejected for AVATTO", True)

# ---------------------------------------------------------------- CLI questions
answers = iter(["", "", "", ""])
_inp = builtins.input
builtins.input = lambda q: next(answers)
try:
    check("CLI prompts (Enter x4): 10 %, alkaline, 3,45 V, comp off", T.choose_battery(ns(), T.analyze(AV)), (10, 0, 3450, 0))
    answers = iter(["20", "2", "3,6", "x", "1"])
    check("CLI prompts: NiMH 3,60 V, comp on (bad answer re-asked)", T.choose_battery(ns(), T.analyze(AV)), (20, 1, 3600, 1))
finally:
    builtins.input = _inp
check("CLI flags --comp on", T.choose_battery(ns(park=0, battery="alkaline", cutoff="3,3", comp="on", yes=True), T.analyze(AV)),
      (0, 0, 3300, 1))
check("CLI --yes keeps the record values", T.choose_battery(ns(yes=True), T.analyze(img)), (20, 1, 3500, 1))

# ---------------------------------------------------------------- flash through the fake probe + live RAM
ram = bytearray(0x2000)
struct.pack_into("<HH", ram, 0xC6, 213, 210)
struct.pack_into("<H", ram, 0x84, 3400)              # 4150 mV
struct.pack_into("<I", ram, 0xAC, 900); struct.pack_into("<I", ram, 0x378, 22500)
ram[0x128] = 1
dev = FakeDev(AV, ram=bytes(ram))
r = T.op_flash(lambda p: dev, quiet(), AV, "install", dict(comp=1), user_set={"comp": 1})
check("flash install on AVATTO", (r["changed"], T.analyze(bytes(dev.flash))["state"]), (True, "current"))
st = T.PATCH["sym"]["state"] - 0x20000000
struct.pack_into("<I", ram, st, T.S_MAGIC)
for k, v in dict(integ=150000, u_pm=174, err_dc=2, tctrl_dc=213, cmd_pm=340, moves=7, mv=4150, t_raw=215, mode=0).items():
    o, fmt = T.PATCH["off"][k]
    struct.pack_into(fmt, ram, st + o, v)
cfg = T.PATCH["sym"]["cfg"] - 0x20000000
struct.pack_into("<IH" + "H" * len(T.FIELDS), ram, cfg, T.P_MAGIC, 1, *[T.default_params()[f[1]] for f in T.FIELDS])
live = T.decode_live(bytes(ram), T.analyze(bytes(dev.flash)))
check("live decode AVATTO", (live["temp"], live["batt_mv"], live["pos_pct"], live["patch"]["mode"], live["patch"]["demand_pct"],
                             live["patch"]["batt_rest_mv"], live["patch"]["head_raw"]), (21.3, 4150, 4, "PI", 17.4, 4150, 21.5))
dev2 = FakeDev(AV, target="hc32l130")
try:
    T.op_flash(lambda p: dev2, quiet(), AV, "install")
    check("flash with the wrong SWD target refused", False)
except RuntimeError as e:
    check("flash with the wrong SWD target refused", "hc32l136" in str(e))

# ---------------------------------------------------------------- web: read recognises the head
T.set_profile("sea802")
tmp = tempfile.mkdtemp()
board = {"flash": bytearray(AV)}


def factory(uid, mode, freq):
    def mk(purpose, ui):
        d = FakeDev(board["flash"], target=args.target)
        po = d.program

        def prog(image, sectors, progress=None):
            po(image, sectors)
            board["flash"][:] = d.flash
        d.program = prog
        return d
    return mk


args = types.SimpleNamespace(backup_dir=tmp, port=0, no_browser=True, target="hc32l130", wait=0)
srv, url, ws = T.web(args, factory, serve=False)
threading.Thread(target=srv.serve_forever, daemon=True).start()
token = url.split("t=")[1]
base = url.split("/?")[0]


def call(path, body=None):
    req = urllib.request.Request(base + path, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"X-Token": token, "Content-Type": "application/json", "Host": "127.0.0.1"})
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read())


def wait():
    for _ in range(100):
        st, j = call("/api/job")
        if not j["running"]:
            return j
        time.sleep(0.05)


check("web starts with the SEA802 profile", ws.state["profile"]["key"], "sea802")
call("/api/read", {"label": "avatto", "wait": 30})
j = wait()
check("web read: AVATTO recognised, SWD target switched",
      (j["error"], j["state"]["profile"]["key"], j["state"]["analysis"]["state"], args.target, args.wait),
      (None, "avatto", "stock", "hc32l136", 30))
check("web: profile info for the GUI", (j["state"]["profile"]["cells"], j["state"]["profile"]["cut_min"],
                                        j["state"]["profile"]["has_comp"], j["state"]["version"]), (3, 3000, True, 12))
check("web: AVATTO fields incl. comp/rezero", {"comp", "rezero"} <= {f["short"] for f in j["state"]["fields"]})
st, p = call("/api/plan", {"action": "install", "overrides": {"comp": 1, "bpark": 3450, "npark": 3450, "park": 100, "batt": 0},
                           "user_set": {"comp": 1, "park_pm": 100, "batt": 0, "cut_alk": 3450, "cut_nimh": 3450}})
check("web plan AVATTO", (st, [s["name"] for s in p["steps"]]), (200, ["kod łatki", "haki → docelowe"]))
check("web: off-grid / out-of-range AVATTO values refused",
      [call("/api/plan", {"action": "install", "user_set": u})[0] for u in ({"cut_alk": 2150}, {"comp": 2}, {"cut_nimh": 3460})],
      [400, 400, 400])
call("/api/flash", {"action": "install", "overrides": {"comp": 1}, "user_set": {"comp": 1}})
j = wait()
check("web flash AVATTO", (j["error"], j["state"]["analysis"]["state"], T.battery_settings(bytes(board["flash"]))["comp"]),
      (None, "current", 1))
with urllib.request.urlopen(url) as r:
    html = r.read().decode()
check("GUI page served", "id=\"hdr\"" in html and "comp" in html)
srv.shutdown()
shutil.rmtree(tmp)
T.set_profile("sea802")

# v8: stock_thermostat
T.set_profile("avatto")
check("v8: stock_thermostat field (index 25 of the shared table since v9), default 0", (T.field_index("stock"), T.default_params()["stock"]), (25, 0))
st8 = T.build_target(AV, "install", {"stock": 1})
check("v8: --stock on -> image parameter 1", T.params_of(st8)["values"]["stock"], 1)
check("v8: mode 10 named (shared list since v9)", T.PROF["modes"][10], "oryginalny algorytm (stock)")

print("FAILURES:", FAIL)
sys.exit(1 if FAIL else 0)
