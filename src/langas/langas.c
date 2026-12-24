/* langas ("window") - the "connecting" picture: while a CarPlay session is being set up, an animation instead of the text page.
 *   langas <folder with langas-lt.bin, langas-en.bin>        started once at boot by cluster-trace.sh, stays
 * Part of nbt-wireless: install.py puts it into $P/langas/ (P = the host program's folder); off: a file langas/isjungta ("switched off").
 * The texts are drawn into the pictures, so one file per language: langas-lt.bin when the plugin's language setting
 * (LANGUAGE, read once here; it applies after a reboot anyway) is "lt", langas-en.bin otherwise ("auto", none, other).
 * langas.bin (an older, Lithuanian one) is taken when the chosen file does not load, if it is there.
 * The pictures are 1280x480: on any other screen (nvkddisplay.conf's DISPLAY MODE) nothing is shown, the plugin's text
 * page stays, and this ends at once (SMALL).
 * nbt_decoder already waits for a writer on annexb.fifo then, and shows whatever H.264 comes while native_service says
 * "running" and our page is in front (nbt_decoder.c, "Window policy"). So this only writes ready-made pictures into the FIFO;
 * no program of the author's is changed. The stream is of the kind nbt_decoder's own boot picture has (1280x480, Constrained
 * Baseline 3.1), which the car decodes (2026-12-14).
 * Never together with nbt_carplay's own pictures: at the stage "waiting for the picture" (190 and 320 ms before nbt_carplay
 * opened the FIFO, car 2026-12-14) it writes no more, but keeps the FIFO open until nbt_carplay says "ready" (its first
 * picture is in the FIFO, cp_screen.c) and 300 ms more, at most HOLD. While one writer stays nbt_decoder sees no end, so it
 * keeps its window and our last picture until CarPlay's first one replaces it: closing at once hid the window
 * ("writer closed", nbt_decoder.c) and the text page showed in between (car 2026-12-15). The stream changes SPS there,
 * with no parser reset: as when a decoder comes late (cp_screen.c), CarPlay begins with its parameters and a key frame.
 * Never with the page hidden, in reverse or with the parking assistant on (the same files nbt_decoder looks at).
 * FLAG is there while the picture is coming or shown: aa_entry_plugin then leaves the page's texts out, so that they are not
 * seen before and after. CarPlay only: Android Auto's 1280x720 stream after ours has not been tried. */
typedef unsigned size_t;
int open(const char *, int, ...); int close(int); int read(int, void *, size_t); int write(int, const void *, size_t); int lseek(int, int, int);
int access(const char *, int); int rename(const char *, const char *); int unlink(const char *); int getpid(void); int kill(int, int); unsigned delay(unsigned);
int snprintf(char *, size_t, const char *, ...); size_t strlen(const char *); char *strstr(const char *, const char *); int strcmp(const char *, const char *);
void (*signal(int, void (*)(int)))(int); int *__get_errno_ptr(void); struct ts { int sec, nsec; }; int clock_gettime(int, struct ts *);
#ifndef RAM                               /* the home test has its own values */
#define RAM "/fs/ram3/"
#define LANGUAGE "/var/opt/hmi/data/rw/NbtAndroidAutoRT/language"   /* the plugin's "Language": "lt\n", "auto\n" or none */
#define DISPLAYCONF "/etc/system/config/nvkddisplay.conf"
#define errno (*__get_errno_ptr())
enum { WR = 1, NONBLOCK = 0x80, CREAT = 0x100, TRUNC = 0x200, APPEND = 8, AGAIN = 11, SIGPIPE_ = 13, MONO = 2 };
#endif
#define FLAG RAM "nbt-aa-langas"
enum { SMALL = 4 };                       /* exit code: not the 1280x480 screen */
enum { SEARCH, WIFI, CABLE, CARPLAY, TRUST, STATES, STOP = 100, KEEP = 101, READY = 102 };
enum { GOP = 16, SEGMENTS = 10, MAXPIC = 400000, FPS = 24, LIMIT = 90000, HOLD = 4000 };   /* HOLD: below nbt_decoder's 5 s stale */
static const unsigned char mix[SEGMENTS - STATES][2] = {{SEARCH, WIFI}, {WIFI, CARPLAY}, {CABLE, TRUST}, {TRUST, CABLE}, {CABLE, CARPLAY}};
static const char *const names[] = {"search", "wifi", "cable", "carplay", "trust"};
static struct { unsigned magic, segments, pictures, loop; } head;
static unsigned at[SEGMENTS][257]; static unsigned char pic[MAXPIC]; static char dir[200];

