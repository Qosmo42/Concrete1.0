/* btlink - carries the iPhone's iAP2 between the car's own Bluetooth (device /dev/IAP1) and carlink (127.0.0.1:7198).
 *   btlink <iphone address>
 * The channel must be called IAP1: with any other name the whole NBT restarts when the channel closes (car 2026-12-12).
 * The NBT's io-fs-media reads /dev/IAP1 too, so it must not be running meanwhile.
 * btlink <iphone> s: is it connected (exit 0 yes, 1 no, 3 the Bluetooth service did not answer); c: the channel anew for the NBT's program;
 *   w (btlink - w): every phone connected now, one word each: iphone=<address> android=<address> other=<address> (exit 0, 3 no answer)
 *   d: the stuck link: the whole iPhone off the car's Bluetooth, then wait until it is back by itself with its channel (car 2026-12-14)
 * Waits until carlink says "go", takes the iPhone's IAP service from the NBT's iPod helper, tells carlink the address, relays. */
typedef unsigned size_t;
int open(const char *, int, ...); int close(int); int read(int, void *, unsigned); int write(int, const void *, unsigned);
int printf(const char *, ...); int snprintf(char *, size_t, const char *, ...); size_t strlen(const char *); int fork(void); int kill(int, int);
unsigned alarm(unsigned); void (*signal(int, void (*)(int)))(int); int *__get_errno_ptr(void); int waitpid(int, int *, int);
char *strerror(int); void exit(int); int fflush(void *); char *strstr(const char *, const char *); unsigned delay(unsigned);
int socket(int, int, int); int connect(int, const void *, unsigned); int setsockopt(int, int, int, const void *, unsigned); int shutdown(int, int);
struct ts { int sec, nsec; }; int clock_gettime(int, struct ts *);
#define errno (*__get_errno_ptr())
static unsigned ms(void) { struct ts t; clock_gettime(2, &t); return (unsigned)t.sec * 1000u + (unsigned)t.nsec / 1000000u; }   /* 2: CLOCK_MONOTONIC */
static int fd = -1, id, s = -1, d = -1, child; static char buf[0x4001]; static const char *phone;
static void out(const char *a, const char *b) { printf("btlink: %s%s\n", a, b); fflush(0); }
static void late(int x) { (void)x; out("no answer from the Bluetooth service", ""); exit(3); }
static void say(const char *m) { write(fd, m, strlen(m)); }
static int call(const char *f, const char *inst, int loud)
{
    char m[400], want[24]; int n;
    snprintf(m, sizeof m, "CALL NBTWL:%d %s device='BtCtrl' instance='%s' address='%s' service='IAP';", ++id, f, inst, phone);
    snprintf(want, sizeof want, "NBTWL:%d ", id); say(m);
    for (;;) {
        n = read(fd, buf, sizeof buf - 1); if (n <= 0) { out("scp_pss: ", strerror(errno)); return -1; }
        buf[n] = 0;
        if (strstr(buf, "RESP") && strstr(buf, want)) { char *e = strstr(buf, " error="); int bad = !strstr(buf, "ERROR_NONE"); if (bad && loud) out(f, e ? e : buf); return bad; }
    }
}
/* 1 connected, 0 not, -1 unknown: the place of 'IAP' in service_list, then the same place in connection_state_list */
static int iap_state(void)
{
    char m[200], want[24], *p, *q, *e; int n, i = 0;
    snprintf(m, sizeof m, "CALL NBTWL:%d BSS_GAP_ServiceListGet address='%s';", ++id, phone); snprintf(want, sizeof want, "NBTWL:%d ", id); say(m);
    do { n = read(fd, buf, sizeof buf - 1); if (n <= 0) return -1; buf[n] = 0; } while (!(strstr(buf, "RESP") && strstr(buf, want)));
    p = strstr(buf, "service_list={"); e = strstr(buf, "'IAP'"); q = strstr(buf, "connection_state_list={");
    if (!p || !e || !q || e > q) return -1;
    for (; p < e; ++p) i += *p == ',';
    for (; i; ++q) { if (!*q) return -1; i -= *q == ','; }
    while (*q == ' ') ++q;
    if (*q == 'c') { while (*q && *q != '{') ++q; if (*q) ++q; while (*q == ' ') ++q; }
    return *q ? strstr(q, "BSS_GAP_CONNECTED") == q : -1;
}
/* who is connected now: 1 the iPhone is there, -1 not known; *others: how many besides it (they slow the iPhone down, 2026-12-12) */
static int near(int *others)
{
    char m[200], want[24], *p, *e; int n, i, found = 0; *others = 0;
    snprintf(m, sizeof m, "CALL NBTWL:%d BSS_GAP_RadioStatusGet device='BtCtrl';", ++id); snprintf(want, sizeof want, "NBTWL:%d ", id); say(m);
    do { n = read(fd, buf, sizeof buf - 1); if (n <= 0) return -1; buf[n] = 0; } while (!(strstr(buf, "RESP") && strstr(buf, want)));
    p = strstr(buf, "address_list={"); if (!p) return 0;
    for (e = p; *e && *e != '}'; ++e) ;
    for (p += 14; p < e; ++p) if (*p == '\'') {
        for (++p, i = 0; i < 17 && p + i < e && (p[i] | 32) == (phone[i] | 32); ++i) ;
        if (i == 17) found = 1; else ++*others;
        while (p < e && *p != '\'') ++p;
    }
    return found;
}
/* what each connected phone is, by the services the NBT found on it (car 2026-12-14 and 2026-12-18): an iPhone has 'IAP' and no OPP, an
 * Android phone with Android Auto has 4DE17A00-... While aabt has lent the name 'IAP' to Android Auto's UUID, the NBT may name that one
 * 'IAP' on the Android phone, and the iPhone's by its number: hence the order. The NBT may not know the services yet: other, ask again. */
