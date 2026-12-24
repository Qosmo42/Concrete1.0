#!/usr/bin/env python3
"""langas.c on this computer: a make-believe nbt_decoder (reads the FIFO as the real one does) and nbt_carplay, with the stages and times
of a session in a car (2026-12-14). About 1.5 min; needs a C compiler with AddressSanitizer (CC, default cc) and ffmpeg.
The car's hardware decoder and screen are not here: only what langas writes, when, and that FFmpeg can decode it.   python3 tests/langas.py"""
import os, re, shutil, struct, subprocess, sys, tempfile, threading, time
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent; L = ROOT / "src/langas"
T = Path(tempfile.mkdtemp(prefix="langas.")); R = T / "ram"; N = R / "nbt-aa-native"; N.mkdir(parents=True)
LT, EN = L / "langas-lt.bin", L / "langas-en.bin"; OLD = LT          # an older Lithuanian langas.bin: the same kind of file
CC = os.environ.get("CC", "cc")
# langas.c for this computer: its own declarations made fit, and the values of this system (macOS and Linux differ)
(T / "v.c").write_text('#include <stdio.h>\n#include <fcntl.h>\n#include <errno.h>\n#include <signal.h>\n#include <time.h>\nint main(void) { printf("enum { WR = %d, NONBLOCK = %d, CREAT = %d, '
                       'TRUNC = %d, APPEND = %d, AGAIN = %d, SIGPIPE_ = %d, MONO = %d };\\n", O_WRONLY, O_NONBLOCK, O_CREAT, O_TRUNC, O_APPEND, EAGAIN, SIGPIPE, (int)CLOCK_MONOTONIC); return 0; }\n')
subprocess.run([CC, "-o", str(T / "v"), str(T / "v.c")], check=True); VALUES = subprocess.run([str(T / "v")], capture_output=True, text=True, check=True).stdout
(T / "e.c").write_text("#include <errno.h>\nint *test_errno(void) { return &errno; }\n")
src = (L / "langas.c").read_text()
for a, b in (("typedef unsigned size_t;", "typedef unsigned long size_t;"),
             ("int read(int, void *, size_t); int write(int, const void *, size_t); int lseek(int, int, int);", "long read(int, void *, size_t); long write(int, const void *, size_t); long long lseek(int, long long, int);"),
             ("struct ts { int sec, nsec; };", "struct ts { long sec, nsec; };"),
             ("unsigned delay(unsigned);", "int usleep(unsigned); static unsigned delay(unsigned m) { return (unsigned)usleep(m * 1000); }")):
    assert a in src, a; src = src.replace(a, b, 1)
(T / "l.c").write_text('#define RAM "%s/"\n#define LANGUAGE "%s/language"\n#define DISPLAYCONF "%s/nvkddisplay.conf"\nint *test_errno(void);\n#define errno (*test_errno())\n%s' % (R, T, T, VALUES) + src)
subprocess.run([CC, "-O1", "-g", "-fsanitize=address,undefined", "-Wall", "-Wno-incompatible-library-redeclaration", "-Wno-unknown-warning-option", "-o", str(T / "l"), str(T / "l.c"), str(T / "e.c")], check=True)
# made up, of the same shape as the car's /etc/system/config/nvkddisplay.conf (the big 8.8" or 10.25" screen)
CONF = ("ADAPTER (0)\n{\n   DEFAULTDESKTOP (0);\n};\n\nDESKTOP (0,0)\n{\n   SIZE 1280x480;\n   BITS 16;\n};\n\nDISPLAY (LVDS, 0, 0)\n{\n   MODE 1280x480@60;\n"
        "   MODELIST timing:\"panel\";\n   DESKTOP (0);\n   ENABLED true;\n};\n\nTIMING \"panel\"\n{\n   SIZE 1280x480;\n};\n")
(T / "nvkddisplay.conf").write_text(CONF)
F = N / "annexb.fifo"; os.mkfifo(F); ses = []; stopd = False; pause = False


def dec():                                                  # as nbt_decoder's run()/read_session(): opens, reads to the end, waits again
    while not stopd:
        fd = os.open(F, os.O_RDONLY); t0 = time.time(); b = bytearray()
        while True:
            while pause: time.sleep(.01)
            x = os.read(fd, 65536)
            if not x: break
            b += x
        os.close(fd); ses.append((t0, time.time(), bytes(b))); time.sleep(.02)
