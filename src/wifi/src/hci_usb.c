// SPDX-License-Identifier: BSD-3-Clause
/* The driver's bus layer over usbio.h. After drivers/net/wireless/realtek/rtw88/usb.c,
 * Copyright(c) 2018-2019 Realtek Corporation, reduced to one thread. */
#include "main.h"
#include "debug.h"
#include "mac.h"
#include "reg.h"
#include "tx.h"
#include "rx.h"
#include "fw.h"
#include "usb.h"
#include "usbio.h"
#include "hci_usb.h"

static struct usbio_info g_info;
static struct usb_device g_udev;
static unsigned g_errors;
static bool g_wait;   /* NBTWIFI_SYNC: every frame waits, as before 2026-12-12 (to compare) */

static u32 rd(u32 addr, unsigned len)
{
    u32 v = 0;
    int r = usbio_reg(1, addr, &v, len);
    if (r != (int)len && g_errors++ < 5)
        compat_log("err", "read %04x: %d", addr, r);
    return v;
}
static void wr(u32 addr, u32 v, unsigned len)
{
    int r;
    if (addr > 0xffff) { compat_log("err", "write to impossible address %08x", addr); return; }
    r = usbio_reg(0, addr, &v, len);
    if (r != (int)len && g_errors++ < 5)
        compat_log("err", "write %04x: %d", addr, r);
    if (getenv("NBTWIFI_TRACE")) {   /* which write switches the MAC off? */
        static u16 last; static unsigned n; u16 cr = 0;
        ++n;
        usbio_reg(1, 0x100, &cr, 2);
        if ((cr == 0xeaea) != (last == 0xeaea)) compat_log("trace", "write %u: %04x = %x (%u) -> CR %04x", n, addr, v, len, cr);
        last = cr;
    }
}
static u8 r8(struct rtw_dev *d, u32 a) { return (u8)rd(a, 1); }
static u16 r16(struct rtw_dev *d, u32 a) { return (u16)rd(a, 2); }
static u32 r32(struct rtw_dev *d, u32 a) { return rd(a, 4); }
static void w8(struct rtw_dev *d, u32 a, u8 v) { wr(a, v, 1); }
static void w16(struct rtw_dev *d, u32 a, u16 v) { wr(a, v, 2); }
static void w32(struct rtw_dev *d, u32 a, u32 v) { wr(a, v, 4); }

static int pipe_of(struct rtw_dev *d, u8 qsel)
{
    const struct rtw_rqpn *q = &d->chip->rqpn_table[g_info.n_out];
    enum rtw_dma_mapping m;
    int i;
    switch (qsel) {
    case TX_DESC_QSEL_TID0: case TX_DESC_QSEL_TID3: m = q->dma_map_be; break;
    case TX_DESC_QSEL_TID1: case TX_DESC_QSEL_TID2: m = q->dma_map_bk; break;
    case TX_DESC_QSEL_TID4: case TX_DESC_QSEL_TID5: m = q->dma_map_vi; break;
    case TX_DESC_QSEL_TID6: case TX_DESC_QSEL_TID7: m = q->dma_map_vo; break;
    case TX_DESC_QSEL_MGMT: m = q->dma_map_mg; break;
    default: m = q->dma_map_hi; break;
    }
    i = m == RTW_DMA_MAPPING_HIGH ? 0 : m == RTW_DMA_MAPPING_NORMAL ? 1 : m == RTW_DMA_MAPPING_LOW ? 2 : 3;
    return g_info.out[i < g_info.n_out ? i : 0];
}
/* wait: the frame must be in the adapter when this returns (beacon pages, commands); others are only queued */
static int send(struct rtw_dev *d, struct rtw_tx_pkt_info *p, struct sk_buff *skb, bool wait)
{
    int r;
    skb_push(skb, d->chip->tx_pkt_desc_sz);
    memset(skb->data, 0, d->chip->tx_pkt_desc_sz);
    rtw_tx_fill_tx_desc(d, p, skb);
    rtw_tx_fill_txdesc_checksum(d, p, skb->data);
    if (!wait && !g_wait) {
        unsigned char ep = (unsigned char)pipe_of(d, p->qsel);
        r = usbio_out_queue(ep, skb->data, skb->len);
        if (r == 1 && usbio_out_wait(1, 1000)) r = usbio_out_queue(ep, skb->data, skb->len);
        if (r && g_errors++ < 5) compat_log("err", "send not queued");
        return r ? -EIO : 0;
    }
    r = usbio_out((unsigned char)pipe_of(d, p->qsel), skb->data, skb->len);
    r = r == (int)skb->len ? 0 : -EIO;
    if (r && g_errors++ < 5)
        compat_log("err", "send failed");
    return r;
}
static int send_buf(struct rtw_dev *d, struct rtw_tx_pkt_info *p, u8 *buf, u32 size)
{
    struct sk_buff *skb = dev_alloc_skb(d->chip->tx_pkt_desc_sz + size);
    int r;
    if (!skb) return -ENOMEM;
    skb_reserve(skb, d->chip->tx_pkt_desc_sz);
    skb_put_data(skb, buf, size);
    r = send(d, p, skb, true);
    dev_kfree_skb(skb);
    return r;
}
static int rsvd_page(struct rtw_dev *d, u8 *buf, u32 size)
{
    struct rtw_tx_pkt_info p = { 0 };
    p.tx_pkt_size = size; p.qsel = TX_DESC_QSEL_BEACON; p.offset = d->chip->tx_pkt_desc_sz; p.ls = true;
    return send_buf(d, &p, buf, size);
}
static int h2c(struct rtw_dev *d, u8 *buf, u32 size)
{
    struct rtw_tx_pkt_info p = { 0 };
    p.tx_pkt_size = size; p.qsel = TX_DESC_QSEL_H2C;
    return send_buf(d, &p, buf, size);
}
static int tx_write(struct rtw_dev *d, struct rtw_tx_pkt_info *p, struct sk_buff *skb)
{
    int r;
    __le16 fc = ((struct ieee80211_hdr *)skb->data)->frame_control;
    p->qsel = ieee80211_is_mgmt(fc) || ieee80211_is_ctl(fc) ? TX_DESC_QSEL_MGMT :
              (((struct ieee80211_hdr *)skb->data)->addr1[0] & 1) ? TX_DESC_QSEL_HIGH : skb->priority & 7;
    r = send(d, p, skb, false);
    if (!r) dev_kfree_skb(skb);   /* on an error the caller frees it */
    return r;
}
static void nothing(struct rtw_dev *d) { (void)d; }
static int zero(struct rtw_dev *d) { (void)d; return 0; }
static void ps(struct rtw_dev *d, bool e) { (void)d; (void)e; }
static void flush(struct rtw_dev *d, u32 q, bool x) { (void)d; (void)q; (void)x; usbio_out_wait(USBIO_TXQ, 300); }   /* e.g. before a key goes */
int hci_usb_room(void) { return usbio_out_room(); }
static void interface_cfg(struct rtw_dev *d)
{
    u8 v = BIT_DMA_BURST_CNT | BIT_DMA_MODE;
    u8p_replace_bits(&v, g_info.high_speed ? BIT_DMA_BURST_SIZE_512 : BIT_DMA_BURST_SIZE_64, BIT_DMA_BURST_SIZE);
    rtw_write8(d, REG_RXDMA_MODE, v);
    rtw_write16_set(d, REG_TXDMA_OFFSET_CHK, BIT_DROP_DATA_EN);
}
static void rx_agg(struct rtw_dev *d, bool enable)
{
    rtw_write16(d, REG_RXDMA_AGG_PG_TH, (u16)(u16_encode_bits(enable ? 5 : 0, BIT_RXDMA_AGG_PG_TH) |
                                             u16_encode_bits(enable ? 0x20 : 1, BIT_DMA_AGG_TO_V1)));
    rtw_write8_set(d, REG_TXDMA_PQ_MAP, BIT_RXDMA_AGG_EN);
}
static const struct rtw_hci_ops ops = {
    .tx_write = tx_write, .tx_kick_off = nothing, .flush_queues = flush, .setup = zero, .start = zero, .stop = nothing,
    .deep_ps = ps, .link_ps = ps, .interface_cfg = interface_cfg, .dynamic_rx_agg = rx_agg,
    .write_data_rsvd_page = rsvd_page, .write_data_h2c = h2c,
    .read8 = r8, .read16 = r16, .read32 = r32, .write8 = w8, .write16 = w16, .write32 = w32,
};

