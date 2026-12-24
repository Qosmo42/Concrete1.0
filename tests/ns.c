/* A make-believe native_service with the host program's REAL find_phone() (original.inc, taken from its source by build.sh) and its loop:
 *   ns <folder>: runs; ns -1 [n]: find_phone() n times, and shows what it found. SPEED: how many times shorter the pauses are. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <signal.h>
#include <sys/wait.h>
#include <sys/time.h>
#include "original.inc"
static double speed = 1; static const char *statef; static int sess;
static void nap(double s) { usleep((useconds_t)(s * 1e6 / speed)); }
static long long ms(void) { struct timeval t; gettimeofday(&t, 0); return (long long)((t.tv_sec * 1000LL + t.tv_usec / 1000) * speed); }
static void report(const char *s) { char tmp[600]; FILE *f; snprintf(tmp, sizeof tmp, "%s.tmp", statef); f = fopen(tmp, "w"); if (!f) return;
    fprintf(f, "state=%s\nphone=%d\nsession=%u\nreboot=0\nkind=%s\n", s, g_phone_present, sess, g_phone_kind == 2 ? "carplay" : g_phone_kind == 1 ? "android" : "none"); fclose(f); rename(tmp, statef); }
static int run1(char **a, const char *stop) { int st; pid_t p = fork(); if (!p) { setpgid(0, 0); execv(a[0], a); _exit(127); }
    while (waitpid(p, &st, WNOHANG) == 0) { usleep(50000); if (access(stop, F_OK) == 0) { kill(p, 15); waitpid(p, &st, 0); } } return st; }
int main(int argc, char **argv)
{
    int bus = -1, dev = -1, fails = 0, type, i; char stop[600], st[600]; const char *dir = argv[1]; FILE *lg;
    const char *N[] = { "nothing", "Android?", "Android accessory", "iPhone on the cable", "wireless bridge" };
    g_carplay = 1; if (getenv("SPEED")) speed = atof(getenv("SPEED"));
    if (argc > 1 && !strcmp(argv[1], "-1")) { int n = argc > 2 ? atoi(argv[2]) : 1; for (i = 0; i < n; ++i) { type = find_phone(&bus, &dev); printf("%s%s", i ? " -> " : "", !type && g_phone_present ? "SEVERAL DEVICES" : N[type]);
            if (type == PHONE_NORMAL) { ignore_dev(bus, dev, found_v, found_p); printf(" %04x:%04x", found_v, found_p); } } printf("\n"); return 0; }
    snprintf(stop, sizeof stop, "%s/c/over", dir); snprintf(st, sizeof st, "%s/ram/nbt-aa-state", dir); statef = st; snprintf(st + 300, 200, "%s/c/ns.log", dir); lg = fopen(st + 300, "a"); setvbuf(lg, 0, _IOLBF, 0);
    while (access(stop, F_OK)) {
        type = find_phone(&bus, &dev);
        if (!type) { report(g_phone_present ? "several_devices" : "waiting_for_phone"); nap(1); continue; }
        if (type == PHONE_CARPLAY || type == PHONE_BRIDGE) {
            char *a[] = { "./nbt_carplay", type == PHONE_BRIDGE ? "--wireless" : 0, 0 }; long long began;
            ++sess; report("starting_decoder"); nap(.5); fprintf(lg, "%s\n", N[type]); report("running"); began = ms(); run1(a, stop); report("draining");
            if (type == PHONE_BRIDGE) { nap(2); continue; }
            if (ms() - began >= 60000) fails = 0; else if (++fails >= 3) { if (find_phone(&bus, &dev) == PHONE_CARPLAY) ignore_dev(bus, dev, found_v, found_p); fails = 0; fprintf(lg, "iPhone left alone\n"); }
            nap(2); continue;
        }
        if (type == PHONE_NORMAL) { report("connecting"); fprintf(lg, "tries Android %04x:%04x\n", found_v, found_p); nap(1); if (found_v != 0x18d1) { ignore_dev(bus, dev, found_v, found_p); report("unsupported_device"); nap(1); continue; } }
        ++sess; report("running"); fprintf(lg, "Android Auto\n"); nap(1); report("draining"); nap(2);
    }
    return 0;
}