def put(n, t): (R / (n + ".x")).write_text(t); os.rename(R / (n + ".x"), R / n)
def state(s, n, kind="carplay"): put("nbt-aa-state", "state=%s\nphone=1\nsession=%d\nreboot=0\nkind=%s\n" % (s, n, kind))
def step(s): put("nbt-aa-step", s + "\n")
bad = 0
def ok(what, c, more=""):
    global bad; bad += not c; print("  %-4s %s %s" % ("ok" if c else "BAD", what, more), flush=True)
def flag(): return (R / "nbt-aa-langas").exists()
def decode(b):
    f = T / "x.h264"; f.write_bytes(b); r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-f", "null", "-"], capture_output=True, text=True).stderr
    n = subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", str(f)], capture_output=True, text=True).stdout.strip(); return r, int(n or 0)
WL = [(0, "CarPlay: checking the authentication chip"), (.26, "Wireless: connecting to the bridge board"), (1.36, "Wireless: waiting for the bridge board"), (2.27, 'Wireless: bridge board ready (Wi-Fi "NBT-CarPlay")'),
      (2.28, "Wireless: waiting for the iPhone over Bluetooth"), (3.24, "Wireless: iPhone on Bluetooth"), (3.25, "CarPlay: iAP2 link"), (3.35, "CarPlay: identification and authentication"), (4.86, "Wireless: iPhone joining the Wi-Fi"),
      (7.18, "CarPlay: iPhone connected"), (7.84, "CarPlay: AirPlay pairing"), (10.52, "CarPlay: waiting for the picture")]
USB = [(0, "CarPlay: starting"), (.3, "CarPlay: switching the iPhone to CarPlay mode"), (1.5, "Tap Trust on the iPhone"), (4, "CarPlay: connecting to the iPhone"), (5, "CarPlay: securing the connection"), (6, "CarPlay: setting up the screen"), (7, "CarPlay: waiting for the picture")]
def session(n, steps, gap=.19, ready=True):                 # up to "waiting for the picture"; gap s later nbt_carplay opens the FIFO
    state("starting_decoder", n); step("Wireless: starting the picture decoder" if steps is WL else "iPhone found: starting the picture decoder"); time.sleep(.5); f0 = flag(); state("running", n); t0 = time.time()
    for a, s in steps: time.sleep(max(0, t0 + a - time.time())); step(s)
    time.sleep(gap); t1 = time.time(); err = ""
    try: fd = os.open(F, os.O_WRONLY | os.O_NONBLOCK)
    except OSError as e: return f0, t0, t1, str(e)
    os.write(fd, b"CARPLAY")
    if ready: step("ready")
    time.sleep(.5); os.close(fd); time.sleep(.1); return f0, t0, t1, err
def folder(files, name):
    d = T / name; d.mkdir()
    for n, src in files.items(): (d / n).symlink_to(src)
    return d
D = folder({"langas-lt.bin": LT, "langas-en.bin": EN}, "langas")         # as install.py puts it; no "language" file: English
def start(): p = subprocess.Popen([str(T / "l"), str(D)], stderr=subprocess.PIPE, text=True); time.sleep(.5); return p
put("nbt-aa-gear", '{"gear":3}'); put("nbt-aa-pdc", '{"pdc":0}'); threading.Thread(target=dec, daemon=True).start()
def log(): return (R / "nbt-aa-langas.log").read_text()
p = start()
print("1. Waiting for a phone: writes nothing"); state("waiting_for_phone", 0, "none"); time.sleep(1); ok("FIFO untouched, no flag", not ses and not flag())
q = subprocess.run([str(T / "l"), str(D)]); ok("a second one ends by itself (3)", q.returncode == 3 and p.poll() is None)
for nr, (what, st, want) in enumerate((("2. Wireless iPhone", WL, ["search", "wifi", "carplay"]), ("3. iPhone on the cable, with \"Trust\"", USB, ["cable", "trust", "cable", "carplay"])), 1):
    print(what); k = len(ses); m = len(log()); f0, t0, t1, e = session(nr, st); ok("flag before the picture", f0); ok("nbt_carplay opened the FIFO at once", not e, e)
    time.sleep(.4); a = ses[k]; ok("no break: the decoder sees no end before CarPlay is there", len(ses) == k + 1 and a[2].endswith(b"CARPLAY"), "pieces %d" % (len(ses) - k))
    ok("CarPlay's bytes after a whole last picture, not mixed in", a[2].count(b"CARPLAY") == 1); x = a[2][:-7]
    er, fr = decode(x); ok("the animation decodes", not er, er[:200]); ok("~24 pictures/s", abs(fr / (t1 - a[0]) - 24) < 1.5, "%d pictures, %.1f/s" % (fr, fr / (t1 - a[0])))
    ok("log: held, closed after CarPlay's picture", "hold: last picture kept" in log()[m:] and "CarPlay's picture is in" in log()[m:])
    got = re.findall(r"picture: (search|wifi|cable|carplay|trust)", log()[m:]); ok("the stages in order", got == want, " ".join(got)); time.sleep(3); ok("flag gone", not flag()); state("draining", nr); time.sleep(.3)
