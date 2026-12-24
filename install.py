#!/usr/bin/env python3
"""nbt-wireless on the NBT's disk: install, switch on and off, remove.

  python3 install.py check       only reads: can it be installed?
  ...                install     a backup, then the files onto the NBT's disk; does NOT switch the automatic start on
  ...                start       starts it now, from the disk (no automatic start)
  ...                stop        stops it now
  ...                enable      from now on it starts by itself after every restart of the NBT
  ...                disable     no automatic start any more, and stops it now
  ...                status      what is installed, does it run, the last lines of its log
  ...                logs        copies the logs to logs/<date>/ on this computer. Private: look into them before you show them to anybody
  ...                uninstall   removes everything of ours and compares the rest with the backup

It writes only $P/nbt-wireless*, $P/langas* (the connecting animation), $P/cluster-trace.sh, $P/trace-cluster and our version, short, into the version text $P/slot-?/version of the slot in use,
so that iDrive's "About" shows it: a mark after the host program's version (v2026.12.20.3: "-W12203"), or with our changed plugin's package "+nbt-wireless" becomes our version ("+nbtw.12.20.3") (P = /var/opt/hmi/data/rw/NbtAndroidAutoRT, the folder of the host program, valinet/nbt-aacp).
Phones: every iPhone and Android phone connected to the car over Bluetooth may connect, the one used last first. --own-only: only the iPhone
that the host program knows (if there is one), and the Android phone given with --android <its Bluetooth address>. --no-android: CarPlay only.
The Wi-Fi network is "nbt-wireless-" and 4 random characters, its password is random too. Both are made on this computer at the first
installation, differ in every car and are kept when you update. Nobody has to type them.
install first shows its risks and asks you to type yes; enable and uninstall ask too. --yes: no question, for scripts (install still shows
the risks). Without --yes and without a terminal to answer in, install refuses. The password and whole Bluetooth addresses are never shown."""
import argparse, hashlib, io, json, os, re, secrets, shlex, sys, tarfile, time
sys.dont_write_bytecode = True
ROOT = os.path.dirname(os.path.abspath(__file__))
P = "/var/opt/hmi/data/rw/NbtAndroidAutoRT"
H, NEW, OLD, AUTO, RUN = P + "/nbt-wireless", P + "/nbt-wireless.new", P + "/nbt-wireless.old", P + "/trace-cluster", P + "/cluster-trace.sh"
MARK = "# nbt-wireless-launcher"                      # how we know our own cluster-trace.sh
SKIP = re.compile(r"^(logs|logs\.prev|freeze-.*|nbt-wireless|nbt-wireless\.new|nbt-wireless\.old|langas|langas\.new|langas\.old|langas\.naujas)$")   # neither backed up nor compared
OURS = {"trace-cluster", "cluster-trace.sh", "cluster-trace.sh.n"}
HOST = "48"                                           # the version of the host program that this was tested with
SSID = "nbt-wireless-"                               # and 4 random characters: a phone used in two cars must not mix them up
# file here -> name in the NBT, mode
FILES = [("src/controller/wireless.sh", "wireless.sh", "700"), ("src/controller/bmw_iap.sh", "bmw_iap.sh", "700"), ("build/btlink", "btlink", "700"),
         ("build/nbtwifi", "nbtwifi", "700"), ("build/rtw8821a_fw.bin", "rtw8821a_fw.bin", "600"),
         ("build/LICENCE.rtlwifi_firmware.txt", "LICENCE.rtlwifi_firmware.txt", "644"),
         ("build/shim/libusbdi.so.2", "shim/libusbdi.so.2", "755"), ("src/controller/VERSION", "version", "644"),
         ("build/nbtwifi-aa", "nbtwifi-aa", "700"), ("build/aashim/libusbdi.so.2", "aashim/libusbdi.so.2", "755"),      # Android Auto
         ("build/aabt", "aabt", "700"), ("build/touchpad", "touchpad/touchpad", "700")]       # the iDrive Touch pad
# the connecting animation (src/langas/README.md): its own folder beside ours, because the launcher has always looked for it there.
# langas/isjungta ("switched off") is kept when updating; langas picks langas-lt.bin or langas-en.bin by the plugin's "Language" itself
LA, LNEW, LOLD = P + "/langas", P + "/langas.new", P + "/langas.old"
LOFF, LPID, LLOG = LA + "/isjungta", "/fs/ram3/nbt-aa-langas.pid", "/fs/ram3/nbt-aa-langas.log"
LFILES = [("build/langas", "langas", "700"), ("build/langas-lt.bin", "langas-lt.bin", "644"), ("build/langas-en.bin", "langas-en.bin", "644"),
          ("src/controller/VERSION", "version", "644")]
