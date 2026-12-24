/* Just enough of IP for a bench test without any other software: gives the phone an address (DHCP, without a router so
 * that it keeps using mobile data), answers ARP and ping, and measures delay and speed with pings of its own. */
#include "main.h"
#include "ap.h"
#include "testnet.h"
static const u8 US[4] = { 192, 168, 77, 1 }, MASK[4] = { 255, 255, 255, 0 };
static u8 g_mac[6], g_peer[6], g_ip[4];
static bool g_have;
static unsigned g_phase, g_window, g_size;
static u16 g_next;
static u64 g_t0, g_sent_at[65536], g_last;
static unsigned g_out, g_ok, g_lost, g_bytes; static u64 g_sum, g_min, g_max;
static u16 g_samples[65536]; static unsigned g_nsamples;
static int cmp_u16(const void *a, const void *b) { u16 x = *(const u16 *)a, y = *(const u16 *)b; return (x > y) - (x < y); }
static u16 pct(unsigned p) { if (!g_nsamples) return 0; unsigned idx = (unsigned)((u64)(g_nsamples - 1) * p / 100); return g_samples[idx]; }
static u16 sum(const u8 *p, unsigned n) { u32 s = 0; unsigned i; for (i = 0; i + 1 < n; i += 2) s += (u32)p[i] << 8 | p[i + 1]; if (n & 1) s += (u32)p[n - 1] << 8; while (s >> 16) s = (s & 0xffff) + (s >> 16); return (u16)~s; }
static void w16(u8 *p, unsigned v) { p[0] = (u8)(v >> 8); p[1] = (u8)v; }
static void ip(struct rtw_dev *d, const u8 *mac, const u8 *dst, u8 proto, u8 *f, unsigned n)
{
    static u16 id;
    memcpy(f, mac, 6); memcpy(f + 6, g_mac, 6); w16(f + 12, 0x0800);
    memset(f + 14, 0, 20); f[14] = 0x45; w16(f + 16, 20 + n); w16(f + 18, ++id); f[22] = 64; f[23] = proto;
    memcpy(f + 26, US, 4); memcpy(f + 30, dst, 4); w16(f + 24, sum(f + 14, 20));
    ap_send(d, f, 34 + n);
}
static void ping(struct rtw_dev *d)
{
    u8 f[1600] = { 0 };
    f[34] = 8; w16(f + 38, 0x4e42); w16(f + 40, g_next); w16(f + 36, sum(f + 34, 8 + g_size));
    g_sent_at[g_next++] = compat_ms();
    ++g_out;
    ip(d, g_peer, g_ip, 1, f, 8 + g_size);
}
static void phase(unsigned p)
{
    g_phase = p; g_t0 = g_last = compat_ms(); g_out = g_ok = g_lost = g_bytes = 0; g_sum = g_max = 0; g_min = 99999;
    g_nsamples = 0;
    g_window = p == 1 ? 1 : 24; g_size = p == 1 ? 56 : 1400;
}
bool testnet_quiet;
void (*testnet_hook)(struct rtw_dev *, const u8 *, unsigned);
void (*testnet_hook_poll)(void);
void testnet_join(struct rtw_dev *d, const u8 *mac) { memcpy(g_peer, mac, 6); memcpy(g_mac, d->efuse.addr, 6); g_have = false; g_phase = 0; }
/* Every device keeps its own address, 192.168.77.10 to .17; the first one, normally the iPhone, gets .10 as always. */
static struct { u8 mac[6]; u64 used; } g_lease[8];
/* the last byte of its address; want: the byte it asks for, 0: none */
static u8 lease(const u8 *mac, unsigned want)
{
    unsigned i, k = 0;
    for (i = 0; i < 8; ++i) if (g_lease[i].used && !memcmp(g_lease[i].mac, mac, 6)) { k = i; goto found; }
    if (want >= 10 && want < 18 && !g_lease[want - 10].used) k = want - 10;   /* as it had before we were started anew */
    else for (i = 0; i < 8; ++i) if (g_lease[i].used < g_lease[k].used) k = i;
    memcpy(g_lease[k].mac, mac, 6);
found:
    g_lease[k].used = compat_ms();
    return (u8)(10 + k);
}
static void dhcp(struct rtw_dev *d, const u8 *src, const u8 *b, unsigned n)
{
    u8 f[700] = { 0 }, *r = f + 42, *o, type = 0;
    const u8 *p = b + 240, *want = NULL; static const u8 everybody[4] = { 255, 255, 255, 255 }; bool no;
    if (n < 244 || b[0] != 1) return;
    for (; p + 2 < b + n && *p != 255; p += p[0] ? 2 + p[1] : 1) {
        if (p[0] == 53) type = p[2];
        if (p[0] == 50 && p[1] == 4 && p + 6 <= b + n) want = p + 2;
        if (p[0] == 54 && p[1] == 4 && p + 6 <= b + n && memcmp(p + 2, US, 4)) return;   /* it chose another server */
    }
    if (type != 1 && type != 3) return;
    memcpy(r, b, 44); r[0] = 2; memset(r + 12, 0, 32); memcpy(r + 16, US, 4); r[19] = lease(src, want && !memcmp(want, US, 3) ? want[3] : 0); memcpy(r + 20, US, 4);
    if (!want && (b[12] | b[13] | b[14] | b[15])) want = b + 12;   /* a renewal */
    no = type == 3 && want && memcmp(want, r + 16, 4);              /* not its address: refused, it then asks afresh */
    memcpy(r + 28, b + 28, 16); memcpy(r + 236, b + 236, 4);
    o = r + 240;
    *o++ = 53; *o++ = 1; *o++ = no ? 6 : type == 1 ? 2 : 5;
    *o++ = 54; *o++ = 4; memcpy(o, US, 4); o += 4;
    if (no) { *o++ = 255; memset(r + 16, 0, 4); w16(f + 34, 67); w16(f + 36, 68); w16(f + 38, 8 + 300); ip(d, src, everybody, 17, f, 8 + 300); return; }
    *o++ = 51; *o++ = 4; w16(o, 0); w16(o + 2, 7200); o += 4;
    *o++ = 1; *o++ = 4; memcpy(o, MASK, 4); o += 4;
    *o++ = 255;
    w16(f + 34, 67); w16(f + 36, 68); w16(f + 38, 8 + 300);
    ip(d, src, r + 16, 17, f, 8 + 300);
    if (type == 3) {
        memcpy(g_ip, r + 16, 4);
        if (!g_have && !testnet_quiet) { printf("the phone has its address, testing\n"); fflush(stdout); }
        if (!g_have && !testnet_quiet) { g_have = true; phase(1); g_t0 += 2000; g_last = g_t0; }
    }
}
void testnet_frame(struct rtw_dev *d, const u8 *f, unsigned n)
{
    if (testnet_hook) testnet_hook(d, f, n);
    if (f[12] == 8 && f[13] == 6 && n >= 42 && f[21] == 1 && !memcmp(f + 38, US, 4)) {
        u8 r[42];
        memcpy(r, f + 6, 6); memcpy(r + 6, g_mac, 6); memcpy(r + 12, f + 12, 8); r[20] = 0; r[21] = 2;
        memcpy(r + 22, g_mac, 6); memcpy(r + 28, US, 4); memcpy(r + 32, f + 22, 10);
        ap_send(d, r, 42);
    } else if (f[12] == 8 && f[13] == 0 && n >= 42 && f[14] == 0x45) {
        unsigned len = (unsigned)f[16] << 8 | f[17];
        if (len + 14 > n || len < 28) return;
        if (f[23] == 17 && f[36] == 0 && f[37] == 67) dhcp(d, f + 6, f + 42, len - 28);
        if (f[23] == 17 && f[36] == 0 && f[37] == 7 && len <= 1500 && !memcmp(f + 30, US, 4)) {   /* UDP echo for a computer's test */
            u8 r[1600];
            memcpy(r + 34, f + 34, len - 20); memcpy(r + 34, f + 36, 2); memcpy(r + 36, f + 34, 2); w16(r + 40, 0);
            ip(d, f + 6, f + 26, 17, r, len - 20);
        }
        if (f[23] == 1 && f[34] == 8 && len <= 1500 && !memcmp(f + 30, US, 4)) {
            u8 r[1600];
            memcpy(r + 34, f + 34, len - 20); r[34] = 0; w16(r + 36, 0); w16(r + 36, sum(r + 34, len - 20));
            ip(d, f + 6, f + 26, 1, r, len - 20);
        }
        if (f[23] == 1 && f[34] == 0 && f[38] == 0x4e && f[39] == 0x42) {
            unsigned s = (unsigned)f[40] << 8 | f[41]; u64 t;
            if (!g_sent_at[s]) return;
            t = compat_ms() - g_sent_at[s]; g_sent_at[s] = 0;
            if (g_out) --g_out;
            ++g_ok; g_sum += t; g_bytes += len + 14; if (t < g_min) g_min = t; if (t > g_max) g_max = t;
            if (g_nsamples < 65536) g_samples[g_nsamples++] = (u16)(t > 65535 ? 65535 : t);
            g_last = compat_ms();
        }
    }
}
void testnet_poll(struct rtw_dev *d)
{
    u64 now = compat_ms();
    unsigned dur = g_phase == 1 ? 5000 : 10000;
    if (testnet_hook_poll) testnet_hook_poll();
    if (!g_phase || g_phase > 2 || now < g_t0) return;
    if (now - g_last > 1000 && g_out) { unsigned i; g_lost += g_out; g_out = 0; for (i = 0; i < 65536; ++i) g_sent_at[i] = 0; g_last = now; }
    if (now - g_t0 > dur) {
        if (g_nsamples) qsort(g_samples, g_nsamples, sizeof(g_samples[0]), cmp_u16);
        printf("%s: %u answers, %u lost, delay min %u avg %u p95 %u p99 %u max %u ms",
               g_phase == 1 ? "small pings" : "large pings", g_ok, g_lost + g_out,
               (unsigned)g_min, g_ok ? (unsigned)(g_sum / g_ok) : 0, (unsigned)pct(95), (unsigned)pct(99), (unsigned)g_max);
        if (g_phase == 2) printf(", %.1f Mb/s in each direction at the same time", g_bytes * 8.0 / 1e3 / (double)(now - g_t0));
        printf("\n"); fflush(stdout);
        phase(g_phase + 1);
        return;
    }
    if (g_phase == 1) { static u64 at; if (now - at < 50) return; at = now; }
    while (g_out < g_window) { ping(d); if (g_phase == 1) break; }
}
