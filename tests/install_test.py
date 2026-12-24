#!/usr/bin/env python3
"""install.py without a car: its commands run in a real shell, $P is a make-believe host program folder, PATH has only commands that the
NBT has.   install_test.py [dash|ksh]   The connection breaks at every step (before it, after it, and with half of a file copied).

The menu and the window of the Windows zips (src/windows/) are tested here too; with RELEASE only what that zip has, on Windows also its .bat files and the window's buttons.
Once also the way a user does it: the program install.py, over SSH, to a small SSH server on this computer that accepts only what the NBT's
old one can do. QUICK=1: without the broken connections. RELEASE=<unpacked zip>: tests that one's install.py and files.
On Windows the shell is the dash that comes with Git, and file modes are not compared: Windows has none."""
import concurrent.futures, io, os, re, shutil, socket, stat, subprocess, sys, tempfile, threading, time
sys.dont_write_bytecode = True
WIN = os.name == "nt"; RELEASE = os.environ.get("RELEASE")
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); sys.path.insert(0, os.path.abspath(RELEASE) if RELEASE else ROOT)
import install as D
SHELL = sys.argv[1] if len(sys.argv) > 1 else "dash"
GIT = os.path.join(os.path.dirname(os.path.dirname(shutil.which("git") or "")), "usr", "bin") if WIN else ""      # Git for Windows: sh, cat, tar, ...
SH = shutil.which(SHELL, path=GIT or None) or sys.exit("missing: " + SHELL); T = os.path.realpath(tempfile.mkdtemp(prefix="nbtw-install.")).replace("\\", "/"); BAD = 0; CMDS = set()
def read(p):
    with open(p, encoding="utf-8") as f: return f.read()
VER = read(os.path.join(RELEASE or ROOT, "src/controller/VERSION")).strip()


def write(p, data, mode=0o644):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "wb") as f: f.write(data if isinstance(data, bytes) else data.encode())
    os.chmod(p, mode)
# our own files: the real scripts, small stand-ins for the built programs, so the test needs no build; or all of a release
D.ROOT = T + "/repo"
if RELEASE: shutil.copytree(RELEASE, D.ROOT)
else:
    shutil.copytree(os.path.join(ROOT, "src/controller"), os.path.join(D.ROOT, "src/controller"))
    for x in ("install.py", "nbt_ssh.py"): shutil.copy(os.path.join(ROOT, x), D.ROOT)
for src, _, _ in D.FILES + D.LFILES:
    if not RELEASE and src.startswith("build/"): write(os.path.join(D.ROOT, src), b"\x7fELF " + src.encode() * 50)
# the host program's folder as it is in a car, with made-up contents; slot b is in use
SRC = T + "/orig/NbtAndroidAutoRT"; big = bytes(range(256)) * 60
BOOT = "#!/bin/sh\nP=%s\nif test -e $P/trace-cluster -a -f $P/cluster-trace.sh; then\n  sh $P/cluster-trace.sh 3600 </dev/null >/dev/null 2>&1 &\nfi\n" % D.P
for s, v in (("a", "2026.12.12.36-57b2bb5b"), ("b", "2026.12.14.48-be19f03d")):
    for name, data, mode in (("version", v + "\n", 0o644), ("boot.sh", BOOT, 0o755), ("nbt_carplay", big, 0o755), ("assets/icon.png", big[:900], 0o644), ("empty", "", 0o644)): write("%s/slot-%s/%s" % (SRC, s, name), data, mode)
    os.symlink("nbt_carplay", "%s/slot-%s/link" % (SRC, s))
for name, data, mode in (("slot", "b\n", 0o644), ("bt-own-addr", "66:77:88:99:AA:BB\n", 0o666), ("bt-user", "00:11:22:33:44:55 x\n", 0o666), ("vid.dpi", "160\n", 0o644), ("open-on-connect", "always\n", 0o644),
                         ("session-logs", "", 0o644), ("carplay/identity", big[:64], 0o600), ("logs/native.log", "x\n", 0o666), ("freeze-1212-153551/153551/state.txt", "x\n", 0o666)): write("%s/%s" % (SRC, name), data, mode)
os.makedirs(SRC + "/logs.prev"); os.makedirs(SRC + "/empty-folder")
BIN = T + "/bin"; os.makedirs(BIN)
for c in () if WIN else "cat ls rm mv cp mkdir chmod tar date grep tail sleep touch sed cksum".split(): os.symlink(shutil.which(c), os.path.join(BIN, c))


def X(name, body): write(os.path.join(BIN, name), "#!/bin/bash\n" + body, 0o755)
X("uname", "echo 'QNX hu-intel 6.5.0 2013/07/12-16:53:36EDT x86pc x86'\n")
X("pidin", "[ \"$1\" = info ] && { echo 'CPU:X86 FreeMem:443Mb/1024Mb'; exit; }\necho '1 procnto'; [ -f $NBT/runs ] && echo \"77 sh $NBT$PP/nbt-wireless/wireless.sh run\"; exit 0\n")
X("df", "echo \"/dev/${DISK:-sda0t178} 507888 50396 ${FREE:-457492} 10% /fs/sda1/\"\n")


class Broken(OSError): pass
ENV = {"PATH": BIN + os.pathsep + GIT, "SYSTEMROOT": os.environ["SYSTEMROOT"]} if WIN else {"PATH": BIN}
def shell(c):
    """a command as a file on Windows: there the arguments of a program are one string, which every program takes apart in its own way"""
    if not WIN: return [SH, "-c", c]
    f, p = tempfile.mkstemp(dir=T, suffix=".sh"); os.write(f, c.encode()); os.close(f); return [SH, p.replace("\\", "/")]
def mode(p): return 0 if WIN else stat.S_IMODE(os.lstat(p).st_mode)