print("3b. CarPlay's \"ready\" does not come: closed after 4 s"); k = len(ses); m = len(log()); f0, t0, t1, e = session(3, WL, ready=False)
w = time.time() + 6
while len(ses) == k and time.time() < w: time.sleep(.05)
ok("closed after ~4 s", len(ses) == k + 1 and 3.5 < ses[k][1] - t1 < 5, "%.1f s" % (ses[k][1] - t1 if len(ses) > k else -1)); ok("in the log", "no CarPlay picture in 4 s" in log()[m:]); time.sleep(3.2); ok("flag gone", not flag()); state("draining", 3); time.sleep(.3)
print("3c. Reverse gear while holding: closed at once"); k = len(ses); state("starting_decoder", 4); step("Wireless: starting the picture decoder"); time.sleep(.5); state("running", 4)
for a, x in WL: step(x); time.sleep(.05)
time.sleep(1.2); t = time.time(); put("nbt-aa-gear", '{"gear":2}'); time.sleep(.5); ok("R: closed", len(ses) == k + 1, "within %.0f ms" % ((ses[-1][1] - t) * 1000 if len(ses) > k else -1)); put("nbt-aa-gear", '{"gear":3}'); state("draining", 4); time.sleep(3.5)
print("4. MENU, R, parking assistant in between"); k = len(ses); state("running", 5); step("Wireless: iPhone on Bluetooth"); time.sleep(1)
for what, on, off in (("page hidden", lambda: put("nbt-aa-hidden", ""), lambda: os.unlink(R / "nbt-aa-hidden")), ("R", lambda: put("nbt-aa-gear", '{"gear":2}'), lambda: put("nbt-aa-gear", '{"gear":3}')), ("PDC", lambda: put("nbt-aa-pdc", '{"pdc":1}'), lambda: put("nbt-aa-pdc", '{"pdc":0}'))):
    q = len(ses); t = time.time(); on(); time.sleep(.6); ok(what + ": stopped", len(ses) == q + 1 and not flag(), "within %.0f ms" % ((ses[-1][1] - t) * 1000)); q = len(ses); time.sleep(.5); ok("  stays quiet", len(ses) == q); off(); time.sleep(.7); ok("  back", flag())
state("draining", 5); time.sleep(.5); ok("every piece decodes (begins with a key picture)", all(not decode(x[2])[0] for x in ses[k:]), str(len(ses) - k))
print("5. Android Auto: nothing"); q = len(ses); state("running", 6, "android"); step("Android Auto: connecting"); time.sleep(1); ok("writes nothing", len(ses) == q and not flag())
print("6. The decoder hangs"); state("running", 7); step("Wireless: iPhone on Bluetooth"); time.sleep(.5); pause = True; time.sleep(3); ok("alive, in the log", p.poll() is None and "does not read" in log()); pause = False; time.sleep(1); ok("goes on", flag())
print("7. The restart guard (startai)"); state("draining", 7); g = D / "startai"; time.sleep(21); ok("after 20 s back to 0", g.read_text().strip() == "0"); state("running", 8); step("Wireless: iPhone on Bluetooth"); time.sleep(1); ok("while shown 1", g.read_text().strip() == "1")
p.kill(); e1 = p.stderr.read(); p.wait(); p = start(); time.sleep(1); ok("after the first crash it still shows, 2", g.read_text().strip() == "2"); p.kill(); e1 += p.stderr.read(); p.wait(); p = start(); time.sleep(.5); ok("after the second it ends by itself (2)", p.poll() == 2); g.unlink()
print("8. Damaged pictures and nothing else"); D = folder({"langas-lt.bin": LT}, "cut"); (D / "langas-en.bin").write_bytes(EN.read_bytes()[:5000]); p = start(); ok("ends, writes nothing (1)", p.poll() == 1); e1 += p.stderr.read()
print("9. Language: langas-lt.bin or langas-en.bin by the plugin's \"language\"")
def first(b):                                               # the first picture of the piece "search", as langas.c reads it
    a = struct.unpack_from("<2I", b, 16); return b[a[0]:a[1]]