static unsigned ms(void) { struct ts t; clock_gettime(MONO, &t); return (unsigned)t.sec * 1000u + (unsigned)t.nsec / 1000000u; }
static int text(const char *path, char *b, int n) { int f = open(path, 0), r; b[0] = 0; if (f < 0) return -1; r = read(f, b, n - 1); close(f); b[r > 0 ? r : 0] = 0; return r; }
static void put(const char *path, const char *what) { int f = open(path, WR | CREAT | TRUNC, 0644); if (f >= 0) { write(f, what, strlen(what)); close(f); } }
static void say(const char *a, const char *b) {
    static int lines; char t[200]; int f, n = snprintf(t, sizeof t, "%u.%03u %s%s\n", ms() / 1000, ms() % 1000, a, b);
    if (++lines > 2000 || (f = open(RAM "nbt-aa-langas.log", WR | CREAT | APPEND, 0644)) < 0) return;
    write(f, t, n < (int)sizeof t ? n : (int)sizeof t - 1); close(f); }
static int number(const char *path) { char b[80], *p = b; int v = 0; text(path, b, sizeof b); while (*p && (*p < '0' || *p > '9')) ++p; if (!*p) return -1; while (*p >= '0' && *p <= '9') v = v * 10 + *p++ - '0'; return v; }
static void flag(int on) { static int was; static unsigned last; if (on ? was && ms() - last < 1000 : !was) return; last = ms(); if (on) put(FLAG, "1\n"); else unlink(FLAG); was = on; }

/* the guard against a restart loop, as the controller has: "startai" ("starts") goes up before the first picture of a start and back
 * to 0 when the NBT has lived on for a while; 2 = it died twice: nothing is shown any more until the file is removed (or install again) */
static char guard[220]; static int armed;
static void arm(int on) { char b[8]; int n; if (on == armed) return; n = number(guard); snprintf(b, sizeof b, "%d\n", on ? (n > 0 ? n : 0) + 1 : 0); put(guard, b); armed = on; }

/* which picture a stage of the session gets (nbt_carplay's and native_service's words, English) */
static int stage(const char *s) {
    if (strstr(s, "waiting for the picture")) return STOP;
    if (!strcmp(s, "ready\n") || !strcmp(s, "ready")) return READY;
    if (strstr(s, "Trust")) return TRUST;
    if (strstr(s, "joining the Wi-Fi")) return WIFI;
    if (strstr(s, "AirPlay pairing") || strstr(s, "iPhone connected") || strstr(s, "securing the connection") || strstr(s, "setting up the screen")) return CARPLAY;
    if (strstr(s, "Wireless: ")) return SEARCH;
    if (strstr(s, "iPhone found") || strstr(s, "switching the iPhone") || strstr(s, "connecting to the iPhone") || strstr(s, "checking the car") || strstr(s, "for the iPhone to connect")) return CABLE;
    return KEEP; }

static int file = -1;
static int picture(int seg, unsigned n) {   /* -> its length, 0 if the file is bad */
    unsigned a = at[seg][n], len = at[seg][n + 1] - a, got = 0; int r;
    if (len > MAXPIC || lseek(file, (int)a, 0) < 0) return 0;
    while (got < len) { r = read(file, pic + got, len - got); if (r <= 0) return 0; got += (unsigned)r; }
    return (int)len; }
