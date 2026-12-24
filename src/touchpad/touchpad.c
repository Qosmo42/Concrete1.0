/* touchpad - the pad on top of the iDrive Touch controller drives CarPlay / Android Auto while its picture is on screen.
 *   touchpad <its folder>        started once at boot by cluster-trace.sh, stays. Its settings (the CarPlay menu, Settings > Touchpad,
 *   src/plugin/) are files in the host program's folder, read every time the picture is shown.
 * Protocol: src/touchpad/README.md (decoded and tried in the car 2026-12-11). The controller (3002, FBlock E5/01) sends
 * C44 (finger positions) only after TouchControl C41 "on"; iDrive does that for its own touch screens only, and ignores C44
 * everywhere else. Gestures become the lines nbt_knob writes into input.fifo: "R 65536 +-1" knob step, "K 23 1|0" push,
 * "K 21|22 1|0" tilt. Same gestures and limits as a bridge from a computer that was tried in the car first.
 * A MOST client of its own (registered once per start, at the first phone session): a second nbt_knob --trace would delete
 * files of the real one (Siri's microphone, the audio source) each time it starts. No program of the author's is changed.
 * Never switched off by us: iDrive's own configuration for a touch screen opened next could be undone by a late "off". */
typedef unsigned size_t;
int open(const char *, int, ...); int close(int); int read(int, void *, size_t); int write(int, const void *, size_t);
int access(const char *, int); int unlink(const char *); int getpid(void); int kill(int, int); unsigned delay(unsigned);
struct ts { int sec, nsec; }; int clock_gettime(int, struct ts *);
#ifndef RAM                               /* the home test has its own values */
#define RAM "/fs/ram3/"
#define PKG "/var/opt/hmi/data/rw/NbtAndroidAutoRT/"
#define LIBDSI "/opt/sys/lib/libsys_dsi_colibry.so.3"
enum { WR = 1, NONBLOCK = 0x80, CREAT = 0x100, TRUNC = 0x200, APPEND = 8, SIGPIPE_ = 13, MONO = 2, DLFLAGS = 0x102 };   /* RTLD_NOW | RTLD_GLOBAL */
typedef struct { int count; unsigned owner; } mutex_t;
#define MUTEX_INIT {0x80000000u, 0xffffffffu}   /* as QNX 6.5's pthread.h */
#endif
int snprintf(char *, size_t, const char *, ...); size_t strlen(const char *); char *strstr(const char *, const char *);
int memcmp(const void *, const void *, size_t); void *memcpy(void *, const void *, size_t); void *memset(void *, int, size_t); void *calloc(size_t, size_t);
void (*signal(int, void (*)(int)))(int); void *dlopen(const char *, int); void *dlsym(void *, const char *);
int pthread_mutex_lock(mutex_t *); int pthread_mutex_unlock(mutex_t *); int pthread_create(void *, const void *, void *(*)(void *), void *);
typedef unsigned char u8; typedef unsigned u32;
#define FIFO RAM "nbt-aa-native/input.fifo"
static mutex_t mx = MUTEX_INIT;           /* the gesture and link state: the DSI callback thread and main */
static char dir[200];

static u32 ms(void) { struct ts t; clock_gettime(MONO, &t); return (u32)t.sec * 1000u + (u32)t.nsec / 1000000u; }
static int text(const char *path, char *b, int n) { int f = open(path, 0), r; b[0] = 0; if (f < 0) return -1; r = (int)read(f, b, (size_t)n - 1); close(f); b[r > 0 ? r : 0] = 0; return r; }
static void put(const char *path, const char *what) { int f = open(path, WR | CREAT | TRUNC, 0644); if (f >= 0) { write(f, what, strlen(what)); close(f); } }
static void say(const char *a, const char *b, int v) {
    static int lines; char t[220]; int f, n = snprintf(t, sizeof t, "%u.%03u %s%s %d\n", ms() / 1000, ms() % 1000, a, b, v);
    if (++lines > 1500 || (f = open(RAM "nbt-touchpad.log", WR | CREAT | APPEND, 0644)) < 0) return;
    write(f, t, (size_t)(n < (int)sizeof t ? n : (int)sizeof t - 1)); close(f); }
static int after(const char *b, const char *key) { char *p = strstr(b, key); int v = 0; if (!p) return -1; for (p += strlen(key); *p == ' ' || *p == ':' || *p == '"'; ++p) { } if (*p < '0' || *p > '9') return -1; while (*p >= '0' && *p <= '9') v = v * 10 + *p++ - '0'; return v; }

