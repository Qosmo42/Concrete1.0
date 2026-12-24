/* aabt - wireless Android Auto's start over the car's own Bluetooth (worked out in the car, 2026-12-18):
 *   on -p 30 aabt <seconds> <Android phone address> <ssid> <bssid aa:bb:..> [ip [port]]     password: NBTWIFI_PASS
 * The NBT's Connectivity rejects every incoming channel it does not know within ~1 ms, also Android Auto's 4de17a00-...
 * What works: the service name 'IAP' is borrowed (the NBT's own iPhone service, UUID ...DECACAFE, deregistered, then
 * 'IAP' registered with Android Auto's UUID as a server, type=DevB) and the phone's request is accepted by us first (ServiceConnect
 * BtCtrl/IAP1, the channel name Connectivity knows): it must run above Connectivity's priority 10.
 * The NBT's iPod program (io-fs-media ... dev=/dev/IAP1) must be stopped meanwhile (src/controller/bmw_iap.sh), it would talk iAP1.
 * Then on /dev/IAP1, Android Auto's Wi-Fi start ([length 2][id 2][protobuf]):
 *   car -> WifiStartRequest (1: ip, port); phone -> WifiInfoRequest (2); car -> WifiInfoResponse (3: ssid, key, bssid,
 *   WPA2_PERSONAL, DYNAMIC); phone -> WifiStartResponse (7), WifiConnectStatus (6); then it joins the Wi-Fi and
 *   connects to ip:port over TCP (carlink in nbtwifi-aa).
 * At the end (time over, TERM, INT, HUP) our 'IAP' goes and the NBT's own is registered again as Connectivity does it;
 * The NBT's is a client (type=DevA, uuidReg empty, uuidCon ...DECACAFE: the car calls the iPhone). Given back as DevB with
 * uuidReg it is a server that waits for a call: ERROR_NONE, but no iPhone channel until the NBT restarts (car 2026-12-19).
 * If the phone holds the channel then, it is closed first. 'aabt restore' does only that (an earlier aabt was killed).
 * The guard (NBTAA_GUARD=1, 2026-12-20): the NBT's library carries out one ServiceReject at a time, for all services together; the next one is
 * answered BSS_GAP_ERROR_BUSY and the phone is NOT rejected (seen in its callback for ServiceReject). The phone asks every
 * 5.09-5.26 s (60 gaps measured), so from 5.04 s after its last question a second process (client NBTWG) keeps that one place busy with
 * rejects of nobody (service BTHS, address 0; each takes ~2 ms, car 2026-12-19) until our ServiceConnect is answered.
 * The channel's end (2026-12-20, car): after our ServiceDisconnect the NBT took the deregistration at once, 0.7 s before it reported the
 * channel closed, and from then on 'IAP' with Android Auto's UUID could not be registered again (ERROR_DEFAULT) until the NBT restarted.
 * So we wait for the NBT's SERVICE_DISCONNECTED (up to 3 s) before deregistering, every answer of the NBT goes to the log, and when the
 * borrowing fails, the phone's channel is closed and the deregistration repeated, twice at most.
 * Client name NBTWA. Every line with milliseconds since start. Nothing is written to disk. */
typedef unsigned size_t;
int open(const char *, int, ...); int close(int); int read(int, void *, unsigned); int write(int, const void *, unsigned);
int printf(const char *, ...); int snprintf(char *, size_t, const char *, ...); size_t strlen(const char *); int fork(void); int kill(int, int);
unsigned alarm(unsigned); void (*signal(int, void (*)(int)))(int); int *__get_errno_ptr(void); int waitpid(int, int *, int);
char *strerror(int); void exit(int); void _exit(int); int fflush(void *); char *strstr(const char *, const char *); unsigned delay(unsigned);
char *getenv(const char *); int atoi(const char *); int strcmp(const char *, const char *); int strncmp(const char *, const char *, size_t); void *memcpy(void *, const void *, size_t);
void *mmap(void *, size_t, int, int, int, int); int getpid(void);
struct ts { int sec, nsec; }; int clock_gettime(int, struct ts *);
#define errno (*__get_errno_ptr())
#define AA_UUID "4de17a00-52cb-11e6-bdf4-0800200c9a66"
#define BMW_UUID "00000000-DECA-FADE-DECA-DEAFDECACAFE"

