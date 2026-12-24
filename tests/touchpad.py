#!/usr/bin/env python3
"""src/touchpad/touchpad.c on this computer (macOS or Linux), ~15 s: the whole program against a make-believe DSI library with the
same names as the car's. It checks the registration, the bytes of TouchControl C41, shown / hidden / reverse gear, the menu's
settings, the lines into nbt_knob's FIFO and the guard against restarts. The car's MOST is not here.

  [CC=clang] python3 tests/touchpad.py         prints TOUCHPAD GOOD, or what is wrong
"""
import os, re, shutil, signal, subprocess, sys, tempfile, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent; CC = os.environ.get("CC", "cc"); MAC = sys.platform == "darwin"
T = Path(tempfile.mkdtemp(prefix="touchpad.")); R = T / "ram"; D = T / "d"; PK = T / "pkg"
for d in (PK, R / "nbt-aa-native", D): d.mkdir(parents=True)
F = R / "nbt-aa-native/input.fifo"; os.mkfifo(F); bad = 0
LIB = T / ("dsi.dylib" if MAC else "dsi.so")


def ok(what, c, more=""):
    global bad; bad += not c; print("  %-4s %s %s" % ("ok" if c else "BAD", what, more), flush=True)


# the program, with this computer's types and constants in place of QNX's
src = (ROOT / "src/touchpad/touchpad.c").read_text()
for a, b in (("typedef unsigned size_t;", "typedef unsigned long size_t;"),
             ("int read(int, void *, size_t); int write(int, const void *, size_t);", "long read(int, void *, size_t); long write(int, const void *, size_t);"),
             ("struct ts { int sec, nsec; }; int clock_gettime(int, struct ts *);", ""), ("struct ts t;", "struct timespec t;"),
             ("t.sec", "t.tv_sec"), ("t.nsec", "t.tv_nsec"), ("static void *thread[2]", "static pthread_t thread[2]"),
             ("unsigned delay(unsigned);", "int usleep(unsigned); static unsigned delay(unsigned m) { return (unsigned)usleep(m * 1000); }")):
    if a not in src: sys.exit("touchpad.c has changed, this test does not fit it: %r" % a)
    src = src.replace(a, b, 1)
src = re.sub(r"int pthread_mutex_lock\(mutex_t.*?\n", "\n", src, count=1)
pre = ('#include <pthread.h>\n#include <time.h>\n#define RAM "%s/"\n#define PKG "%s/"\n#define LIBDSI "%s"\n#define MONO CLOCK_MONOTONIC\n'
       'enum { WR = %d, NONBLOCK = %d, CREAT = %d, TRUNC = %d, APPEND = %d, SIGPIPE_ = %d, DLFLAGS = %d };\n'
       'typedef pthread_mutex_t mutex_t;\n#define MUTEX_INIT PTHREAD_MUTEX_INITIALIZER\n'
       % (R, PK, LIB, os.O_WRONLY, os.O_NONBLOCK, os.O_CREAT, os.O_TRUNC, os.O_APPEND, signal.SIGPIPE, os.RTLD_NOW | os.RTLD_GLOBAL))
