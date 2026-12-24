#ifndef TESTNET_H
#define TESTNET_H
#include <stdbool.h>
struct rtw_dev;
extern bool testnet_quiet;   /* only addresses, ARP and answers to ping; no measuring */
/* for measurements: sees every frame and every turn of the loop; not used here */
extern void (*testnet_hook)(struct rtw_dev *d, const unsigned char *eth, unsigned len);
extern void (*testnet_hook_poll)(void);
void testnet_poll(struct rtw_dev *d);
void testnet_join(struct rtw_dev *d, const unsigned char *mac);
void testnet_frame(struct rtw_dev *d, const unsigned char *eth, unsigned len);
#endif
