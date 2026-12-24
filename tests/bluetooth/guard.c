/* aabt.c's guard with a make-believe clock and a make-believe single reject place of the NBT. It checks: it calls only within from..to; a
 * question of the phone within that time finds the place busy; an answer that never comes does not kill the guard; when the main
 * program is gone the guard ends; it rejects only nobody's address.   guard <-|lost|dead> */
#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#include <setjmp.h>
#include <errno.h>
#include <fcntl.h>
#include <unistd.h>
#include <signal.h>
#include <sys/wait.h>
#include <sys/mman.h>
#undef errno
static unsigned now_us, slot_until, outside, wrong, calls_seen; static int lose, dead, s_err, id_; static jmp_buf out_; static char ans[200];
int s_open(const char *p, int f, ...) { (void)p; (void)f; return 50; }
int s_read(int, void *, unsigned); int s_write(int, const void *, unsigned);
unsigned s_delay(unsigned x) { now_us += x * 1000; return 0; } unsigned s_alarm(unsigned x) { (void)x; return 0; }
void (*s_signal(int s, void (*f)(int)))(int) { (void)s; (void)f; return 0; }
int *s_errno(void) { return &s_err; } void s_exit(int c) { longjmp(out_, c + 1); } void s__exit(int c) { longjmp(out_, c + 1); }
struct ts; int s_clock(int a, struct ts *t) { (void)a; ((int *)t)[0] = (int)(now_us / 1000000); ((int *)t)[1] = (int)(now_us % 1000000 * 1000); return 0; }
char *s_getenv(const char *x) { (void)x; return "1"; } int s_kill(int p, int s) { (void)p; (void)s; return dead && now_us > 9000000 ? -1 : 0; }
#define main b_main
#define __get_errno_ptr s_errno
#define clock_gettime s_clock
#define open s_open
#define write s_write
#define read s_read
#define delay s_delay
#define alarm s_alarm
#define signal s_signal
#define exit s_exit
#define _exit s__exit
#define getenv s_getenv
#define kill s_kill
#include AABT
#undef main
#undef write
#undef read
static struct guard G;
static unsigned hit, probes;
int s_write(int f, const void *b, unsigned n)
{
    char m[300]; unsigned t = now_us / 1000; (void)f; snprintf(m, sizeof m, "%.*s", (int)n, (const char *)b); ans[0] = 0;
    if (sscanf(m, "CALL NBTWG:%d", &id_) != 1) return (int)n;
    ++calls_seen; if (t < G.from || t >= G.to) ++outside;
    if (!strstr(m, "ServiceReject address='00:00:00:00:00:00' service='BTHS';")) ++wrong;
    if (lose && calls_seen == 5) return (int)n;                 /* the NBT did not answer */
    slot_until = now_us + 2000; snprintf(ans, sizeof ans, "RESP NBTWG:%d x error=BSS_GAP_ERROR_DEFAULT;", id_); return (int)n;
}
int s_read(int f, void *b, unsigned n)
{
    unsigned a = now_us, e; (void)f; (void)n;
    if (!ans[0]) { now_us += 1000000; s_err = 4; return -1; }   /* alarm(1) */
    e = now_us = slot_until; now_us += 300;                      /* ~0.3 ms until the next call (assumed) */
    for (; a < now_us; a += 100) { ++probes; hit += a < e; }
    if (now_us > 12000000) longjmp(out_, 77);
    strcpy(b, ans); ans[0] = 0; return (int)strlen(b);
}
int main(int c, char **v)
{
    int r, ok; lose = c > 1 && !strcmp(v[1], "lost"); dead = c > 1 && !strcmp(v[1], "dead");
    now_us = 1000000; g = &G; G.parent = 1; G.from = 5040; G.to = dead ? 5340 : 20000;
    if (!dead && !lose) G.to = 5340 + 10000;
    if (!(r = setjmp(out_))) guard();
    ok = !outside && !wrong && calls_seen > 50 && probes && (dead ? r == 1 : r == 77) && (!lose || G.lost == 1) && (dead ? G.calls == calls_seen : 1);
    printf("%s guard %s: %u calls, %u outside the time, the place busy %u%% (model), %u unanswered, end %d\n", ok ? "  ok " : "BAD ", c > 1 ? v[1] : "-", calls_seen, outside, probes ? hit * 100 / probes : 0, G.lost, r); return !ok;
}