(T / "t.c").write_text(pre + src)
# the make-believe library: the same names; it reads its "messages from the controller" from the file cmd, writes the requests sent to tx
(T / "dsi.c").write_text(r'''#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include <stdlib.h>
typedef void (*V1)(void*); typedef void (*V2)(void*, const char*); static char *C; static unsigned char out[256]; static int n; static unsigned id;
void *_ZTV10CDSIClient[40];
void _ZN14CDSIConnectionC1Ev(void*c){} int _ZN14CDSIConnection3addER10CDSIClient(void*c,void*k){C=k;return 1;}
void _ZN10CDSIClientC1EPKcS1_ii(void*c,const char*i,const char*r,int a,int b){FILE*f=fopen(T "/tx","a");fprintf(f,"open %s.%s %d.%d\n",r,i,a,b);fclose(f);}
void _ZN10CDSIClient15setNotificationEj(void*c,unsigned a){FILE*f=fopen(T "/tx","a");fprintf(f,"notify %x\n",a);fclose(f);}
void _ZN11CDSIOStreamC1ER11CDSIChannelR13CDSITCPSocketN3DSI11RequestTypeENS4_7CommandEjRK8SPartyIDS9_i(void*s,void*a,void*b,unsigned t,unsigned c,unsigned i,const void*p,const void*q,int u){n=0;id=i;}
void _ZN11CDSIOStream5writeIiEEvRKT_(void*s,const int*w){memcpy(out+n,w,4);n+=4;}
int _ZN11CDSIOStream4sendEi(void*s,int x){FILE*f=fopen(T "/tx","a");fprintf(f,"req %x ",id);for(int i=0;i<n;i++)fprintf(f,"%02x",out[i]);fprintf(f,"\n");fclose(f);return 0;}
void _ZN11CDSIOStreamD1Ev(void*s){}
static void rx(unsigned i,const unsigned char*p,unsigned l){char s[256]={0};*(unsigned*)(s+8)=l;*(const unsigned char**)(s+16)=p;*(unsigned*)(s+0x48)=i;(*(V2**)C)[7](C,s);}
void _ZN14CDSIConnection5startEv(void*c){usleep(50000);(*(V1**)C)[3](C);unsigned char r[8]={0x2b,0,0,0,0x2c,0x20,0,0};rx(0x80000000u,r,8);
 char l[400];FILE*f=fopen(T "/cmd","r");while(!f){usleep(5000);f=fopen(T "/cmd","r");}
 while(1){if(!fgets(l,400,f)){clearerr(f);usleep(2000);continue;}unsigned char b[200];int k=0;for(char*p=l;sscanf(p,"%2hhx",b+k)==1;p+=2)k++;rx(0x80000001u,b,k);}}
'''.replace('T "', '"%s" "' % T))
san = ["-O1", "-g", "-fsanitize=address,undefined", "-fno-sanitize=alignment", "-w"]
builds = [[CC, *san, "-o", str(T / "t"), str(T / "t.c")] + ([] if MAC else ["-ldl", "-lpthread"]),
          [CC, "-w", "-fPIC", "-dynamiclib" if MAC else "-shared", "-o", str(LIB), str(T / "dsi.c")]]
if any(subprocess.Popen(b).wait() for b in builds): sys.exit("not built")


def put(n, t): (R / (n + ".x")).write_text(t); os.rename(R / (n + ".x"), R / n)
def state(s, k="carplay"): put("nbt-aa-state", "state=%s\nphone=1\nsession=1\nreboot=0\nkind=%s\n" % (s, k))
def tx(): return (T / "tx").read_text().splitlines() if (T / "tx").exists() else []
def ons(): return [l for l in tx() if l.startswith("req 2 ")]
def msg(d, fkt=0xC44, inst=1, var=0):
    return (bytes(4) + (2).to_bytes(4, "little") + var.to_bytes(4, "little") + bytes.fromhex("21200230e5") + bytes([inst]) + fkt.to_bytes(2, "little")
            + b"\x0c\0\0\0" + bytes(4) + len(d).to_bytes(4, "little") + d).hex()
cnt = 0
def pt(y, up=0, new=0, x=2000):   # one C44: a counter and two fingers (x, y from the top, up, new)
    global cnt; cnt = (cnt + 1) % 15; s = x.to_bytes(2, "big") + (4096 - y).to_bytes(2, "big"); return bytes([cnt]) + s + bytes([up, new]) + s + bytes([up, 0])
cmd = open(T / "cmd", "w", buffering=1); fd = os.open(F, os.O_RDWR | os.O_NONBLOCK)
def got():
    try: return os.read(fd, 65536).decode().split("\n")[:-1]
    except BlockingIOError: return []
