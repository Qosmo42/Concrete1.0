#ifndef HCI_USB_H
#define HCI_USB_H
struct rtw_dev; struct rtw_chip_info;
struct rtw_dev *hci_usb_open(const struct rtw_chip_info *chip);
void hci_usb_close(void);
int hci_usb_poll(struct rtw_dev *d, unsigned timeout_ms);   /* frames handled, negative: USB error */
int hci_usb_room(void);   /* free places for frames on their way to the adapter */
#endif
