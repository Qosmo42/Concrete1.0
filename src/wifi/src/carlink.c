/* carlink: what the "bridge board" of the host program's docs/WIRELESS-BRIDGE.md does, inside the NBT and with its own USB Wi-Fi adapter.
 *   phone (our access point) <-> nbt_carplay (its Ethernet frames over 127.0.0.1:7199, src/usb-shim/usbshim.c)
 *   relay: nbt_carplay's port 7100 (IPv6 over those frames) <-> the iPhone's iAP2 over Bluetooth (127.0.0.1:7198, btlink)
 *   mDNS: shows nbt_carplay's AirPlay receiver, finds the iPhone's _carplay-ctrl._tcp and asks it to connect
 * One thread; the radio's loop calls carlink_poll(). */
#include "main.h"
#include "ap.h"
#include "testnet.h"
#include "carlink.h"
#include "lwip/init.h"
#include "lwip/netif.h"
#include "lwip/tcp.h"
#include "lwip/timeouts.h"
#include "lwip/ethip6.h"
#include "lwip/nd6.h"
#include "netif/ethernet.h"
#ifdef NBT_AA_WPP
#include "lwip/etharp.h"
#endif
#include "sock.h"
#include "hci_usb.h"
#include "crypto.h"

#define APP_PORT 7199
#define BT_PORT 7198
#define RELAY_PORT 7100
static const u8 APP_MAC[6] = { 0x02, 0x4e, 0x42, 0x54, 0x00, 0x01 };
static struct rtw_dev *g_d;
static u8 g_me[6];
static const char *g_ssid, *g_pass, *g_bt;
static int g_channel;
static void note(const char *f, ...) { char b[700]; va_list a; va_start(a, f); vsnprintf(b, sizeof(b), f, a); va_end(a); printf("%6u.%03u %s\n", (unsigned)(compat_ms() / 1000), (unsigned)(compat_ms() % 1000), b); fflush(stdout); }
unsigned compat_rand(void) { unsigned v; random_bytes(&v, 4); return v; }
u32_t sys_now(void) { return (u32_t)compat_ms(); }

/* ---- who is on our Wi-Fi, and which of them is the iPhone of this session
 * Joining proves nothing: a Mac or another phone that knows the password joins too. The iPhone that began iAP2 connects to
 * nbt_carplay's AirPlay port about 2 s after it joined (proof 1, also a curious Mac may do that) and then to further ports for the
 * events, the screen and the sound (proof 2, only a session does). While the proven one lives, nobody else reaches nbt_carplay.
 * Every run of nbt_carplay starts without proofs. */
struct phone { u8 mac[6]; int aid, proof; bool used, joined, asked; u64 heard;
#ifdef NBT_AA_WPP
    u8 ll[16]; bool has_ll, aa_no;   /* Android Auto: its link-local address, "does not answer" */
#endif
};
static struct phone g_ph[8], *g_own;
static bool quiet(const struct phone *p) { return !p->joined || compat_ms() - p->heard > 5000; }   /* in a session it says something every second */
static struct phone *phone_of(const u8 *mac)
{
    unsigned i; for (i = 0; i < ARRAY_SIZE(g_ph); ++i) if (g_ph[i].used && !memcmp(g_ph[i].mac, mac, 6)) return &g_ph[i];
    return NULL;
}
static bool anybody(void) { unsigned i; for (i = 0; i < ARRAY_SIZE(g_ph); ++i) if (g_ph[i].joined) return true; return false; }
static bool allowed(const struct phone *p) { return !g_own || p == g_own || g_own->proof < 2 || quiet(g_own); }
static void is_phone(struct phone *p) { g_own = p; note("the iPhone joined the Wi-Fi: station %d", p->aid); }
/* p opened a connection: a better proof wins, an equal one only when the iPhone so far has gone quiet */
static void proof(struct phone *p, int n)
{
    if (n > p->proof) p->proof = n;
    if (p == g_own || (g_own && (p->proof < g_own->proof || (p->proof == g_own->proof && !quiet(g_own))))) return;
    is_phone(p);
}
static void phones_reset(void) { unsigned i; g_own = NULL; for (i = 0; i < ARRAY_SIZE(g_ph); ++i) { g_ph[i].proof = 0; g_ph[i].asked = false; } }

/* ---- nbt_carplay's side */
static char g_id[20]; static unsigned g_idn;
static int g_app_l = -1, g_app = -1, g_bt_l = -1, g_bts = -1;
static u8 g_in[65536], g_out[262144]; static unsigned g_inn, g_outn;
static unsigned g_f_app, g_f_phone, g_dropped, g_b_app, g_b_phone;
static void relay_reset(void);
static void app_flush(void)
{
    int r;
    if (g_app < 0 || !g_outn) return;
    r = sock_send(g_app, g_out, g_outn);
    if (r > 0) { g_outn -= (unsigned)r; memmove(g_out, g_out + r, g_outn); }
    else if (r < 0) { note("nbt_carplay is gone (its link broke)"); sock_close(g_app); g_app = -1; g_outn = 0; relay_reset(); }
}
static void to_app(const u8 *f, unsigned n)
{
    if (g_app < 0) return;
    if (g_outn + n + 2 > sizeof(g_out)) { ++g_dropped; return; }
    g_out[g_outn] = (u8)(n >> 8); g_out[g_outn + 1] = (u8)n; memcpy(g_out + g_outn + 2, f, n); g_outn += n + 2;
    ++g_f_app; g_b_app += n;
}
static void to_phone(const u8 *f, unsigned n) { if (anybody()) { ++g_f_phone; g_b_phone += n; ap_send(g_d, f, n); } }

