/* aashim: a stand-in for libusbdi.so.2, for oneplus_native only (wireless Android Auto).
 * It shows one USB device, an Android phone already in accessory mode (18d1:2d00), with one interface and two bulk
 * endpoints, and carries the bytes of those endpoints over a local TCP connection (127.0.0.1:7277 by default) to our
 * Wi-Fi program, which relays them to the phone's Android Auto "head unit server" (phone port 5277).
 * Android Auto over USB and over TCP is the same stream of frames, so nothing is translated: each bulk read gets one
 * whole frame (as a USB transfer from the phone would), each bulk write is sent as it is.
 * Nothing here touches real USB. oneplus_native finds it only through its own LD_LIBRARY_PATH (set by our wrapper).
 * Environment: NBT_AA_WIFI_PORT (7277), NBT_AA_BUS / NBT_AA_DEV (9 / 1: what native_service passes from our usb list). */
#include "../wifi/usbdi.h"
typedef unsigned size_t;
void *memcpy(void *, const void *, size_t); void *memset(void *, int, size_t); void *memmove(void *, const void *, size_t);
void *malloc(size_t); void *calloc(size_t, size_t); void free(void *); int printf(const char *, ...); int fflush(void *);
char *getenv(const char *); int atoi(const char *);
int socket(int, int, int); int connect(int, const void *, unsigned); int recv(int, void *, size_t, int); int send(int, const void *, size_t, int);
int setsockopt(int, int, int, const void *, unsigned); int close(int); unsigned delay(unsigned); char *strerror(int); int *__get_errno_ptr(void);
typedef struct { int count; unsigned owner; } sync_t;
int pthread_create(int *, const void *, void *(*)(void *), void *);
int pthread_mutex_init(sync_t *, const void *); int pthread_mutex_lock(sync_t *); int pthread_mutex_unlock(sync_t *);
#define OK 0x01000000u
#define ABORTED 0x0b000000u
#define GONE 0x0e000000u
enum { CONTROL = 1, BULK_IN, BULK_OUT };
struct usbd_connection { int s; }; struct usbd_device { int x; }; struct usbd_desc_node { int what; }; struct usbd_pipe { int kind; };
struct usbd_urb { u32 flags; u8 *data; u32 len, status, actual; u16 request; usbd_done func; void *arg; };

static struct usbd_connection g_c = { -1 };
static struct usbd_device g_d;
static struct usbd_desc_node g_root, g_ifc;
static struct usbd_pipe g_ctl = { CONTROL }, g_bin = { BULK_IN }, g_bout = { BULK_OUT };
/* device: USB 2.0, class per interface, ep0 64, 18d1:2d00, bcdDevice 1.00, strings 1 2 3, one configuration */
static u8 DEV[18] = { 18, 1, 0, 2, 0, 0, 0, 64, 0xd1, 0x18, 0x00, 0x2d, 0, 1, 1, 2, 3, 1 };
static u8 CFG[9] = { 9, 2, 32, 0, 1, 1, 0, 0x80, 250 };
static u8 IFC[9] = { 9, 4, 0, 0, 2, 0xff, 0xff, 0, 0 };
static u8 EP[2][7] = { { 7, 5, 0x81, 2, 0, 2, 0 }, { 7, 5, 0x01, 2, 0, 2, 0 } };
static usbd_connect_parm g_parm; static usbd_funcs g_funcs;
static sync_t g_m;
static struct usbd_urb *g_wait;      /* the read oneplus_native waits with */
static u8 g_in[262144]; static unsigned g_inn;
static int g_lost;
static unsigned g_bus = 9, g_dev = 1, g_product = 0x2d00;

static usbd_instance instance(void)
{
    usbd_instance i;
    memset(&i, 0, sizeof i);
    i.path = (u8)g_bus; i.devno = (u8)g_dev; i.generation = 1; i.config = 1; i.iface = 0;
    i.ident.vendor = 0x18d1; i.ident.device = g_product; i.ident.dclass = 0xff; i.ident.subclass = 0xff; i.ident.protocol = 0;
    return i;
}
/* bytes of the first whole Android Auto frame waiting, 0 if none yet: channel, flags, length (2, high byte first) and,
 * on the first fragment of a split message (flags: first set, last not), 4 more bytes with the whole size */
