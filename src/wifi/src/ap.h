/* A small WPA2-PSK access point on top of the rtw88 driver. */
#ifndef AP_H
#define AP_H
struct rtw_dev; struct sk_buff;
int ap_start(struct rtw_dev *d, const char *ssid, const char *pass, int channel);
void ap_stop(struct rtw_dev *d);
void ap_receive(struct rtw_dev *d, struct sk_buff *skb);   /* one received 802.11 frame without its FCS; stays the caller's */
void ap_send(struct rtw_dev *d, const unsigned char *eth, unsigned len);   /* Ethernet frame to a joined station */
/* provided by the user of ap.c; aid is the number in "station 1 joined" */
void ap_on_join(struct rtw_dev *d, const unsigned char *mac, int aid);
void ap_on_leave(struct rtw_dev *d, const unsigned char *mac, int aid, const char *why);   /* only one that had joined */
void ap_on_frame(struct rtw_dev *d, const unsigned char *eth, unsigned len);
void ap_rates(char *b, unsigned n);   /* what stations sent at which rate since the last call, and our own rate to them */
#endif