/* ---- gestures ---- */
enum { DOUBLE, HOLD, NONE };
static int step = 450, horiz, press = DOUBLE, active;   /* step: units (pad 0..4095) per knob step; horiz: long swipes tilt */
enum { HOLDMS = 600, HMIN = 2200, STILL = 250, TAPMS = 350, GAPMIN = 100, GAPMAX = 450, LOST = 300 };
static struct { int on, x0, y0, x, y, ay, scrolled, held; u32 t0, t; } st;
static u32 lasttap; static int tapped; static u32 steps, pushes, lastc44;
static void line(const char *s) {   /* never blocks; opened each time: native_service makes the FIFO anew when it restarts */
    int f = open(FIFO, WR | NONBLOCK); if (f < 0) return; write(f, s, strlen(s)); close(f); }
static void key(int k) { char b[24]; snprintf(b, sizeof b, "K %d 1\n", k); line(b); snprintf(b, sizeof b, "K %d 0\n", k); line(b); ++pushes; say("key", "", k); }
static int mag(int v) { return v < 0 ? -v : v; }
static void finish(void) {
    int dx = st.x - st.x0, dy = st.y - st.y0; if (!st.on) return; st.on = 0; if (st.scrolled) return;
    if (mag(dx) > 1000 && 2 * mag(dx) > 3 * mag(dy)) { if (horiz && mag(dx) >= HMIN) key(dx > 0 ? 22 : 21); return; }
    if (st.t - st.t0 >= TAPMS || mag(dx) >= STILL || mag(dy) >= STILL || press != DOUBLE) return;
    if (tapped && st.t - lasttap >= GAPMIN && st.t - lasttap < GAPMAX) { tapped = 0; key(23); }   /* < 0.1 s: one touch split in two by the sensor */
    else { tapped = 1; lasttap = st.t; } }
static void hold(u32 now) { if (press == HOLD && st.on && !st.scrolled && !st.held && now - st.t0 >= HOLDMS && mag(st.x - st.x0) < STILL && mag(st.y - st.y0) < STILL) { st.held = 1; key(23); } }
static void sample(int x, int y, int up, int fresh, u32 now) {   /* screen directions, y grows down */
    if (up) { finish(); return; }
    if (fresh) finish();
    if (!st.on) { st.on = 1; st.x0 = st.x = x; st.y0 = st.y = st.ay = y; st.t0 = st.t = now; st.scrolled = st.held = 0; return; }
    st.x = x; st.y = y; st.t = now; hold(now);
    if (mag(y - st.y0) >= mag(x - st.x0))
        while (mag(y - st.ay) >= step) { int d = y > st.ay ? 1 : -1; st.ay += d * step; st.scrolled = 1; ++steps; line(d > 0 ? "R 65536 1\n" : "R 65536 -1\n"); } }
static void touch(const u8 *d, u32 now) {   /* one C44 status, 13 bytes: counter, then two samples */
    static u8 was[13]; static u32 at; int o;
    if (!memcmp(was, d, 13) && now - at < 60) return;      /* the same message for another receiver */
    memcpy(was, d, 13); at = now; lastc44 = now ? now : 1;
    if (!active) { st.on = 0; tapped = 0; return; }
    for (o = 1; o <= 7; o += 6) sample(d[o] << 8 | d[o + 1], 4096 - (d[o + 2] << 8 | d[o + 3]), d[o + 4], d[o + 5], now); }

/* ---- the MOST server, as nbt-aacp's src/android_auto/knob/ref (dsi_client.cpp, most/client.cpp) reaches it: CDSIClient with its virtuals replaced ---- */
static struct { void (*conn)(void *); int (*add)(void *, void *); void (*start)(void *); void (*cli)(void *, const char *, const char *, int, int); void (*notify)(void *, unsigned);
    void (*stream)(void *, void *, void *, unsigned, unsigned, unsigned, const void *, const void *, int); void (*word)(void *, const int *); int (*send)(void *, int); void (*end)(void *); char *vtable; } dsi;
static char *conn, *cli; static int attached, up; static u32 client; static unsigned device;
static void request(unsigned id, const void *data, int n) {   /* n: a multiple of 4 */
    unsigned long long room[32]; char *s = (char *)room; int i, w; memset(room, 0, sizeof room);
    dsi.stream(s, cli + 0x130, cli + 0x138, 0x100, 7, id, cli + 0x110, cli + 0x118, 0);
    for (i = 0; i < n; i += 4) { memcpy(&w, (const char *)data + i, 4); dsi.word(s, &w); }
    dsi.send(s, -1); dsi.end(s); }