LSTOP = "if [ -f %s ]; then read p < %s; case \"$(pidin -p $p ar 2>/dev/null)\" in *langas*) kill $p;; esac; rm -f %s /fs/ram3/nbt-aa-langas; fi" % (LPID, LPID, LPID)
SPACE = 70                                            # MB free before installing: the animation is ~14 MB, and it is written beside the old one first
LIB = "export LD_LIBRARY_PATH=/lib:/usr/lib:/opt/sys/lib:/opt/conn/lib; "
TPID, TLOG = "/fs/ram3/nbt-touchpad.pid", "/fs/ram3/nbt-touchpad.log"
TSTOP = "if [ -f %s ]; then read p < %s; case \"$(pidin -p $p ar 2>/dev/null)\" in *touchpad*) kill $p;; esac; rm -f %s; fi" % (TPID, TPID, TPID)
NONE = "00:00:00:00:00:00"                            # no iPhone is known: an address that never connects
FLUSH = 12                                            # the qnx6 disk really writes every ~10 s, and the NBT has no "sync"
MAC = re.compile(r"^(?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$")
RISK = """This installs programs that run as root on your car's head unit.
10+ users have confirmed that it works in their cars. Still, a fault may restart
the head unit, also while you drive, and could in the worst case leave it unusable.
There is no warranty: you do this at your own risk (see "Disclaimer" in README.md).
Install, set up and test it only while parked."""


class Problem(Exception): pass


def new_folder(where, end):
    """a new folder with the date; the second one within a second gets another name (they sort in order)"""
    for i in range(100):
        d = os.path.join(where, time.strftime("%Y-%m-%d-%H%M%S") + "-%02d" % i + end)
        try: os.makedirs(d, mode=0o700); return d
        except FileExistsError: pass
    raise Problem("could not make a folder in " + where)


def sha(b): return hashlib.sha256(b).hexdigest()
def local(p):
    with open(os.path.join(ROOT, p), "rb") as f: b = f.read()
    return b.replace(b"\r\n", b"\n") if p.startswith("src/controller/") else b     # Windows editors and Git may change the line ends; the NBT's shell needs its own
def shown(p):
    """a folder as it is shown: short when it is beside install.py"""
    try: r = os.path.relpath(p, ROOT)
    except ValueError: return p                       # Windows: on another drive
    return p if r.startswith("..") else r
def mark(v): return "W" + (v.split("-", 1)[1] if "-" in v else v.split(".", 1)[1]).replace("-", "").replace(".", "")   # v2026.12.20.3 -> W12203: with the host program's package
OUR_PACKAGE = "+nbt-wireless"                                                                    # the end of our changed plugin's package version
PKG = re.compile(r"\+nbt-?w[\w.-]*(?=\n|$)")                                                     # that end, also with our version in it, e.g. +nbtw.12.20.3
LINE = 52                                                                                         # iDrive's "About" shows about 52 characters of "Slot A: … (in use)"
def without_w(v): return re.sub(r"^([\d.]+)-W[\w.]+", r"\1", v)                        # 2026.12.14.48-W12203-be19… -> 2026.12.14.48-be19…
def with_w(v, w): return re.sub(r"^([\d.]+\d)", r"\1-" + w, without_w(v), count=1)
def plain(v): return PKG.sub(OUR_PACKAGE, without_w(v), count=1)                           # the version text as the installer wrote it
def our_end(base, v):
    """with our plugin's package, our version replaces "+nbt-wireless" (a mark before it would cut off "(in use)"): the longest that fits"""
    s = (v[1:].split(".", 1)[1] if v.startswith("v") and "." in v else v).replace("-", "")    # v2026.12.20.3 -> 12.20.3
    for e in ("+nbt-w." + s, "+nbtw." + s, "+nbtw" + s.replace(".", "")):
        if len("Slot A: %s%s (in use)" % (base, e)) <= LINE: return e
    return OUR_PACKAGE
def with_version(v, ver):
    """iDrive's "About": our version in the version text, as a mark (host program's package) or as the end (our plugin's package)"""
    if not PKG.search(v): return with_w(v, mark(ver))
    base = PKG.sub("", without_w(v).split("\n")[0], count=1); return PKG.sub(our_end(base, ver), without_w(v), count=1)
def hidden(mac): return mac[:2] + ":…:" + mac[-2:]