static unsigned t0;
static unsigned ms(void) { struct ts t; clock_gettime(2, &t); return (unsigned)t.sec * 1000u + (unsigned)t.nsec / 1000000u - t0; }
static int fd = -1, id, connected, pending, closed_ev; static volatile int child, gone; static char buf[0x4001];
static const char *phone, *ssid, *bssid, *pass, *ip = "192.168.77.1"; static unsigned port = 5288;
static void out(const char *a, const char *b) { printf("%6u aabt: %s%s\n", ms(), a, b); fflush(0); }
static void say(const char *m) { write(fd, m, strlen(m)); }
/* The NBT reports our channel IAP1 closed; seen in whatever we read, also while waiting for an answer */
static void note(void) { if (strstr(buf, "NAME=BSS_GAP_SERVICE_DISCONNECTED") && strstr(buf, "instance=\\'IAP1\\'")) closed_ev = 1; }
/* The NBT's answer in the log: "what: error=..." */
static void told(const char *what, int r)
{ char *e = strstr(buf, " error="), x[120]; int i = 0; if (e) for (++e; e[i] && e[i] != ';' && i < 100; ++i) x[i] = e[i]; x[i] = 0;
  printf("%6u aabt: %s: %s\n", ms(), what, i ? x : r ? "no answer" : "ok"); fflush(0); }
/* one CALL, waits for its RESP; 0 = ERROR_NONE (also MONITOR_OK) */
static int call(const char *f)
{
    char m[600], want[24]; int n;
    snprintf(m, sizeof m, "CALL NBTWA:%d %s;", ++id, f); snprintf(want, sizeof want, "NBTWA:%d ", id); say(m);
    for (;;) {
        n = read(fd, buf, sizeof buf - 1);
        if (n < 0 && errno == 4) continue;   /* a signal (the child ended) */
        if (n <= 0) { out("scp_pss: ", strerror(errno)); return -1; }
        buf[n] = 0; note();
        if (strstr(buf, "RESP") && strstr(buf, want)) return !(strstr(buf, "ERROR_NONE") || strstr(buf, "MONITOR_OK"));
    }
}
static int same_addr(const char *p)   /* p: 17 characters of an address in a message */
{ int i; for (i = 0; i < 17; ++i) if ((p[i] | 32) != (phone[i] | 32)) return 0; return 1; }

/* ---- the guard: shared with its process; it works while from <= ms() < to */
#define NOBODY "BSS_GAP_ServiceReject address='00:00:00:00:00:00' service='BTHS';"
struct guard { volatile unsigned from, to, calls, busy, lost; volatile int pid, parent; };
static struct guard *g;
static void hold(unsigned from, unsigned to) { if (!g) return; g->to = 0; g->from = from; g->to = to; }
static void woke(int x) { (void)x; }
static void guard(void)
{
    char m[160], want[24]; int n; unsigned t;
    signal(14, woke);   /* an answer that never comes ends the read below, not this process */
    fd = open("/dev/scp_pss", 2); if (fd < 0) _exit(1);
    say("CTRL REGS NBTWG GCF_Version='1.0' INFO='NBTWG:wireless Android Auto' VERSION='1.0' CONFIG={ };");
    say("CTRL REGA NBTWG ADDR=NBTWG ;"); say("CTRL REGF NBTWG ;");
    for (;;) {
        if (kill(g->parent, 0)) _exit(0);
        t = ms(); if (t < g->from || t >= g->to) { delay(5); continue; }
        snprintf(m, sizeof m, "CALL NBTWG:%d " NOBODY, ++id); snprintf(want, sizeof want, "NBTWG:%d ", id);
        alarm(1); say(m);
        do { n = read(fd, buf, sizeof buf - 1); if (n > 0) buf[n] = 0; } while (n > 0 && !(strstr(buf, "RESP") && strstr(buf, want)));
        alarm(0);
        if (n <= 0) { ++g->lost; delay(20); continue; }
        ++g->calls; if (strstr(buf, "ERROR_BUSY")) ++g->busy;
    }
}
/* a grandchild: its end is no SIGCHLD for us, that one means the session on /dev/IAP1 */
static void guard_start(void)
{
    char *e = getenv("NBTAA_GUARD"); int c, st;
    if (!e || strcmp(e, "1")) return;
    g = mmap(0, sizeof *g, 0x300, 0x80001, -1, 0);   /* read and write; MAP_ANON | MAP_SHARED */
    if (g == (struct guard *)-1) { g = 0; out("no guard: ", strerror(errno)); return; }
    g->parent = getpid(); c = fork();
    if (!c) { c = fork(); if (c) { g->pid = c; _exit(0); } guard(); }
    if (c < 0) { g = 0; out("no guard: ", strerror(errno)); return; }
    waitpid(c, &st, 0); if (g->pid <= 0) { g = 0; out("no guard", ""); return; }
    out("guard ready", "");
}
static void guard_end(void) { if (g) { hold(0, 0); if (g->pid > 0) kill(g->pid, 15); g = 0; } }

