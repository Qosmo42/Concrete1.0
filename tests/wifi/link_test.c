/* carlink.c and testnet.c without a radio: real lwIP and real code; only the phones, nbt_carplay, btlink and the time are make-believe.
 * SHOW=1: prints what the program said */
#include "main.h"
static u64 T = 1000000; static int bad, room = 16; static char out[400000]; static unsigned outn;
u64 compat_ms(void) { return T; }
void compat_us(unsigned u) {}
int hci_usb_room(void) { return room; }
static int logf_(const char *f, ...) { va_list a; int n; va_start(a, f); n = vsnprintf(out + outn, sizeof(out) - outn, f, a); va_end(a); outn += (unsigned)n; return n; }
#define printf logf_
#include "carlink.c"
#undef printf
void random_bytes(void *p, unsigned n) { while (n--) ((u8 *)p)[n] = (u8)rand(); }
#define JOIN(p) (testnet_join(&dev, (p)->mac), carlink_join(&dev, (p)->mac, (p)->aid))
#define LEAVE(p, why) carlink_leave(&dev, (p)->mac, (p)->aid, why)
#define OK(x, t) do { bool r_ = (x); fprintf(stdout, "%s %s\n", r_ ? "  ok  " : "BAD   ", t); if (!r_) ++bad; } while (0)
static struct rtw_dev dev;
struct phone_ { u8 mac[6]; int aid; unsigned uni, multi; u8 last[1600]; unsigned lastn; };
static struct phone_ A = { { 2, 1, 1, 1, 1, 1 }, 1 }, B = { { 2, 2, 2, 2, 2, 2 }, 2 }, A2 = { { 2, 3, 3, 3, 3, 3 }, 3 };
static struct phone_ *const all[3] = { &A, &B, &A2 };
void ap_send(struct rtw_dev *d, const u8 *e, unsigned n)
{ int i; for (i = 0; i < 3; ++i) if (e[0] & 1) ++all[i]->multi; else if (!memcmp(e, all[i]->mac, 6)) { ++all[i]->uni; all[i]->lastn = n; memcpy(all[i]->last, e, n); } }

/* ---- local connections: 1 and 2 listen, then one by one */
#define NS 40
static struct { bool open, peer_gone; u8 in[60000], outb[60000]; unsigned inn, outn; } S[NS]; static int wait_app[8], nwa, wait_bt[8], nwb, nsock = 3;
int sock_listen(int port) { return port == 7199 ? 1 : 2; }
int sock_accept(int l) { int *q = l == 1 ? wait_app : wait_bt, *n = l == 1 ? &nwa : &nwb, s; if (!*n) return -1; s = q[0]; memmove(q, q + 1, 7 * sizeof(int)); --*n; return s; }
int sock_recv(int s, void *b, unsigned n) { if (!n) return 0; if (!S[s].inn) return S[s].peer_gone ? -1 : 0; if (n > S[s].inn) n = S[s].inn; memcpy(b, S[s].in, n); S[s].inn -= n; memmove(S[s].in, S[s].in + n, S[s].inn); return (int)n; }
int sock_send(int s, const void *b, unsigned n) { if (S[s].peer_gone) return -1; memcpy(S[s].outb + S[s].outn, b, n); S[s].outn += n; return (int)n; }
void sock_close(int s) { S[s].open = false; }
static int dial(int l) { int s = nsock++; S[s].open = true; if (l == 1) wait_app[nwa++] = s; else wait_bt[nwb++] = s; return s; }
static void bt_id(int s) { memcpy(S[s].in, "00:11:22:33:44:55\n", 18); S[s].inn = 18; }