class Nbt:
    """Commands in the NBT over SSH. The tests put a local one in its place."""
    def __init__(self, host=None, port=None):
        import nbt_ssh
        self.c = nbt_ssh.connect(host or nbt_ssh.HOST, port)
    def raw(self, cmd, data=None, timeout=60):
        i, o, _ = self.c.exec_command(cmd, timeout=timeout)
        if data is not None: i.write(data); i.flush()
        i.channel.shutdown_write(); return o.read()
    def close(self): self.c.close()


class Installer:
    anyphone, android, touch = True, None, None     # touch: True --touchpad, False --no-touchpad, None as it was (new: off)
    def __init__(self, nbt, yes=False, out=print, flush=FLUSH, backups=None, logs=None, ask=input, tty=lambda: bool(sys.stdin and sys.stdin.isatty())):
        self.n, self.yes, self.out, self.flush, self.ask, self.tty = nbt, yes, out, flush, ask, tty      # tty: can somebody answer? (the tests give their own)
        self.backups = backups or os.path.join(ROOT, "backups"); self.logdir = logs or os.path.join(ROOT, "logs")

    # --- helpers ---
    def sh(self, cmd, data=None, timeout=60, ok=True):
        """stdout and stderr; ok: a code that is not 0 is a Problem (the code comes as text, so a broken connection is one too)"""
        t = self.n.raw("{ " + cmd + "\n} 2>&1; echo CODE=$?", data, timeout).decode("utf-8", "replace")
        m = re.search(r"CODE=(\d+)\s*$", t)
        if not m: raise Problem("the connection broke during: " + cmd[:80])
        if ok and m[1] != "0": raise Problem("a command failed in the NBT (%s): %s\n%s" % (m[1], cmd[:120], t[:m.start()].strip()[:400]))
        return t[:m.start()].rstrip("\n")
    def there(self, p): return self.sh("if [ -e %s ]; then echo yes; fi" % p) == "yes"
    def cat(self, p): return self.n.raw("cat %s 2>/dev/null" % p)
    def put(self, p, data, mode):
        self.n.raw("cat > %s" % p, data)
        if sha(self.cat(p)) != sha(data): raise Problem("%s was not copied correctly" % p)
        self.sh("chmod %s %s" % (mode, p))
    def agree(self, what):
        if self.yes: return
        if self.ask("\n%s\nWrite? Type YES: " % what).strip().upper() != "YES": raise Problem("cancelled, nothing was changed")
    def consent(self):
        """install: the risks, always; then a typed yes, unless --yes. Without a terminal nobody can answer: refused at once, not waited for"""
        self.out("\n" + RISK)
        if self.yes: return
        if not self.tty(): raise Problem("install asks for a typed yes, but its input is not a terminal; nothing was changed. Run it in a terminal, or add --yes")
        try: a = self.ask("Type yes to go on: ")
        except (EOFError, KeyboardInterrupt): a = ""                  # end of input, Ctrl-C
        if a.strip().lower() != "yes": raise Problem("cancelled, nothing was changed")
    def settle(self):
        self.out("  waiting %d s until the disk has really written everything" % self.flush); time.sleep(self.flush)

    def place_free(self):
        """are the places of cluster-trace.sh and trace-cluster free, or ours?"""
        r = self.there(RUN); z = self.there(AUTO)
        if r and MARK not in self.cat(RUN).decode("utf-8", "replace"): raise Problem("the NBT already has somebody else's cluster-trace.sh: not touched, not installed")
        if z and not r: raise Problem("the NBT already has somebody else's trace-cluster mark: not touched, not installed")
    def running(self):
        return [l for l in self.sh("pidin ar").splitlines() if re.search(r"wireless\.sh run|/nbtwifi |/nbtwifi-aa |/btlink |/aabt |bmw_iap\.sh", l)]
    def leftovers(self):
        """an earlier installation broke off: the old version goes back to its place, an unfinished new one is deleted"""
        if self.there(OLD):
            if self.there(H): self.sh("rm -rf %s" % OLD)
            else: self.sh("mv %s %s" % (OLD, H)); self.out("  an earlier installation broke off: the old version is back")
        self.sh("rm -rf %s; rm -f %s.n" % (NEW, RUN))
        self.sh("if [ -d %s ]; then if [ -d %s ]; then rm -rf %s; else mv %s %s; fi; fi; rm -rf %s %s.naujas" % (LOLD, LA, LOLD, LOLD, LA, LNEW, LA))

    def label(self, ver=None):
        """iDrive's "About": our version ver in the version text of the slot in use, or both slots as they were (None). Only that text changes"""
        slot = self.cat(P + "/slot").decode("ascii", "replace").strip().lower()
        for s in "ab":
            p = "%s/slot-%s/version" % (P, s); v = self.cat(p).decode("utf-8", "replace")
            if not v.strip(): continue
            n = with_version(v, ver) if ver and s == slot else plain(v)
            if n != v: self.put(p + ".n", n.encode(), "644"); self.sh("mv -f %s.n %s" % (p, p))
            else: self.sh("rm -f %s.n" % p)

    def addresses(self):
        car = self.cat(P + "/bt-own-addr").decode("ascii", "replace").split(); phone = self.cat(P + "/bt-user").decode("ascii", "replace").split()
        car, phone = car[0] if car else "", phone[0] if phone else ""
        if not MAC.match(car): raise Problem("the host program has not saved the car's Bluetooth address yet (bt-own-addr): switch \"Maintain Bluetooth\" off in its settings in iDrive, restart the NBT, wait a minute")
        return phone.upper() if MAC.match(phone) else NONE, car.upper()      # the host program knows an iPhone only after CarPlay with the cable

    def old_conf(self, key, pattern):
        """a value of the conf that is already installed: kept when updating"""
        m = re.search(r"^%s='?(%s)'?$" % (key, pattern), self.cat(H + "/conf").decode("ascii", "replace"), re.M); return m[1] if m else None
    def old_android(self): return (self.old_conf("ANDROID", r"[0-9A-Fa-f:]{17}") or "").upper() or None

    def contents(self):
        """what will be written: name -> (data, mode)"""
        d = {}
        for src, name, mode in FILES:
            try: d[name] = (local(src), mode)
            except OSError: raise Problem("missing here: %s (use the release's zip, or run ./build.sh)" % src)
        phone, car = self.addresses(); pw = self.old_conf("PASS", r"[0-9A-Za-z_-]{16,63}") or secrets.token_urlsafe(18)
        ssid = self.old_conf("SSID", re.escape(SSID) + "[0-9A-F]{4}") or SSID + secrets.token_hex(2).upper()
        kv = [("PHONE", phone), ("CAR", car), ("SSID", ssid), ("PASS", pw), ("CHANNEL", "36"), ("STATE", H + "/state")]
        a = self.android or self.old_android()
        if a: kv.append(("ANDROID", a))
        if self.anyphone: kv.append(("ANYPHONE", "1"))
        d["conf"] = ("".join("%s=%s\n" % (k, shlex.quote(v)) for k, v in kv).encode(), "600")
        d["sha256"] = ("".join("%s  %s\n" % (sha(b), n) for n, (b, _) in sorted(d.items())).encode(), "600")
        return d
    def animation(self):
        """what will be written to langas/: name -> (data, mode)"""
        d = {}
        for src, name, mode in LFILES:
            try: d[name] = (local(src), mode)
            except OSError: raise Problem("missing here: %s (use the release's zip, or run ./build.sh)" % src)
        d["sha256"] = ("".join("%s  %s\n" % (sha(b), n) for n, (b, _) in sorted(d.items())).encode(), "644")
        return d

    def intact(self):
        """the installed files agree with their SHA-256 list; returns the version, or None when nothing is installed"""
        s = self.cat(H + "/sha256").decode("ascii", "replace")
        if not s.strip(): return None
        for l in s.splitlines():
            h, n = l.split("  ", 1)
            if sha(self.cat("%s/%s" % (H, n))) != h: raise Problem("damaged file on the NBT's disk: %s (install again)" % n)
        return self.cat(H + "/version").decode().strip()

    # --- backup ---
    def tree(self):
        """all files in $P except logs and our own folders: {name: sha256}, and the tar itself"""
        names = [x for x in self.sh("ls -a %s" % P).split("\n") if x not in (".", "..", "") and not SKIP.match(x) and x not in OURS]
        if any(not re.match(r"^[\w.+-]+$", x) for x in names): raise Problem("unexpected names in %s" % P)
        data = self.n.raw(LIB + "cd %s && tar -cf - %s 2>/dev/null" % (P, " ".join(names)), timeout=300)
        files = {}
        try:
            with tarfile.open(fileobj=io.BytesIO(data)) as t:
                for m in t:
                    if m.isfile(): b = t.extractfile(m).read(); files[m.name] = sha(plain(b.decode("utf-8", "replace")).encode() if re.match(r"slot-[ab]/version$", m.name) else b)
                    elif m.issym() or m.islnk(): files[m.name] = "-> " + m.linkname
        except tarfile.TarError as e: raise Problem("the backup is damaged (%s)" % e)
        have = {x.split("/")[0] for x in files}
        miss = [x for x in names if x not in have and self.sh("if [ -d %s/%s ]; then echo d; fi" % (P, x)) != "d"]
        if miss: raise Problem("missing in the backup: " + " ".join(miss))
        return files, data
    def backup(self):
        files, data = self.tree(); d = new_folder(self.backups, "")
        with open(os.path.join(d, "NbtAndroidAutoRT.tar"), "wb") as f: f.write(data)
        with open(os.path.join(d, "sha256.json"), "w") as f: json.dump(files, f, indent=1, sort_keys=True)
        self.out("  backup: %s (%d files, %.1f MB)" % (shown(d), len(files), len(data) / 1e6)); return d

    # --- commands ---
    def check(self):
        bad = []
        def line(what, good, txt="", needed=True):
            self.out("  %-7s %s%s" % ("good" if good else "BAD" if needed else "note", what, ": " + txt if txt else ""))
            if not good and needed: bad.append(what)
        line("NBT system", "QNX" in (u := self.sh("uname -a")), u[:60])
        slot = self.cat(P + "/slot").decode("ascii", "replace").strip().lower(); boot = self.cat("%s/slot-%s/boot.sh" % (P, slot)).decode("utf-8", "replace") if slot in ("a", "b") else ""
        ver = self.cat("%s/slot-%s/version" % (P, slot)).decode("utf-8", "replace").strip() if boot else ""
        line("host program (valinet/nbt-aacp)", bool(boot), "slot %s, %s" % (slot.upper(), ver or "version unknown"))
        have = re.match(r"^\d+\.\d+\.\d+\.(\d+)", ver)
        line("host program is the tested version, %s" % HOST, bool(have) and have[1] == HOST, "" if have and have[1] == HOST else "not tried with this one", False)
        line("its boot.sh can start us", "$P/trace-cluster" in boot and "sh $P/cluster-trace.sh" in boot)
        line("host program is not switched off", not self.there(P + "/disabled"))
        df = self.sh("df -k %s" % P, ok=False).split("\n")[-1].split(); free = int(df[3]) // 1024 if len(df) >= 5 and df[3].isdigit() else 0
        line("disk, not RAM", bool(df) and df[0].startswith("/dev/sda"), " ".join(df[:1] + df[-1:]))
        line("free space", free >= SPACE, "%d MB, %d needed" % (free, SPACE))
        try: self.place_free(); line("the launcher's place is free or ours", True)
        except Problem as e: line(str(e), False)
        ph, a = NONE, self.android or self.old_android()
        try: ph, car = self.addresses(); line("the car's Bluetooth address", True, hidden(car))
        except Problem as e: line(str(e), False)
        line("own iPhone", ph != NONE, hidden(ph) if ph != NONE else "none known" + (", any one may connect" if self.anyphone else ""), False)
        line("own Android phone", bool(a) and a != "no", "switched off: CarPlay only" if a == "no" else hidden(a) if a else "none given" + (", any one may connect" if self.anyphone else ""), False)
        if not self.anyphone: line("--own-only: there is a phone that may connect", ph != NONE or a not in (None, "no"), "" if ph != NONE or a not in (None, "no") else "give --android <its Bluetooth address>, or use CarPlay with the cable once")
        self.out("  other phones: " + ("may connect" if self.anyphone else "may not connect (--own-only)"))
        for src, _, _ in FILES + LFILES:
            if not os.path.isfile(os.path.join(ROOT, src)): line("missing here: %s (use the release's zip, or run ./build.sh)" % src, False)
        st = self.cat("/fs/ram3/nbt-aa-state").decode("utf-8", "replace"); m = re.search(r"state=(\S+)", st); line("host program runs", bool(m), m[1] if m else "", False)
        usb = self.sh(LIB + "/usr/sbin/usb", ok=False); line("Wi-Fi adapter (2357:011e) is plugged in", "0x2357" in usb and "0x011e" in usb, "", False)
        line("no phone on the cable", "0x05ac" not in usb and not re.search("0x18d1(?s:.*?)0x2d0[01]", usb), "", False)
        v = self.running(); line("our programs do not run", not v, "; ".join(x.strip()[:60] for x in v), False)
        line("nothing left of a broken off installation", not self.there(NEW) and not self.there(OLD), "install cleans it up", False)
        self.out("\n" + ("IT CAN BE INSTALLED" if not bad else "IT CANNOT BE INSTALLED: " + "; ".join(bad))); return not bad

    def install(self):
        if not self.check(): raise Problem("the check failed, nothing was written")
        if self.running(): raise Problem("our program runs: first stop")
        d = self.contents(); la = self.animation(); ver = d["version"][0].decode().strip()
        self.out("\n%s will be written to the NBT's disk (the automatic start stays off):" % ver)
        for n, (b, m) in sorted(d.items()): self.out("  %s/%-28s %7d B  mode %s" % (H, n, len(b), m))
        for n, (b, m) in sorted(la.items()): self.out("  %s/%-34s %7d B  mode %s" % (LA, n, len(b), m))
        self.out("  %s/%-28s           (CarPlay identity, mode 700)\n  %s\n  our version in the version text (iDrive \"About\": \"-%s\", with our plugin's package \"%s\")" % (H, "state/", RUN, mark(ver), our_end("2026.12.14.48-be19f03d", ver)))
        self.consent()                                # the first write of any kind comes after it: the backup on this computer, then the NBT
        self.backup()
        self.sh("rm -f %s" % AUTO)                    # a new version does not start by itself before it was started by hand
        self.leftovers()
        self.sh("mkdir -p %s/shim %s/aashim %s/touchpad; chmod 700 %s %s/touchpad; chmod 755 %s/shim %s/aashim" % (NEW, NEW, NEW, NEW, NEW, NEW, NEW))
        for n, (b, m) in sorted(d.items()): self.put("%s/%s" % (NEW, n), b, m); self.out("  written and checked: " + n)
        # the animation beside it; switched off stays off
        self.sh("mkdir %s; chmod 755 %s" % (LNEW, LNEW))
        for n, (b, m) in sorted(la.items()): self.put("%s/%s" % (LNEW, n), b, m); self.out("  written and checked: langas/" + n)
        self.sh("if [ -f %s ]; then : > %s/isjungta; fi" % (LOFF, LNEW))
        # the iPhone's pairing and the logs of our earlier version stay
        self.sh("if [ -d %s/state ]; then cp -Rp %s/state %s/; else mkdir %s/state; fi; chmod 700 %s/state" % (H, H, NEW, NEW, NEW))
        self.sh("if [ -d %s/logs ]; then cp -Rp %s/logs %s/; fi" % (H, H, NEW))
        for x in ("last-phone", "known-phones"): self.sh("if [ -f %s/%s ]; then cp -p %s/%s %s/; fi" % (H, x, H, x, NEW))   # phones that already worked here
        # the touch pad program only on request: it was tried in one car, with a touch controller. An update keeps the choice
        if self.touch or (self.touch is None and self.there(H + "/touchpad/on")): self.sh(": > %s/touchpad/on" % NEW)
        self.sh(TSTOP)                                # the old one; the new one starts with the NBT, or with start
        self.sh("if [ -d %s ]; then mv %s %s; fi; mv %s %s" % (H, H, OLD, NEW, H))
        self.put(RUN + ".n", local("src/controller/cluster-trace.sh"), "700"); self.sh("mv -f %s.n %s" % (RUN, RUN))
        self.sh(LSTOP)                                # the old animation; the new one starts with the NBT, or with start
        self.sh("if [ -d %s ]; then mv %s %s; fi; mv %s %s" % (LA, LA, LOLD, LNEW, LA))
        self.sh("rm -rf %s %s" % (OLD, LOLD))
        self.label(ver); v = self.intact(); self.settle()
        self.out("Touchpad: %s" % ("on" if self.there(H + "/touchpad/on") else "off (--touchpad switches it on)"))
        self.out("Animation: %s" % ("switched off (langas/isjungta)" if self.there(LOFF) else "on, on a 1280x480 screen; in Lithuanian when the plugin's language is, else in English"))
        self.out("INSTALLED %s. The automatic start is OFF. Next: start" % v)

    def start(self):
        if not self.intact(): raise Problem("not installed")
        self.touchpad(); self.langas()
        self.out(self.sh("sh %s/wireless.sh start" % H)); time.sleep(min(3, self.flush)); self.out(self.sh("sh %s/wireless.sh status" % H))
    def touchpad(self):
        """the iDrive Touch pad, as cluster-trace.sh starts it; one at a time (it checks that itself)"""
        T = H + "/touchpad"
        if self.there(T + "/touchpad") and self.there(T + "/on"):
            self.sh("trap '' 1; LD_LIBRARY_PATH=/opt/sys/lib:/lib:/usr/lib %s/touchpad %s </dev/null >/dev/null 2>&1 &" % (T, T))
    def langas(self):
        """the connecting animation, as cluster-trace.sh starts it; one at a time (it checks that itself)"""
        if self.there(LA + "/langas") and not self.there(LOFF):
            self.sh("trap '' 1; LD_LIBRARY_PATH=/lib:/usr/lib %s/langas %s </dev/null >/dev/null 2>&1 &" % (LA, LA))
    def stop(self, quiet=False):
        if self.there(H + "/wireless.sh"):
            t = self.sh("sh %s/wireless.sh stop" % H, timeout=260, ok=False)
            if "DID NOT STOP" in t or self.running(): raise Problem("the program did not stop: " + (t or "still running"))
            if not quiet: self.out(t)
    def enable(self):
        v = self.intact(); self.place_free()
        if not v: raise Problem("not installed")
        if not self.there(RUN): raise Problem("the launcher is missing: install again")
        if not re.search("iPhone connected|the phone answered", self.sh("cat /fs/ram3/nbt-wl/log /fs/ram3/nbt-wl/log.prev", ok=False)):
            self.out("NOTE: since the NBT was switched on, no phone has connected yet with the installed version. Better first: start")
        self.agree("Switch the automatic start on (%s)? It will start after every restart of the NBT." % v)
        self.sh("rm -f %s/gave-up; echo 0 > %s/starts; echo %s > %s" % (H, H, v, AUTO)); self.settle()
        self.out("THE AUTOMATIC START IS ON (%s). When you restart the NBT to try it, wait at least 3 min. between restarts: 2 restarts within 3 min. of a start switch it off." % v)
    def disable(self):
        self.place_free(); self.sh("rm -f %s" % AUTO); self.stop(True); self.sh(TSTOP); self.sh(LSTOP); self.settle()
        self.out("THE AUTOMATIC START IS OFF, the program is stopped")
    def status(self):
        v = self.intact(); self.out("Installed: %s" % (v or "no"))
        self.out("Automatic start: %s" % ("on" if self.there(AUTO) else "off"))
        if v:
            self.out(self.sh("sh %s/wireless.sh status" % H, ok=False))
            t = re.findall(r"\b(iphone|android|other)=([0-9A-Fa-f:]{17})", self.sh(LIB + "%s/btlink - w" % H, ok=False)); kind = {"iphone": "iPhone", "android": "Android phone", "other": "other device"}
            self.out("On the car's Bluetooth now: " + (", ".join("%s %s" % (kind[k], hidden(x)) for k, x in t) or "nothing, or no answer"))
            self.out("Animation: " + self.animation_now())
            self.out("Touchpad: %s" % ("off (install --touchpad switches it on)" if not self.there(H + "/touchpad/on") else "runs" if "touchpad" in self.sh("read p < %s && pidin -p $p ar" % TPID, ok=False) else "does not run (it starts with the NBT)"))
        self.out(self.sh("cat /fs/ram3/nbt-aa-state; pidin info | grep FreeMem", ok=False))
    def animation_now(self):
        v = self.cat(LA + "/version").decode("utf-8", "replace").strip()
        if not v and not self.there(LA + "/langas"): return "not installed"
        for l in self.cat(LA + "/sha256").decode("ascii", "replace").splitlines():       # the small files; langas checks its pictures itself
            h, n = l.split("  ", 1)
            if not n.endswith(".bin") and sha(self.cat("%s/%s" % (LA, n))) != h: return "%s, DAMAGED: langas/%s (install again)" % (v or "version unknown", n)
        log = self.cat(LLOG).decode("utf-8", "replace"); guard = self.cat(LA + "/startai").decode("ascii", "replace").strip()
        w = [i for i, l in enumerate(log.splitlines()) if "waiting for a session" in l]       # langas says which pictures just before it waits
        last = log.splitlines()[w[-1] - 1] if w and w[-1] else ""
        lang = "Lithuanian" if "pictures: langas-lt.bin" in last else "English" if "pictures: langas-en.bin" in last else ""
        runs = "langas" in self.sh("if [ -f %s ]; then read p < %s; pidin -p $p ar; fi" % (LPID, LPID), ok=False)
        return (v or "version unknown") + ", " + ("switched off (langas/isjungta)" if self.there(LOFF)
            else "stopped: the NBT restarted twice while it was shown (install again)" if guard.isdigit() and int(guard) >= 2
            else "not on this screen (only 1280x480)" if "small screen" in log
            else "runs" + (", " + lang if lang else "") if runs else "does not run (it starts with the NBT)")
    def logs(self):
        d = new_folder(self.logdir, ""); pw = (self.old_conf("PASS", r"[^'\s]+") or "").encode(); k = 0
        hide = lambda b: b.replace(pw, b"***") if pw else b
        W, N = "/fs/ram3/nbt-wl", "/fs/ram3/nbt-aa-native"
        for p in [W + "/log", W + "/log.prev", W + "/wifi.log", W + "/wifi.prev", W + "/bt.log", W + "/aabt.log", "/fs/ram3/nbt-bmw/log", TLOG, H + "/gave-up", H + "/starts", H + "/version",
                  "/fs/ram3/nbt-aa-state", "/fs/ram3/nbt-aa-boot.log", LLOG, "/fs/ram3/nbt-aa-plugin.log", N + "/native.log", N + "/knob.log"] \
                + self.sh("ls -t %s/carplay-*.log 2>/dev/null" % N, ok=False).split()[:2] + [H + "/logs/" + x for x in self.sh("ls %s/logs 2>/dev/null" % H, ok=False).split()]:
            b = self.cat(p)
            if b:
                with open(os.path.join(d, re.sub(r'[<>:"|?*\\]', "_", "-".join(p.split("/")[-2:]))), "wb") as f: f.write(hide(b))
                k += 1
        for n, c in (("processes.txt", "pidin ar"), ("system.txt", "date; pidin info; df -k /fs/ram3 %s" % P)):
            with open(os.path.join(d, n), "wb") as f: f.write(hide(self.sh(c, ok=False).encode()))
        self.out("%d logs in %s. They contain Bluetooth addresses and names of phones: do not publish them as they are." % (k, shown(d))); return d
    def uninstall(self):
        self.place_free(); self.agree("Remove nbt-wireless (and its animation, langas/) from the NBT's disk? CarPlay with the cable and the NBT's own files are not touched.")
        self.sh("rm -f %s" % AUTO); self.stop(True); self.sh(TSTOP); self.sh(LSTOP)
        if self.there(H): self.logs()                 # before they are deleted
        self.sh("rm -f %s %s.n; rm -rf %s %s %s" % (RUN, RUN, H, NEW, OLD)); self.sh("rm -rf %s %s %s %s.naujas" % (LA, LNEW, LOLD, LA))
        self.label()
        left = [x for x in (H, NEW, OLD, AUTO, RUN, LA, LNEW, LOLD) if self.there(x)]
        if left: raise Problem("left: " + " ".join(left))
        self.settle(); self.out("REMOVED"); return self.compare()
    def compare(self):
        """with the newest backup"""
        k = sorted(x for x in (os.listdir(self.backups) if os.path.isdir(self.backups) else []) if os.path.isfile(os.path.join(self.backups, x, "sha256.json")))
        if not k: self.out("there is no backup to compare with"); return None
        with open(os.path.join(self.backups, k[-1], "sha256.json")) as f: a = {x: h for x, h in json.load(f).items() if not SKIP.match(x.split("/")[0])}   # an older backup may hold langas/
        b, _ = self.tree()
        gone, new, changed = sorted(set(a) - set(b)), sorted(set(b) - set(a)), sorted(x for x in a if x in b and a[x] != b[x])
        if not (gone or new or changed): self.out("All files agree with the backup %s (%d)" % (k[-1], len(a))); return True
        for t, l in (("gone", gone), ("new", new), ("changed", changed)):
            if l: self.out("  %s: %s" % (t, ", ".join(l)))
        self.out("Different from the backup %s. The host program itself changes its settings and pairing (carplay/, slot, bt-user); anything else is unexpected." % k[-1]); return False