static int load1(const char *name) {
    char p[220]; unsigned s, n, want = sizeof at[0][0];
    snprintf(p, sizeof p, "%s/%s", dir, name); file = open(p, 0); if (file < 0) return 0;
    if (read(file, &head, sizeof head) != (int)sizeof head || head.magic != 0x314c424e || head.segments != SEGMENTS || head.pictures > 256 || head.pictures % GOP || head.loop % GOP || head.loop >= head.pictures) return 0;
    for (s = 0; s < SEGMENTS; ++s) { if (read(file, at[s], (head.pictures + 1) * want) != (int)((head.pictures + 1) * want)) return 0;
        for (n = 0; n < head.pictures; ++n) if (at[s][n + 1] < at[s][n] || at[s][n + 1] - at[s][n] > MAXPIC) return 0; }
    n = (unsigned)lseek(file, 0, 2);      /* a cut file (copy broken off) is bad here, not at its first missing picture */
    for (s = 0; s < SEGMENTS; ++s) if ((int)n < 0 || at[s][head.pictures] > n) return 0;
    return 1; }
static int load(void) {   /* the language's file, else the old langas.bin */
    char b[16]; const char *name = text(LANGUAGE, b, sizeof b) > 0 && (!strcmp(b, "lt") || !strcmp(b, "lt\n")) ? "langas-lt.bin" : "langas-en.bin";
    if (load1(name)) { say("pictures: ", name); return 1; }
    if (file >= 0) close(file);
    say(name, " missing or bad: langas.bin");
    return load1("langas.bin"); }
/* 1 only if the first DISPLAY's MODE is 1280x480 (the big screen; the car's: "DISPLAY (LVDS, 0, 0) { MODE 1280x480@60; ...") */
static int big(void) {
    char b[4096], *d, *m, *e, w[60]; int i;
    if (text(DISPLAYCONF, b, sizeof b) <= 0) { say("small screen: no animation: no ", DISPLAYCONF); return 0; }
    d = strstr(b, "DISPLAY ("); m = d ? strstr(d, "MODE ") : 0; e = d ? strstr(d, "}") : 0;
    if (m && e && m < e && strstr(m, "MODE 1280x480") == m) return 1;
    if (!m || !e || m > e) { say("small screen: no animation: no DISPLAY MODE in ", DISPLAYCONF); return 0; }
    for (i = 0; i < (int)sizeof w - 1 && m[i] && m[i] != '\n' && m[i] != ';'; ++i) w[i] = m[i];
    w[i] = 0; say("small screen: no animation: ", w); return 0; }

static int reverse(void) {   /* gear 2 = R, pdc 1 = parking assistant on; an empty file (being written) keeps the last value */
    static int gear, pdc; int g = number(RAM "nbt-aa-gear"), p = number(RAM "nbt-aa-pdc"); if (g >= 0) gear = g; if (p >= 0) pdc = p; return gear == 2 || pdc == 1; }
/* what the session is at: a picture, STOP, or -1 no CarPlay session being set up. *id: its number; *run: pictures would be shown */
static int look(int *id, int *run) {
    char b[200], *p; int v = 0; *run = 0;
    if (text(RAM "nbt-aa-state", b, sizeof b) <= 0 || !strstr(b, "kind=carplay")) return -1;
    if (strstr(b, "state=running")) *run = 1; else if (!strstr(b, "state=starting_decoder")) return -1;
    p = strstr(b, "session="); for (p = p ? p + 8 : b + strlen(b); *p >= '0' && *p <= '9'; ++p) v = v * 10 + *p - '0';
    *id = v; if (text(RAM "nbt-aa-step", b, sizeof b) <= 0) return KEEP;
    return stage(b); }

