#ifndef CARLINK_H
#define CARLINK_H
struct rtw_dev;
int carlink_start(struct rtw_dev *d, const char *ssid, const char *pass, int channel, const char *bt);
void carlink_poll(void);
void carlink_join(struct rtw_dev *d, const unsigned char *mac, int aid);
void carlink_leave(struct rtw_dev *d, const unsigned char *mac, int aid, const char *why);
void carlink_frame(struct rtw_dev *d, const unsigned char *eth, unsigned len);
#endif
