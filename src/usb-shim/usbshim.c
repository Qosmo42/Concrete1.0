/* A stand-in for libusbdi.so.2, for nbt_carplay --wireless only: it shows one USB device, the "bridge board" 1d6b:0104
 * with one CDC NCM function, and carries its Ethernet frames over a local TCP connection (127.0.0.1:7199, each frame
 * after its length, 2 bytes, high byte first) to our own Wi-Fi program (carlink). Nothing here touches real USB.
 * nbt_carplay finds it because only its LD_LIBRARY_PATH names this directory first; the car's other programs do not. */
#include "../wifi/usbdi.h"
typedef unsigned size_t;
void *memcpy(void *, const void *, size_t); void *memset(void *, int, size_t); void *memmove(void *, const void *, size_t);
void *malloc(size_t); void *calloc(size_t, size_t); void free(void *); int printf(const char *, ...); int fflush(void *);
int socket(int, int, int); int connect(int, const void *, unsigned); int recv(int, void *, size_t, int); int send(int, const void *, size_t, int);
int setsockopt(int, int, int, const void *, unsigned); int close(int); unsigned delay(unsigned); char *strerror(int); int *__get_errno_ptr(void);
typedef struct { int count; unsigned owner; } sync_t;
int pthread_create(int *, const void *, void *(*)(void *), void *);
int pthread_mutex_init(sync_t *, const void *); int pthread_mutex_lock(sync_t *); int pthread_mutex_unlock(sync_t *);
#define OK 0x01000000u
#define ABORTED 0x0b000000u
enum { CONTROL = 1, BULK_IN, BULK_OUT };
struct usbd_connection { int s; }; struct usbd_device { int x; }; struct usbd_desc_node { int iface, alt; }; struct usbd_pipe { int kind; };
struct usbd_urb { u32 flags; u8 *data; u32 len, status, actual; u16 request; usbd_done func; void *arg; };

static struct usbd_connection g_c = { -1 };
static struct usbd_device g_d;
static struct usbd_desc_node g_root, g_node[2][2] = { { { 0, 0 }, { 0, 1 } }, { { 1, 0 }, { 1, 1 } } };
static struct usbd_pipe g_ctl = { CONTROL }, g_bin = { BULK_IN }, g_bout = { BULK_OUT };
static u8 DEV[18] = { 18, 1, 0, 2, 0xef, 2, 1, 64, 0x6b, 0x1d, 4, 1, 0, 1, 1, 2, 3, 1 };
static u8 CFG[9] = { 9, 2, 0, 0, 2, 1, 0, 0xc0, 0 };
static u8 IFC[2][2][9] = { { { 9, 4, 0, 0, 0, 2, 0x0d, 0, 0 }, { 0 } }, { { 9, 4, 1, 0, 0, 0x0a, 0, 1, 0 }, { 9, 4, 1, 1, 2, 0x0a, 0, 1, 0 } } };
static u8 EP[2][7] = { { 7, 5, 0x81, 2, 0, 2, 0 }, { 7, 5, 0x01, 2, 0, 2, 0 } };
static u8 ETH[13] = { 13, 0x24, 0x0f, 5, 0, 0, 0, 0, 0xea, 5, 0, 0, 0 };
static usbd_connect_parm g_parm; static usbd_funcs g_funcs;
static sync_t g_m;
static struct usbd_urb *g_wait;      /* the read nbt_carplay waits with */
static u8 g_in[65536]; static unsigned g_inn, g_seq;
static int g_lost;

static void p16(u8 *p, unsigned v) { p[0] = (u8)v; p[1] = (u8)(v >> 8); }
static void p32(u8 *p, u32 v) { p16(p, v & 0xffff); p16(p + 2, v >> 16); }
static unsigned g16(const u8 *p) { return p[0] | (unsigned)p[1] << 8; }