int main(int argc, char **argv) {
    int fifo = -1, id = 0, run, cur = -1, last = SEARCH, done = -1, seen = -1, s, fin, seg, len, sent, r; unsigned n = 0, began = 0, next = 0, flagoff = 0, shown = 0, up = 0, t, held = 0, readyat = 0;
    snprintf(dir, sizeof dir, "%s", argc > 1 ? argv[1] : "."); snprintf(guard, sizeof guard, "%s/startai", dir);
    signal(SIGPIPE_, (void (*)(int))1);
    n = (unsigned)number(RAM "nbt-aa-langas.pid"); if ((int)n > 1 && (int)n != getpid() && kill((int)n, 0) == 0) { say("already running", ""); return 3; }   /* boot.sh may run twice */
    snprintf((char *)pic, 20, "%d\n", getpid()); put(RAM "nbt-aa-langas.pid", (char *)pic); n = 0;
    if (!big()) return SMALL;                                                                  /* no FLAG: the text page stays */
    if (!load()) { say("langas.bin missing or bad: ", dir); return 1; }
    if (number(guard) >= 2) { say("the NBT restarted twice while the picture was shown: off (remove startai)", ""); return 2; }
    unlink(FLAG); say("waiting for a session", "");
    for (;;) {
        s = look(&id, &run); t = ms(); fin = s == STOP || s == READY;
        if (s >= 0 && id != seen) { seen = id; cur = -1; last = SEARCH; began = t; shown = 0; }
        if (s >= 0 && s < STATES) last = s;                                                  /* also while the decoder starts */
        if (fin && done != id) { done = id; if (shown) flagoff = t + 3000; }                /* the plugin's texts stay out until CarPlay is there */
        if (s >= 0 && !fin && done != id && t - began >= LIMIT) { say("90 s without CarPlay: the text page again", ""); done = id; flagoff = 0; }
        if (fifo >= 0 && fin && run && access(RAM "nbt-aa-hidden", 0) != 0 && !reverse()) {   /* our last picture stays until CarPlay's first */
            if (!held) { held = t | 1; say("hold: last picture kept, FIFO open until CarPlay's first", ""); }
            if (s == READY && !readyat) readyat = t | 1;
            if (!(readyat && (int)(t - readyat) >= 300) && (int)(t - held) < HOLD) { flag(1); delay(20); continue; }
            close(fifo); fifo = -1; flagoff = t + 3000;
            say(readyat ? "end: CarPlay's picture is in, our writer closed" : "end: no CarPlay picture in 4 s, closed", "");
        }
        if (fifo < 0) held = readyat = 0;
        int want = s >= 0 && !fin && done != id && access(RAM "nbt-aa-hidden", 0) != 0 && !reverse();
        if (!want || !run) {
            if (fifo >= 0) { close(fifo); fifo = -1; held = readyat = 0; say(fin ? "end: CarPlay's picture comes next" : "end: ", fin ? "" : s < 0 ? "no session" : done == id ? "limit" : "page hidden or parking"); }
            if (armed && t - up > 20000) arm(0);                                             /* lived on */
            flag(want || (fin && flagoff && (int)(flagoff - t) > 0));
            delay(want || fin ? 40 : 200); continue;
        }
        flag(1);
        if (fifo < 0) {
            fifo = open(RAM "nbt-aa-native/annexb.fifo", WR | NONBLOCK); if (fifo < 0) { delay(40); continue; }   /* nbt_decoder is not waiting yet */
            if (!shown) { arm(1); up = t; } shown = 1; n = cur < 0 ? 0 : head.loop; next = ms(); say("picture: begins", "");
        }
        if (armed && t - up > 20000) arm(0);
        if (s == KEEP) s = last;
        seg = cur;
        if (n % GOP == 0 && s != cur) {                                                      /* only at a key picture */
            static int from; from = cur; seg = s; cur = s; say("picture: ", names[s]);
            for (r = 0; r < SEGMENTS - STATES; ++r) if (mix[r][0] == from && mix[r][1] == s) seg = STATES + r;
        } else if (n % GOP) seg = -1;
        { static int playing; if (seg >= 0) playing = seg; seg = playing; }
        len = picture(seg, n); if (!len) { say("langas.bin cannot be read", ""); close(fifo); flag(0); return 1; }
        /* a whole picture, or nothing after it: 1.5 s without nbt_decoder reading ends this one */
        for (sent = 0, t = ms(); sent < len; ) {
            r = write(fifo, pic + sent, (size_t)(len - sent));
            if (r > 0) { sent += r; t = ms(); } else if (r < 0 && errno == AGAIN && ms() - t < 1500) delay(2); else break;
        }
        if (sent < len) { say("nbt_decoder does not read", ""); close(fifo); fifo = -1; delay(500); continue; }
        if (++n >= head.pictures) n = head.loop;
        next += 1000 / FPS + (n % 3 != 0);                                                   /* 41.67 ms */
        t = ms(); if ((int)(next - t) > 0) delay(next - t); else if (t - next > 500) next = t;
    }
}