/* ---- Android Auto's Wi-Fi start on /dev/IAP1, in the child */
static unsigned char *pb_str(unsigned char *o, int field, const char *s)
{ size_t n = strlen(s); *o++ = (unsigned char)(field << 3 | 2); *o++ = (unsigned char)n; memcpy(o, s, n); return o + n; }
static unsigned char *pb_int(unsigned char *o, int field, unsigned v)
{ *o++ = (unsigned char)(field << 3); while (v >= 0x80) { *o++ = (unsigned char)(v | 0x80); v >>= 7; } *o++ = (unsigned char)v; return o; }
static int send_msg(int d, int mid, const unsigned char *p, unsigned n)
{
    unsigned char m[400]; unsigned i;
    m[0] = (unsigned char)(n >> 8); m[1] = (unsigned char)n; m[2] = (unsigned char)(mid >> 8); m[3] = (unsigned char)mid;
    for (i = 0; i < n; ++i) m[4 + i] = p[i];
    alarm(2);   /* a write stuck on the channel ends this session, not the next one */
    i = write(d, m, n + 4) == (int)(n + 4) ? 0 : (unsigned)-1; alarm(0); return (int)i;
}
static void wpp(void)
{
    unsigned char b[2048], p[300], *o; int d = -1, n, t; unsigned have = 0, len, mid;
    for (t = 0; t < 50 && d < 0; ++t) { d = open("/dev/IAP1", 2); if (d < 0) delay(100); }
    if (d < 0) { out("/dev/IAP1: ", strerror(errno)); _exit(1); }
    o = pb_str(p, 1, ip); o = pb_int(o, 2, port);
    if (send_msg(d, 1, p, (unsigned)(o - p))) { out("write: ", strerror(errno)); _exit(1); }
    out("WifiStartRequest sent", "");
    for (;;) {
        n = read(d, b + have, sizeof b - have);
        if (n <= 0) { out("the phone's channel ended: ", n < 0 ? strerror(errno) : "closed"); _exit(0); }
        have += (unsigned)n;
        while (have >= 4 && have >= 4 + (len = (unsigned)b[0] << 8 | b[1])) {
            char x[80]; mid = (unsigned)b[2] << 8 | b[3];
            if (mid == 2) {
                o = pb_str(p, 1, ssid); o = pb_str(o, 2, pass); o = pb_str(o, 3, bssid); o = pb_int(o, 4, 8); o = pb_int(o, 5, 1);
                out(send_msg(d, 3, p, (unsigned)(o - p)) ? "WifiInfoRequest: answer failed" : "WifiInfoRequest -> WifiInfoResponse sent", "");
            } else if (mid == 7 || mid == 6) {
                unsigned v = len >= 2 && (b[4] & 7) == 0 ? b[5] : 999;
                snprintf(x, sizeof x, "%s, status %u (%u bytes)", mid == 7 ? "WifiStartResponse" : "WifiConnectStatus", v, len); out(x, "");
            } else { snprintf(x, sizeof x, "message %u, %u bytes", mid, len); out(x, ""); }
            for (t = 0; (unsigned)t < have - 4 - len; ++t) b[t] = b[t + 4 + len];
            have -= 4 + len;
        }
        if (have == sizeof b) { out("message too long", ""); _exit(1); }
    }
}

/* after our ServiceDisconnect: until the NBT reports the channel closed, at most max ms (each read waits 1 s at most; the alarm
 * already set, the time limit of the whole program, keeps its handler and goes on) */
static void wait_closed(unsigned max)
{
    unsigned end = ms() + max, rem; int n; void (*old)(int);
    while (!closed_ev && ms() < end) {
        rem = alarm(0); old = signal(14, woke); alarm(1);
        n = read(fd, buf, sizeof buf - 1);
        alarm(0); signal(14, old); if (rem) alarm(rem > 1 ? rem - 1 : 1);
        if (n > 0) { buf[n] = 0; note(); } else if (errno != 4) delay(100);
    }
    out(closed_ev ? "the car reports the channel closed" : "no report that the channel closed, going on", "");
}
static int disconnect(void)   /* 0 = the NBT took it and reported the channel closed (or not within 3 s) */
{
    char m[300]; int r;
    snprintf(m, sizeof m, "BSS_GAP_ServiceDisconnect device='BtCtrl' instance='IAP1' address='%s' service='IAP'", phone);
    closed_ev = 0; r = call(m); told("ServiceDisconnect IAP1", r); if (!r) wait_closed(3000); return r;
}
/* The NBT's own IAP registered again. The phone may have opened the channel again meanwhile ("service connection
 * exists"): then it is closed and the deregistration tried again, up to 4 times. 0 = the NBT's IAP is back. */
