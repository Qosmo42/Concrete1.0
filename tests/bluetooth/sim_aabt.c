/* The real aabt.c with a make-believe service table of the NBT's Bluetooth service (DevB: uuidReg, an empty uuidCon; DevA: uuidCon, uuidReg may be
 * empty). It checks that in the end IAP is the one the car itself registers: name='IAP' uuidReg='' uuidCon='...DECACAFE' type=DevA (a client:
 * the car calls the iPhone).
 * lost: after the phone has left, one read gives "Bad file descriptor" (seen in the car), then the phone is back: aabt has to take it again.
 * leaves: the channel was taken, the phone leaves Bluetooth (only DEVICE_LIST_CHANGED tells it): aabt has to free the NBT's 'IAP' entry (else the
 *   phone never asks again) and take the phone again when it is back; another phone's leaving does not matter.
 * dead: reading does not work at all: aabt has to end and give IAP back.
 * stopped: the channel was taken and aabt is stopped (car 2026-12-20): the NBT takes the deregistration while the channel is still open, so
 *   aabt has to wait for the NBT's SERVICE_DISCONNECTED first (else Android Auto's registration stays stuck until the NBT restarts).
 * hung: that stuck state is there already: Android Auto's registration is refused until the phone's channel is closed and IAP
 *   deregistered once more.
 * sim_aabt <restore|session|lost|leaves|dead|stopped|hung> <registered in the beginning: bmw|aa|none> <how many times removing it is refused> */
#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#include <setjmp.h>
#define NBT_IAP "00000000-DECA-FADE-DECA-DEAFDECACAFE"
#define AA  "4de17a00-52cb-11e6-bdf4-0800200c9a66"
static int have, held, borrowed, ended, sc, step, accepts, freed, early, conn, disc_req, disc_done, stale, early_dereg; static int s_err; static char type[8], reg[64], con[64], ans[900]; static jmp_buf out_; static void (*onterm)(int);
static void set(const char *t, const char *r, const char *c) { have = 1; strcpy(type, t); strcpy(reg, r); strcpy(con, c); }
static void field(const char *m, const char *n, char *o) { const char *p = strstr(m, n); *o = 0; if (p) { p += strlen(n); while (*p && *p != '\'') *o++ = *p++; *o = 0; } }
int s_open(const char *p, int f, ...) { (void)f; return strcmp(p, "/dev/scp_pss") ? -1 : 50; }
int s_write(int fd, const void *b, unsigned n)
{
    char m[700], r[64], c[64]; int id; const char *e = "BSS_GAP_ERROR_NONE";
    (void)fd; snprintf(m, sizeof m, "%.*s", (int)n, (const char *)b); ans[0] = 0;
    if (sscanf(m, "CALL NBTWA:%d", &id) != 1) return (int)n;
    if (strstr(m, "SppUuidDeregister name='IAP'") && conn) early_dereg = 1;
    if (strstr(m, "SppUuidDeregister name='IAP'") && stale && disc_done) stale = 0;
    if (strstr(m, "SppUuidDeregister name='IAP'")) { if (!have) e = "BSS_GAP_ERROR_INVALID_PARAM"; else if (held > 0) { --held; e = "BSS_GAP_ERROR_DEFAULT"; } else have = 0; }
    else if (strstr(m, "SppUuidRegister name='IAP'")) {
        int b_ = strstr(m, "type=DevB;") != 0, a_ = strstr(m, "type=DevA;") != 0; field(m, "uuidReg='", r); field(m, "uuidCon='", c);
        if (have || (stale && strstr(m, AA))) e = "BSS_GAP_ERROR_DEFAULT";
        else if (a_ == b_ || (b_ && (strlen(r) != 36 || *c)) || (a_ && ((*r && strlen(r) != 36) || strlen(c) != 36))) e = "BSS_GAP_ERROR_INVALID_PARAM";
        else { set(b_ ? "DevB" : "DevA", r, c); if (!strcmp(r, AA)) borrowed = 1; }
    }
    else if (strstr(m, "ServiceConnect")) { ++accepts; if (sc == 3 || sc == 4) conn = 1; else e = "BSS_GAP_ERROR_DEFAULT"; }   /* an open channel: the NBT reports its end after ServiceDisconnect */
    else if (strstr(m, "ServiceDisconnect")) { if (conn || stale) disc_req = 1; if (!ended) { ++freed; if (step < 4) early = 1; } }
    snprintf(ans, sizeof ans, "RESP NBTWA:%d x error=%s;", id, e); return (int)n;
}
int s_read(int fd, void *b, unsigned n)
{ (void)fd; (void)n;
  if (!ans[0] && disc_req) { disc_req = 0; conn = 0; disc_done = 1; strcpy(b, "EVNT NAME=BSS_GAP_SERVICE_DISCONNECTED device=\\'BtCtrl\\' instance=\\'IAP1\\'"); return (int)strlen(b); }
  if (!ans[0] && sc == 4 && step < 1) { ++step; strcpy(b, "EVNT NAME=BSS_GAP_SERVICE_REQUEST address=\\'00:11:22:33:44:55\\' service=\\'IAP\\'"); return (int)strlen(b); }
  if (!ans[0] && sc == 2 && step < 1000) { ++step; s_err = 9; return -1; }
  if (!ans[0] && sc == 3 && step < 5) {   /* 1 asks, 2 another phone leaves, 3 the list without a change, 4 ours leaves, 5 asks again */
    static const char *s[] = { 0, "NOT_IN_RANGE, BSS_GAP_CONNECTION_SERVICE_CONNECTED", "CONNECTED, BSS_GAP_CONNECTION_CONNECTED", "SERVICE_CONNECTED, BSS_GAP_CONNECTION_NOT_IN_RANGE", 0 };
    const char *x = s[step++];
    if (x) sprintf(b, "EVNT NBTWA NAME=MonitorMsg msg='EVNT SGBluetoothGap_BSS_GAP NAME=BSS_GAP_DEVICE_LIST_CHANGED name_list={ \\'Phone One\\', \\'A\\' } address_list={ \\'00:99:22:33:44:55\\', \\'00:11:22:33:44:55\\' } connection_list={ BSS_GAP_CONNECTION_%s };';", x);
    else strcpy(b, "EVNT NAME=BSS_GAP_SERVICE_REQUEST address=\\'00:11:22:33:44:55\\' service=\\'IAP\\'");
    return (int)strlen(b); }
  if (!ans[0] && sc == 1 && step < 2) { if (!step++) { s_err = 9; return -1; }
    strcpy(b, "EVNT NAME=BSS_GAP_SERVICE_REQUEST address=\\'00:11:22:33:44:55\\' service=\\'IAP\\'"); return (int)strlen(b); }
  if (!ans[0]) { if (ended++) { puts("STUCK"); exit(98); } onterm(15); } strcpy(b, ans); ans[0] = 0; return (int)strlen(b); }