class Fake:
    """breaks: the number of the command, and how (before, after, half). main: nbt-aacp's own installer works on it too, with its own commands"""
    main = False
    def __init__(self, breaks=None, how="before", env=None):
        self.k, self.breaks, self.how, self.env = 0, breaks, how, env or {}
        self.r = tempfile.mkdtemp(dir=T).replace("\\", "/"); os.makedirs(self.r + os.path.dirname(D.P)); shutil.copytree(SRC, self.r + D.P, symlinks=True); os.makedirs(self.r + "/fs/ram3/nbt-wl")
        write(self.r + "/fs/ram3/nbt-aa-state", "state=waiting_for_phone\n"); write(self.r + "/usr/sbin/usb", "#!/bin/sh\necho 'Vendor : 0x2357'; echo 'Product : 0x011e'\n", 0o755)
        self.before = self.all()
    def f(self, p): return self.r + p
    def raw(self, cmd, data=None, timeout=0):
        if not self.main: CMDS.add(cmd)
        self.k += 1; self.code = 0; b = self.breaks == self.k
        if b and self.how == "before": raise Broken("connection")
        if b and self.how == "half" and data: data = data[:len(data) // 2]
        m = re.search(r"sh \S*wireless\.sh (start|stop|status)", cmd)
        if m and os.path.exists(self.r + D.H + "/wireless.sh"):      # the controller itself is tested by controller.sh
            v = self.r + "/runs"
            if m[1] == "start": write(v, ""); write(self.r + "/fs/ram3/nbt-wl/log", "iPhone connected\n")
            if m[1] == "stop" and os.path.exists(v): os.remove(v)
            out = b"good\nCODE=0\n"
        else:
            c = cmd.replace("/var/opt", self.r + "/var/opt").replace("/fs/ram3", self.r + "/fs/ram3").replace("/usr/sbin/usb", self.r + "/usr/sbin/usb")
            if "/btlink - w" in c: c = "echo 'iphone=00:11:22:33:44:55 android=00:AA:AA:AA:AA:AA'; echo CODE=0"
            if self.main:
                if "$S/nbt_reset" in c: self.resets = getattr(self, "resets", 0) + 1; return b""
                c = c.replace("'/opt/", "'%s/opt/" % self.r)
            p = subprocess.run(shell(c), input=data if data is not None else b"", stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=dict(ENV, NBT=self.r, PP=D.P, HOME=self.r, **self.env)); out, self.code = p.stdout, p.returncode
        if b: raise Broken("connection")
        return out
    def all(self):
        """every file that is not ours: contents and mode"""
        d = {}
        for a, b, c in os.walk(self.r + D.P):
            if a == self.r + D.P: b[:] = [x for x in b if not x.startswith(("nbt-wireless", "langas"))]; c = [x for x in c if x not in D.OURS]
            for x in b + c:
                p = os.path.join(a, x); s = os.lstat(p)
                if stat.S_ISREG(s.st_mode):
                    with open(p, "rb") as f: h = D.sha(f.read())
                else: h = os.readlink(p) if stat.S_ISLNK(s.st_mode) else ""
                d[os.path.relpath(p, self.r).replace(os.sep, "/")] = (mode(p), h)
        return d
    def without_label(self):
        """like all(), but our mark in the version text is allowed (and its unfinished .n file)"""
        d = {k: v for k, v in self.all().items() if not k.endswith("/version.n")}
        for k in d:
            if k.endswith("/version"): d[k] = (d[k][0], D.sha(D.plain(read(os.path.join(self.r, k))).encode()))
        return d
    def ours(self): return sorted(x for x in os.listdir(self.r + D.P) if x.startswith(("nbt-wireless", "langas")) or x in D.OURS)


OUT = []; INSTALLED = ["cluster-trace.sh", "langas", "nbt-wireless"]
def inst(n, **k): return D.Installer(n, k.pop("yes", True), out=lambda s="": OUT.append(str(s)), flush=0, backups=n.r + "/backups", logs=n.r + "/logs", **k)   # --yes, unless yes=False
def OK(txt, g):
    """a text that begins with ~ is only shown when it is bad"""
    global BAD
    if not g: BAD += 1
    if not g or not txt.startswith("~"): print("  %s %s" % ("ok  " if g else "BAD ", txt.lstrip("~")), flush=True)
def problem(f):
    try: f(); return None
    except (D.Problem, OSError) as e: return str(e) or "problem"


print("== the whole way (%s)" % os.path.basename(SH)); n = Fake(); d = inst(n)
OK("check: can be installed, writes nothing", d.check() is True and n.ours() == [] and n.all() == n.before)
d.install(); OK("installed, automatic start off", n.ours() == INSTALLED and d.intact() == VER)
H = n.f(D.H); m = lambda p: stat.S_IMODE(os.stat(p).st_mode); OLDFILES = ("last-phone", "known-phones")
if not WIN: OK("modes: conf 600, folder and state 700, programs 700", [m(H + x) for x in ("/conf", "", "/state", "/nbtwifi", "/wireless.sh", "/shim/libusbdi.so.2")] == [0o600, 0o700, 0o700, 0o700, 0o700, 0o755] and m(n.f(D.RUN)) == 0o700)
LA = n.f(D.LA); OK("the animation: langas/ with its program, both pictures and the version, nothing else", sorted(os.listdir(LA)) == ["langas", "langas-en.bin", "langas-lt.bin", "sha256", "version"] and read(LA + "/version").strip() == VER and (WIN or [m(LA), m(LA + "/langas"), m(LA + "/langas-lt.bin")] == [0o755, 0o700, 0o644]))
conf = lambda: dict(l.split("=", 1) for l in read(H + "/conf").splitlines()); PW = conf()["PASS"].strip("'"); NAME = conf()["SSID"].strip("'")
c = subprocess.run(shell('. %s/conf; echo "$SSID|$CHANNEL|$STATE|${#PHONE}|${#CAR}|$PASS"' % H), capture_output=True, text=True).stdout.strip(); OK("a shell can read conf", re.fullmatch("nbt-wireless-[0-9A-F]{4}", NAME) and c == "%s|36|%s/state|17|17|%s" % (NAME, D.H, PW))
n2 = Fake(); inst(n2).install(); p2 = re.search(r"^PASS='?([^'\n]+)", read(n2.f(D.H + "/conf")), re.M)[1]; OK("the Wi-Fi password is long and another one in every car", len(PW) >= 20 and len(p2) >= 20 and PW != p2)
V = {s: read(n.f(D.P + "/slot-%s/version" % s)) for s in "ab"}; OK("\"About\": " + V["b"].strip(), re.match(r"2026\.\d+\.\d+\.\d+-%s-be19" % re.escape(D.mark(VER)), V["b"]) and D.without_w(V["b"]) == D.without_w(V["b"].replace(D.mark(VER), "W12.31.7")) == "2026.12.14.48-be19f03d\n" and "-W" not in V["a"] and (WIN or m(n.f(D.P + "/slot-b/version")) == 0o644))
pv = n.f(D.P + "/slot-b/version")
for before in ("2026.12.14.48-be19f03d+nbt-wireless\n", "2026.12.14.48-W1231-be19f03d+nbt-wireless\n"):      # write(): bytes, Windows would make \r\n of a text
    write(pv, before); d.label(VER); a = read(pv); OK("\"About\" with our plugin's package: our version in place of +nbt-wireless (%s)" % a.strip(), a == "2026.12.14.48-be19f03d" + D.our_end("2026.12.14.48-be19f03d", VER) + "\n" and "+nbt-wireless" not in a and len("Slot A: " + a.strip() + " (in use)") <= 52)
    write(pv, a); d.label(VER); OK("labelled again: the same", read(pv) == a); d.label(); OK("without the label: +nbt-wireless again", read(pv) == "2026.12.14.48-be19f03d+nbt-wireless\n")
OK("our version in \"About\" for every kind of version", all(D.plain(D.with_version("2026.12.14.48-be19f03d+nbt-wireless\n", v)) == "2026.12.14.48-be19f03d+nbt-wireless\n" and "+nbt-wireless" not in D.with_version("2026.12.14.48-be19f03d+nbt-wireless\n", v) for v in ("v2026.12.20.2", "v2026.12.21", "v2026.12.20-rc2", "v2026.12.31.12", "v2026.12.31-rc23")))
write(pv, V["b"]); d.label(VER); OK("mark short enough for \"About\": " + D.mark(VER), len("Slot A: " + V["b"].strip() + "+CLEAN (in use)") <= 52 and read(pv) == V["b"])
d.start(); OK("does not overwrite a running one", "first stop" in (problem(d.install) or "")); d.enable(); OK("switched on", os.path.exists(n.f(D.AUTO)) and read(H + "/starts") == "0\n"); d.status(); d.logs()
write(H + "/state/key", "pairing"); write(H + "/logs/session-1.txt", "events " + PW); write(H + "/gave-up", "x")
for x in OLDFILES: write(H + "/" + x, "00:22:22:22:22:22\n")
d.stop(); z = conf(); OK("conf: other phones may connect, no Android address", z.get("ANYPHONE") == "1" and "ANDROID" not in z)
d.android = "00:AA:AA:AA:AA:AA"; d.install(); z = conf(); d.android = None; d.anyphone = False; d.install(); y = conf(); OK("the Android address is written and stays when updating; --own-only: no ANYPHONE", z.get("ANDROID") == y.get("ANDROID") == "00:AA:AA:AA:AA:AA" and z.get("ANYPHONE") == "1" and "ANYPHONE" not in y)
d.android = "no"; d.anyphone = True; d.install(); z = conf(); d.android = None; d.install(); y = conf(); OK("--no-android: ANDROID=no, ANYPHONE stays; the next installation has Android again", z.get("ANDROID") == "no" and z.get("ANYPHONE") == "1" and "ANDROID" not in y)
OK("the Wi-Fi name and password stay when updating", conf()["PASS"].strip("'") == PW and conf()["SSID"].strip("'") == NAME)
write(H + "/conf", read(H + "/conf").replace(NAME, "nbt-wireless")); d.install(); z = conf(); OK("an old name without the 4 characters gets them, the password stays", re.fullmatch("nbt-wireless-[0-9A-F]{4}", z["SSID"].strip("'")) and z["PASS"].strip("'") == PW)
OK("remembered phones stay when updating", all(read(H + "/" + x) == "00:22:22:22:22:22\n" for x in OLDFILES))
OK("updated: pairing stays, automatic start off, nothing old left", read(H + "/state/key") == "pairing" and n.ours() == INSTALLED and os.path.exists(H + "/logs/session-1.txt"))
d.start(); d.enable(); d.disable(); OK("switched off and stopped", not os.path.exists(n.f(D.AUTO)) and not os.path.exists(n.r + "/runs"))
write(LA + "/isjungta", ""); write(LA + "/startai", "2\n"); d.install(); OK("an update: the animation switched off stays off, its restart guard starts again", os.path.exists(LA + "/isjungta") and not os.path.exists(LA + "/startai") and read(LA + "/version").strip() == VER)
d.status(); OK("status shows the animation", any(x.startswith("Animation: %s, switched off" % VER) for x in OUT[-12:])); os.remove(LA + "/isjungta")
write(LA + "/langas", "damaged"); d.status(); OK("status: a damaged animation program", any("DAMAGED: langas/langas" in x for x in OUT[-12:])); d.install()
d.enable(); r = d.uninstall(); OK("uninstalled: everything byte for byte as before (%d files)" % len(n.before), r is True and n.ours() == [] and n.all() == n.before)
l = [read(os.path.join(a, x)) for a, _, c in os.walk(n.r + "/logs") for x in c if x.endswith("session-1.txt")]; OK("logs were copied before, without the password", l and all(x == "events ***" for x in l))
e = problem(inst(Fake()).logs); OK("logs without an installation: no error", e is None)

print("== an animation installed earlier by hand")
n = Fake()
for x, t in (("langas", "old program"), ("langas.bin", "old pictures"), ("versija", "v48\n"), ("isjungta", "")): write(n.f(D.LA + "/" + x), t)
write(n.f(D.P + "/langas.naujas/langas"), "broken off"); a = n.all(); d = inst(n); d.install()
OK("replaced by ours, switched off stays off, the broken off copy is gone", sorted(os.listdir(n.f(D.LA))) == ["isjungta", "langas", "langas-en.bin", "langas-lt.bin", "sha256", "version"] and n.ours() == INSTALLED and n.without_label() == a)
OK("uninstall removes it with the rest", d.uninstall() is True and n.ours() == [] and n.all() == a)
n = Fake(); write(n.f(D.LA + "/langas"), "by hand"); d = inst(n); d.backup(); d.install(); d.backups = n.r + "/old-backups"; os.makedirs(d.backups)
os.rename(sorted(os.path.join(n.r, "backups", x) for x in os.listdir(n.r + "/backups"))[0], d.backups + "/2026-12-20-000000-00")   # made before by an older install.py, langas/ in it
import json; j = d.backups + "/2026-12-20-000000-00/sha256.json"; z = json.load(open(j)); z["langas/langas"] = "x"; json.dump(z, open(j, "w"))
OK("uninstall after an older backup that holds langas/: still \"as before\"", d.uninstall() is True and n.ours() == [])

print("== when it refuses to install")
def refuses(txt, prepare, env=None, word=""):
    n = Fake(env=env); prepare(n); a = n.all(); b = n.ours(); e = problem(inst(n).install); OK(txt, e and n.all() == a and n.ours() == b and word in e + " ".join(OUT[-30:]))
w = lambda n, p, t: write(n.f(D.P + "/" + p), t)
refuses("somebody else's cluster-trace.sh", lambda n: (w(n, "cluster-trace.sh", "#!/bin/sh\necho other\n"), w(n, "trace-cluster", "")), word="somebody else's")
refuses("somebody else's trace-cluster", lambda n: w(n, "trace-cluster", ""), word="somebody else's")
refuses("not enough space", lambda n: None, {"FREE": "9000"}, "free space")
refuses("not enough space for the animation (60 MB)", lambda n: None, {"FREE": "61440"}, "free space")
refuses("the folder is in RAM, not on the disk", lambda n: None, {"DISK": "blk/ram-0"}, "RAM")
refuses("the host program is switched off (disabled)", lambda n: w(n, "disabled", ""))
refuses("no address of the car", lambda n: os.remove(n.f(D.P + "/bt-own-addr")), word="Maintain Bluetooth")
refuses("a boot.sh that cannot start us", lambda n: [w(n, "slot-%s/boot.sh" % s, "#!/bin/sh\n") for s in "ab"])
def nophone(n): os.remove(n.f(D.P + "/bt-user"))
n = Fake(); nophone(n); d = inst(n); d.anyphone = False; e = problem(d.install); OK("--own-only, but no phone is known", e and n.ours() == [] and "there is a phone that may connect" in e + " ".join(OUT[-30:]))
n = Fake(env=None); nophone(n); a = n.all(); d = inst(n); d.install(); z = dict(l.split("=", 1) for l in read(n.f(D.H + "/conf")).splitlines())
OK("but only an Android phone, never an iPhone: installed, and nothing of it left after uninstalling", z["PHONE"] == D.NONE and z["ANYPHONE"] == "1" and d.uninstall() is True and n.all() == a)
n = Fake(); nophone(n); d = inst(n); d.anyphone = False; d.android = "00:AA:AA:AA:AA:AA"; d.install(); z = dict(l.split("=", 1) for l in read(n.f(D.H + "/conf")).splitlines()); OK("--own-only with one Android phone and no iPhone", z["PHONE"] == D.NONE and z["ANDROID"] == "00:AA:AA:AA:AA:AA" and "ANYPHONE" not in z)
# the typed yes, in this process: tty=lambda: True stands for a terminal (the tests have none, on Windows neither), ask for the person who answers
def answered(*a):
    """install, answered with these in turn (an exception is raised instead): its problem, the make-believe NBT, and every question asked,
    with whether it came after the check and the risks"""
    n = Fake(); q = []; A = list(a); i = len(OUT)
    def ask(t):
        q.append((t, any("IT CAN BE INSTALLED" in x for x in OUT[i:]) and OUT[-1] == "\n" + D.RISK)); x = A.pop(0)
        if isinstance(x, BaseException): raise x
        return x
    e = problem(inst(n, yes=False, ask=ask, tty=lambda: True).install); return e, n, q
e, n, q = answered("no"); OK("without yes: asked once, after the check and the risks; nothing written, no backup", "cancelled" in e and q == [("Type yes to go on: ", True)] and n.ours() == [] and n.all() == n.before and not os.path.exists(n.r + "/backups"))
r = [answered(x) for x in ("", "y", "yes please", EOFError(), KeyboardInterrupt())]; OK("an empty answer, y, other words, end of input, Ctrl-C: cancelled, nothing written", all(e and "cancelled" in e and n.ours() == [] and n.all() == n.before for e, n, _ in r))
e, n, q = answered("  Yes \n"); OK("yes with capitals and spaces: installed", e is None and n.ours() == INSTALLED and len(q) == 1)
n = Fake(); e = problem(inst(n, yes=False, ask=lambda t: "yes", tty=lambda: False).install); OK("no terminal and no --yes: refused after showing the risks, not asked, nothing written", "in a terminal, or add --yes" in (e or "") and OUT[-1] == "\n" + D.RISK and n.ours() == [] and n.all() == n.before and not os.path.exists(n.r + "/backups"))
n = Fake(); d = inst(n); d.install(); p = n.f(D.H + "/nbtwifi"); write(p, "damaged"); OK("a damaged file: neither enabled nor started", all("damaged" in (problem(f) or "") for f in (d.enable, d.start)) and not os.path.exists(n.f(D.AUTO)))

print("== install.py over SSH, as a user runs it")
import paramiko
class Server(paramiko.ServerInterface):
    def __init__(self): self.commands = {}
    def get_allowed_auths(self, user): return "password"
    def check_auth_password(self, user, password): return paramiko.AUTH_SUCCESSFUL if (user, password) == ("root", "made up") else paramiko.AUTH_FAILED
    def check_channel_request(self, kind, number): return paramiko.OPEN_SUCCEEDED if kind == "session" else paramiko.OPEN_FAILED_ADMINISTRATIVELY_PROHIBITED
    def check_channel_exec_request(self, channel, command): threading.Thread(target=self.run, args=(channel, command.decode()), daemon=True).start(); return True
    def run(self, channel, command):
        data = b""
        while "$S/nbt_reset" not in command and (b := channel.recv(65536)): data += b      # the restart does not say that its input has ended
        if "$S/nbt_reset" in command: time.sleep(0.3)                    # first the answer that the command was taken
        channel.sendall(self.nbt.raw(command, data)); channel.send_exit_status(self.nbt.code); channel.close()
def ssh(n, key=paramiko.RSAKey.generate(2048)):
    """an SSH server for the make-believe NBT n; its port"""
    l = socket.create_server(("127.0.0.1", 0))
    def serve():
        while True:
            c, _ = l.accept(); t = paramiko.Transport(c, disabled_algorithms={"keys": ["rsa-sha2-256", "rsa-sha2-512"]}); t.add_server_key(key); s = Server(); s.nbt = n; t.start_server(server=s)
    threading.Thread(target=serve, daemon=True).start(); return l.getsockname()[1]
def user(*a, password="made up", answer=""):
    r = subprocess.run([sys.executable, os.path.join(D.ROOT, "install.py"), *a, "--host", "127.0.0.1", "--port", str(port)], input=answer.encode(), capture_output=True, env=dict(os.environ, NBT_PASSWORD=password))
    OUT.append((r.stdout + r.stderr).decode("utf-8", "replace").replace("\r\n", "\n")); return r.returncode, OUT[-1]      # Windows: \r\n
n = Fake(); port = ssh(n)
k, t = user("check", password="wrong"); OK("a wrong password: says so, writes nothing", k == 1 and "refused the password" in t and n.all() == n.before)
k, t = user("check"); OK("check", k == 0 and "IT CAN BE INSTALLED" in t and n.ours() == [])
k, t = user("install", answer="yes\n"); OK("install without --yes, its input not a terminal: shows the risks, refuses, writes nothing", k == 1 and D.RISK in t and "in a terminal, or add --yes" in t and "Type yes" not in t and n.ours() == [] and n.all() == n.before)
k, t = user("install", "--yes"); OK("install --yes: shows the risks, does not ask, installs", k == 0 and D.RISK in t and "Type yes" not in t and "INSTALLED " + VER in t and n.ours() == INSTALLED and problem(inst(n).intact) is None)
same = all(D.sha(D.local(src)) == D.sha(open(n.f(D.H + "/" + name), "rb").read()) for src, name, _ in D.FILES) and all(D.sha(D.local(src)) == D.sha(open(n.f(D.LA + "/" + name), "rb").read()) for src, name, _ in D.LFILES); OK("every file arrived byte for byte, scripts without Windows line ends", same and b"\r" not in open(n.f(D.H + "/wireless.sh"), "rb").read())
r = [user(x, "--yes") for x in ("start", "enable", "status", "logs", "stop")]; OK("start, enable, status, logs, stop", all(k == 0 for k, _ in r) and "Automatic start: on" in r[2][1] and "Android phone 00:" in r[2][1])
k, t = user("uninstall", "--yes"); OK("uninstall: everything byte for byte as before", k == 0 and "All files agree with the backup" in t and n.ours() == [] and n.all() == n.before)

MENU = os.path.join(RELEASE or os.path.join(ROOT, "src/windows"), "menu.py")
if os.path.exists(MENU):
    print("== the menu of the Windows zip")
    sys.path.insert(0, os.path.dirname(MENU)); import menu
    class Typed(io.StringIO):                                            # what somebody types, in a terminal
        def isatty(self): return True
    def menus(typed, passwords=(), options=None, prepare=None):
        """the menu with these lines typed and these passwords given: all it printed, how many passwords it asked for, the menu"""
        A = list(passwords); q = []; keep = sys.stdin, sys.stdout, sys.argv, D.Installer.settle; os.environ.pop("NBT_PASSWORD", None)
        def password(t):
            q.append(t); x = A.pop(0)
            if isinstance(x, BaseException): raise x
            return x
        m = menu.Menu(["--host", "127.0.0.1", "--port", str(port)] if options is None else options, password)
        if prepare: prepare(m)
        sys.stdin, sys.stdout = Typed("\n".join(typed) + "\n"), io.TextIOWrapper(io.BytesIO(), "utf-8"); D.Installer.settle = lambda self: None
        try: code = m.run(); sys.stdout.flush(); t = sys.stdout.buffer.getvalue().decode().replace("\r\n", "\n")
        finally: sys.stdin, sys.stdout, sys.argv, D.Installer.settle = keep; os.environ.pop("NBT_PASSWORD", None)
        OUT.append(t); return (t if code == 0 else "code %s" % code), len(q), m
    def holding(): return {os.path.join(a, x) for a, _, c in os.walk(D.ROOT) for x in c if b"made up" in open(os.path.join(a, x), "rb").read()}
    held = holding()                                                     # a comment in paramiko has these words too
    n = Fake(); port = ssh(n)
    t, k, m = menus(["1", "", "0"], ["wrong", "made up"]); OK("a wrong password is asked for again; Check; the menu then points at Install", k == 2 and "refused the password" in t and "IT CAN BE INSTALLED" in t and m.next == "install" and "-> 2  Install" in t and n.ours() == [])
    t, k, m = menus(["1", "", "0"], [""]); OK("no password: back to the menu, nothing done", k == 1 and "nothing was done" in t and "NBT system" not in t and m.next == "check")
    t, k, m = menus(["2", "no", "", "2", "yes", "", "3", "", "4", "yes", "", "5", "", "0"], ["made up"])
    OK("Install (no, then yes), Start, Enable, Status: the password asked for once", k == 1 and "cancelled, nothing was changed" in t and "INSTALLED " + VER in t and "Automatic start: on" in t and n.ours() == sorted(INSTALLED + ["trace-cluster"]) and D.RISK in t and "WITHOUT IT, NOTHING COMES" in t)
    t, k, m = menus(["6", "", "7", "", "8", "", "9", "yes", "", "0"], ["made up"]); OK("Logs, Stop, Disable, Uninstall: everything byte for byte as before", "REMOVED" in t and "All files agree with the backup" in t and n.ours() == [] and n.all() == n.before)
    t, k, m = menus(["12", "", "status", "", "exit"], ["made up"]); OK("another number is refused, a command's name works", "Only the numbers 0 to 9" in t and "Installed: no" in t)
    s = socket.create_server(("127.0.0.1", 0)); free = s.getsockname()[1]; s.close()
    t, k, m = menus(["1", "", "1", "", "0"], ["made up"], ["--host", "127.0.0.1", "--port", str(free)]); OK("no connection: says so, does not ask for the password again", k == 1 and t.count("no connection to the NBT") == 2 and "Wait a minute" in t)
    t, k, m = menus(["1", "", "0"], [KeyboardInterrupt()]); OK("Ctrl-C at the password: back to the menu", "Stopped by you" in t and m.next == "check")
    def cut(m, how, real=D.Installer.put):
        """the third file that is copied: Ctrl-C, or an error of the SSH library"""
        c = []
        def put(self, *a):
            c.append(1)
            if len(c) == 3: raise how
            return real(self, *a)
        D.Installer.put = put
    real = D.Installer.put
    for how in (KeyboardInterrupt(), paramiko.SSHException("broken")):
        t, k, m = menus(["2", "yes", "", "0"], ["made up"], prepare=lambda m: cut(m, how)); D.Installer.put = real; OK("~stopped in the middle of Install, no traceback: %r" % how, ("Choose the same again" in t or "broken" in t) and n.without_label() == n.before and "nbt-wireless" not in n.ours())
        t, k, m = menus(["2", "yes", "", "9", "yes", "", "0"], ["made up"]); OK("stopped in the middle of Install (%s), then again: installed, and removed without a trace" % how.__class__.__name__, "INSTALLED " + VER in t and "All files agree" in t and n.ours() == [] and n.all() == n.before)
    OK("the password is in no file and in nothing that was shown", not any("made up" in x for x in OUT) and holding() == held)
    if WIN and RELEASE:                                                  # nbt-wireless.bat, without anything of this computer
        base = T + "/ąčęė įšųū (1) & ž"; shutil.copytree(RELEASE, base); clean = {k: os.environ[k] for k in ("SYSTEMROOT", "COMSPEC", "TEMP", "TMP", "PATHEXT") if k in os.environ}
        clean.update(PATH=os.path.join(os.environ["SYSTEMROOT"], "System32"), PYTHONHOME="C:\\none", PYTHONPATH="C:\\none", NBT_PASSWORD="made up")
        def bat(*a, typed=""): r = subprocess.run([base.replace("/", "\\") + "\\nbt-wireless.bat", *a], input=typed.encode(), capture_output=True, env=clean, cwd=os.environ["SYSTEMROOT"]); return r.returncode, (r.stdout + r.stderr).decode("utf-8", "replace")
        where = ("--host", "127.0.0.1", "--port", str(port))
        k, t = bat("check", *where); OK("nbt-wireless.bat check, in a folder with spaces, &, ( ) and Lithuanian letters, PATH without Python", k == 0 and "IT CAN BE INSTALLED" in t)
        k, t = bat(*where, typed="5\n\n0\n"); OK("nbt-wireless.bat: the menu, Status, Exit", k == 0 and "Installed: no" in t and "-> 1  Check" in t)
        r = subprocess.run([base + "/python/python.exe", "-c", "import sys, paramiko, cryptography, install; print(chr(10).join([sys.executable, *sys.path, paramiko.__file__, cryptography.__file__, install.__file__]))"], capture_output=True, env=dict(clean, PYTHONIOENCODING="utf-8"))
        OK("its Python takes modules only from the folder of the zip", r.returncode == 0 and r.stdout.count(b"\n") >= 8 and all(os.path.basename(T).encode() in x for x in r.stdout.strip().split(b"\n")))
        os.remove(base + "/python/python.exe"); k, t = bat(); OK("not unpacked: it says so", k == 1 and "Unpack the whole zip first" in t)

WINDOW = os.path.join(RELEASE or os.path.join(ROOT, "src/windows"), "window.py")
if os.path.exists(WINDOW):
    print("== the window of the experimental Windows zip")
    sys.path[:0] = [os.path.dirname(WINDOW), os.path.join(RELEASE or ROOT, "src/plugin")]; import window
    os.environ.pop("NBT_PASSWORD", None); settle, D.Installer.settle = D.Installer.settle, lambda self: None
    if hasattr(os, "startfile"): os.startfile = lambda p: None           # it opens the folder with the logs
    def holding(): return {os.path.join(a, x) for a, _, c in os.walk(D.ROOT) for x in c if b"made up" in open(os.path.join(a, x), "rb").read()}
    held = holding()                                                     # a comment in paramiko has these words too
    n = Fake(); port = ssh(n); here = "127.0.0.1:%d" % port
    def does(command, *answers, password="made up", address=None):
        """what the window's thread does for a button: its result and everything it said; a question without an answer is an error"""
        A = list(answers); t = []; r = window.work(command, address or here, password, lambda q: A.pop(0), t.append); OUT.extend(t); assert not A; return r, "\n".join(t)
    r, t = does("connect", password="wrong"); OK("Connect, a wrong password", r == "password" and "refused the password" in t and "NBT_PASSWORD" not in os.environ)
    r, t = does("connect"); OK("Connect: SSH works, nbt-aacp is there: offers only the patch, writes nothing", r == "patch" and "SSH works" in t and "nbt-aacp is installed" in t and "is installed too" not in t and n.all() == n.before and n.ours() == [])
    r, t = does("check"); OK("Check", r == "good" and "IT CAN BE INSTALLED" in t and n.ours() == [])
    r, t = does("install", ""); OK("Install, Cancel: nothing written", r == "bad" and "cancelled, nothing was changed" in t and D.RISK in t and n.ours() == [] and n.all() == n.before)
    r, t = does("install", "yes"); OK("Install", r == "good" and "INSTALLED " + VER in t and n.ours() == INSTALLED)
    r, t = does("connect"); OK("Connect: ours is installed too", r == "patch" and "nbt-wireless is installed too" in t)
    r = [does("start"), does("enable", "YES"), does("status"), does("logs"), does("stop"), does("disable")]; OK("Start, Enable, Status, Save logs, Stop, Disable", all(x == "good" for x, _ in r) and "Automatic start: on" in r[2][1])
    r, t = does("uninstall", ""); OK("Uninstall, No: nothing removed", r == "bad" and n.ours() == INSTALLED)
    r, t = does("uninstall", "YES"); OK("Uninstall: everything byte for byte as before", r == "good" and "All files agree with the backup" in t and n.ours() == [] and n.all() == n.before)
    s = socket.create_server(("127.0.0.1", 0)); free = "127.0.0.1:%d" % s.getsockname()[1]; s.close()
    r, t = does("connect", address=free); OK("no connection: says so, with what to do", r == "bad" and "no connection to the NBT" in t and "Wait a minute" in t)
    real = D.Installer.put; c = []
    def cut(self, *a):
        c.append(1)
        if len(c) == 3: raise paramiko.SSHException("broken")
        return real(self, *a)
    D.Installer.put = cut; r, t = does("install", "yes"); D.Installer.put = real; OK("the connection breaks in the SSH library in the middle of Install: said, no traceback, nothing of ours in use", r == "bad" and "broken" in t and n.without_label() == n.before and "nbt-wireless" not in n.ours())
    r = [does("install", "yes")[0], does("uninstall", "YES")[0]]; OK("... the same again: installed, and removed without a trace", r == ["good", "good"] and n.ours() == [] and n.all() == n.before)
    import make_package
    OK("the package of nbt-aacp is the one that src/plugin/make_package.py takes", window.OFFICIAL_ZIP == tuple(make_package.OFFICIAL_ZIP))
    def fresh():
        """an NBT without nbt-aacp, but with what its installer looks for"""
        n = Fake(); n.main = True; shutil.rmtree(n.f(D.P)); write(n.f("/opt/mm/bin/NmeCmdLine"), "#!/bin/sh\n", 0o755); write(n.f("/opt/mm/lib/cinemo/cinemo_classes.xml"), "x"); n.before = n.all(); return n
    n = fresh(); port = ssh(n); here = "127.0.0.1:%d" % port; get = window.download; FILE = os.environ.get("OFFICIAL", os.path.join(ROOT, "deps/official.zip")); kept = os.path.join(D.ROOT, "nbt-aacp", window.OFFICIAL_ZIP[0].rsplit("/", 1)[1])
    r, t = does("connect"); OK("Connect, no nbt-aacp: offers Fresh, writes nothing", r == "fresh" and "is not installed: choose Fresh" in t and n.all() == n.before)
    os.rename(n.f("/var/opt/hmi/data/rw"), n.f("/var/opt/hmi/data/x")); r, t = does("connect"); os.rename(n.f("/var/opt/hmi/data/x"), n.f("/var/opt/hmi/data/rw")); OK("Connect, something else than an NBT: refused", r == "bad" and "not an original NBT" in t)
    had = os.path.exists(os.path.dirname(kept))                          # a package that was downloaded here for use: the test puts it aside
    if had: os.rename(os.path.dirname(kept), os.path.dirname(kept) + ".test")
    def no(*a, **k): raise OSError("no internet")
    window.download = no; r, t = does("main"); OK("Fresh without the internet: says so, nothing kept or written", r == "bad" and "on the internet" in t and not os.path.exists(kept) and not os.path.exists(n.f(D.P)))
    window.download = lambda url: b"something else"; r, t = does("main"); OK("Fresh, another file comes: refused, nothing kept or written", r == "bad" and "not the expected one" in t and not os.path.exists(kept) and not os.path.exists(n.f(D.P)))
    if not os.path.exists(FILE): print("  --   Fresh with the real package: skipped, %s is missing" % FILE)
    else:
        window.download = lambda url: open(FILE, "rb").read(); r, t = does("main", password="wrong"); OK("Fresh, a wrong password: the file is kept, nothing written", r == "password" and os.path.exists(kept) and not os.path.exists(n.f(D.P)))
        shutil.rmtree(os.path.dirname(kept)); r, t = does("download", address=free); OK("Download nbt-aacp: works without the car", r == "good" and os.path.exists(kept))
        window.download = no; r, t = does("main", ""); OK("Fresh, Cancel: nothing written, no second download", r == "bad" and "cancelled" in t and not os.path.exists(n.f(D.P)))
        r, t = does("main", "yes"); v = n.f(D.P + "/slot-a/version"); OK("Fresh: nbt-aacp's own installer installs it", r == "good" and os.path.exists(v) and read(v).strip().split("+")[0] == window.OFFICIAL and read(n.f(D.P + "/slot")).strip() == "a" and n.ours() == [])
        r, t = does("connect"); OK("Connect after it: offers only the patch", r == "patch" and window.OFFICIAL in t)
        r, t = does("restart", ""); k, u = does("restart", "YES"); OK("Restart: asks, then once", r == "bad" and k == "good" and n.resets == 1)
        r, t = does("check"); OK("then Check wants the car's Bluetooth address, which nbt-aacp saves by itself", r == "bad" and "Bluetooth address" in t and "good    host program (valinet/nbt-aacp): slot A, " + window.OFFICIAL in t)
        write(n.f(D.P + "/bt-own-addr"), "66:77:88:99:AA:BB\n"); write(n.f(D.P + "/slot-a/proven"), ""); n.before = n.all(); r = [does("check")[0], does("install", "yes")[0], does("start")[0]]; OK("... and then the patch goes on it: Check, Install, Start", r == ["good"] * 3 and n.ours() == INSTALLED and "-W" in read(v))
        r, t = does("main"); OK("Fresh again while ours runs: refused", r == "bad" and "first Stop" in t); does("stop")
        q = []; window.work("main", here, "made up", lambda x: q.append(x) or "", OUT.append); OK("Fresh over an installed one: says so first", len(q) == 1 and q[0].startswith("nbt-aacp is already installed (" + read(v).strip()))
        r = does("uninstall", "YES")[0]; OK("Uninstall leaves nbt-aacp as it was", r == "good" and n.ours() == [] and n.all() == n.before)
    window.download = get; n = Fake(); port = ssh(n); here = "127.0.0.1:%d" % port
    if WIN and RELEASE:                                                  # the real window, its buttons pressed by the test
        w = window.Window(here); shown = lambda: w.text.get("1.0", "end"); asked = []; w.root.update()
        def press(c, s=90):
            w.buttons[c].invoke(); end = time.time() + s
            while w.busy and time.time() < end: w.root.update(); time.sleep(.01)
            return w.say.get()
        def on(): return sorted(c for c, b in w.buttons.items() if not b.instate(["disabled"]))
        def choice(): return [not b.instate(["disabled"]) for b in w.kinds]
        only = ["connect", "download"]; OK("at first only Connect and Download can be pressed, and nothing is chosen", on() == only and choice() == [False, False] and w.kind.get() == "")
        OK("without a password: asks for it", "First type the root password" in press("connect"))
        w.password.set("wrong"); OK("a wrong password: says so, nothing more can be pressed", "refused the password" in press("connect") and on() == only)
        w.password.set("made up"); OK("Connect: SSH works, only the patch is chosen, everything can be pressed", "1 Check" in press("connect") and w.kind.get() == "patch" and choice() == [True, True] and len(on()) == len(w.buttons) and "SSH works" in shown())
        w.kind.set("fresh"); w.choose(); w.root.update(); a = w.first.winfo_manager(); w.kind.set("patch"); w.choose(); w.root.update(); OK("Fresh shows its two buttons, the patch hides them", a and not w.first.winfo_manager())
        w.address.set("127.0.0.1:1"); a = on(); w.address.set(here); OK("another address: first Connect again", a == only and on() == only); press("connect")
        OK("Check: Install is the next step", "Next: 2 Install" in press("check") and "IT CAN BE INSTALLED" in shown() and str(w.buttons["install"].cget("style")) == "Next.TButton")
        def typed(text, button):
            """answers the real question with the risks, once it is open"""
            def now():
                d = [x for x in w.root.winfo_children() if x.winfo_class() == "Toplevel"]
                if not d: w.root.after(200, now); return
                d = d[0]; every = [d]
                for x in every: every += x.winfo_children()
                e = [x for x in every if x.winfo_class() == "TEntry"][0]; b = {x.cget("text"): x for x in every if x.winfo_class() == "TButton"}
                asked.append(" ".join(x.cget("text") for x in every if x.winfo_class() == "TLabel")); e.insert(0, text); asked.append(b["Install"].instate(["disabled"])); b[button].invoke()
                if button == "Install" and asked[-1]: d.destroy()
            w.root.after(700, now)
        typed("y", "Install"); OK("Install, y instead of yes: its button stays off, nothing written", "Not done" in press("install") and asked[-1] is True and "There is no warranty" in asked[-2] and n.ours() == [])
        typed("yes", "Install"); OK("Install, yes typed: installed", "Installed. Next: 3 Start" in press("install") and asked[-1] is False and n.ours() == INSTALLED)
        w.yes_or_no = lambda t: asked.append(t) or True
        OK("Start, Enable, Status, Uninstall", "Without Enable" in press("start") and "Done." in press("enable") and "automatic start" in asked[-1] and "Type YES" not in asked[-1] and press("status") == "" and "Automatic start: on" in shown() and "Removed" in press("uninstall") and n.ours() == [] and n.all() == n.before)
        w.copy(); OK("Copy text: without the password and whole addresses", "All files agree" in w.root.clipboard_get() and "made up" not in w.root.clipboard_get() and not re.search(r"(?:[0-9A-Fa-f]{2}:){5}", w.root.clipboard_get()))
        if os.path.exists(FILE):
            del w.yes_or_no; window.download = lambda url: open(FILE, "rb").read(); m = fresh(); w.address.set("127.0.0.1:%d" % ssh(m)); w.password.set("made up")
            OK("Connect to an NBT without nbt-aacp: Fresh is chosen, A is next", "A Main program" in press("connect") and w.kind.get() == "fresh" and w.first.winfo_manager())
            for text, button in (("", "Cancel"), ("yes", "Cancel"), ("y", "Install")): typed(text, button); a = press("main"); OK("A, \"%s\" typed and %s pressed: nothing written" % (text, button), "Not done" in a and "by valinet and others" in asked[-2] and not os.path.exists(m.f(D.P)))
            typed("yes", "Install"); OK("A, yes typed and Install pressed: installed, B is next", "Next: B Restart" in press("main") and os.path.exists(m.f(D.P + "/slot-a/version")))
            window.download = get
        OUT.append(shown()); w.close()
    shutil.rmtree(os.path.dirname(kept), ignore_errors=True)
    if had: os.rename(os.path.dirname(kept) + ".test", os.path.dirname(kept))
    OK("the password is in no file and in nothing that was shown", not any("made up" in x for x in OUT) and holding() == held); D.Installer.settle = settle
    if WIN and RELEASE:                                                  # nbt-wireless-window.bat
        base = T + "/ąč (2) & ž"; shutil.copytree(RELEASE, base); clean = {k: os.environ[k] for k in ("SYSTEMROOT", "COMSPEC", "TEMP", "TMP", "PATHEXT") if k in os.environ}; clean["PATH"] = os.path.join(os.environ["SYSTEMROOT"], "System32")
        r = subprocess.run([base + "/python/python.exe", "-c", "import sys, tkinter, _tkinter; print(chr(10).join([*sys.path, tkinter.__file__, _tkinter.__file__]))"], capture_output=True, env=dict(clean, PYTHONIOENCODING="utf-8"))
        OK("the window's library comes only from the folder of the zip", r.returncode == 0 and r.stdout.count(b"\n") >= 7 and all(os.path.basename(T).encode() in x for x in r.stdout.strip().split(b"\n")))
        os.remove(base + "/window.py"); r = subprocess.run([base.replace("/", "\\") + "\\nbt-wireless-window.bat"], input=b"", capture_output=True, env=clean, cwd=os.environ["SYSTEMROOT"]); OK("nbt-wireless-window.bat, not unpacked: it says so", r.returncode == 1 and b"Unpack the whole zip first" in r.stdout)

if not os.environ.get("QUICK"): print("== the connection breaks at every step")
def breaks(txt, prepare, action):
    n = Fake(); prepare(n); n.k = 0; getattr(inst(n), action)(); total = n.k; before = BAD
    def one(how, i):
        n = Fake(); prepare(n); n.k, n.breaks, n.how = 0, i, how; e = problem(getattr(inst(n), action)); w = "~%s %s %d/%d: " % (txt, how, i, total); noticed = bool(e)
        OK(w + "files of others changed", n.without_label() == n.before); n.breaks = None; d = inst(n)
        h = os.path.isdir(n.f(D.H)); OK(w + "half a folder in use", not h or problem(d.intact) is None or action == "uninstall")
        if action == "install": OK(w + "automatic start left on", not os.path.exists(n.f(D.AUTO)) or (h and problem(d.intact) is None))
        if action == "uninstall" and e is not None: OK(w + "automatic start on with an unfinished removal", not os.path.exists(n.f(D.AUTO)) or problem(d.intact) is None)
        if os.path.exists(n.r + "/runs"): os.remove(n.r + "/runs")
        e = problem(getattr(d, action)); OK(w + "failed when repeated: %s" % e, e is None)
        if action == "install": OK(w + "wrong state after repeating %s" % n.ours(), n.ours() == INSTALLED and d.intact() == VER and (txt != "update" or read(n.f(D.H + "/state/key")) == "pairing" and read(n.f(D.H + "/known-phones")) == "x\n"))
        e = problem(d.uninstall); OK(w + "not as before after uninstalling: %s" % e, e is None and n.ours() == [] and n.all() == n.before); shutil.rmtree(n.r); return noticed
    with concurrent.futures.ThreadPoolExecutor(int(os.environ.get("JOBS", 8))) as ex: g = sum(ex.map(lambda a: one(*a), [(k, i) for k in ("before", "after", "half") for i in range(1, total + 1)]))
    OK("%s: %d steps x 3 ways, noticed %d times" % (txt, total, g), BAD == before and g >= 2 * total)
def installed(n): d = inst(n); d.install(); write(n.f(D.H + "/state/key"), "pairing"); write(n.f(D.H + "/known-phones"), "x\n"); d.start(); d.enable(); d.stop()
if not os.environ.get("QUICK"): breaks("first installation", lambda n: None, "install"); breaks("update", installed, "install"); breaks("removal", installed, "uninstall")

print("== the launcher and the commands")
n = Fake(); inst(n).install(); write(n.f(D.H + "/wireless.sh"), 'echo "$1" >> %s/called\n' % n.r); subprocess.run([SH, n.f(D.RUN), "3600"], env=ENV if WIN else None); OK("cluster-trace.sh, run the way boot.sh does it, calls wireless.sh auto", read(n.r + "/called") == "auto\n")
on = lambda: os.path.exists(n.f(D.H + "/touchpad/on"))
OK("the touch pad is off in a new installation", not on()); d = inst(n); d.touch = True; d.install(); OK("install --touchpad: on", on())
inst(n).install(); OK("an update without --touchpad keeps it on", on())
if not WIN:   # the launcher starts the touch pad only when it is on
    write(n.f(D.H + "/touchpad/touchpad"), "#!/bin/sh\necho started >> %s/tp\n" % n.r, 0o700); write(n.f(D.H + "/wireless.sh"), ":\n")
    subprocess.run([SH, n.f(D.RUN), "3600"]); time.sleep(.5); OK("the launcher starts the touch pad when it is on", os.path.exists(n.r + "/tp"))
if not WIN:   # the animation: the launcher and start run it with its folder, not when it is switched off
    write(n.f(D.LA + "/langas"), "#!/bin/sh\necho $1 >> %s/la\n" % n.r, 0o700)
    subprocess.run([SH, n.f(D.RUN), "3600"]); time.sleep(.5); OK("the launcher starts the animation in langas/", read(n.r + "/la") == n.f(D.LA) + "\n")
    inst(n).langas(); time.sleep(.5); OK("start starts it too", read(n.r + "/la").count("\n") == 2)
    write(n.f(D.LOFF), ""); subprocess.run([SH, n.f(D.RUN), "3600"]); inst(n).langas(); time.sleep(.5); OK("... neither with langas/isjungta", read(n.r + "/la").count("\n") == 2)
    os.remove(n.f(D.LOFF))
d = inst(n); d.touch = False; d.install(); OK("install --no-touchpad: off again", not on())
if not WIN:
    write(n.f(D.H + "/touchpad/touchpad"), "#!/bin/sh\necho started >> %s/tp2\n" % n.r, 0o700); write(n.f(D.H + "/wireless.sh"), ":\n")
    subprocess.run([SH, n.f(D.RUN), "3600"]); time.sleep(.5); OK("... and not when it is off", not os.path.exists(n.r + "/tp2"))
shutil.rmtree(n.f(D.H)); shutil.rmtree(n.f(D.LA)); OK("without the folders the launcher ends quietly", subprocess.run([SH, n.f(D.RUN), "3600"], capture_output=True, env=ENV if WIN else None).returncode == 0)
p = os.path.join(T, "commands.sh"); write(p, "\n".join(sorted(CMDS))); r = subprocess.run([sys.executable, os.path.join(HERE, "commands.py"), p], capture_output=True, text=True); OK("all %d commands of the installer are in the NBT: %s" % (len(CMDS), r.stdout.strip().split("\n")[-1]), r.returncode == 0)
if r.returncode: print(r.stdout)
ALL = "\n".join(OUT); OK("the password and whole addresses are never shown", PW not in ALL and p2 not in ALL and not re.search(r"(?:[0-9A-Fa-f]{2}:){5}", ALL))
shutil.rmtree(T, ignore_errors=True); print("INSTALLER GOOD" if not BAD else "INSTALLER: %d ERRORS" % BAD); sys.exit(1 if BAD else 0)