static void onattached(void *self) {
    static const unsigned want[] = {0xC0000002u, 0xC0000003u, 0xC0000001u, 0x80000001u, 0x80000002u, 0x80000003u, 0x80000004u, 0x80000005u, 0x80000006u, 0x80000007u};
    static const char name[] = "NBTPROJ_TOUCH"; char b[4 + 16]; u32 n = sizeof name; unsigned i; (void)self;
    memset(b, 0, sizeof b); memcpy(b, &n, 4); memcpy(b + 4, name, sizeof name); attached = 1; up = 0;
    request(0xF, b, sizeof b); for (i = 0; i < sizeof want / sizeof *want; ++i) dsi.notify(cli, want[i]); }
static void ondetached(void *self) { (void)self; attached = up = 0; say("MOST: detached", "", 0); }
static u32 le(const u8 *p, int n) { u32 v = 0; while (n--) v = v << 8 | p[n]; return v; }
static void ondata(void *self, const char *in) {
    u32 id = *(const u32 *)(in + 0x48), len = *(const u32 *)(in + 8); const u8 *p = *(const u8 *const *)(in + 0x10); (void)self;
    if (!p) return;
    if (id == 0x80000000u && len >= 6) {
        client = le(p, 4); device = le(p + 4, 2); if (client == 0xffffffffu) { say("MOST: refused", "", 0); return; }
        if (!up) dsi.notify(cli, 0xC0000000u);
        up = 1; say("MOST: registered, device", "", (int)device); return; }
    /* E5/01 C44 Status from the controller, 13 bytes; varTag 2 and not a transmit status (4..9), as classify() */
    if (id != 0x80000001u || len < 32 + 13 || p[16] != 0xE5 || p[17] != 0x01 || le(p + 18, 2) != 0xC44 || (p[20] & 15) != 0xC || le(p + 4, 4) != 2 || le(p + 28, 4) < 13) return;
    if (le(p + 8, 4) >= 4 && le(p + 8, 4) <= 9) return;
    pthread_mutex_lock(&mx); touch(p + 32, ms()); pthread_mutex_unlock(&mx); }
static void *loop(void *a) { dsi.start(conn); return a; }
static int most(void) {
    static const char *const names[] = {"_ZN14CDSIConnectionC1Ev", "_ZN14CDSIConnection3addER10CDSIClient", "_ZN14CDSIConnection5startEv", "_ZN10CDSIClientC1EPKcS1_ii", "_ZN10CDSIClient15setNotificationEj",
        "_ZN11CDSIOStreamC1ER11CDSIChannelR13CDSITCPSocketN3DSI11RequestTypeENS4_7CommandEjRK8SPartyIDS9_i", "_ZN11CDSIOStream5writeIiEEvRKT_", "_ZN11CDSIOStream4sendEi", "_ZN11CDSIOStreamD1Ev", "_ZTV10CDSIClient"};
    void *lib = dlopen(LIBDSI, DLFLAGS), **to = (void **)&dsi, **vt; static void *thread[2]; unsigned i;
    if (!lib) { say("no DSI library", "", 0); return 0; }
    for (i = 0; i < sizeof names / sizeof *names; ++i) if (!(to[i] = dlsym(lib, names[i]))) { say("missing: ", names[i], 0); return 0; }
    conn = calloc(1, 0x8c + 64); cli = calloc(1, 0x14c + 64); vt = calloc(32, sizeof *vt); if (!conn || !cli || !vt) return 0;
    dsi.conn(conn); dsi.cli(cli, "DSYSMOSTServer", "MOSTSubSystemIntel", 4, 4);
    memcpy(vt, dsi.vtable + 2 * sizeof(void *), 12 * sizeof *vt);
    vt[3] = (void *)onattached; vt[4] = (void *)ondetached; vt[7] = (void *)ondata; *(void ***)cli = vt;
    dsi.add(conn, cli); if (pthread_create(thread, 0, loop, 0)) { say("no thread", "", 0); return 0; }
    return 1; }