void (*s_signal(int s, void (*f)(int)))(int) { if (s == 15) onterm = f; return 0; }
unsigned s_alarm(unsigned x) { (void)x; return 0; } unsigned s_delay(unsigned x) { (void)x; return 0; }
int *s_errno(void) { return &s_err; } void s_exit(int c) { longjmp(out_, c + 1); }
struct ts; int s_clock(int a, struct ts *t) { (void)a; ((int *)t)[0] = ((int *)t)[1] = 0; return 0; }
char *s_getenv(const char *x) { (void)x; return "made-up-password"; }
int b_main(int, char **);
int main(int c, char **a)
{
    char *v1[] = { "aabt", "restore", 0 }, *v2[] = { "aabt", "9", "00:11:22:33:44:55", "NBT", "66:77:88:99:aa:bb", 0 }; int r, s, ok; (void)c;
    sc = !strcmp(a[1], "lost") ? 1 : !strcmp(a[1], "dead") ? 2 : !strcmp(a[1], "leaves") ? 3 : !strcmp(a[1], "stopped") ? 4 : !strcmp(a[1], "hung") ? 5 : 0; stale = sc == 5; s = sc || !strcmp(a[1], "session"); held = atoi(a[3]); if (!strcmp(a[2], "bmw")) set("DevA", "", NBT_IAP); else if (!strcmp(a[2], "aa")) set("DevB", AA, "");
    if (!(r = setjmp(out_))) b_main(s ? 5 : 2, s ? v2 : v1);
    ok = have && !strcmp(type, "DevA") && !*reg && !strcmp(con, NBT_IAP) && (!s || borrowed) && accepts == (sc == 3 ? 2 : sc == 1 || sc == 4) && !early_dereg && (sc != 3 || (freed == 1 && !early)) && (sc != 2 || step < 100);
    printf("%s %s %s %s: IAP %s uuidReg='%s' uuidCon='%s'\n", ok ? "  ok " : "BAD ", a[1], a[2], a[3], have ? type : "none", reg, con); return !ok;
}