/* ---- our own address in the small network: lwIP */
static struct netif g_n;
static err_t link_out(struct netif *n, struct pbuf *p)
{
    u8 f[1700]; unsigned l = p->tot_len;
    (void)n;
    if (l > sizeof(f)) return ERR_BUF;
    pbuf_copy_partial(p, f, (u16_t)l, 0);
    if ((f[0] & 1) || !memcmp(f, APP_MAC, 6)) to_app(f, l);
    if ((f[0] & 1) || phone_of(f)) to_phone(f, l);
    return ERR_OK;
}
static err_t netif_up(struct netif *n)
{
    n->name[0] = 'c'; n->name[1] = 'l'; n->output_ip6 = ethip6_output; n->linkoutput = link_out; n->mtu = 1500; n->hwaddr_len = 6;
    memcpy(n->hwaddr, g_me, 6); n->flags = NETIF_FLAG_BROADCAST | NETIF_FLAG_ETHERNET | NETIF_FLAG_LINK_UP;
#ifdef NBT_AA_WPP
    n->output = etharp_output; n->flags |= NETIF_FLAG_ETHARP;
#endif
    return ERR_OK;
}
static void to_us(const u8 *f, unsigned n)
{
    struct pbuf *p;
#ifdef NBT_AA_WPP
    if (!(f[12] == 0x86 && f[13] == 0xdd) && !(f[12] == 8 && (f[13] == 0 || f[13] == 6))) return;
#else
    if (f[12] != 0x86 || f[13] != 0xdd) return;
#endif
    p = pbuf_alloc(PBUF_RAW, (u16_t)n, PBUF_RAM);
    if (!p) return;
    pbuf_take(p, f, (u16_t)n);
    if (g_n.input(p, &g_n) != ERR_OK) pbuf_free(p);
}

/* ---- the relay to nbt_carplay's port 7100 */
static struct tcp_pcb *g_relay;
static int g_relay_state;            /* 0 off, 1 connecting, 2 lines, 3 ready for a phone, 4 bytes */
static char g_line[2048]; static unsigned g_linen;
static char g_info[12][200]; static unsigned g_infos;
static u64 g_relay_at;
static const char *info(const char *k)
{ unsigned i; size_t n = strlen(k); for (i = 0; i < g_infos; ++i) if (!strncmp(g_info[i], k, n) && g_info[i][n] == ' ') return g_info[i] + n + 1; return ""; }
/* the iPhone's Bluetooth channel belongs to one run of nbt_carplay: btlink then ends too, and the next run gets a new one */
static void bt_close(void) { if (g_bts >= 0) { sock_close(g_bts); g_bts = -1; note("the old Bluetooth channel is closed"); } g_idn = 0; }
static void relay_text(const char *s) { tcp_write(g_relay, s, (u16_t)strlen(s), TCP_WRITE_FLAG_COPY); tcp_output(g_relay); }
static void relay_reset(void)
{
    if (g_relay) { tcp_arg(g_relay, NULL); tcp_recv(g_relay, NULL); tcp_err(g_relay, NULL); if (tcp_close(g_relay) != ERR_OK) tcp_abort(g_relay); g_relay = NULL; }
    bt_close(); g_relay_state = 0; g_linen = g_infos = 0; g_relay_at = compat_ms() + 1000;
}
static void relay_err(void *a, err_t e) { (void)a; g_relay = NULL; if (g_relay_state > 1) note("relay ended (%d)", e); relay_reset(); }
static err_t relay_in(void *a, struct tcp_pcb *t, struct pbuf *p, err_t e)
{
    struct pbuf *q;
    (void)a; (void)e;
    if (!p) { note("nbt_carplay closed the relay"); relay_reset(); return ERR_OK; }
    for (q = p; q; q = q->next) {
        const char *b = q->payload; unsigned n = q->len, i;
        if (g_relay_state == 4) {
            unsigned at = 0;
            while (at < n && g_bts >= 0) { int r = sock_send(g_bts, b + at, n - at); if (r < 0) { sock_close(g_bts); g_bts = -1; note("Bluetooth side ended"); } else if (!r) compat_us(1000); else at += (unsigned)r; }
            continue;
        }
        for (i = 0; i < n; ++i) {
            if (b[i] != '\n') { if (g_linen < 199) g_line[g_linen++] = b[i]; continue; }
            g_line[g_linen] = 0; g_linen = 0;
            if (!strcmp(g_line, "end")) {
                g_relay_state = 3;
                note("nbt_carplay is ready: \"%s\" [%s]:%s, waiting for the iPhone over Bluetooth", info("name"), info("address"), info("port"));
                if (g_own && g_own->joined) is_phone(g_own);   /* only the relay broke, the session is the same */
            } else if (g_infos < ARRAY_SIZE(g_info)) snprintf(g_info[g_infos++], sizeof(g_info[0]), "%s", g_line);
        }
    }
    tcp_recved(t, p->tot_len);
    pbuf_free(p);
    return ERR_OK;
}
static err_t relay_open(void *a, struct tcp_pcb *t, err_t e)
{
    char b[400];
    (void)a; (void)t; (void)e;
    snprintf(b, sizeof(b), "nbt-bridge 1\nbt %s\nbssid %02X:%02X:%02X:%02X:%02X:%02X\nssid %s\npsk %s\nchannel %d\nsecurity 2\nend\n", g_bt,
             g_me[0], g_me[1], g_me[2], g_me[3], g_me[4], g_me[5], g_ssid, g_pass, g_channel);
    g_relay_state = 2;
    note("relay to nbt_carplay open");
    relay_text(b);
    return ERR_OK;
}
static void peer_address(ip_addr_t *a, const u8 *mac)
{
    IP_ADDR6(a, PP_HTONL(0xfe800000), 0, lwip_htonl((u32)(mac[0] ^ 2) << 24 | (u32)mac[1] << 16 | (u32)mac[2] << 8 | 0xff),
             lwip_htonl(0xfe000000u | (u32)mac[3] << 16 | (u32)mac[4] << 8 | mac[5]));
    ip6_addr_assign_zone(ip_2_ip6(a), IP6_UNICAST, &g_n);
}
static void relay_connect(void)
{
    ip_addr_t a;
    g_relay = tcp_new_ip_type(IPADDR_TYPE_V6);
    if (!g_relay) return;
    peer_address(&a, APP_MAC);
    tcp_recv(g_relay, relay_in); tcp_err(g_relay, relay_err); tcp_nagle_disable(g_relay);
    g_relay_state = 1; g_relay_at = compat_ms() + 4000;
    if (tcp_connect(g_relay, &a, RELAY_PORT, relay_open) != ERR_OK) relay_reset();
}

