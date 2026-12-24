/* usbio_qnx.c without USB: "longest" has to be the real time of a transfer, not a pause of the program */
#include "usbio_qnx.c"
static unsigned wait_us; static struct { struct usbd_urb *u; struct usbd_pipe *p; usbd_done f; void *a; } job; static volatile int have;
#include <pthread.h>
static void *usb(void *x) { for (;;) { if (have) { usleep(wait_us); __sync_synchronize(); have = 0; job.f(job.u, job.p, job.a); } usleep(200); } return 0; }
int sem_init(sem_t*s,int a,unsigned b){return 0;} int sem_post(sem_t*s){return 0;} int sem_timedwait_monotonic(sem_t*s,const struct timespec*t){usleep(1000);return 0;}
int usbd_connect(usbd_connect_parm*a,struct usbd_connection**b){return 1;} int usbd_disconnect(struct usbd_connection*a){return 0;}
int usbd_attach(struct usbd_connection*a,usbd_instance*b,u32 c,struct usbd_device**d){return 1;} int usbd_detach(struct usbd_device*a){return 0;}
void*usbd_parse_descriptors(struct usbd_device*a,struct usbd_desc_node*b,u32 c,int d,struct usbd_desc_node**e){return 0;}
int usbd_open_pipe(struct usbd_device*a,void*b,struct usbd_pipe**c){return 1;} int usbd_close_pipe(struct usbd_pipe*a){return 0;}
struct usbd_urb*usbd_alloc_urb(struct usbd_urb*a){return 0;} int usbd_free_urb(struct usbd_urb*a){return 0;} void*usbd_alloc(u32 a){return 0;} void usbd_free(void*a){}
int usbd_setup_vendor(struct usbd_urb*a,u32 b,u16 c,u16 d,u16 e,u16 f,void*g,u32 h){return 0;} int usbd_setup_bulk(struct usbd_urb*a,u32 b,void*c,u32 d){return 0;}
int usbd_abort_pipe(struct usbd_pipe*a){return 0;} int usbd_select_interface(struct usbd_device*a,u8 b,u8 c){return 0;} void*usbd_interface_descriptor(struct usbd_device*a,u8 b,u8 c,u8 d,struct usbd_desc_node**e){return 0;}
int usbd_io(struct usbd_urb*u,struct usbd_pipe*p,usbd_done f,void*h,u32 t){job.u=u;job.p=p;job.f=f;job.a=h;__sync_synchronize();have=1;return 0;} int usbd_urb_status(struct usbd_urb*a,u32*s,u32*l){*s=0;*l=0;return 0;}
int main(void)
{
    static unsigned char b[16][TXQ_SIZE], f[100]; int i, bad = 0; pthread_t t; pthread_create(&t, 0, usb, 0);
    g_n_out = 1; g_out_ep[0] = 5; for (i = 0; i < 16; ++i) { g_txq[i].buf = b[i]; g_txq[i].sem = &g_txq_sem; g_txq[i].done = g_txq[i].counted = 1; }
#define OK(x, ...) do { int r_ = (x); printf("%s ", r_ ? "  ok  " : "BAD   "); printf(__VA_ARGS__); printf("\n"); bad |= !r_; } while (0)
    wait_us = 1000; usbio_out_queue(5, f, 100); usleep(900000); usbio_out_room();
    OK(usbio_tx_longest < 100, "the frame went out in ~1 ms, the program looked after 900 ms: the USB time is %u ms", usbio_tx_longest);
    OK(usbio_tx_seen >= 850 && usbio_tx_seen < 1200, "the pause of the program is shown separately: %u ms", usbio_tx_seen);
    wait_us = 300000; usbio_out_queue(5, f, 100); for (i = 0; i < 450; ++i) { usleep(1000); usbio_out_room(); }
    OK(usbio_tx_longest >= 280 && usbio_tx_longest < 450, "a USB that is really slow (300 ms) is seen: %u ms", usbio_tx_longest); OK(!usbio_tx_bad && usbio_out_room() == 16, "the queue is empty, no errors");
    printf(bad ? "ERRORS\n" : "ALL GOOD\n"); return bad;
}