static int who(void)
{
    char a[8][18], m[200], want[24], *p, *e, *q; int n, i, k = 0;
    snprintf(m, sizeof m, "CALL NBTWL:%d BSS_GAP_RadioStatusGet device='BtCtrl';", ++id); snprintf(want, sizeof want, "NBTWL:%d ", id); say(m);
    do { n = read(fd, buf, sizeof buf - 1); if (n <= 0) return 3; buf[n] = 0; } while (!(strstr(buf, "RESP") && strstr(buf, want)));
    if (!strstr(buf, "ERROR_NONE")) return 3;
    p = strstr(buf, "address_list={");
    if (p) for (p += 14; *p && *p != '}' && k < 8;) {
        if (*p++ != '\'') continue;
        for (i = 0; i < 17 && *p && *p != '\''; ++i, ++p) a[k][i] = *p >= 'a' && *p <= 'f' ? (char)(*p - 32) : *p;
        a[k][i] = 0; if (i == 17 && *p == '\'') ++k;
        while (*p && *p != '\'') ++p;
        if (*p) ++p;
    }
    for (i = 0; i < k; ++i) {
        int iap, aa, opp;
        snprintf(m, sizeof m, "CALL NBTWL:%d BSS_GAP_ServiceListGet address='%s';", ++id, a[i]); snprintf(want, sizeof want, "NBTWL:%d ", id); say(m);
        do { n = read(fd, buf, sizeof buf - 1); if (n <= 0) return 3; buf[n] = 0; } while (!(strstr(buf, "RESP") && strstr(buf, want)));
        q = strstr(buf, "service_list={"); if (!q) q = buf + n;
        for (e = q; *e && *e != '}'; ++e) if (*e >= 'a' && *e <= 'f') *e = (char)(*e - 32);
        *e = 0;   /* only this list, in capitals (its own name is now partly so too) */
        iap = strstr(q, "'IAP'") || strstr(q, "DECA-FADE-DECA-DEAFDECACAFE"); aa = strstr(q, "4DE17A00-52CB-11E6") != 0; opp = strstr(q, "'OPP_SERVER'") != 0;
        /* 4DE17A00 is there only after the phone has used our service; connected anew it is not (car 2026-12-19): an Android phone is
         * also one that offers both OPP and its phone book; a Mac has no phone book, an iPhone no OPP */
        if (opp && strstr(q, "'PBAP_SERVER'")) aa = 1;
        printf("%s=%s\n", aa || (iap && opp) ? "android" : iap ? "iphone" : "other", a[i]);
    }
    fflush(0); return 0;
}
static int wait_state(int want, int tenths) { while (tenths-- > 0) { if (iap_state() == want) return 0; delay(100); } return 1; }
static void end(int x) { (void)x; if (child > 0) kill(child, 15); alarm(8); signal(14, late); if (fd >= 0 && d >= 0) call("BSS_GAP_ServiceDisconnect", "IAP1", 0); out("over", ""); exit(0); }
int main(int argc, char **argv)
{
    static const unsigned char to[16] = { 16, 2, 7198 >> 8, 7198 & 255, 127, 0, 0, 1 };
    unsigned char b[4096]; int n, t, one = 1, test = 0, good = 0, round = 0; unsigned total = 0, began, sent;
    if (argc < 2) return 2;
    phone = argv[1];
    if (argc > 2) test = argv[2][0] == 'c' ? -1 : argv[2][0] == 's' ? -2 : argv[2][0] == 'd' ? -3 : argv[2][0] == 'w' ? -4 : argv[2][0] - '0';   /* s: is the iPhone connected (exit 0) */      /* c: only connect IAP1 anew, for the NBT's own program */      /* btlink <iphone> <1..9>: only Bluetooth, iAP2 greeting that many times */
    if (!test) {
    for (t = 0; t < 600; ++t) { s = socket(2, 1, 0); if (connect(s, to, 16) == 0) break; close(s); s = -1; delay(200); }
    if (s < 0) { out("carlink is not there", ""); return 1; }
    setsockopt(s, 6, 1, &one, sizeof one);
    out("waiting for carlink", "");
    if (read(s, b, 3) != 3) { out("carlink ended", ""); return 1; }
    }
again:
    signal(14, late); alarm(test == -2 || test == -4 ? 8 : test == -1 ? 30 : 60);
    if (fd < 0) {
    fd = open("/dev/scp_pss", 2); if (fd < 0) { out("scp_pss: ", strerror(errno)); return 1; }
    say("CTRL REGS NBTWL GCF_Version='1.0' INFO='NBTWL:wireless CarPlay' VERSION='1.0' CONFIG={ };");
    say("CTRL REGA NBTWL ADDR=NBTWL ;"); say("CTRL REGF NBTWL ;");
    }
    if (test == -2) { int o, f = near(&o); printf("btlink: iPhone %s, others %d\n", f < 0 ? "unknown" : f ? "connected" : "absent", o); return f < 0 ? 3 : !f; }
    if (test == -4) return who();
    if (test == -3) {
        char m[200], want[24]; int o, f = near(&o);
        if (f != 1) { out(f ? "Bluetooth state unknown" : "iPhone absent", ""); return f ? 3 : 1; }
        if (iap_state() == 1) { out("IAP is connected, nothing to do", ""); return 0; }
        snprintf(m, sizeof m, "CALL NBTWL:%d BSS_GAP_DeviceDisconnect address='%s';", ++id, phone); snprintf(want, sizeof want, "NBTWL:%d ", id); say(m); began = ms();
        do { n = read(fd, buf, sizeof buf - 1); if (n <= 0) return 3; buf[n] = 0; } while (!(strstr(buf, "RESP") && strstr(buf, want)));
        out("iPhone disconnected from the car: ", strstr(buf, "ERROR_NONE") ? "done" : "refused"); if (!strstr(buf, "ERROR_NONE")) return 1;
        for (t = 0; t < 35; ++t) { delay(1000); if (near(&o) == 1 && iap_state() == 1) { printf("btlink: iPhone back with IAP after %u ms\n", ms() - began); fflush(0); return 0; } }
        f = near(&o); out(f == 1 ? "iPhone back, but without IAP" : "iPhone did not come back", ""); return f == 1 ? 0 : 1;
    }
    if (test < 0) {   /* always a new connection: one that Connectivity opened before the NBT's program ran is of no use to it */
        if (iap_state() != 0) { call("BSS_GAP_ServiceDisconnect", "IAP1", 0); if (wait_state(0, 30)) out("the channel did not close (or BMW already opened it again)", ""); }
        for (t = 0; t < 3; ++t) { call("BSS_GAP_ServiceConnect", "IAP1", 1); if (!wait_state(1, 30)) break; }
        out(t == 3 ? "IAP is not connected" : "IAP connected for BMW's program", ""); return t == 3;
    }
    began = ms();
    call("BSS_GAP_ServiceDisconnect", "IAP1", 0);
    /* Connectivity may connect it again by itself: then ours is answered BUSY. Either way only the real state counts. */
    if (wait_state(0, 20)) out("the channel did not close (or BMW already opened it again)", "");
    for (t = 0; t < 4; ++t) { call("BSS_GAP_ServiceConnect", "IAP1", 1); if (!wait_state(1, 25)) break; }
    if (t == 4) { out("IAP is not connected", ""); return 1; }
    printf("btlink: the car reports IAP connected (after %u ms, attempt %d)\n", ms() - began, t + 1); fflush(0);
    for (t = 0; t < 50 && d < 0; t++) { d = open("/dev/IAP1", 2); if (d < 0) delay(100); }
    if (d < 0) { out("/dev/IAP1: ", strerror(errno)); return 1; }
    if (test) {
        static const unsigned char hello[6] = { 0xff, 0x55, 2, 0, 0xee, 0x10 };
        sent = ms(); write(d, hello, 6); n = read(d, b, sizeof b);
        printf("btlink: round %d: answer after %u ms, %d bytes:", ++round, ms() - sent, n); for (t = 0; t < n && t < 16; ++t) printf(" %02x", b[t]); printf("\n"); fflush(0);
        for (t = 0; t + 6 <= n; ++t) { int i, same = 1; for (i = 0; i < 6; ++i) same &= b[t + i] == hello[i]; if (same) { ++good; break; } }
        delay(3000); close(d); d = -1;
        if (round < test) goto again;
        call("BSS_GAP_ServiceDisconnect", "IAP1", 0);
        printf("btlink: iAP2 answered %d of %d\n", good, round); return good == round ? 0 : 1;
    }
    alarm(0);
    out("iPhone's iAP channel open", "");
    write(s, phone, 17); write(s, "\n", 1);
    child = fork();
    if (!child) {   /* iPhone -> carlink */
        signal(15, (void (*)(int))0);
        while ((n = read(d, b, sizeof b)) > 0) { if (!total) out("first bytes from the iPhone", ""); total += (unsigned)n; for (t = 0; t < n;) { int k = write(s, b + t, n - t); if (k <= 0) exit(0); t += k; } }
        printf("btlink: the iPhone's channel ended after %u bytes: %s\n", total, n < 0 ? strerror(errno) : "closed"); fflush(0);
        shutdown(s, 1); exit(0);
    }
    if (child < 0) { out("fork: ", strerror(errno)); return 1; }
    signal(15, end); signal(1, end); signal(2, end);
    while ((n = read(s, b, sizeof b)) > 0) for (t = 0; t < n;) { int k = write(d, b + t, n - t); if (k <= 0) { out("write to the iPhone: ", strerror(errno)); end(0); } t += k; }
    end(0);
    return 0;
}