#ifdef NBT_AA_WPP
/* ---- wireless Android Auto: oneplus_native (through src/usb-shim/aashim.c) on 127.0.0.1:7277 <-> the Android
 * phone's Android Auto "head unit server" on its port 5277, over our Wi-Fi (IPv6 link-local). Bytes pass unchanged.
 * Which station: one on the Wi-Fi that is not this session's iPhone; its link-local address as heard from it, else the one
 * made from its MAC. We connect to the phone first, every 3 s until it answers ("Android Auto: the phone answers": only
 * then wireless.sh shows native_service an Android phone), and keep that connection open until oneplus_native comes:
 * the head unit server serves one connection, one closed without Android Auto's goodbye can leave it stuck.
 * The iPhone's paths above are not touched. */
#define AA_PORT 7277
#define AA_PHONE_PORT 5277
static int g_aa_l = -1, g_aa = -1;          /* listener, oneplus_native's connection */
static struct tcp_pcb *g_aa_pcb; static int g_aa_state;   /* 0 none, 1 connecting, 2 open */
static struct phone *g_aa_ph;
static u8 g_aa_buf[65536]; static unsigned g_aa_bufn;     /* from the phone, not yet taken by oneplus_native */
static unsigned g_aa_up, g_aa_down, g_aa_tries;
static u64 g_aa_next;                                      /* the next try to reach the phone, not before */
static bool g_aa_hus = true;                               /* also try the phone's head unit server (NBTWIFI_AA_NOHUS: no) */
static struct phone *aa_pick(void)
{
    unsigned i; struct phone *b = NULL;
    for (i = 0; i < ARRAY_SIZE(g_ph); ++i) {
        struct phone *p = &g_ph[i];
        if (!p->used || !p->joined || p->aa_no || p == g_own) continue;
        if (!b || (p->has_ll && !b->has_ll) || (p->has_ll == b->has_ll && p->heard > b->heard)) b = p;
    }
    if (!b) for (i = 0; i < ARRAY_SIZE(g_ph); ++i) g_ph[i].aa_no = false;   /* each one tried: a new round next time */
    return b;
}
static void aa_pcb_off(void)
{
    if (g_aa_pcb) { tcp_arg(g_aa_pcb, NULL); tcp_recv(g_aa_pcb, NULL); tcp_err(g_aa_pcb, NULL); if (tcp_close(g_aa_pcb) != ERR_OK) tcp_abort(g_aa_pcb); g_aa_pcb = NULL; }
    g_aa_state = 0; g_aa_bufn = 0;
}
static void aa_end(const char *why)
{
    if (g_aa >= 0 || g_aa_state == 2) note("Android Auto relay ended: %s (to the phone %u kB, from it %u kB)", why, g_aa_up / 1024, g_aa_down / 1024);
    aa_pcb_off();
    if (g_aa >= 0) { sock_close(g_aa); g_aa = -1; }
    g_aa_ph = NULL; g_aa_up = g_aa_down = 0; g_aa_tries = 0;
    g_aa_next = compat_ms() + 3000;
}
static void aa_err(void *a, err_t e)
{
    (void)a; g_aa_pcb = NULL;
    if (g_aa_state == 1) {   /* not listening (yet): its head unit server is off, or this is another device */
        if (g_aa_ph) { if (!g_aa_tries++) note("station %d does not answer on Android Auto's port (%d): trying every 3 s", g_aa_ph->aid, e); g_aa_ph->aa_no = true; }
        g_aa_state = 0; g_aa_ph = NULL; g_aa_next = compat_ms() + 3000; return;
    }
    g_aa_state = 0; aa_end("the phone's side broke");
}
static err_t aa_in(void *a, struct tcp_pcb *t, struct pbuf *p, err_t e)
{
    (void)a; (void)t; (void)e;
    if (!p) { aa_end("the phone closed it"); return ERR_OK; }
    if (g_aa_bufn + p->tot_len > sizeof(g_aa_buf)) return ERR_MEM;   /* lwIP offers it again later */
    pbuf_copy_partial(p, g_aa_buf + g_aa_bufn, p->tot_len, 0); g_aa_bufn += p->tot_len; g_aa_down += p->tot_len;
    pbuf_free(p);   /* the window opens again only once oneplus_native took the bytes (aa_poll) */
    return ERR_OK;
}
static err_t aa_open(void *a, struct tcp_pcb *t, err_t e)
{
    (void)a; (void)t; (void)e;
    g_aa_state = 2; g_aa_tries = 0;
    note("Android Auto: the phone answers (station %d)", g_aa_ph ? g_aa_ph->aid : -1);
    return ERR_OK;
}
static void aa_connect(void)
{
    ip_addr_t a;
    g_aa_ph = aa_pick();
    if (!g_aa_ph) return;
    if (g_aa_ph->has_ll) {
        memset(&a, 0, sizeof(a)); IP_SET_TYPE_VAL(a, IPADDR_TYPE_V6); memcpy(ip_2_ip6(&a)->addr, g_aa_ph->ll, 16);
        ip6_addr_assign_zone(ip_2_ip6(&a), IP6_UNICAST, &g_n);
    } else peer_address(&a, g_aa_ph->mac);
    g_aa_pcb = tcp_new_ip_type(IPADDR_TYPE_V6);
    if (!g_aa_pcb) { g_aa_ph = NULL; g_aa_next = compat_ms() + 3000; return; }
    tcp_recv(g_aa_pcb, aa_in); tcp_err(g_aa_pcb, aa_err); tcp_nagle_disable(g_aa_pcb);
    g_aa_state = 1;
    if (!g_aa_tries) note("Android Auto: connecting to station %d, port %d", g_aa_ph->aid, AA_PHONE_PORT);
    if (tcp_connect(g_aa_pcb, &a, AA_PHONE_PORT, aa_open) != ERR_OK) { tcp_abort(g_aa_pcb); g_aa_pcb = NULL; g_aa_ph->aa_no = true; g_aa_ph = NULL; g_aa_state = 0; g_aa_next = compat_ms() + 3000; }
}
/* the phone, told our address over Bluetooth (src/bluetooth/aabt.c), connects to us: the same relay as with its head unit server */
#define AA_WPP_PORT 5288
static err_t aa_accept(void *a, struct tcp_pcb *t, err_t e)
{
    (void)a;
    if (e != ERR_OK || !t) return ERR_VAL;
    if (g_aa_state == 2) aa_end("a new connection from the phone");
    else if (g_aa_pcb) aa_pcb_off();
    g_aa_pcb = t; tcp_recv(t, aa_in); tcp_err(t, aa_err); tcp_nagle_disable(t);
    g_aa_state = 2; g_aa_tries = 0; g_aa_ph = NULL;
    note("Android Auto: the phone answers (it connected to port %d)", AA_WPP_PORT);
    return ERR_OK;
}
static void aa_wpp_listen(void)
{
    ip4_addr_t ip, mask, gw; struct tcp_pcb *l;
    IP4_ADDR(&ip, 192, 168, 77, 1); IP4_ADDR(&mask, 255, 255, 255, 0); IP4_ADDR(&gw, 0, 0, 0, 0);
    netif_set_addr(&g_n, &ip, &mask, &gw);
    l = tcp_new_ip_type(IPADDR_TYPE_V4);
    if (!l || tcp_bind(l, IP4_ADDR_ANY, AA_WPP_PORT) != ERR_OK || !(l = tcp_listen(l))) { note("Android Auto: port %d not available", AA_WPP_PORT); return; }
    tcp_accept(l, aa_accept);
    note("Android Auto: listening on 192.168.77.1:%d, our address (BSSID) %02x:%02x:%02x:%02x:%02x:%02x", AA_WPP_PORT, g_me[0], g_me[1], g_me[2], g_me[3], g_me[4], g_me[5]);
}
static void aa_poll(void)
{
    int r, s;
    if (g_aa_l < 0) return;
    if (g_aa_hus && g_aa_state == 0 && g_aa < 0 && compat_ms() >= g_aa_next) aa_connect();
    /* oneplus_native waits in the listen queue until the phone answers */
    if (g_aa < 0 && g_aa_state == 2 && (s = sock_accept(g_aa_l)) >= 0) { g_aa = s; note("Android Auto: oneplus_native is here, relaying"); }
    if (g_aa < 0) return;
    if (g_aa_bufn) {
        r = sock_send(g_aa, g_aa_buf, g_aa_bufn);
        if (r < 0) { aa_end("oneplus_native is gone"); return; }
        if (r > 0) { memmove(g_aa_buf, g_aa_buf + r, g_aa_bufn - (unsigned)r); g_aa_bufn -= (unsigned)r; if (g_aa_pcb) tcp_recved(g_aa_pcb, (u16_t)r); }
    }
    if (g_aa_state == 2 && g_aa_pcb) {
        u8 b[4096]; unsigned room = tcp_sndbuf(g_aa_pcb);
        if (room > sizeof(b)) room = sizeof(b);
        if (room && tcp_sndqueuelen(g_aa_pcb) < TCP_SND_QUEUELEN - 8) {
            r = sock_recv(g_aa, b, room);
            if (r > 0) { tcp_write(g_aa_pcb, b, (u16_t)r, TCP_WRITE_FLAG_COPY); tcp_output(g_aa_pcb); g_aa_up += (unsigned)r; }
            if (r < 0) aa_end("oneplus_native ended");
        }
    }
}
#endif