COMMANDS = ("check", "install", "start", "stop", "enable", "disable", "status", "logs", "uninstall")


def main():
    for f in (sys.stdout, sys.stderr): f.reconfigure(errors="replace")      # Windows, when the output goes to a file or another program
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("command", choices=COMMANDS); ap.add_argument("--yes", action="store_true", help="do not ask before writing (install still shows its risks); for scripts")
    ap.add_argument("--android", metavar="ADDRESS", help="Bluetooth address of your own Android phone"); ap.add_argument("--no-android", action="store_true", help="no Android Auto, CarPlay only")
    ap.add_argument("--own-only", action="store_true", help="no other phones"); ap.add_argument("--touchpad", action="store_true", help="install: the iDrive Touch pad drives the phone")
    ap.add_argument("--no-touchpad", action="store_true", help="install: it does not (the default for a new installation; an update keeps the choice)")
    ap.add_argument("--host"); ap.add_argument("--port", type=int)
    a = ap.parse_args()
    if a.android and not MAC.match(a.android): print("PROBLEM: --android is not a Bluetooth address"); return 1
    if a.touchpad and a.no_touchpad: print("PROBLEM: --touchpad or --no-touchpad, not both"); return 1
    n = Nbt(a.host, a.port)
    try:
        d = Installer(n, a.yes); d.android = "no" if a.no_android else a.android.upper() if a.android else None; d.anyphone = not a.own_only; d.touch = True if a.touchpad else False if a.no_touchpad else None
        r = getattr(d, a.command)()
    except (Problem, OSError, EOFError) as e: print("\nPROBLEM: %s" % e); return 1
    finally: n.close()
    return 1 if r is False else 0


if __name__ == "__main__":
    sys.exit(main())