def swipe(a, b, **k):
    for i in range(6): cmd.write(msg(pt(a + (b - a) * i // 5, new=i == 0), **k) + "\n"); time.sleep(.03)
    cmd.write(msg(pt(0, up=1), **k) + "\n"); time.sleep(.06)
def tap(): cmd.write(msg(pt(2000, new=1)) + "\n"); time.sleep(.05); cmd.write(msg(pt(0, up=1)) + "\n")
def start(): p = subprocess.Popen([str(T / "t"), str(D)], stderr=subprocess.PIPE, text=True); time.sleep(.6); return p


print("touchpad with a make-believe DSI library")
state("waiting_for_phone", "none"); put("nbt-aa-hidden", ""); put("nbt-aa-gear", '{"gear":3}'); p = start(); time.sleep(.4)
ok("no phone: MOST is not touched", not tx()); ok("a second start ends by itself", subprocess.run([str(T / "t"), str(D)]).returncode == 3)
state("running"); time.sleep(1)
ok("registered, but hidden: the pad is not switched on", any(l.startswith("req f 0e000000" + b"NBTPROJ_TOUCH\0".hex()) for l in tx())
   and len([l for l in tx() if l.startswith("notify")]) == 11 and not ons(), (tx() or [""])[0])
ok("the guard counts the start", (D / "starts").read_text() == "1\n"); swipe(500, 3500); ok("hidden: no gestures", not got())
(R / "nbt-aa-hidden").unlink(); time.sleep(.7); o = ons()
want = "2b000000" "00000000" "01000000" "00000000" "0230" "2c20" "e501" "410c" "00000000" "2b000000" "08000000" "010fff0000000001"
ok("shown: the C41 bytes as seen in the car", o == ["req 2 " + want], str(o))
swipe(500, 3500); ok("down: 6 steps", got() == ["R 65536 1"] * 6); swipe(3500, 500); ok("up: 6", got() == ["R 65536 -1"] * 6)
tap(); time.sleep(.6); ok("one tap: nothing", not got()); tap(); time.sleep(.15); tap(); time.sleep(.1); ok("two: a push", got() == ["K 23 1", "K 23 0"])
swipe(500, 3500, fkt=0xC45); swipe(500, 3500, inst=3); swipe(500, 3500, var=5); ok("other messages are left alone", not got())
time.sleep(.3); ok("again after 1.5 s, the next counter", len(ons()) == 2 and ons()[1].endswith("020fff0000000001"))
put("nbt-aa-gear", '{"gear":2}'); time.sleep(.3); swipe(500, 3500); ok("reverse gear: no gestures", not got())
(PK / "touchpad-speed").write_text("low\n"); (PK / "touchpad-press").write_text("hold\n"); (PK / "touchpad-sides").touch(); put("nbt-aa-gear", '{"gear":3}'); time.sleep(.5)
swipe(500, 3500); ok("menu: low sensitivity, 4 steps", got() == ["R 65536 1"] * 4)
tap(); time.sleep(.15); tap(); time.sleep(.1); ok("menu: hold, a double tap does nothing", not got())
for i in range(10): cmd.write(msg(pt(2000, new=i == 0)) + "\n"); time.sleep(.08)
cmd.write(msg(pt(0, up=1)) + "\n"); time.sleep(.1); ok("held 0.8 s: one push", got() == ["K 23 1", "K 23 0"])
ok("shown again: on again", len(ons()) in (3, 4))   # 4: also the one after 1.5 s
for i in range(6): cmd.write(msg(pt(2000, new=i == 0, x=500 + 600 * i)) + "\n"); time.sleep(.03)
time.sleep(.6); ok("menu: sideways, the finger gone without an end: a tilt", got() == ["K 22 1", "K 22 0"])
for v, z in (("verylow", 2), ("lowest", 1), ("high", 10), ("medium", 6), ("low", 4)):
    put("nbt-aa-gear", '{"gear":2}'); time.sleep(.3); (PK / "touchpad-speed").write_text(v + "\n"); put("nbt-aa-gear", '{"gear":3}'); time.sleep(.5); got()
    swipe(500, 3500); g = got(); ok("menu: %s, %d steps" % (v, z), g == ["R 65536 1"] * z, str(len(g)))
(PK / "touchpad-off").touch(); time.sleep(.3); n = len(ons()); swipe(500, 3500); ok("menu: off, nothing", not got())
(PK / "touchpad-off").unlink(); time.sleep(.5); ok("on again without a reboot", len(ons()) == n + 1)
os.close(fd); swipe(500, 3500); ok("nobody reads the FIFO: still running", p.poll() is None)
state("draining"); time.sleep(.7); ok("the session's end in the log", "session over" in (R / "nbt-touchpad.log").read_text())
n = len(tx()); state("running"); time.sleep(1); ok("a second session: no new registration", not [l for l in tx()[n:] if l.startswith(("req f", "open"))])
p.send_signal(signal.SIGTERM); p.wait(); e = p.stderr.read(); ok("the sanitizers are quiet", not e, e[:300])
(D / "starts").write_text("2\n"); r = subprocess.run([str(T / "t"), str(D)]); ok("crashed twice right after the start: it does not start", r.returncode == 2)
cmd.close(); shutil.rmtree(T, ignore_errors=True)
print("TOUCHPAD: %d ERRORS" % bad if bad else "TOUCHPAD GOOD"); sys.exit(bool(bad))