/* ---- the iPhone's _carplay-ctrl: GET /ctrl-int/1/connect */
static struct tcp_pcb *g_ctl; static struct phone *g_ctl_to; static u64 g_ctl_at; static u16 g_ctl_port; static ip_addr_t g_ctl_ip;
static void ctl_err(void *a, err_t e) { (void)a; note("connect request failed (%d)", e); g_ctl = NULL; }
static err_t ctl_in(void *a, struct tcp_pcb *t, struct pbuf *p, err_t e)
{
    char b[120]; unsigned n, i;
    (void)a; (void)e;
    if (!p) { tcp_err(t, NULL); if (tcp_close(t) != ERR_OK) { tcp_abort(t); g_ctl = NULL; return ERR_ABRT; } g_ctl = NULL; return ERR_OK; }
    n = pbuf_copy_partial(p, b, sizeof(b) - 1, 0); b[n] = 0;
    for (i = 0; i < n && b[i] != '\r'; ++i) ;
    b[i] = 0;
    if (!g_ctl_to->asked) note("the iPhone answered the connect request: %s", b);
    g_ctl_to->asked = true;
    tcp_recved(t, p->tot_len); pbuf_free(p);
    return ERR_OK;
}
static err_t ctl_open(void *a, struct tcp_pcb *t, err_t e)
{
    char b[400], ip[60]; const char *m = info("deviceid"); u64 v = 0; char dec[24]; int i = 23;
    (void)a; (void)e;
    for (; *m; ++m) { int d = *m >= '0' && *m <= '9' ? *m - '0' : (*m | 32) >= 'a' && (*m | 32) <= 'f' ? (*m | 32) - 'a' + 10 : -1; if (d >= 0) v = v << 4 | (unsigned)d; }
    dec[23] = 0; do { dec[--i] = (char)('0' + v % 10); v /= 10; } while (v);
    ip6addr_ntoa_r(ip_2_ip6(&g_ctl_ip), ip, sizeof(ip)); { char *z = strchr(ip, '%'); if (z) *z = 0; }
    snprintf(b, sizeof(b), "GET /ctrl-int/1/connect HTTP/1.1\r\nHost: [%s]:%u\r\nUser-Agent: AirPlay/%s\r\nAirPlay-Receiver-Device-ID: %s\r\nConnection: close\r\n\r\n",
             ip, g_ctl_port, info("srcvers"), dec + i);
    tcp_write(t, b, (u16_t)strlen(b), TCP_WRITE_FLAG_COPY); tcp_output(t);
    return ERR_OK;
}
static void ctl_connect(struct phone *p, const u8 *src, u16 port)
{
    if (!p || p->asked || g_own || g_ctl || g_relay_state < 3 || compat_ms() < g_ctl_at) return;
    g_ctl_at = compat_ms() + 2000;
    memset(&g_ctl_ip, 0, sizeof(g_ctl_ip));
    IP_SET_TYPE_VAL(g_ctl_ip, IPADDR_TYPE_V6);
    memcpy(ip_2_ip6(&g_ctl_ip)->addr, src, 16);
    ip6_addr_assign_zone(ip_2_ip6(&g_ctl_ip), IP6_UNICAST, &g_n);
    g_ctl_port = port; g_ctl_to = p;
    note("iPhone's CarPlay service found, port %u: asking it to connect", port);
    g_ctl = tcp_new_ip_type(IPADDR_TYPE_V6);
    if (!g_ctl) return;
    tcp_recv(g_ctl, ctl_in); tcp_err(g_ctl, ctl_err);
    if (tcp_connect(g_ctl, &g_ctl_ip, port, ctl_open) != ERR_OK) { tcp_abort(g_ctl); }
}