struct rtw_dev *hci_usb_open(const struct rtw_chip_info *chip)
{
    struct ieee80211_hw *hw = calloc(1, sizeof(*hw));
    struct rtw_dev *d = calloc(1, sizeof(*d) + sizeof(struct rtw_usb));
    static struct device dev;
    g_wait = !!getenv("NBTWIFI_SYNC");
    if (usbio_open(&g_info) || g_info.n_out < 2) { compat_log("err", "adapter not found or busy"); return NULL; }
    hw->wiphy = calloc(1, sizeof(*hw->wiphy));
    hw->wiphy->priv = hw;
    hw->priv = d;
    d->hw = hw; d->dev = &dev; d->chip = chip; d->hci.ops = &ops; d->hci.type = RTW_HCI_TYPE_USB;
    d->hci.bulkout_num = (u8)g_info.n_out;
    g_udev.speed = g_info.high_speed ? USB_SPEED_HIGH : USB_SPEED_FULL;
    rtw_get_usb_priv(d)->rtwdev = d;
    rtw_get_usb_priv(d)->udev = &g_udev;
    return d;
}
void hci_usb_close(void) { usbio_close(); }

int hci_usb_poll(struct rtw_dev *d, unsigned timeout_ms)
{
    static u8 buf[32768] __aligned(16);
    struct ieee80211_rx_status st;
    struct rtw_rx_pkt_stat ps;
    u32 desc = d->chip->rx_pkt_desc_sz, off, len, max = desc + PHY_STATUS_SIZE * 8 + 11454;
    int n = usbio_in(buf, sizeof(buf), timeout_ms), pos = 0, count = 0;
    if (n < 0) return n;
    while (pos + (int)desc < n) {
        struct sk_buff *skb;
        memset(&st, 0, sizeof(st));
        rtw_rx_query_rx_desc(d, buf + pos, &ps, &st);
        off = desc + ps.drv_info_sz + ps.shift;
        len = ps.pkt_len + off;
        if (len > max || pos + (int)len > n) break;
        skb = dev_alloc_skb(len);
        if (!skb) break;
        skb_put_data(skb, buf + pos, len);
        if (ps.is_c2h) {
            rtw_fw_c2h_cmd_rx_irqsafe(d, off, skb);
        } else {
            skb_pull(skb, off);
            rtw_update_rx_freq_for_invalid(d, skb, &st, &ps);
            rtw_rx_stats(d, ps.vif, skb);
            memcpy(skb->cb, &st, sizeof(st));
            ieee80211_rx_irqsafe(d->hw, skb);
        }
        pos += (int)round_up(len, 8);
        ++count;
    }
    return count;
}
