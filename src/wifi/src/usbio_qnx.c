/* usbio.h with QNX 6.5's USB client library. Four reads are always queued, so nothing is lost between two polls. */
#include <stdio.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include "../usbdi.h"
#include "usbio.h"
typedef struct { int count; unsigned owner; } sem_t;   /* sync_t */
int sem_init(sem_t *, int, unsigned); int sem_post(sem_t *); int sem_timedwait_monotonic(sem_t *, const struct timespec *);
#define N_IN 4
#define IN_SIZE 32768
#define OUT_SIZE 16384
#define FOREVER 0xffffffffu

struct xfer { struct usbd_urb *urb; unsigned char *buf; volatile int done; u32 status, got; sem_t *sem; int pipe, counted; unsigned long long at; volatile unsigned long long end; };
static struct usbd_connection *g_conn;
static struct usbd_device *g_dev;
static struct usbd_pipe *g_ctl, *g_in, *g_out[4];
static unsigned char g_out_ep[4];
static int g_n_out;
static struct usbd_urb *g_ctl_urb;
static unsigned char *g_ctl_buf;
static struct xfer g_rx[N_IN], g_tx;
#define TXQ_SIZE 4096
static struct xfer g_txq[USBIO_TXQ];
static unsigned long long g_moved[4];   /* when the endpoint last finished something, or began after a rest */
unsigned usbio_tx_bad, usbio_rx_bad, usbio_tx_full, usbio_tx_longest, usbio_tx_seen;
static unsigned g_head;
static sem_t g_rx_sem, g_tx_sem, g_txq_sem;
static volatile int g_have, g_gone;
static usbd_instance g_inst;

static void inserted(struct usbd_connection *c, usbd_instance *i) { (void)c; if (!g_have) { g_inst = *i; g_have = 1; } }
static void removed(struct usbd_connection *c, usbd_instance *i) { (void)c; if (i->devno == g_inst.devno && i->path == g_inst.path) g_gone = 1; }
static unsigned long long now_ms(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return (unsigned long long)t.tv_sec * 1000 + (unsigned)(t.tv_nsec / 1000000); }
static void done(struct usbd_urb *urb, struct usbd_pipe *pipe, void *arg)
{
    struct xfer *x = arg;
    (void)pipe;
    usbd_urb_status(urb, &x->status, &x->got);
    x->end = now_ms();   /* in the USB library's thread: the real end, whatever the main loop does */
    __sync_synchronize();
    x->done = 1;
    sem_post(x->sem);
}
static int wait_done(struct xfer *x, unsigned ms)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    t.tv_sec += (int)(ms / 1000);
    t.tv_nsec += (long)(ms % 1000) * 1000000;
    if (t.tv_nsec >= 1000000000) { t.tv_nsec -= 1000000000; ++t.tv_sec; }
    while (!x->done)
        if (sem_timedwait_monotonic(x->sem, &t)) break;
    return x->done;
}
static int queue_in(struct xfer *x)
{
    x->done = 0;
    usbd_setup_bulk(x->urb, URB_DIR_IN | URB_SHORT_XFER_OK, x->buf, IN_SIZE);
    return usbd_io(x->urb, g_in, done, x, FOREVER);
}
static int fail(const char *what, int rc) { printf("usb: %s: %s\n", what, rc > 0 ? strerror(rc) : "failed"); usbio_close(); return -1; }