/* ---- mDNS over IPv6, written by hand: one fixed set of records out, SRV of _carplay-ctrl in */
static void w16(u8 *p, unsigned v) { p[0] = (u8)(v >> 8); p[1] = (u8)v; }
static u8 *name(u8 *p, const char *s)     /* "a|b|c": labels may hold dots and spaces */
{
    while (*s) { const char *e = strchr(s, '|'); size_t n = e ? (size_t)(e - s) : strlen(s); *p++ = (u8)n; memcpy(p, s, n); p += n; s += n + (e ? 1 : 0); }
    *p++ = 0; return p;
}
static u8 *record(u8 *p, const char *n, unsigned type, unsigned cls, unsigned ttl) { p = name(p, n); w16(p, type); w16(p + 2, cls); w16(p + 4, 0); w16(p + 6, ttl); return p + 8; }
static void mdns_send(const u8 *dns, unsigned n)
{
    static const u8 all[16] = { 0xff, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xfb };
    u8 f[1514]; u32 s = 0; unsigned i, u = 8 + n;
    if (62 + n > sizeof(f)) return;
    memcpy(f, "\x33\x33\0\0\0\xfb", 6); memcpy(f + 6, g_me, 6); f[12] = 0x86; f[13] = 0xdd;
    memset(f + 14, 0, 8); f[14] = 0x60; w16(f + 18, u); f[20] = 17; f[21] = 255;
    memcpy(f + 22, ip_2_ip6(&g_n.ip6_addr[0])->addr, 16); memcpy(f + 38, all, 16);
    w16(f + 54, 5353); w16(f + 56, 5353); w16(f + 58, u); w16(f + 60, 0); memcpy(f + 62, dns, n); if (n & 1) f[62 + n] = 0;
    for (i = 22; i < 62 + n; i += 2) s += (u32)f[i] << 8 | (i + 1 < 62 + n ? f[i + 1] : 0);
    s += u + 17; while (s >> 16) s = (s & 0xffff) + (s >> 16);
    s = ~s & 0xffff; w16(f + 60, s ? s : 0xffff);
    to_phone(f, 62 + n);
}
static void mdns_announce(void)
{
    static const char I[] = "BMW NBT|_airplay|_tcp|local", H[] = "NBT-CarPlay|local";
    u8 m[1400], *p = m + 12, *l; char t[220]; ip_addr_t a; unsigned i;
    static const char *const K[][2] = { { "deviceid=", "deviceid" }, { "features=", "features" }, { "flags=0x4", 0 }, { "model=", "model" },
                                       { "srcvers=", "srcvers" }, { "protovers=1.1", 0 }, { "pi=", "pi" }, { "pk=", "pk" } };
    memset(m, 0, 12); m[2] = 0x84; m[7] = 4;
    p = record(p, "_airplay|_tcp|local", 12, 1, 4500); l = p; p = name(p + 2, I); w16(l, (unsigned)(p - l - 2));
    p = record(p, I, 33, 0x8001, 120); l = p; w16(p + 2, 0); w16(p + 4, 0); w16(p + 6, (unsigned)atoi(info("port"))); p = name(p + 8, H); w16(l, (unsigned)(p - l - 2));
    p = record(p, I, 16, 0x8001, 4500); l = p; p += 2;
    for (i = 0; i < ARRAY_SIZE(K); ++i) { size_t n; snprintf(t, sizeof(t), "%s%s", K[i][0], K[i][1] ? info(K[i][1]) : ""); n = strlen(t); *p++ = (u8)n; memcpy(p, t, n); p += n; }
    w16(l, (unsigned)(p - l - 2));
    p = record(p, H, 28, 0x8001, 120); w16(p, 16); peer_address(&a, APP_MAC); memcpy(p + 2, ip_2_ip6(&a)->addr, 16); p += 18;
    mdns_send(m, (unsigned)(p - m));
}
static void mdns_ask(void) { u8 m[80] = { 0 }, *p; m[5] = 1; p = name(m + 12, "_carplay-ctrl|_tcp|local"); w16(p, 12); w16(p + 2, 1); mdns_send(m, (unsigned)(p + 4 - m)); }
/* a name with compression into text with '|'; the position after it, 0 when broken */
static unsigned read_name(const u8 *m, unsigned n, unsigned at, char *o, unsigned size)
{
    unsigned end = 0, hops = 0, k = 0;
    for (;;) {
        if (at >= n) return 0;
        if (m[at] >= 0xc0) { if (at + 1 >= n || ++hops > 20) return 0; if (!end) end = at + 2; at = (m[at] & 0x3fu) << 8 | m[at + 1]; continue; }
        if (!m[at]) { o[k ? k - 1 : 0] = 0; return end ? end : at + 1; }
        if (m[at] > 63 || at + 1 + m[at] > n || k + m[at] + 2 > size) return 0;
        memcpy(o + k, m + at + 1, m[at]); k += m[at]; o[k++] = '|'; at += 1u + m[at];
    }
}
static void mdns_in(const u8 *f, unsigned n)
{
    const u8 *m = f + 62; unsigned i, at = 12, q, rr; char s[300]; static u64 last;
    if (n < 62 + 12) return;
    n -= 62; q = (unsigned)m[4] << 8 | m[5]; rr = ((unsigned)m[6] << 8 | m[7]) + ((unsigned)m[8] << 8 | m[9]) + ((unsigned)m[10] << 8 | m[11]);
    for (i = 0; i < q; ++i) {
        at = read_name(m, n, at, s, sizeof(s)); if (!at || at + 4 > n) return;
        at += 4;
        if (g_relay_state >= 3 && (strstr(s, "_airplay|_tcp") || strstr(s, "NBT-CarPlay")) && compat_ms() - last > 300) { last = compat_ms(); mdns_announce(); }
    }
    for (i = 0; i < rr; ++i) {
        unsigned type, len;
        at = read_name(m, n, at, s, sizeof(s)); if (!at || at + 10 > n) return;
        type = (unsigned)m[at] << 8 | m[at + 1]; len = (unsigned)m[at + 8] << 8 | m[at + 9]; at += 10;
        if (at + len > n) return;
        if (type == 33 && len > 6 && strstr(s, "_carplay-ctrl|_tcp")) ctl_connect(phone_of(f + 6), f + 22, (u16)(m[at + 4] << 8 | m[at + 5]));
        at += len;
    }
}