static int give_back(void)
{
    int k, r;
    for (k = 0; k < 4; ++k) {
        if ((connected || k) && phone) { disconnect(); connected = 0; }
        r = call("BSS_GAP_SppUuidDeregister name='IAP'"); told("SppUuidDeregister IAP", r);
        if (!r || strstr(buf, "not found") || k == 3) break;
        delay(1000);
    }
    r = call("BSS_GAP_SppUuidRegister name='IAP' uuidReg='' uuidCon='" BMW_UUID "' type=DevA"); told("SppUuidRegister BMW IAP", r); return r;
}
static void open_gcf(void)
{
    fd = open("/dev/scp_pss", 2); if (fd < 0) { out("scp_pss: ", strerror(errno)); exit(1); }
    say("CTRL REGS NBTWA GCF_Version='1.0' INFO='NBTWA:wireless Android Auto' VERSION='1.0' CONFIG={ };");
    say("CTRL REGA NBTWA ADDR=NBTWA ;"); say("CTRL REGF NBTWA ;");
}
static void reaped(int x) { int st, e = errno; (void)x; if (child > 0 && waitpid(child, &st, 0) == child) { child = 0; gone = 1; out("session on /dev/IAP1 over", ""); } errno = e; }
/* our channel is over: the NBT's list must know, or it keeps 'IAP' CONNECTED and the phone never asks again (car 2026-12-19, the phone left
 * Bluetooth for 9 s: no SERVICE_DISCONNECTED came, the read on /dev/IAP1 did not end either). The answer is not waited for */