static void control(void) {   /* TouchControl on: E5/01 C41 Set to 3002; digits, specials, upper, lower; no language; no gesture mode */
    static u8 n; u8 b[44]; memset(b, 0, sizeof b); n = n % 14 + 1;
    memcpy(b, &client, 4); b[8] = 1; b[16] = 0x02; b[17] = 0x30; b[18] = (u8)device; b[19] = (u8)(device >> 8); b[20] = 0xE5; b[21] = 0x01; b[22] = 0x41; b[23] = 0x0C;
    memcpy(b + 28, &client, 4); b[32] = 8; b[36] = n; b[37] = 0x0F; b[38] = 0xFF; b[43] = 1; request(0x2, b, sizeof b); }

/* ---- when ---- */
static int running(void) { char b[200]; return text(RAM "nbt-aa-state", b, sizeof b) > 0 && strstr(b, "state=running") && (strstr(b, "kind=carplay") || strstr(b, "kind=android")); }
static int off(void) { return access(PKG "touchpad-off", 0) == 0; }
static int shown(void) { char b[80]; return !off() && access(RAM "nbt-aa-hidden", 0) != 0 && (text(RAM "nbt-aa-gear", b, sizeof b) <= 0 || after(b, "\"gear\"") != 2); }
static void conf(void) {   /* no file = the default: medium, double tap, no tilts */
    char b[20]; step = 450; press = DOUBLE; horiz = access(PKG "touchpad-sides", 0) == 0;
    if (text(PKG "touchpad-speed", b, sizeof b) > 0) step = strstr(b, "lowest") ? 1600 : strstr(b, "verylow") ? 1100 : strstr(b, "low") ? 700 : strstr(b, "high") ? 300 : 450;
    if (text(PKG "touchpad-press", b, sizeof b) > 0) press = strstr(b, "hold") ? HOLD : strstr(b, "off") ? NONE : DOUBLE; }

int main(int argc, char **argv) {
    char guard[220], b[20]; int n, opened = 0, armed = 0, on, sent = 0; u32 t, since = 0, began = 0, last = 0;
    snprintf(dir, sizeof dir, "%s", argc > 1 ? argv[1] : "."); snprintf(guard, sizeof guard, "%s/starts", dir); signal(SIGPIPE_, (void (*)(int))1);
    n = text(RAM "nbt-touchpad.pid", b, sizeof b) > 0 ? after(b, "") : -1; if (n > 1 && n != getpid() && kill(n, 0) == 0) return 3;   /* boot.sh may run twice */
    snprintf(b, sizeof b, "%d\n", getpid()); put(RAM "nbt-touchpad.pid", b);
    n = text(guard, b, sizeof b) > 0 ? after(b, "") : 0; if (n < 0) n = 0;
    if (n >= 2) { say("the NBT restarted twice right after the start: off (remove starts)", "", n); return 2; }
    say("waiting for a phone session", "", 0);
    for (;;) {
        t = ms();
        if (armed && t - began > 60000) { put(guard, "0\n"); armed = 0; }                  /* lived on */
        if (!running()) { if (active) { pthread_mutex_lock(&mx); active = st.on = tapped = 0; pthread_mutex_unlock(&mx); say("session over, steps", "", (int)steps); } delay(500); continue; }
        if (!opened) {   /* one registration per start, whatever comes of it */
            snprintf(b, sizeof b, "%d\n", n + 1); put(guard, b); armed = opened = 1; began = t; if (!most()) { put(guard, "0\n"); return 1; } }
        on = shown();
        if (on != active) {
            pthread_mutex_lock(&mx); if (on) conf(); active = on; st.on = tapped = 0; pthread_mutex_unlock(&mx);
            since = t; sent = 0; say(on ? "shown, knob step" : "hidden, steps so far", "", on ? step : (int)steps); if (on) say("  press (0 double, 1 hold, 2 none) + 10 tilts", "", press + 10 * horiz); }
        if (on && up) {   /* again at 1.5 s: iDrive switches its own screen's pad off when that screen goes; then every 20 s without a touch */
            u32 q = t - since, touched = lastc44;
            if ((sent == 0 && q >= 200) || (sent == 1 && q >= 1500) || (sent >= 2 && t - last >= 20000 && (!touched || (int)(t - touched) >= 20000))) { control(); ++sent; last = t; if (sent <= 2) say("pad on", "", sent); } }
        pthread_mutex_lock(&mx); if (st.on) { hold(ms()); if (ms() - st.t > LOST) finish(); } pthread_mutex_unlock(&mx);
        delay(100);
    }
}