/* ---- frames */
void carlink_join(struct rtw_dev *d, const u8 *mac, int aid)
{
    struct phone *p = phone_of(mac); unsigned i;
    (void)d;
    if (!p) {   /* 8 places for 4 stations: one that is neither here nor the iPhone is always found */
        for (i = 0; i < ARRAY_SIZE(g_ph); ++i) if (!g_ph[i].joined && &g_ph[i] != g_own && (!p || !g_ph[i].used || (p->used && g_ph[i].heard < p->heard))) p = &g_ph[i];
        if (!p) return;
        memset(p, 0, sizeof(*p)); memcpy(p->mac, mac, 6); p->used = true;
    }
    p->joined = true; p->asked = false; p->aid = aid; p->heard = compat_ms();
    if (p == g_own) is_phone(p); else note("station %d is on the Wi-Fi, not known yet whether it is the iPhone", aid);
}
void carlink_leave(struct rtw_dev *d, const u8 *mac, int aid, const char *why)
#ifdef NBT_AA_WPP
{
    struct phone *p = phone_of(mac); (void)d; (void)why;
    if (p && p->aid == aid) { p->joined = false; if (p == g_aa_ph) aa_end("the Android phone left the Wi-Fi"); }
}
#else
{ struct phone *p = phone_of(mac); (void)d; (void)why; if (p && p->aid == aid) p->joined = false; }
#endif

/* ---- does nbt_carplay live? Only notes for the log ("link check"), nothing is ended here. A still screen, paused music, a locked
 * iPhone, the parking view or little traffic say nothing: what is asked is whether nbt_carplay's own network part answers an echo
 * request, and whether a session goes on although the iPhone has been quiet for 30 s (nbt_carplay itself gives up after 10 s). */
