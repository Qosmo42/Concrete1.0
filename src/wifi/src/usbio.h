/* Access to the adapter's USB pipes (QNX: usbio_qnx.c). */
#ifndef USBIO_H
#define USBIO_H
struct usbio_info { int high_speed; unsigned char in, out[4]; int n_out; };
int usbio_open(struct usbio_info *info);
void usbio_close(void);
/* vendor request 5; bytes moved or a negative number */
int usbio_reg(int read, unsigned addr, void *buf, unsigned len);
int usbio_out(unsigned char ep, const void *buf, unsigned len);
/* the same without waiting for the adapter: the bytes are copied and sent in order (per endpoint).
 * 0: queued, 1: no free place, negative: the adapter is gone or refuses */
#define USBIO_TXQ 16
int usbio_out_queue(unsigned char ep, const void *buf, unsigned len);
int usbio_out_room(void);                  /* free places, USBIO_TXQ: nothing is on its way */
int usbio_out_wait(int room, unsigned ms); /* waits until that many are free; the free places */
extern unsigned usbio_tx_bad, usbio_rx_bad, usbio_tx_full, usbio_tx_longest;   /* failed sends and reads, times without a free place, longest time from queued to sent (ms) */
extern unsigned usbio_tx_seen;   /* the longest until the program looked again (ms): mostly its own pauses, not USB */
/* received bytes, 0: nothing came within timeout_ms */
int usbio_in(void *buf, unsigned len, unsigned timeout_ms);
#endif