static unsigned frame_len(void)
{
    unsigned head, n;
    if (g_inn < 4) return 0;
    head = (g_in[1] & 3) == 1 ? 8 : 4;
    n = head + ((unsigned)g_in[2] << 8 | g_in[3]);
    return g_inn >= n ? n : 0;
}
/* with g_m held: one frame into the waiting read (or as much of it as fits) */
static struct usbd_urb *fill(void)
{
    struct usbd_urb *u = g_wait;
    unsigned n = frame_len();
    if (!u || !n) return 0;
    if (n > u->len) n = u->len;
    memcpy(u->data, g_in, n);
    memmove(g_in, g_in + n, g_inn - n); g_inn -= n;
    u->status = OK; u->actual = n; g_wait = 0;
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
    printf("aashim: the Wi-Fi side ended\n"); fflush(0);
    g_lost = 1;
    {   /* the read that waits learns it at once, and the device is gone */
        struct usbd_urb *u; usbd_instance i = instance();
        pthread_mutex_lock(&g_m); u = g_wait; g_wait = 0; pthread_mutex_unlock(&g_m);
        if (u) { u->status = GONE; u->actual = 0; if (u->func) u->func(u, &g_bin, u->arg); }
        if (g_funcs.removal) g_funcs.removal(&g_c, &i);
    }
    return 0;
}
static unsigned env(const char *k, unsigned d) { char *v = getenv(k); return v && *v ? (unsigned)atoi(v) : d; }
int usbd_connect(usbd_connect_parm *parm, struct usbd_connection **c)
{
    static u8 to[16] = { 16, 2, 0, 0, 127, 0, 0, 1 };   /* sockaddr_in as BSD: length, family, port, address */
    unsigned port = env("NBT_AA_WIFI_PORT", 7277);
    int s, t, one = 1, rc = -1;
    if (parm->ident && parm->ident->vendor != 0x18d1 && parm->ident->vendor != USBD_ANY) return 19;
    g_bus = env("NBT_AA_BUS", 9); g_dev = env("NBT_AA_DEV", 1);
    if (parm->ident && (parm->ident->device == 0x2d00 || parm->ident->device == 0x2d01)) g_product = parm->ident->device;
    DEV[10] = (u8)g_product; DEV[11] = (u8)(g_product >> 8);
    to[2] = (u8)(port >> 8); to[3] = (u8)port;
    s = socket(2, 1, 0);
    for (t = 0; t < 50 && s >= 0 && (rc = connect(s, to, 16)) < 0; ++t) { close(s); delay(200); s = socket(2, 1, 0); }
    if (s < 0 || rc < 0) { printf("aashim: the Wi-Fi side does not answer on port %u: %s\n", port, strerror(*__get_errno_ptr())); fflush(0); return 19; }
    setsockopt(s, 6, 1, &one, sizeof one);   /* TCP_NODELAY */
    g_parm = *parm; if (parm->funcs) g_funcs = *parm->funcs; g_c.s = s; g_inn = 0; g_lost = 0;
    pthread_mutex_init(&g_m, 0);
    if (pthread_create(0, 0, reader, 0)) return 12;
    printf("aashim: connected to port %u, device %04x:%04x on bus %u device %u\n", port, 0x18d1, g_product, g_bus, g_dev); fflush(0);
    { usbd_instance i = instance(); if (g_funcs.insertion) g_funcs.insertion(&g_c, &i); }
    *c = &g_c;
    return 0;
}
int usbd_disconnect(struct usbd_connection *c) { (void)c; g_funcs.removal = 0; if (g_c.s >= 0) close(g_c.s); g_c.s = -1; return 0; }
int usbd_attach(struct usbd_connection *c, usbd_instance *i, u32 x, struct usbd_device **d) { (void)c; (void)x; if (i && (i->path != g_bus || i->devno != g_dev)) return 19; *d = &g_d; return 0; }
int usbd_detach(struct usbd_device *d) { (void)d; return 0; }
void *usbd_parse_descriptors(struct usbd_device *d, struct usbd_desc_node *n, u32 type, int k, struct usbd_desc_node **out)
{
    (void)d;
    if (out) *out = &g_root;
    if (type == USB_DESC_DEVICE) return k ? 0 : DEV;
    if (type == 2) return k ? 0 : CFG;
    if (type == 4) { if (out) *out = &g_ifc; return k ? 0 : IFC; }
    if (type == USB_DESC_ENDPOINT && (n == &g_ifc || n == 0) && k >= 0 && k < 2) return EP[k];
    return 0;
}
void *usbd_configuration_descriptor(struct usbd_device *d, u8 cfg, struct usbd_desc_node **n) { (void)d; if (n) *n = &g_root; return cfg == 1 ? CFG : 0; }
void *usbd_interface_descriptor(struct usbd_device *d, u8 cfg, u8 i, u8 a, struct usbd_desc_node **n)
{
    (void)d;
    if (cfg != 1 || i || a) return 0;
    if (n) *n = &g_ifc;
    return IFC;
}
char *usbd_string(struct usbd_device *d, u8 i, int l)
{
    static char m[] = "Google", p[] = "Android", s[] = "NBTWIFIAA";
    (void)d; (void)l;
    return i == 1 ? m : i == 2 ? p : i == 3 ? s : 0;
}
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
        if (u->request == 51 && u->len >= 2) { u->data[0] = 2; u->actual = 2; }   /* AOA: get protocol -> version 2 */
    }
    if (p->kind == BULK_OUT && all(u->data, u->len)) { u->status = GONE; u->actual = 0; }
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