int usbio_open(struct usbio_info *info)
{
    static usbd_ident ident = { 0x2357, 0x011e, USBD_ANY, USBD_ANY, USBD_ANY };
    static usbd_funcs funcs = { 3, inserted, removed, 0 };
    static usbd_connect_parm parm;
    struct usbd_desc_node *node, *ep_node;
    unsigned char *e;
    void *dd;
    int i, rc, again;
    memset(info, 0, sizeof(*info));
    sem_init(&g_rx_sem, 0, 0);
    sem_init(&g_tx_sem, 0, 0);
    sem_init(&g_txq_sem, 0, 0);
    parm.vusb = 0x0110; parm.vusbd = 0x0101; parm.ident = &ident; parm.funcs = &funcs; parm.connect_wait = 1;
    rc = usbd_connect(&parm, &g_conn);
    if (rc) { g_conn = 0; return fail("connect", rc); }
    for (i = 0; i < 30 && !g_have; ++i) usleep(100000);
    if (!g_have) return fail("adapter not plugged in", -1);
    rc = usbd_attach(g_conn, &g_inst, 0, &g_dev);
    if (rc) { g_dev = 0; return fail("attach", rc); }
    dd = usbd_parse_descriptors(g_dev, 0, USB_DESC_DEVICE, 0, &node);
    rc = dd ? usbd_open_pipe(g_dev, dd, &g_ctl) : -1;
    if (rc) return fail("control pipe", rc);
    g_ctl_urb = usbd_alloc_urb(0);
    g_ctl_buf = usbd_alloc(64);
    for (again = 0;; ++again) {
        if (!usbd_interface_descriptor(g_dev, (unsigned char)g_inst.config, (unsigned char)g_inst.iface, 0, &node))
            return fail("interface", -1);
        rc = 0;
        for (i = 0; !rc && (e = usbd_parse_descriptors(g_dev, node, USB_DESC_ENDPOINT, i, &ep_node)) != 0; ++i) {
            if ((e[3] & 3) != 2) continue;   /* bmAttributes: bulk */
            if (e[4] == 0 && (e[5] & 7) == 2) info->high_speed = 1;   /* 512-byte packets */
            if (e[2] & 0x80) { if (!g_in) { rc = usbd_open_pipe(g_dev, e, &g_in); info->in = e[2]; } }
            else if (g_n_out < 4) { rc = usbd_open_pipe(g_dev, e, &g_out[g_n_out]); if (!rc) g_out_ep[g_n_out++] = e[2]; }
        }
        if (!rc || again) break;
        printf("usb: bulk pipe: %s, selecting the interface first\n", strerror(rc));
        while (g_n_out) usbd_close_pipe(g_out[--g_n_out]);
        if (g_in) { usbd_close_pipe(g_in); g_in = 0; }
        usbd_select_interface(g_dev, (unsigned char)g_inst.iface, 0);
    }
    if (rc) return fail("bulk pipe", rc);
    info->n_out = g_n_out;
    memcpy(info->out, g_out_ep, 4);
    g_tx.urb = usbd_alloc_urb(0); g_tx.buf = usbd_alloc(OUT_SIZE); g_tx.sem = &g_tx_sem;
    if (!g_in || !g_n_out || !g_ctl_urb || !g_ctl_buf || !g_tx.urb || !g_tx.buf) return fail("pipes or memory", -1);
    for (i = 0; i < USBIO_TXQ; ++i) {
        g_txq[i].urb = usbd_alloc_urb(0); g_txq[i].buf = usbd_alloc(TXQ_SIZE); g_txq[i].sem = &g_txq_sem; g_txq[i].done = g_txq[i].counted = 1;
        if (!g_txq[i].urb || !g_txq[i].buf) return fail("memory", -1);
    }
    for (i = 0; i < N_IN; ++i) {
        g_rx[i].urb = usbd_alloc_urb(0); g_rx[i].buf = usbd_alloc(IN_SIZE); g_rx[i].sem = &g_rx_sem; g_rx[i].done = 1;
        if (!g_rx[i].urb || !g_rx[i].buf) return fail("memory", -1);
        rc = queue_in(&g_rx[i]);
        if (rc) return fail("read", rc);
    }
    return 0;
}
void usbio_close(void)
{
    int i;
    if (g_in) { usbd_abort_pipe(g_in); for (i = 0; i < N_IN; ++i) if (g_rx[i].urb && !g_rx[i].done) wait_done(&g_rx[i], 500); usbd_close_pipe(g_in); g_in = 0; }
    for (i = 0; i < USBIO_TXQ; ++i) if (g_txq[i].urb && !g_txq[i].done) { usbd_abort_pipe(g_out[g_txq[i].pipe]); wait_done(&g_txq[i], 500); }
    while (g_n_out) usbd_close_pipe(g_out[--g_n_out]);
    if (g_ctl) { usbd_close_pipe(g_ctl); g_ctl = 0; }
    if (g_dev) { usbd_detach(g_dev); g_dev = 0; }
    if (g_conn) { usbd_disconnect(g_conn); g_conn = 0; }   /* buffers go with the process */
}
int usbio_reg(int read, unsigned addr, void *buf, unsigned len)
{
    u32 st = 0, got = 0;
    int rc;
    if (g_gone || len > 64) return -1;
    if (read) memset(g_ctl_buf, 0, len); else memcpy(g_ctl_buf, buf, len);
    usbd_setup_vendor(g_ctl_urb, read ? URB_DIR_IN | URB_SHORT_XFER_OK : URB_DIR_OUT, 5, read ? 0xc0 : 0x40, (u16)addr, 0, g_ctl_buf, len);
    rc = usbd_io(g_ctl_urb, g_ctl, 0, 0, 1000);
    usbd_urb_status(g_ctl_urb, &st, &got);
    if (rc) return -rc;
    if (read) memcpy(buf, g_ctl_buf, len);
    return read ? (int)got : (int)len;
}
int usbio_out(unsigned char ep, const void *buf, unsigned len)
{
    int i, rc;
    for (i = 0; i < g_n_out && g_out_ep[i] != ep; ++i) ;
    if (g_gone || i == g_n_out || len > OUT_SIZE) return -1;
    memcpy(g_tx.buf, buf, len);
    g_tx.done = 0;
    usbd_setup_bulk(g_tx.urb, URB_DIR_OUT, g_tx.buf, len);
    rc = usbd_io(g_tx.urb, g_out[i], done, &g_tx, FOREVER);
    if (rc) { g_tx.done = 1; return -rc; }
    if (!wait_done(&g_tx, 1000)) { usbd_abort_pipe(g_out[i]); wait_done(&g_tx, 1000); return -110; }
    return g_tx.status & 0x0a000000u ? -(int)(g_tx.status >> 24) - 1000 : (int)len;
}
/* counts what ended, and frees an endpoint that moves nothing for a second (as the waiting usbio_out does) */
static void txq_check(void)
{
    unsigned long long now = now_ms();
    int i, p, busy[4] = { 0 };
    for (i = 0; i < USBIO_TXQ; ++i) {
        struct xfer *x = &g_txq[i];
        if (!x->done) { ++busy[x->pipe]; continue; }
        if (x->counted) continue;
        __sync_synchronize();
        x->counted = 1; g_moved[x->pipe] = now; if (x->end - x->at > usbio_tx_longest) usbio_tx_longest = (unsigned)(x->end - x->at);
        if (now - x->at > usbio_tx_seen) usbio_tx_seen = (unsigned)(now - x->at);
        if (x->status & 0x0a000000u && !usbio_tx_bad++) printf("usb: write status %08x\n", x->status);
    }
    for (p = 0; p < g_n_out; ++p)
        if (busy[p] && now - g_moved[p] > 1000) {
            printf("usb: endpoint %02x moved nothing for 1 s, %d frames dropped\n", g_out_ep[p], busy[p]);
            usbd_abort_pipe(g_out[p]); g_moved[p] = now;
        }
}
int usbio_out_room(void)
{
    int i, n = 0;
    txq_check();
    for (i = 0; i < USBIO_TXQ; ++i) n += g_txq[i].done;
    return n;
}
int usbio_out_wait(int room, unsigned ms)
{
    unsigned long long end = now_ms() + ms;
    struct timespec t;
    int n;
    while ((n = usbio_out_room()) < room && !g_gone && now_ms() < end) {
        clock_gettime(CLOCK_MONOTONIC, &t);
        t.tv_nsec += 20000000; if (t.tv_nsec >= 1000000000) { t.tv_nsec -= 1000000000; ++t.tv_sec; }
        sem_timedwait_monotonic(&g_txq_sem, &t);
    }
    return n;
}
int usbio_out_queue(unsigned char ep, const void *buf, unsigned len)
{
    struct xfer *x = 0;
    int i, p, rc, busy = 0;
    for (p = 0; p < g_n_out && g_out_ep[p] != ep; ++p) ;
    if (g_gone || p == g_n_out || len > TXQ_SIZE) return -1;
    txq_check();
    for (i = 0; i < USBIO_TXQ; ++i) { if (g_txq[i].done) { if (!x) x = &g_txq[i]; } else if (g_txq[i].pipe == p) ++busy; }
    if (!x) { ++usbio_tx_full; return 1; }
    memcpy(x->buf, buf, len);
    x->pipe = p; x->status = 0; x->at = now_ms(); x->counted = 0; x->done = 0;
    if (!busy) g_moved[p] = now_ms();
    usbd_setup_bulk(x->urb, URB_DIR_OUT, x->buf, len);
    rc = usbd_io(x->urb, g_out[p], done, x, FOREVER);
    if (rc) { x->done = x->counted = 1; if (!usbio_tx_bad++) printf("usb: write: %s\n", strerror(rc)); return -1; }
    return 0;
}
int usbio_in(void *buf, unsigned len, unsigned timeout_ms)
{
    struct xfer *x = &g_rx[g_head];
    int n, rc;
    static unsigned bad;   /* one after the other: single damaged reads over hours are no reason to stop */
    if (g_gone) return -1;
    if (!wait_done(x, timeout_ms)) return 0;
    n = (int)(x->got < len ? x->got : len);
    memcpy(buf, x->buf, (unsigned)n);
    if (x->status & 0x0a000000u) {   /* ended with an error */
        if (!usbio_rx_bad++) printf("usb: read status %08x\n", x->status);
        ++bad;
        if (bad > 100) return -1;
        usleep(10000);
        n = 0;
    } else bad = 0;
    rc = queue_in(x);
    if (rc) { printf("usb: read: %s\n", strerror(rc)); return -1; }
    g_head = (g_head + 1) % N_IN;
    return n;
}