static u64 g_app_heard, g_echo_at; static unsigned g_mute; static bool g_silent;
static struct { u16 to, from; u64 since; bool told; } g_shut[8];   /* connections whose receive window nbt_carplay keeps closed */
static void echo_app(void)
{
    u8 f[70] = { 0 }; ip_addr_t a; u32 s = 0; unsigned i;
    memcpy(f, APP_MAC, 6); memcpy(f + 6, g_me, 6); f[12] = 0x86; f[13] = 0xdd; f[14] = 0x60; f[19] = 8; f[20] = 58; f[21] = 255;
    memcpy(f + 22, ip_2_ip6(&g_n.ip6_addr[0])->addr, 16); peer_address(&a, APP_MAC); memcpy(f + 38, ip_2_ip6(&a)->addr, 16);
    f[54] = 128; f[58] = 0x4e; f[59] = 0x43;
    for (i = 22; i < 62; i += 2) s += (u32)f[i] << 8 | f[i + 1];
    s += 8 + 58; while (s >> 16) s = (s & 0xffff) + (s >> 16); s = ~s & 0xffff; f[56] = (u8)(s >> 8); f[57] = (u8)s;
    to_app(f, 62);
}
static void window(const u8 *f, unsigned n)   /* nbt_carplay -> iPhone */
{
    u16 from, to; unsigned i; int k = -1;
    if (n < 74 || f[12] != 0x86 || f[13] != 0xdd || f[20] != 6) return;
    from = (u16)(f[54] << 8 | f[55]); to = (u16)(f[56] << 8 | f[57]);
    for (i = 0; i < ARRAY_SIZE(g_shut); ++i) if (g_shut[i].since) { if (g_shut[i].from == from && g_shut[i].to == to) { k = (int)i; break; } } else k = (int)i;
    if (f[68] | f[69] || (f[67] & 7)) { if (k >= 0 && g_shut[k].from == from && g_shut[k].to == to) g_shut[k].since = 0; return; }
    if (k >= 0 && !g_shut[k].since) { g_shut[k].from = from; g_shut[k].to = to; g_shut[k].since = compat_ms(); g_shut[k].told = false; }
}
static void check_start(void) { g_app_heard = g_echo_at = compat_ms(); g_mute = 0; g_silent = false; memset(g_shut, 0, sizeof(g_shut)); }
static void check(void)
{
    u64 now = compat_ms(); unsigned i;
    if (g_app < 0 || g_relay_state < 3) { g_app_heard = now; return; }
    if (hci_usb_room() <= 4) g_app_heard = now;   /* then we do not read from it */
    if (now - g_app_heard > 5000 && now - g_echo_at > 2000) { g_echo_at = now; echo_app(); }
    if (now - g_app_heard > 15000 && !g_mute) { g_mute = 1; note("link check: nbt_carplay does not answer for 15 s"); }
    if (g_own && g_own->proof > 1 && now - g_own->heard > 30000 && !g_silent) { g_silent = true; note("link check: the iPhone is silent for 30 s, nbt_carplay has not ended the session"); }
    if (g_silent && g_own && now - g_own->heard < 1000) { g_silent = false; note("link check: the iPhone is heard again"); }
    for (i = 0; i < ARRAY_SIZE(g_shut); ++i) if (g_shut[i].since && !g_shut[i].told && now - g_shut[i].since > 10000) { g_shut[i].told = true; note("nbt_carplay takes nothing on port %u for 10 s (paused music may do that too)", g_shut[i].from); }
}
void carlink_frame(struct rtw_dev *d, const u8 *f, unsigned n)   /* from the phone */
{
    bool multi = f[0] & 1; struct phone *p = phone_of(f + 6);
    (void)d;
    if (!p) return;
    p->heard = compat_ms();
#ifdef NBT_AA_WPP
    if (f[12] == 8 && !(f[13] == 0 && n >= 34 && f[23] == 17)) { if (multi || !memcmp(f, g_me, 6)) to_us(f, n); return; }   /* ARP, ping, TCP: lwIP */
#endif
    if (f[12] == 8) { testnet_frame(g_d, f, n); return; }   /* IPv4: DHCP, ARP, ping */
#ifdef NBT_AA_WPP
    if (f[12] == 0x86 && f[13] == 0xdd && n >= 54 && f[22] == 0xfe && (f[23] & 0xc0) == 0x80 && !p->has_ll) {   /* its link-local address */
        memcpy(p->ll, f + 22, 16); p->has_ll = true;
    }
#endif
    if (f[12] == 0x86 && f[13] == 0xdd && n >= 62 && f[20] == 17 && f[56] == 5353 >> 8 && f[57] == (5353 & 255)) mdns_in(f, n);
    if ((multi || !memcmp(f, APP_MAC, 6)) && allowed(p)) {
        if (!multi && g_app >= 0 && n >= 74 && f[12] == 0x86 && f[13] == 0xdd && f[20] == 6 && (f[67] & 0x12) == 2) {   /* opens a connection */
            unsigned port = (unsigned)f[56] << 8 | f[57];
            if (port == (unsigned)atoi(info("port"))) proof(p, 1); else if (port != RELAY_PORT && p->proof) proof(p, 2);
        }
        to_app(f, n);
    }
    if (multi || !memcmp(f, g_me, 6)) to_us(f, n);
}
static void from_app(const u8 *f, unsigned n)
{
    bool multi = f[0] & 1;
    g_app_heard = compat_ms(); if (g_mute) { g_mute = 0; note("link check: nbt_carplay answers again"); }
    if (multi || phone_of(f)) { window(f, n); to_phone(f, n); }
    if (multi || !memcmp(f, g_me, 6)) to_us(f, n);
}