ok("LT and EN begin differently (other text)", first(LT.read_bytes()) != first(EN.read_bytes()))
def run(files, lang, sid, conf=CONF):
    """langas with these files in its folder and this "language" file (None = none): -> exit code or None, its log, bytes shown, flag seen"""
    global D; D = folder(files, "l%d" % sid)
    for f, v in ((T / "language", lang), (T / "nvkddisplay.conf", conf)):
        if v is None: f.unlink(missing_ok=True)
        else: f.write_text(v)
    m = len(log()) if (R / "nbt-aa-langas.log").exists() else 0; k = len(ses); state("running", sid); step("Wireless: iPhone on Bluetooth")
    (R / "nbt-aa-langas").unlink(missing_ok=True)          # a killed one leaves its flag behind
    q = start(); time.sleep(1.2); fl = flag(); state("draining", sid); time.sleep(.5); rc = q.poll()
    if rc is None: q.kill()
    err = q.stderr.read(); q.wait(); time.sleep(.2); return rc, log()[m:], b"".join(x[2] for x in ses[k:]), fl, err
both = {"langas-lt.bin": LT, "langas-en.bin": EN}
for nr, (what, lang, want) in enumerate((("\"lt\"", "lt\n", LT), ("\"lt\" without a line end", "lt", LT), ("no file", None, EN), ("\"auto\"", "auto\n", EN), ("another value", "en\n", EN))):
    rc, lg, b, fl, err = run(both, lang, 20 + nr); e1 += err
    ok(what + " -> " + want.name, rc is None and "pictures: " + want.name in lg and b.startswith(first(want.read_bytes())) and fl, lg.strip().replace("\n", " | ")[:160])
rc, lg, b, fl, err = run({"langas.bin": OLD}, "auto\n", 30); e1 += err
ok("no EN file -> an older langas.bin, said in the log", rc is None and "langas-en.bin missing or bad: langas.bin" in lg and b.startswith(first(OLD.read_bytes())) and fl, lg.strip().replace("\n", " | ")[:160])
(T / "cut.bin").write_bytes(EN.read_bytes()[:5000]); rc, lg, b, fl, err = run({"langas-en.bin": T / "cut.bin", "langas.bin": OLD}, None, 32); e1 += err
ok("EN cut off (a copy broken off) -> langas.bin", rc is None and "langas-en.bin missing or bad" in lg and b.startswith(first(OLD.read_bytes())))
rc, lg, b, fl, err = run({}, "lt\n", 33); e1 += err; ok("no pictures at all -> ends (1)", rc == 1 and "langas.bin missing or bad" in lg and not b and not fl)
print("10. Screen: 1280x480 only")
rc, lg, b, fl, err = run(both, "lt\n", 40); e1 += err; ok("1280x480 -> shows", rc is None and b and fl and "small screen" not in lg)
for nr, (what, conf, said) in enumerate((("800x480", CONF.replace("1280x480", "800x480"), "MODE 800x480@60"),
                                         ("only DISPLAY's MODE 800x480 (SIZE 1280x480 stays)", CONF.replace("MODE 1280x480@60", "MODE 800x480@60"), "MODE 800x480@60"),
                                         ("1600x600", CONF.replace("1280x480", "1600x600"), "MODE 1600x600@60"),
                                         ("no file", None, "no " + str(T / "nvkddisplay.conf")), ("empty", "", "no " + str(T / "nvkddisplay.conf")),
                                         ("no DISPLAY block", CONF.split("DISPLAY (")[0], "no DISPLAY MODE"))):
    rc, lg, b, fl, err = run(both, "lt\n", 41 + nr, conf); e1 += err
    ok(what + ": nothing shown, ends (4), no flag", rc == 4 and "small screen: no animation: " + said in lg and not b and not fl and not (R / "nbt-aa-langas").exists(), lg.strip().replace("\n", " | ")[:160])
ok("no memory errors", "ERROR" not in e1 and "runtime error" not in e1, e1[:400])
shutil.rmtree(T); print("\nLANGAS GOOD" if not bad else "\nLANGAS: %d BAD" % bad, flush=True); os._exit(bool(bad))