static void release(const char *why)
{
    char m[300]; int st, c = child;
    child = 0; gone = 0; if (c > 0) { kill(c, 15); waitpid(c, &st, 0); }
    if (!connected) return;
    connected = 0; out("channel released: ", why);
    snprintf(m, sizeof m, "CALL NBTWA:%d BSS_GAP_ServiceDisconnect device='BtCtrl' instance='IAP1' address='%s' service='IAP';", ++id, phone); say(m);
}
/* BSS_GAP_DEVICE_LIST_CHANGED in buf: 1 = our phone is in it and not connected any more */
static int phone_left(void)
{
    char *a = strstr(buf, " address_list={"), *c = strstr(buf, " connection_list={"); int i = 0;
    if (!a || !c) return 0;
    for (a += 15; *a && *a != '}' && !((*a == '\'') && strlen(a) > 17 && same_addr(a + 1)); ++a) if (*a == ',') ++i;
    if (*a != '\'') return 0;
    for (c += 18; *c && *c != '}' && i; ++c) if (*c == ',') --i;
    if (i) return 0;
    for (; *c && *c != '}' && *c != ','; ++c) if (!strncmp(c, "CONNECTED", 9)) return 0;
    return 1;
}
static void late(int x) { (void)x; out("no answer from the Bluetooth service at the end", ""); _exit(3); }
static void finish(int x)
{
    int st;
    (void)x; guard_end(); signal(18, (void (*)(int))0); signal(14, late); alarm(20);
    if (child > 0) { kill(child, 15); waitpid(child, &st, 0); child = 0; out("session on /dev/IAP1 ended", ""); }
    out(give_back() ? "BMW's IAP NOT back: " : "BMW's IAP back", buf);
    out("over", ""); exit(0);
}
int main(int argc, char **argv)
{
    char m[300], want[24]; int n, bad = 0; unsigned asked = 0;
    t0 = 0; t0 = ms();
    if (argc == 2 && !strcmp(argv[1], "restore")) {   /* an earlier one was killed: the NBT's IAP back, nothing else */
        signal(14, late); alarm(20); open_gcf();
        out(give_back() ? "BMW's IAP NOT back: " : "BMW's IAP back", buf); return 0;
    }
    if (argc < 5) { printf("aabt <seconds> <phone> <ssid> <bssid> [ip [port]]   (NBTWIFI_PASS)\n   aabt restore\n"); return 2; }
    phone = argv[2]; ssid = argv[3]; bssid = argv[4]; pass = getenv("NBTWIFI_PASS");
    if (argc > 5) ip = argv[5];
    if (argc > 6) port = (unsigned)atoi(argv[6]);
    if (strlen(phone) != 17 || strlen(bssid) != 17 || !pass || strlen(pass) < 8 || strlen(ssid) > 32 || strlen(pass) > 63) { out("bad arguments", ""); return 2; }
    guard_start();   /* before our own signals and client: it must have neither */
    open_gcf();
    call("Monitor_SetMsgEvent mode=MONITOR_MODE_SET msg_type=MONITOR_MSG_EVNT msg_addr='SERVICE_REQUEST' evnt_dest_addr='NBTWA'");
    call("Monitor_SetMsgEvent mode=MONITOR_MODE_SET msg_type=MONITOR_MSG_EVNT msg_addr='SGBluetoothGap_BSS_GAP' evnt_dest_addr='NBTWA'");
    signal(18, reaped);
    signal(15, finish); signal(2, finish); signal(1, finish); signal(14, finish); alarm((unsigned)atoi(argv[1]));
    told("SppUuidDeregister BMW IAP", call("BSS_GAP_SppUuidDeregister name='IAP'"));
    for (n = 0; call("BSS_GAP_SppUuidRegister name='IAP' uuidReg='" AA_UUID "' uuidCon='' type=DevB"); ++n) {
        if (n == 2) { out("IAP not borrowed: ", buf); finish(0); }
        told("SppUuidRegister AA IAP", 1);   /* the phone's old channel may hold it (car 2026-12-20): closed, deregistered, again */
        disconnect(); told("SppUuidDeregister IAP", call("BSS_GAP_SppUuidDeregister name='IAP'"));
    }
    out("IAP borrowed, waiting for the phone", "");
    for (;;) {
        char *a;
        if (gone) release("the session ended");
        n = read(fd, buf, sizeof buf - 1);
        /* the phone left and the child ended: this read comes back with "Bad file descriptor", not EINTR, although the service still
         * answers (car 2026-12-19: we gave up here, and the phone that came back found nobody). Only a lasting error ends us */
        if (n <= 0) { if (errno == 4) continue; if (++bad < 20) { delay(100); continue; } out("scp_pss: ", strerror(errno)); finish(0); }
        bad = 0; buf[n] = 0;
        if (strstr(buf, "NAME=BSS_GAP_SERVICE_REQUEST ") && strstr(buf, "service=\\'IAP\\'") && (a = strstr(buf, "address=\\'")) && same_addr(a + 10)) {
            if (child > 0 || (pending && ms() - asked < 10000)) continue;
            snprintf(m, sizeof m, "CALL NBTWA:%d BSS_GAP_ServiceConnect device='BtCtrl' instance='IAP1' address='%s' service='IAP';", ++id, phone);
            say(m); pending = id; asked = ms();
            if (g) { snprintf(m, sizeof m, "CALL NBTWA:%d " NOBODY, ++id); say(m); hold(asked, asked + 1500); }   /* The NBT's reject may come any time until ours is answered */
            out("the phone asks: accepting", "");
            continue;
        }
        if (pending) {
            snprintf(want, sizeof want, "NBTWA:%d ", pending);
            if (strstr(buf, "RESP") && strstr(buf, want)) {
                pending = 0; hold(0, 0);
                if (!strstr(buf, "ERROR_NONE")) { char *e = strstr(buf, " error="); out("not accepted:", e ? e : buf);
                    if (g) { printf("%6u aabt: guard: %u rejects of nobody, %u busy, %u unanswered\n", ms(), g->calls, g->busy, g->lost); fflush(0); hold(asked + 5040, asked + 5340); }
                    continue; }
                connected = 1; out("accepted, Android Auto's channel is open", "");
                n = fork();
                if (!n) { signal(15, (void (*)(int))0); signal(14, (void (*)(int))0); signal(2, (void (*)(int))0); signal(1, (void (*)(int))0); signal(18, (void (*)(int))0); wpp(); }
                if (n < 0) out("fork: ", strerror(errno)); else child = n;
            }
        }
        if (strstr(buf, "NAME=BSS_GAP_DEVICE_LIST_CHANGED") && (child > 0 || connected) && phone_left()) { release("the phone left Bluetooth"); pending = 0; }
        if (strstr(buf, "NAME=BSS_GAP_SERVICE_DISCONNECTED") && strstr(buf, "instance=\\'IAP1\\'")) { connected = 0; out("the car reports the channel closed", ""); }
    }
}