int carlink_start(struct rtw_dev *d, const char *ssid, const char *pass, int channel, const char *bt)
{
    g_d = d; g_ssid = ssid; g_pass = pass; g_channel = channel; g_bt = bt; memcpy(g_me, d->efuse.addr, 6);
    lwip_init();
    if (!netif_add_noaddr(&g_n, NULL, netif_up, ethernet_input)) return -1;
    netif_create_ip6_linklocal_address(&g_n, 1); netif_ip6_addr_set_state(&g_n, 0, IP6_ADDR_PREFERRED);
    netif_set_default(&g_n); netif_set_up(&g_n);
    g_app_l = sock_listen(APP_PORT); g_bt_l = sock_listen(BT_PORT);
    if (g_app_l < 0 || g_bt_l < 0) { note("local ports not available"); return -1; }
#ifdef NBT_AA_WPP
    g_aa_l = sock_listen(AA_PORT);   /* wireless Android Auto: without it CarPlay goes on as before */
    if (g_aa_l < 0) note("Android Auto's local port %d not available", AA_PORT);
    if (getenv("NBTWIFI_AA_NOHUS")) g_aa_hus = false;
    if (g_aa_l >= 0) aa_wpp_listen();
#endif
    note("waiting for nbt_carplay");
    return 0;
}
void carlink_poll(void)
{
    static u64 slow, stat; u64 now = compat_ms(); int s, r;
    if ((s = sock_accept(g_app_l)) >= 0) {
        if (g_app >= 0) sock_close(g_app);
        g_app = s; g_inn = g_outn = 0; relay_reset(); phones_reset(); check_start(); note("nbt_carplay is here");
    }
    /* btlink comes, gets "go" once nbt_carplay is ready, opens the iPhone's channel and then tells its address */
    if (g_relay_state == 3 && g_bts < 0 && (s = sock_accept(g_bt_l)) >= 0) {
        if (sock_recv(s, g_id, 18) < 0) sock_close(s);   /* a btlink that ended while it waited in the queue */
        else { g_bts = s; g_idn = 0; sock_send(s, "go\n", 3); note("opening iAP2 over Bluetooth"); }
    }
    if (g_bts >= 0 && g_relay_state == 3) {
        r = sock_recv(g_bts, g_id + g_idn, 18 - g_idn);
        if (r < 0) { note("no Bluetooth channel to the iPhone"); sock_close(g_bts); g_bts = -1; }
        else if ((g_idn += (unsigned)r) == 18) {
            char t[40]; g_id[17] = 0; snprintf(t, sizeof(t), "iap2 %s\n", g_id);
            relay_text(t); g_relay_state = 4; note("iAP2 over Bluetooth begins");
        }
    }
    if (g_app >= 0) {
        unsigned rounds = 0;
        /* only as much as the radio takes: the rest waits in the socket, and nbt_carplay's TCP with it */
        while (rounds++ < 8 && hci_usb_room() > 4 && ((r = g_inn < sizeof(g_in) ? sock_recv(g_app, g_in + g_inn, sizeof(g_in) - g_inn) : 0) != 0 || g_inn >= 2)) {
            unsigned at = 0;
            if (r < 0) { note("nbt_carplay is gone"); sock_close(g_app); g_app = -1; relay_reset(); break; }
            g_inn += (unsigned)r;
            while (at + 2 <= g_inn) { unsigned l = (unsigned)g_in[at] << 8 | g_in[at + 1]; if (at + 2 + l > g_inn || hci_usb_room() <= 4) break; if (l >= 14) from_app(g_in + at + 2, l); at += 2 + l; }
            if (!at && !r) break;   /* the rest of a frame is still on its way */
            memmove(g_in, g_in + at, g_inn - at); g_inn -= at;
        }
    }
    if (g_bts >= 0 && g_relay_state == 4 && g_relay) {
        u8 b[4096]; unsigned room = tcp_sndbuf(g_relay);
        if (room > sizeof(b)) room = sizeof(b);
        if (room && tcp_sndqueuelen(g_relay) < TCP_SND_QUEUELEN - 8) {
            r = sock_recv(g_bts, b, room);
            if (r > 0) { tcp_write(g_relay, b, (u16_t)r, TCP_WRITE_FLAG_COPY); tcp_output(g_relay); }
            if (r < 0) { note("iAP2 over Bluetooth ended (by the iPhone or by btlink, see its log)"); sock_close(g_bts); g_bts = -1; tcp_shutdown(g_relay, 0, 1); }
        }
    }
#ifdef NBT_AA_WPP
    aa_poll();
#endif
    sys_check_timeouts();
    if (g_app >= 0 && !g_relay && now > g_relay_at) relay_connect();
    else if (g_relay_state == 1 && now > g_relay_at) relay_reset();
    if (now - slow > 1500) { slow = now; if (anybody() && g_relay_state >= 3) { static unsigned k; bool asked = g_own && g_own->asked; if (!asked) mdns_ask(); if (!asked || !(k++ % 10)) mdns_announce(); } }
    if (now - stat > 5000) {
        if (stat && (g_f_app || g_f_phone)) note("5 s: from phone %u frames %u kb/s, to phone %u frames %u kb/s, dropped %u", g_f_app, g_b_app * 8 / 5000, g_f_phone, g_b_phone * 8 / 5000, g_dropped);
        stat = now; g_f_app = g_f_phone = g_b_app = g_b_phone = g_dropped = 0;
    }
    check();
    app_flush();
}