static usbd_instance instance(u32 iface)
{
    usbd_instance i;
    memset(&i, 0, sizeof i);
    i.path = 9; i.devno = 99; i.generation = 1; i.config = 1; i.iface = iface;
    i.ident.vendor = 0x1d6b; i.ident.device = 0x0104; i.ident.dclass = iface ? 0x0a : 2; i.ident.subclass = iface ? 0 : 0x0d; i.ident.protocol = iface;
    return i;
}
/* with g_m held: whole frames received so far into the waiting read, as one NTB16 block */
static struct usbd_urb *fill(void)
{
    struct usbd_urb *u = g_wait;
    unsigned at = 0, n = 0, i, data, max;
    u8 *b;
    if (!u || g_inn < 2) return 0;
    max = u->len < 16384 ? u->len : 16384;
    data = 12 + 8 + 4 * 33;
    for (; n < 32 && at + 2 <= g_inn; ++n) {
        unsigned l = (unsigned)g_in[at] << 8 | g_in[at + 1];
        if (at + 2 + l > g_inn || ((data + 3) & ~3u) + l > max) break;
        data = ((data + 3) & ~3u) + l; at += 2 + l;
    }
    if (!n) return 0;
    b = u->data; memset(b, 0, 12 + 8 + 4 * 33);
    p32(b, 0x484d434e); p16(b + 4, 12); p16(b + 6, g_seq++ & 0xffff); p16(b + 10, 12);
    p32(b + 12, 0x304d434e); p16(b + 16, 8 + 4 * (n + 1));
    data = 12 + 8 + 4 * 33; at = 0;
    for (i = 0; i < n; ++i) {
        unsigned l = (unsigned)g_in[at] << 8 | g_in[at + 1];
        data = (data + 3) & ~3u;
        memcpy(b + data, g_in + at + 2, l); p16(b + 20 + 4 * i, data); p16(b + 22 + 4 * i, l);
        data += l; at += 2 + l;
    }
    p16(b + 8, data);
    memmove(g_in, g_in + at, g_inn - at); g_inn -= at;
    u->status = OK; u->actual = data; g_wait = 0;
    return u;
}
static void *reader(void *x)
{
    (void)x;
    for (;;) {
        struct usbd_urb *u; int r; unsigned room;
        static u8 t[16384];
        pthread_mutex_lock(&g_m); room = sizeof g_in - g_inn; pthread_mutex_unlock(&g_m);
        if (room < sizeof t) { delay(1); continue; }
        r = recv(g_c.s, t, sizeof t, 0);
        if (r <= 0) break;
        pthread_mutex_lock(&g_m); memcpy(g_in + g_inn, t, (unsigned)r); g_inn += (unsigned)r; u = fill(); pthread_mutex_unlock(&g_m);
        if (u && u->func) u->func(u, &g_bin, u->arg);
    }
    printf("usbshim: the Wi-Fi program ended\n"); fflush(0);
    g_lost = 1;
    { usbd_instance i = instance(1); if (g_funcs.removal) g_funcs.removal(&g_c, &i); }
    return 0;
}
int usbd_connect(usbd_connect_parm *parm, struct usbd_connection **c)
{
    /* sockaddr_in as BSD: length, family, port, address */
    static const u8 to[16] = { 16, 2, 7199 >> 8, 7199 & 255, 127, 0, 0, 1 };
    int s, t, one = 1, rc = -1;
    u32 k;
    if (parm->ident && (parm->ident->vendor != 0x1d6b && parm->ident->vendor != USBD_ANY)) return 19;
    s = socket(2, 1, 0);
    for (t = 0; t < 50 && s >= 0 && (rc = connect(s, to, 16)) < 0; ++t) { close(s); delay(200); s = socket(2, 1, 0); }
    if (s < 0 || rc < 0) { printf("usbshim: carlink does not answer: %s\n", strerror(*__get_errno_ptr())); fflush(0); return 19; }
    setsockopt(s, 6, 1, &one, sizeof one);
    g_parm = *parm; g_funcs = *parm->funcs; g_c.s = s; g_inn = 0; g_lost = 0;
    pthread_mutex_init(&g_m, 0);
    if (pthread_create(0, 0, reader, 0)) return 12;
    for (k = 0; k < 2; ++k) { usbd_instance i = instance(k); if (g_funcs.insertion) g_funcs.insertion(&g_c, &i); }
    *c = &g_c;
    return 0;
}
int usbd_disconnect(struct usbd_connection *c) { (void)c; g_funcs.removal = 0; if (g_c.s >= 0) close(g_c.s); g_c.s = -1; return 0; }
int usbd_attach(struct usbd_connection *c, usbd_instance *i, u32 x, struct usbd_device **d) { (void)c; (void)i; (void)x; *d = &g_d; return 0; }
int usbd_detach(struct usbd_device *d) { (void)d; return 0; }
void *usbd_parse_descriptors(struct usbd_device *d, struct usbd_desc_node *n, u32 type, int k, struct usbd_desc_node **out)
{
    (void)d;
    if (out) *out = &g_root;
    if (type == USB_DESC_DEVICE) return k ? 0 : DEV;
    if (type == USB_DESC_ENDPOINT && n == &g_node[1][1] && k < 2) return EP[k];
    if (type == 0x24 && n == &g_node[0][0] && !k) return ETH;
    return 0;
}
void *usbd_configuration_descriptor(struct usbd_device *d, u8 cfg, struct usbd_desc_node **n) { (void)d; if (n) *n = &g_root; return cfg == 1 ? CFG : 0; }
void *usbd_interface_descriptor(struct usbd_device *d, u8 cfg, u8 i, u8 a, struct usbd_desc_node **n)
{
    (void)d;
    if (cfg != 1 || i > 1 || a > 1 || !IFC[i][a][0]) return 0;
    if (n) *n = &g_node[i][a];
    return IFC[i][a];
}
char *usbd_string(struct usbd_device *d, u8 i, int l) { static char m[] = "024E42540001"; (void)d; (void)l; return i == 5 ? m : 0; }
int usbd_select_interface(struct usbd_device *d, u8 i, u8 a) { (void)d; (void)i; (void)a; return 0; }
int usbd_select_config(struct usbd_device *d, u8 c) { (void)d; (void)c; return 0; }
int usbd_open_pipe(struct usbd_device *d, void *desc, struct usbd_pipe **p)
{ (void)d; *p = desc == EP[0] ? &g_bin : desc == EP[1] ? &g_bout : desc == DEV ? &g_ctl : 0; return *p ? 0 : 22; }
int usbd_close_pipe(struct usbd_pipe *p) { (void)p; return 0; }
struct usbd_urb *usbd_alloc_urb(struct usbd_urb *l) { (void)l; return calloc(1, sizeof(struct usbd_urb)); }
int usbd_free_urb(struct usbd_urb *u) { free(u); return 0; }
void *usbd_alloc(u32 n) { return malloc(n); }
void usbd_free(void *p) { free(p); }
static int setup(struct usbd_urb *u, u32 f, void *d, u32 n) { u->flags = f; u->data = d; u->len = n; u->status = 0; u->actual = 0; return 0; }
int usbd_setup_vendor(struct usbd_urb *u, u32 f, u16 req, u16 rt, u16 v, u16 i, void *d, u32 n) { (void)rt; (void)v; (void)i; u->request = req; return setup(u, f, d, n); }
int usbd_setup_bulk(struct usbd_urb *u, u32 f, void *d, u32 n) { return setup(u, f, d, n); }
int usbd_setup_interrupt(struct usbd_urb *u, u32 f, void *d, u32 n) { return setup(u, f, d, n); }
static int all(const u8 *b, unsigned n) { while (n) { int r = send(g_c.s, b, n, 0); if (r <= 0) return -1; b += r; n -= (unsigned)r; } return 0; }
static int frames_out(const u8 *b, unsigned n)
{
    unsigned ndp, e, len;
    if (n < 28 || b[0] != 'N') return -1;
    ndp = g16(b + 10);
    if (ndp + 12 > n) return -1;
    len = g16(b + ndp + 4);
    for (e = ndp + 8; e + 4 <= ndp + len && e + 4 <= n; e += 4) {
        static u8 f[2 + 2048];
        unsigned at = g16(b + e), l = g16(b + e + 2);
        if (!at || !l) break;
        if (at + l > n || l > 2048) return -1;
        f[0] = (u8)(l >> 8); f[1] = (u8)l; memcpy(f + 2, b + at, l);
        if (all(f, 2 + l)) return -1;
    }
    return 0;
}
int usbd_io(struct usbd_urb *u, struct usbd_pipe *p, usbd_done func, void *arg, u32 ms)
{
    (void)ms;
    u->func = func; u->arg = arg;
    if (g_lost) return 19;
    if (p->kind == BULK_IN) {
        struct usbd_urb *r;
        pthread_mutex_lock(&g_m); g_wait = u; r = fill(); pthread_mutex_unlock(&g_m);
        if (r && r->func) r->func(r, p, r->arg);
        return 0;
    }
    u->status = OK; u->actual = u->len;
    if (p->kind == CONTROL && (u->flags & URB_DIR_IN)) {
        memset(u->data, 0, u->len);
        if (u->request == 0x80 && u->len >= 28) {   /* GET_NTB_PARAMETERS: 16 bit format, 16 KiB, alignment 4 */
            static const u8 P[28] = { 28, 0, 1, 0, 0, 0x40, 0, 0, 4, 0, 0, 0, 4, 0, 0, 0, 0, 0x40, 0, 0, 4, 0, 0, 0, 4, 0, 1, 0 };
            memcpy(u->data, P, 28); u->actual = 28;
        }
    }
    if (p->kind == BULK_OUT && frames_out(u->data, u->len)) u->status = ABORTED;
    if (func) func(u, p, arg);
    return 0;
}
int usbd_abort_pipe(struct usbd_pipe *p)
{
    struct usbd_urb *u = 0;
    if (p->kind == BULK_IN) { pthread_mutex_lock(&g_m); u = g_wait; g_wait = 0; pthread_mutex_unlock(&g_m); }
    if (u) { u->status = ABORTED; u->actual = 0; if (u->func) u->func(u, p, u->arg); }
    return 0;
}
int usbd_urb_status(struct usbd_urb *u, u32 *s, u32 *n) { if (s) *s = u->status; if (n) *n = u->actual; return 0; }