/* ---- a make-believe nbt_carplay: neighbour search, echo (ping) and one TCP on port 7100 */
static int app = -1; static bool hung; static unsigned pings, app_uni; static u32 app_seq;
static void w32(u8 *p, u32 v) { p[0] = (u8)(v >> 24); p[1] = (u8)(v >> 16); p[2] = (u8)(v >> 8); p[3] = (u8)v; }
static u32 r32(const u8 *p) { return (u32)p[0] << 24 | (u32)p[1] << 16 | (u32)p[2] << 8 | p[3]; }
static void addr(u8 *o, const u8 *mac) { memset(o, 0, 16); o[0] = 0xfe; o[1] = 0x80; o[8] = mac[0] ^ 2; o[9] = mac[1]; o[10] = mac[2]; o[11] = 0xff; o[12] = 0xfe; o[13] = mac[3]; o[14] = mac[4]; o[15] = mac[5]; }
static unsigned ip6(u8 *f, const u8 *to, const u8 *from, u8 proto, unsigned n)
{   /* n bytes are there already from f + 54; the headers and the checksum */
    u32 s = 0; unsigned i, c = proto == 6 ? 70 : 56;
    memcpy(f, to, 6); memcpy(f + 6, from, 6); f[12] = 0x86; f[13] = 0xdd; memset(f + 14, 0, 8); f[14] = 0x60; f[18] = (u8)(n >> 8); f[19] = (u8)n; f[20] = proto; f[21] = 255;
    addr(f + 22, from); addr(f + 38, to); f[c] = f[c + 1] = 0; f[54 + n] = 0;
    for (i = 22; i < 54 + n; i += 2) s += (u32)f[i] << 8 | f[i + 1];
    s += n + proto; while (s >> 16) s = (s & 0xffff) + (s >> 16); s = ~s & 0xffff; f[c] = (u8)(s >> 8); f[c + 1] = (u8)s;
    return 54 + n;
}
static void app_out(const u8 *f, unsigned n) { u8 *p = S[app].in + S[app].inn; p[0] = (u8)(n >> 8); p[1] = (u8)n; memcpy(p + 2, f, n); S[app].inn += n + 2; }
static unsigned tcp(u8 *f, const u8 *to, const u8 *from, unsigned sp, unsigned dp, u32 seq, u32 ack, u8 flags, unsigned win, const char *d, unsigned n)
{ u8 *t = f + 54; memset(t, 0, 20); t[0] = (u8)(sp >> 8); t[1] = (u8)sp; t[2] = (u8)(dp >> 8); t[3] = (u8)dp; w32(t + 4, seq); w32(t + 8, ack); t[12] = 0x50; t[13] = flags; t[14] = (u8)(win >> 8); t[15] = (u8)win; if (n) memcpy(t + 20, d, n); return ip6(f, to, from, 6, 20 + n); }
static const char INFO[] = "name BMW NBT\naddress fe80::4e:42ff:fe54:1\nport 7000\ndeviceid 02:00:00:00:00:01\nfeatures 0x1,0x2\nmodel NBT\nsrcvers 400.1\npi x\npk y\nend\n";
static void app_in(const u8 *f, unsigned n)
{
    u8 r[1600]; unsigned k;
    if (hung || f[12] != 0x86) return;
    if (!(f[0] & 1)) ++app_uni;
    if (f[20] == 58 && f[54] == 135 && !memcmp(f + 62 + 8, "\x00\x4e\x42\xff\xfe\x54\x00\x01", 8)) {   /* who has your address? */
        memset(r + 54, 0, 32); r[54] = 136; r[58] = 0x60; addr(r + 62, APP_MAC); r[78] = 2; r[79] = 1; memcpy(r + 80, APP_MAC, 6); app_out(r, ip6(r, f + 6, APP_MAC, 58, 32));
    } else if (f[20] == 58 && f[54] == 128) { ++pings; memcpy(r + 54, f + 54, n - 54); r[54] = 129; app_out(r, ip6(r, f + 6, APP_MAC, 58, n - 54)); }
    else if (f[20] == 6 && f[56] == 7100 >> 8 && f[57] == (7100 & 255)) {
        unsigned sp = (unsigned)f[54] << 8 | f[55], h = (f[66] >> 4) * 4u, len = ((unsigned)f[18] << 8 | f[19]) - h; u32 seq = r32(f + 58);
        if (f[67] & 4) return;
        if (f[67] & 2) { app_seq = 5000; k = tcp(r, f + 6, APP_MAC, 7100, sp, app_seq++, seq + 1, 0x12, 60000, 0, 0); app_out(r, k); return; }
        if (f[67] & 1) ++len;
        if (!len) return;
        k = tcp(r, f + 6, APP_MAC, 7100, sp, app_seq, seq + len, 0x10, 60000, 0, 0); app_out(r, k);
        if (len > 13 && !memcmp(f + 54 + h, "nbt-bridge 1\n", 13)) { k = tcp(r, f + 6, APP_MAC, 7100, sp, app_seq, seq + len, 0x18, 60000, INFO, sizeof(INFO) - 1); app_out(r, k); app_seq += sizeof(INFO) - 1; }
    }
}
/* the time goes by 10 ms; phones that are "alive" send a frame every 0.2 s */
static struct phone_ *alive[3];
static void frame(struct phone_ *p, const u8 *f, unsigned n) { u8 *x = malloc(n); memcpy(x, f, n); carlink_frame(&dev, x, n); free(x); }
static void syn(struct phone_ *p, unsigned port) { u8 f[200]; static unsigned sp = 50000; frame(p, f, tcp(f, APP_MAC, p->mac, sp++, port, 1, 0, 2, 60000, 0, 0)); }
static void speak(struct phone_ *p) { u8 f[200]; frame(p, f, tcp(f, APP_MAC, p->mac, 49000, 7001, 1, 1, 0x18, 60000, "x", 1)); }
static void go(unsigned ms)
{
    unsigned i, k;
    for (i = 0; i < ms; i += 10) {
        T += 10; for (k = 0; k < 3; ++k) if (alive[k] && !(T % 200)) speak(alive[k]);
        carlink_poll();
        if (app >= 0) { u8 *b = S[app].outb; unsigned at = 0; while (at + 2 <= S[app].outn) { unsigned l = (unsigned)b[at] << 8 | b[at + 1]; if (at + 2 + l > S[app].outn) break; app_in(b + at + 2, l); at += 2 + l; } memmove(b, b + at, S[app].outn - at); S[app].outn -= at; }
    }
}
static unsigned said(const char *w, unsigned from) { unsigned n = 0; const char *p = out + from; out[outn] = 0; while ((p = strstr(p, w))) { ++n; ++p; } return n; }
static const char *lastline(const char *w) { static char b[200]; const char *p = out, *q = NULL; out[outn] = 0; while ((p = strstr(p, w))) q = p++; snprintf(b, sizeof(b), "%.*s", q ? (int)strcspn(q, "\n") : 0, q ? q : ""); return b; }
static void app_start(void) { app = dial(1); hung = false; }
static void app_end(void) { S[app].peer_gone = true; app = -1; }
static unsigned to_p(struct phone_ *p) { u8 f[200]; unsigned u = p->uni; app_out(f, tcp(f, p->mac, APP_MAC, 7001, 49000, 1, 1, 0x18, 60000, "v", 1)); go(20); return p->uni - u; }
static unsigned from_p(struct phone_ *p) { unsigned u = app_uni; speak(p); go(20); return app_uni - u; }
/* ---- DHCP */
static int dhcp_ask(struct phone_ *p, int type, int want, int *ip_)
{   /* the type of the answer (2 offers, 5 confirms, 6 refuses), *ip_ the last byte of the address */
    u8 f[400] = { 0 }, *b = f + 42, *o = b + 240; unsigned n; p->lastn = 0;
    memset(f, 255, 6); memcpy(f + 6, p->mac, 6); f[12] = 8; f[14] = 0x45; f[23] = 17; f[35] = 68; f[37] = 67; memset(f + 30, 255, 4);
    b[0] = 1; b[1] = 1; b[2] = 6; memcpy(b + 28, p->mac, 6); memcpy(b + 236, "\x63\x82\x53\x63", 4); *o++ = 53; *o++ = 1; *o++ = (u8)type;
    if (want) { *o++ = 50; *o++ = 4; *o++ = 192; *o++ = 168; *o++ = 77; *o++ = (u8)want; } *o++ = 255;
    n = (unsigned)(o - f); f[16] = (u8)((n - 14) >> 8); f[17] = (u8)(n - 14); frame(p, f, n);
    if (!p->lastn) return 0;
    *ip_ = p->last[42 + 19]; return p->last[42 + 242];
}
int main(void)
{
    int bt, bt2, x, y, z; unsigned m;
    memcpy(dev.efuse.addr, "\x60\x01\x02\x03\x04\x05", 6); testnet_quiet = true; srand(1);
    if (carlink_start(&dev, "NBT", "made-up", 36, "66:77:88:99:AA:BB")) return 1;
    puts("-- which one is the phone");
    JOIN(&B); alive[1] = &B; app_start(); go(4000); OK(said("nbt_carplay is ready", 0) == 1, "nbt_carplay is ready (real lwIP, a real connection to 7100)");
    OK(!said("the iPhone joined", 0), "another device on the Wi-Fi is not taken for the iPhone");
    bt = dial(2); go(100); bt_id(bt); go(100); OK(said("iAP2 over Bluetooth begins", 0) == 1, "iAP2 over Bluetooth began");
    JOIN(&A); alive[0] = &A; go(500); syn(&A, 7000); go(300);
    OK(!strcmp(lastline("the iPhone joined the Wi-Fi"), "the iPhone joined the Wi-Fi: station 1"), "the iPhone is known when it opens AirPlay: station 1");
    syn(&A, 7001); go(300); OK(to_p(&A) == 1 && from_p(&A) == 1, "the session goes both ways");
    puts("-- several devices");
    m = outn; JOIN(&B); go(1000); OK(to_p(&A) == 1, "a device that joins after it does not get the frames of nbt_carplay");
    OK(!said("the iPhone joined", m), "and is not announced as the iPhone");
    syn(&B, 7000); syn(&B, 7001); go(300); OK(!said("the iPhone joined", m) && from_p(&B) == 0, "another device is not let into a live session");
    LEAVE(&B, "silent for 5 minutes"); alive[1] = NULL; go(500); OK(to_p(&A) == 1 && from_p(&A) == 1, "the other one left: the session goes on");
    puts("-- the same iPhone comes back");
    m = outn; LEAVE(&A, "joins again"); JOIN(&A); go(300); OK(said("the iPhone joined the Wi-Fi: station 1", m) == 1 && to_p(&A) == 1, "the same address: known at once");
    m = outn; LEAVE(&A, "left"); alive[0] = NULL; go(3000); A.aid = 2; JOIN(&A); alive[0] = &A; go(300); OK(said("the iPhone joined the Wi-Fi: station 2", m) == 1 && to_p(&A) == 1, "the same iPhone with another station number");
    JOIN(&B); alive[1] = &B; m = outn; LEAVE(&A, "left"); alive[0] = NULL; go(3000); OK(!said("the iPhone joined", m), "the iPhone left: the device that stayed is not taken for it"); syn(&B, 7000); go(8000); OK(!said("the iPhone joined", m), "not even when it tries the AirPlay port");
    JOIN(&A2); alive[2] = &A2; go(100); syn(&A2, 7000); syn(&A2, 7002); go(300); OK(said("the iPhone joined the Wi-Fi: station 3", m) == 1 && to_p(&A2) == 1, "an iPhone with a new Wi-Fi address is known by its session");
    alive[2] = NULL; LEAVE(&A2, "left"); LEAVE(&B, "left"); alive[1] = NULL;
    puts("-- an old Bluetooth session after nbt_carplay has restarted");
    m = outn; app_end(); go(1000); OK(said("nbt_carplay is gone", m) == 1, "nbt_carplay is gone"); OK(!S[bt].open, "the old Bluetooth channel is closed");
    app_start(); go(5000); OK(said("nbt_carplay is ready", m) == 1, "the new nbt_carplay is ready"); OK(!said("iAP2 over Bluetooth begins", m), "the new session does not inherit the old Bluetooth state");
    JOIN(&A); alive[0] = &A; go(300); OK(!said("the iPhone joined the Wi-Fi", m), "nor the state of the phone: it needs a new AirPlay connection");
    bt2 = dial(2); S[bt2].peer_gone = true; bt = dial(2); go(200); OK(!said("no Bluetooth channel", m), "a dead btlink left in the queue is skipped silently"); bt_id(bt); go(200); OK(said("iAP2 over Bluetooth begins", m) == 1, "with a new btlink it begins again");
    syn(&A, 7000); syn(&A, 7001); go(200); OK(to_p(&A) == 1, "and the session works");
    m = outn; { u8 f[200]; app_out(f, tcp(f, dev.efuse.addr, APP_MAC, 7100, g_relay ? g_relay->local_port : 0, app_seq, 0, 4, 0, 0, 0)); } go(3000);
    OK(!S[bt].open, "the connection to nbt_carplay broke (RST): the Bluetooth channel is closed too"); OK(!said("iAP2 over Bluetooth begins", m), "and does not begin with the old one");
    puts("-- is it alive (only in the log)");
    go(2000); m = outn; alive[0] = &A; go(60000); OK(!said("link check", m), "a still screen for 60 s: no warnings"); 
    bt = dial(2); go(200); bt_id(bt); go(200); syn(&A, 7000); syn(&A, 7001); go(200); m = outn; pings = 0; go(120000); OK(!said("link check", m) && pings > 0, "nbt_carplay sends nothing for 2 min, but answers the check: no warnings");
    m = outn; room = 2; hung = false; go(30000); room = 16; go(1000); OK(!said("link check", m), "a busy radio is not taken for a hung nbt_carplay");
    m = outn; hung = true; go(30000); OK(said("link check: nbt_carplay does not answer", m) == 1, "hung: one line after 15 s"); hung = false; S[app].outn = 0; go(5000); OK(said("link check: nbt_carplay answers again", m) == 1, "recovered: written too"); OK(g_app >= 0 && !said("nbt_carplay is gone", m), "nothing was cut off");
    m = outn; alive[0] = NULL; go(28000); OK(!said("link check", m), "the iPhone is silent for 28 s: nothing yet"); go(15000); OK(said("link check: the iPhone is silent", m) == 1 && g_app >= 0, "after 30 s one line, nothing was cut off");
    { u8 f[200]; m = outn; for (x = 0; x < 30; ++x) { app_out(f, tcp(f, A.mac, APP_MAC, 7001, 49000, 1, 1, 0x10, 0, 0, 0)); go(1000); } OK(said("takes nothing on port 7001", m) == 1 && !said("link check: nbt_carplay", m), "a closed TCP window is only written down (paused music does the same)"); }
    puts("-- DHCP");
    x = y = z = 0; OK(dhcp_ask(&A, 1, 0, &x) == 2 && dhcp_ask(&A, 3, x, &x) == 5 && x == 10, "the first phone gets .10");
    OK(dhcp_ask(&B, 1, 0, &y) == 2 && y != x, "the second device gets another address"); OK(dhcp_ask(&B, 3, 10, &y) == 6, "asking for a taken address is refused (NAK)"); OK(dhcp_ask(&B, 1, 0, &y) == 2 && dhcp_ask(&B, 3, y, &z) == 5 && y == z && z != 10, "then it gets its own");
    OK(dhcp_ask(&A, 3, 10, &z) == 5 && z == 10, "the phone renews: the same address"); OK(dhcp_ask(&A2, 3, 14, &z) == 5 && z == 14, "a free address of ours from the last time is confirmed"); OK(dhcp_ask(&A2, 3, 99, &z) == 6, "an address that is not ours is refused");
    if (getenv("SHOW")) fwrite(out, 1, outn, stderr);
    puts(bad ? "ERRORS" : "ALL GOOD"); return bad != 0;
}
