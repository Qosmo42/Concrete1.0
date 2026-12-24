/* Access point: beacon, joining (open authentication, association, WPA2 4-way handshake), data, sleeping stations.
 * Written for this project from IEEE 802.11. Encryption of data frames (CCMP) is done by the chip. */
#include "main.h"
#include "sec.h"
#include "crypto.h"
#include "ap.h"

#define MAX_STA 4
enum { FREE, AUTH, ASSOC, WAIT_M4, JOINED };
/* frames of a block acknowledgement session (A-MPDU) come out of order when one is repeated: they wait here for it */
#define BA_SIZE 64
struct reorder { bool on; u16 head, held; u64 since; struct sk_buff *f[BA_SIZE]; };
struct station {
    int state;
    struct ieee80211_sta sta;
    struct ieee80211_key_conf key;
    u8 anonce[32], ptk[48];
    u64 replay, tx_pn, rx_pn[17];   /* received numbers per traffic class (TID); 16: frames without one */
    u16 seq, qos_seq, last_seq[17];
    u64 heard;                      /* when its last frame came */
    u64 retry_at; int retries;
    bool asleep, tim, tim_shown;   /* tim: frames wait for it; tim_shown: what the beacon on air says */
    struct sk_buff_head waiting;
    struct reorder ba[8];           /* what it sends us, per TID */
    bool tx_ba;                     /* it agreed to take our TID 0 frames aggregated */
};
static struct station g_sta[MAX_STA];
static struct ieee80211_vif g_vif;
static struct ieee80211_txq g_vif_txq;
static struct ieee80211_key_conf g_group;
static u64 g_group_pn;
static u16 g_group_seq;
static u8 g_pmk[32];
static int g_channel;
static struct { unsigned sleeps, held; u64 since, total, longest; } g_ps;   /* how often and how long stations slept, frames that waited */
static unsigned g_rx_rate[3][16][3], g_rx_data, g_rx_retry;   /* [old/HT/VHT][rate or MCS][20/40/80 MHz]; data frames heard, repeated ones among them */
static int g_ampdu;   /* NBTWIFI_AMPDU: 1 stations may aggregate, 2 we do, 3 both (default with 802.11n), 0 neither */
static unsigned g_ba_late, g_ba_old, g_ba_waited;   /* given up waiting for, came too late or twice, frames that waited */
static bool g_ht;   /* 802.11n (HT20) with WMM; NBTWIFI_HT=0/1, else on 5 GHz only */
/* WPA2: group CCMP, pairwise CCMP, PSK */
static const u8 RSN[22] = { 48, 20, 1, 0, 0, 0x0f, 0xac, 4, 1, 0, 0, 0x0f, 0xac, 4, 1, 0, 0, 0x0f, 0xac, 2, 0, 0 };

static struct station *find(const u8 *a)
{
    int i;
    for (i = 0; i < MAX_STA; ++i) if (g_sta[i].state != FREE && !memcmp(g_sta[i].sta.addr, a, 6)) return &g_sta[i];
    return NULL;
}
/* ---- what the driver asks for */
void ieee80211_iterate_active_interfaces_atomic(struct ieee80211_hw *h, u32 x, void (*f)(void *, u8 *, struct ieee80211_vif *), void *d)
{ if (g_vif.type == NL80211_IFTYPE_AP) f(d, g_vif.addr, &g_vif); }
void ieee80211_iterate_stations_atomic(struct ieee80211_hw *h, void (*f)(void *, struct ieee80211_sta *), void *d)
{ int i; for (i = 0; i < MAX_STA; ++i) if (g_sta[i].state >= ASSOC) f(d, &g_sta[i].sta); }
struct ieee80211_sta *ieee80211_find_sta(struct ieee80211_vif *v, const u8 *a)
{ struct station *s = find(a); return s && s->state >= ASSOC ? &s->sta : NULL; }
struct ieee80211_sta *ieee80211_find_sta_by_ifaddr(struct ieee80211_hw *h, const u8 *a, const u8 *l) { return ieee80211_find_sta(NULL, a); }
void ieee80211_tx_status_irqsafe(struct ieee80211_hw *h, struct sk_buff *s) { compat_free_skb(s); }
struct sk_buff *ieee80211_pspoll_get(struct ieee80211_hw *h, struct ieee80211_vif *v) { return NULL; }
struct sk_buff *ieee80211_nullfunc_get(struct ieee80211_hw *h, struct ieee80211_vif *v, int l, bool q) { return NULL; }
struct sk_buff *ieee80211_probereq_get(struct ieee80211_hw *h, const u8 *a, const u8 *s, size_t n, size_t e) { return NULL; }

/* ---- frames */
static void addba(struct rtw_dev *d, struct station *s);
static void ba_flush(struct rtw_dev *d, struct station *s, unsigned tid);
static u8 *ie(u8 *p, u8 id, const void *d, u8 n) { *p++ = id; *p++ = n; memcpy(p, d, n); return p + n; }
static struct sk_buff *mgmt(const u8 *da, u16 fc, unsigned body)
{
    struct sk_buff *skb = dev_alloc_skb(768);
    struct ieee80211_hdr_3addr *h = skb_put_zero(skb, 24 + body);
    h->frame_control = cpu_to_le16(fc);
    memcpy(h->addr1, da, 6); memcpy(h->addr2, g_vif.addr, 6); memcpy(h->addr3, g_vif.addr, 6);
    IEEE80211_SKB_CB(skb)->control.vif = &g_vif;
    return skb;
}
static void send(struct rtw_dev *d, struct ieee80211_sta *sta, struct sk_buff *skb)
{ struct ieee80211_tx_control c; c.sta = sta; rtw_ops.tx(d->hw, &c, skb); }
static u16 capability(void) { return g_channel > 14 ? 0x0011 : 0x0431; }   /* ESS, privacy; short preamble and slot on 2.4 GHz */
/* what we offer: 20 MHz, one stream (MCS 0-7), short guard interval, no aggregation of our own */
static const u8 HTCAP[26] = { 0x2c, 0, 0, 0xff, [15] = 1 };
static const u8 WMM[24] = { 0, 0x50, 0xf2, 2, 1, 1, 0, 0, 0x03, 0xa4, 0, 0, 0x27, 0xa4, 0, 0, 0x42, 0x43, 0x5e, 0, 0x62, 0x32, 0x2f, 0 };
static u8 *ht(u8 *p, bool cap, bool wmm)
{
    u8 op[22] = { (u8)g_channel };
    int i;
    for (i = 0; i < MAX_STA; ++i) if (g_sta[i].state >= ASSOC && !g_sta[i].sta.deflink.ht_cap.ht_supported) op[2] = 3;   /* mixed */
    if (cap) { p = ie(p, 45, HTCAP, 26); if (g_ampdu & 1) p[-24] = 0x1f;   /* A-MPDU up to 64 KB, 16 us between frames */
        p = ie(p, 61, op, 22); }
    return wmm ? ie(p, 221, WMM, 24) : p;
}
static const u8 R24[] = { 0x82, 0x84, 0x8b, 0x96, 0x0c, 0x12, 0x18, 0x24 }, R24X[] = { 0x30, 0x48, 0x60, 0x6c };
static const u8 R5[] = { 0x8c, 0x12, 0x98, 0x24, 0xb0, 0x48, 0x60, 0x6c };
static u8 *rates(u8 *p) { return g_channel > 14 ? ie(p, 1, R5, sizeof(R5)) : ie(p, 1, R24, sizeof(R24)); }
static struct sk_buff *announce(const u8 *da, u16 *tim)
{
    struct sk_buff *skb = mgmt(da, tim ? 0x80 : 0x50, 12);
    struct ieee80211_mgmt *m = (void *)skb->data;
    u8 *p = m->u.beacon.variable, ch = (u8)g_channel, t[4] = { 0, g_vif.bss_conf.dtim_period, 0, 0 };
    int i;
    m->u.beacon.beacon_int = cpu_to_le16(g_vif.bss_conf.beacon_int);
    m->u.beacon.capab_info = cpu_to_le16(capability());
    p = ie(p, 0, g_vif.cfg.ssid, (u8)g_vif.cfg.ssid_len);
    p = rates(p);
    if (ch <= 14) p = ie(p, 3, &ch, 1);
    if (tim) {
        for (i = 0; i < MAX_STA; ++i) { g_sta[i].tim_shown = g_sta[i].tim; if (g_sta[i].tim) t[3] |= (u8)(1 << g_sta[i].sta.aid); }
        *tim = (u16)(p - skb->data);
        p = ie(p, 5, t, 4);
    }
    if (ch <= 14) p = ie(p, 50, R24X, sizeof(R24X));
    memcpy(p, RSN, sizeof(RSN)); p += sizeof(RSN);
    if (g_ht) p = ht(p, true, true);
    skb->len = (unsigned)(p - skb->data);
    return skb;
}
struct sk_buff *ieee80211_beacon_get_tim(struct ieee80211_hw *h, struct ieee80211_vif *v, u16 *t, u16 *l, u32 k)
{ static const u8 all[6] = { 255, 255, 255, 255, 255, 255 }; return announce(all, t); }
struct sk_buff *ieee80211_proberesp_get(struct ieee80211_hw *h, struct ieee80211_vif *v) { return announce(g_vif.addr, NULL); }

static void set_tim(struct rtw_dev *d, struct station *s, bool on)
{   /* a new beacon is a firmware download that can fail under load: only for a phone asleep longer than 60 ms */
    int i, differ = 0;
    if (s->tim == on) return;
    s->tim = on;
    for (i = 0; i < MAX_STA; ++i) differ |= g_sta[i].tim != g_sta[i].tim_shown;
    if (differ) compat_queue(&d->update_beacon_work, 60); else compat_cancel(&d->update_beacon_work);
}

static void ba_end(struct reorder *r)
{ int i; for (i = 0; i < BA_SIZE; ++i) { compat_free_skb(r->f[i]); r->f[i] = NULL; } r->on = false; r->held = 0; }
static void drop(struct rtw_dev *d, struct station *s, const char *why)
{
    bool told = s->state >= ASSOC; int i;
    if (told) { printf("station %d gone: %s\n", s->sta.aid, why); fflush(stdout); }
    if (s->state == JOINED) rtw_ops.set_key(d->hw, DISABLE_KEY, &g_vif, &s->sta, &s->key);
    if (s->state >= ASSOC) rtw_ops.sta_remove(d->hw, &g_vif, &s->sta);
    skb_queue_purge(&s->waiting);
    for (i = 0; i < 8; ++i) ba_end(&s->ba[i]);
    set_tim(d, s, false);
    if (s->state == JOINED) ap_on_leave(d, s->sta.addr, s->sta.aid, why);
    s->state = FREE;
}
static void deauth(struct rtw_dev *d, const u8 *a, u8 reason)
{ struct sk_buff *skb = mgmt(a, 0xc0, 2); skb->data[24] = reason; send(d, NULL, skb); }

/* data to a station: header, CCMP header if encrypted, LLC/SNAP, payload */
static void data(struct rtw_dev *d, struct station *s, const u8 *sa, u16 type, const u8 *body, unsigned n, bool encrypt)
{
    static const u8 snap[6] = { 0xaa, 0xaa, 3, 0, 0, 0 };
    struct sk_buff *skb = dev_alloc_skb(n + 64 + 64);
    struct ieee80211_hdr_3addr *h;
    struct ieee80211_tx_info *info;
    u8 *p;
    skb_reserve(skb, 64);
    h = skb_put_zero(skb, s->sta.wme ? 26 : 24);   /* QoS data, class 0 (best effort), for a station with WMM */
    h->frame_control = cpu_to_le16(0x0208 | (s->sta.wme ? 0x80 : 0) | (encrypt ? 0x4000 : 0));
    memcpy(h->addr1, s->sta.addr, 6); memcpy(h->addr2, g_vif.addr, 6); memcpy(h->addr3, sa, 6);
    h->seq_ctrl = cpu_to_le16((u16)((s->sta.wme ? s->qos_seq++ : s->seq++) << 4));
    info = IEEE80211_SKB_CB(skb);
    info->control.vif = &g_vif;
    if (s->tx_ba && encrypt) info->flags |= IEEE80211_TX_CTL_AMPDU;
    if (encrypt) {
        u64 pn = ++s->tx_pn;
        p = skb_put(skb, 8);
        p[0] = (u8)pn; p[1] = (u8)(pn >> 8); p[2] = 0; p[3] = 0x20;
        p[4] = (u8)(pn >> 16); p[5] = (u8)(pn >> 24); p[6] = (u8)(pn >> 32); p[7] = (u8)(pn >> 40);
        info->control.hw_key = &s->key;
    }
    skb_put_data(skb, snap, 6);
    p = skb_put(skb, 2); p[0] = (u8)(type >> 8); p[1] = (u8)type;
    skb_put_data(skb, body, n);
    skb->protocol = cpu_to_be16(type);
    if (s->asleep) {
        if (skb_queue_len(&s->waiting) >= 256) { compat_free_skb(skb); return; }
        skb_queue_tail(&s->waiting, skb); ++g_ps.held;
        set_tim(d, s, true);
        return;
    }
    send(d, &s->sta, skb);
}
static void awake(struct rtw_dev *d, struct station *s, bool asleep)
{
    struct sk_buff *skb;
    if (s->asleep == asleep) return;
    s->asleep = asleep;
    if (asleep) { ++g_ps.sleeps; g_ps.since = compat_ms(); return; }
    { u64 t = compat_ms() - g_ps.since; g_ps.total += t; if (t > g_ps.longest) g_ps.longest = t; }
    while ((skb = skb_dequeue(&s->waiting))) send(d, &s->sta, skb);
    set_tim(d, s, false);
}
void ap_send(struct rtw_dev *d, const u8 *eth, unsigned len)
{
    struct station *s = find(eth);
    if (len > 14 && (eth[0] & 1)) {   /* to everybody: one by one to each station, acknowledged and at its own rate */
        int i;
        for (i = 0; i < MAX_STA; ++i)
            if (g_sta[i].state == JOINED && memcmp(g_sta[i].sta.addr, eth + 6, 6))
                data(d, &g_sta[i], eth + 6, (u16)(eth[12] << 8 | eth[13]), eth + 14, len - 14, true);
        return;
    }
    if (s && s->state == JOINED && len > 14) data(d, s, eth + 6, (u16)(eth[12] << 8 | eth[13]), eth + 14, len - 14, true);
}

/* asks the station to take our best effort frames aggregated; the chip then aggregates by itself */
static void addba(struct rtw_dev *d, struct station *s)
{
    struct sk_buff *skb = mgmt(s->sta.addr, 0xd0, 9);
    u8 *p = skb->data + 24; u16 par = 2 | BA_SIZE << 6, ssn = (u16)(s->qos_seq << 4);
    p[0] = 3; p[1] = 0; p[2] = 1; p[3] = (u8)par; p[4] = (u8)(par >> 8); p[7] = (u8)ssn; p[8] = (u8)(ssn >> 8);
    send(d, &s->sta, skb);
}

/* ---- 4-way handshake */
static void put16(u8 *p, unsigned v) { p[0] = (u8)(v >> 8); p[1] = (u8)v; }
static void key_frame(struct rtw_dev *d, struct station *s, u16 info, const u8 *kd, unsigned n)
{
    u8 f[256] = { 2, 3 }, mac[20];
    int i;
    put16(f + 2, 95 + n); f[4] = 2; put16(f + 5, info); put16(f + 7, 16);
    ++s->replay;
    for (i = 0; i < 8; ++i) f[9 + i] = (u8)(s->replay >> (56 - 8 * i));
    memcpy(f + 17, s->anonce, 32);
    if (info & 0x1000) for (i = 0; i < 6; ++i) f[65 + i] = (u8)(g_group_pn >> (8 * i));
    put16(f + 97, n); if (n) memcpy(f + 99, kd, n);
    if (info & 0x100) { hmac_sha1(s->ptk, 16, f, 99 + n, mac); memcpy(f + 81, mac, 16); }
    data(d, s, g_vif.addr, ETH_P_PAE, f, 99 + n, false);
    s->retry_at = compat_ms() + 500;
}
static void message1(struct rtw_dev *d, struct station *s) { key_frame(d, s, 0x008a, NULL, 0); }
static void message3(struct rtw_dev *d, struct station *s)
{
    u8 kd[48] = { 0 }, w[56];
    memcpy(kd, RSN, 22);
    kd[22] = 0xdd; kd[23] = 22; kd[25] = 0x0f; kd[26] = 0xac; kd[27] = 1; kd[28] = (u8)g_group.keyidx;
    memcpy(kd + 30, g_group.key, 16);
    kd[46] = 0xdd;
    aes_wrap(s->ptk + 16, kd, 48, w);
    key_frame(d, s, 0x13ca, w, 56);
}
static void eapol(struct rtw_dev *d, struct station *s, const u8 *f, unsigned n)
{
    u8 c[512], mac[20], x[76];
    unsigned info, dl, i;
    u64 r = 0;
    if (n < 99 || f[1] != 3 || n > sizeof(c)) return;
    info = (unsigned)f[5] << 8 | f[6];
    dl = (unsigned)f[2] << 8 | f[3];
    if (4 + dl > n || dl < 95) return;
    n = 4 + dl;
    for (i = 0; i < 8; ++i) r = r << 8 | f[9 + i];
    if (r != s->replay || (info & 0x0188) != 0x0108) return;   /* pairwise, with MIC, not asking for an answer */
    memcpy(c, f, n); memset(c + 81, 0, 16);
    if (s->state == ASSOC) {   /* message 2 */
        const u8 *a = g_vif.addr, *b = s->sta.addr; bool lt = memcmp(a, b, 6) < 0;
        memcpy(x, lt ? a : b, 6); memcpy(x + 6, lt ? b : a, 6);
        lt = memcmp(s->anonce, f + 17, 32) < 0;
        memcpy(x + 12, lt ? s->anonce : f + 17, 32); memcpy(x + 44, lt ? f + 17 : s->anonce, 32);
        prf(g_pmk, 32, "Pairwise key expansion", x, 76, s->ptk, 48);
        hmac_sha1(s->ptk, 16, c, n, mac);
        if (memcmp(mac, f + 81, 16)) { printf("station %d: wrong password\n", s->sta.aid); fflush(stdout); return; }
        s->state = WAIT_M4; s->retries = 0;
        message3(d, s);
    } else if (s->state == WAIT_M4) {   /* message 4 */
        hmac_sha1(s->ptk, 16, c, n, mac);
        if (memcmp(mac, f + 81, 16)) return;
        memset(&s->key, 0, sizeof(s->key));
        s->key.cipher = WLAN_CIPHER_SUITE_CCMP; s->key.keylen = 16; s->key.flags = IEEE80211_KEY_FLAG_PAIRWISE;
        memcpy(s->key.key, s->ptk + 32, 16);
        s->tx_pn = 0; memset(s->rx_pn, 0, sizeof(s->rx_pn));
        if (rtw_ops.set_key(d->hw, SET_KEY, &g_vif, &s->sta, &s->key)) { drop(d, s, "no key slot"); return; }
        s->state = JOINED;
        if ((g_ampdu & 2) && s->sta.deflink.ht_cap.ht_supported) addba(d, s);
        printf("station %d joined\n", s->sta.aid); fflush(stdout);
        ap_on_join(d, s->sta.addr, s->sta.aid);
    }
}
static void retry(struct rtw_dev *d)
{
    int i;
    for (i = 0; i < MAX_STA; ++i) {
        struct station *s = &g_sta[i];
        if ((s->state != ASSOC && s->state != WAIT_M4) || compat_ms() < s->retry_at) continue;
        if (++s->retries > 6) { deauth(d, s->sta.addr, 15); drop(d, s, "handshake not finished"); continue; }
        /* the answer may carry either number: keep it */
        --s->replay;
        if (s->state == ASSOC) message1(d, s); else message3(d, s);
    }
}
static void retry_work(struct work_struct *w);
static struct rtw_dev *g_dev;
static struct work_struct g_retry = { retry_work };
static void idle(struct rtw_dev *d)
{   /* a phone that goes away without a word (out of range, switched off) must not keep its place */
    u64 now = compat_ms();
    int i;
    for (i = 0; i < MAX_STA; ++i) {
        struct station *s = &g_sta[i];
        if (s->state == AUTH && now - s->heard > 5000) drop(d, s, "did not go on");
        else if (s->state == JOINED && now - s->heard > 300000) { deauth(d, s->sta.addr, 4); drop(d, s, "silent for 5 minutes"); }
    }
}
static void retry_work(struct work_struct *w) { retry(g_dev); idle(g_dev); compat_queue(&g_retry, 100); }

/* ---- joining */
static void authenticate(struct rtw_dev *d, const struct ieee80211_hdr *h, const u8 *b, unsigned n)
{
    struct sk_buff *skb;
    struct station *s = find(h->addr2);
    int i;
    if (n < 6 || b[0] || b[1] || b[2] != 1) return;
    if (s) drop(d, s, "joins again");
    for (i = 0; i < MAX_STA && g_sta[i].state != FREE; ++i) ;
    if (i == MAX_STA) {   /* full: the one silent longest goes, if it has been for half a minute */
        int k;
        for (i = 0, k = 1; k < MAX_STA; ++k) if (g_sta[k].heard < g_sta[i].heard) i = k;
        if (compat_ms() - g_sta[i].heard > 30000) { deauth(d, g_sta[i].sta.addr, 5); drop(d, &g_sta[i], "its place is needed"); }
        else i = MAX_STA;
    }
    skb = mgmt(h->addr2, 0xb0, 6);
    skb->data[26] = 2;
    if (i == MAX_STA) skb->data[28] = 17;
    else {
        s = &g_sta[i];
        memset(s, 0, sizeof(*s));
        s->state = AUTH; s->sta.aid = (u16)(i + 1); s->heard = compat_ms(); memset(s->last_seq, 0xff, sizeof(s->last_seq));
        s->sta.deflink.sta = &s->sta;
        memcpy(s->sta.addr, h->addr2, 6);
        skb_queue_head_init(&s->waiting);
    }
    send(d, NULL, skb);
}
static void associate(struct rtw_dev *d, const struct ieee80211_hdr *h, const u8 *b, unsigned n, bool again)
{
    /* the driver's order of rates: 1 2 5.5 11 6 9 12 18 24 36 48 54 */
    static const u8 all[12] = { 2, 4, 11, 22, 12, 18, 24, 36, 48, 72, 96, 108 };
    struct station *s = find(h->addr2);
    struct sk_buff *skb;
    const u8 *e = b + (again ? 10 : 4), *end = b + n;
    u32 r = 0;
    u8 *p;
    unsigned i, k;
    if (!s) { deauth(d, h->addr2, 9); return; }
    if (s->state != AUTH) return;
    for (; e + 2 <= end && e + 2 + e[1] <= end; e += 2 + e[1])
        if (e[0] == 1 || e[0] == 50)
            for (i = 0; i < e[1]; ++i) for (k = 0; k < 12; ++k) if ((e[2 + i] & 0x7f) == all[k]) r |= 1u << k;
    if (g_ht) {
        const u8 *c = NULL;
        for (e = b + (again ? 10 : 4); e + 2 <= end && e + 2 + e[1] <= end; e += 2 + e[1]) {
            if (e[0] == 45 && e[1] >= 26) c = e + 2;
            if (e[0] == 221 && e[1] >= 7 && !memcmp(e + 2, WMM, 4) && e[6] == 0) s->sta.wme = true;   /* WMM information */
        }
        if (c && s->sta.wme) {
            struct ieee80211_sta_ht_cap *t = &s->sta.deflink.ht_cap;
            t->ht_supported = true; t->cap = (u16)((c[0] | c[1] << 8) & (IEEE80211_HT_CAP_SGI_20 | IEEE80211_HT_CAP_RX_STBC)); t->mcs.rx_mask[0] = c[3];
            t->ampdu_factor = c[2] & 3; t->ampdu_density = c[2] >> 2 & 7;
        }
    }
    for (e = b + (again ? 10 : 4); e + 2 <= end && e + 2 + e[1] <= end; e += 2 + e[1]) {
        if (e[0] == 45 && e[1] >= 26) printf("station %d can: HT cap %02x%02x ampdu %02x mcs %02x %02x\n", s->sta.aid, e[3], e[2], e[4], e[5], e[6]);
        if (e[0] == 191 && e[1] >= 12) printf("station %d can: VHT cap %02x%02x%02x%02x rx mcs %02x%02x\n", s->sta.aid, e[5], e[4], e[3], e[2], e[7], e[6]);
    }
    s->sta.deflink.bandwidth = IEEE80211_STA_RX_BW_20; s->sta.deflink.rx_nss = 1;
    s->sta.deflink.supp_rates[0] = r; s->sta.deflink.supp_rates[1] = r >> 4;
    if (rtw_ops.sta_add(d->hw, &g_vif, &s->sta)) { s->state = FREE; return; }
    skb = mgmt(h->addr2, again ? 0x30 : 0x10, 6);
    p = skb->data + 24; p[0] = (u8)capability(); p[1] = (u8)(capability() >> 8); p[4] = (u8)s->sta.aid; p[5] = 0xc0;
    p = rates(p + 6);
    if (g_channel <= 14) p = ie(p, 50, R24X, sizeof(R24X));
    p = ht(p, s->sta.deflink.ht_cap.ht_supported, s->sta.wme);
    skb->len = (unsigned)(p - skb->data);
    send(d, NULL, skb);
    if (g_ht) { printf("station %d: %s%s\n", s->sta.aid, s->sta.deflink.ht_cap.ht_supported ? "802.11n" : "802.11a/g", s->sta.wme ? ", WMM" : ""); fflush(stdout); }
    s->state = ASSOC; s->retries = 0;
    random_bytes(s->anonce, 32);
    message1(d, s);
}
static void station_data(struct rtw_dev *d, struct station *s, const u8 *b, unsigned n, bool decrypted);
/* ---- frames of an A-MPDU session in order again. The chip acknowledges them itself. */
#define AFTER(a, b) ((u16)((a) - (b)) & 0xfff)   /* how far a is after b */
static void ba_next(struct rtw_dev *d, struct station *s, unsigned tid)
{
    struct reorder *r = &s->ba[tid]; struct sk_buff *f = r->f[r->head % BA_SIZE];
    r->f[r->head % BA_SIZE] = NULL; r->head = (r->head + 1) & 0xfff;
    if (!f) return;
    --r->held; r->since = compat_ms();
    station_data(d, s, f->data, f->len, true); compat_free_skb(f);
}
static void ba_to(struct rtw_dev *d, struct station *s, unsigned tid, u16 sn)
{   /* everything before sn goes on, whatever is missing stays missing */
    struct reorder *r = &s->ba[tid]; unsigned k = AFTER(sn, r->head);
    if (k >= 2048) return;
    while (k-- && r->held) ba_next(d, s, tid);
    r->head = sn;
}
static void ba_flush(struct rtw_dev *d, struct station *s, unsigned tid) { while (s->ba[tid].held) ba_next(d, s, tid); }
static void ba_ready(struct rtw_dev *d, struct station *s, unsigned tid) { struct reorder *r = &s->ba[tid]; while (r->f[r->head % BA_SIZE]) ba_next(d, s, tid); }
static void ba_in(struct rtw_dev *d, struct station *s, unsigned tid, const struct sk_buff *skb)
{
    struct reorder *r = &s->ba[tid]; struct sk_buff *f;
    u16 sn = le16_to_cpu(((const struct ieee80211_hdr *)skb->data)->seq_ctrl) >> 4; unsigned k = AFTER(sn, r->head);
    if (k >= 2048) { ++g_ba_old; return; }
    if (k >= BA_SIZE) { ba_to(d, s, tid, (sn - BA_SIZE + 1) & 0xfff); ba_ready(d, s, tid); k = AFTER(sn, r->head); }
    if (!k && !r->held) { r->head = (sn + 1) & 0xfff; station_data(d, s, skb->data, skb->len, true); return; }
    if (r->f[sn % BA_SIZE]) { ++g_ba_old; return; }
    if (!(f = dev_alloc_skb(skb->len))) return;
    skb_put_data(f, skb->data, skb->len);
    if (!r->held++) r->since = compat_ms();
    r->f[sn % BA_SIZE] = f;
    if (k) ++g_ba_waited;
    ba_ready(d, s, tid);
}
static void ba_late(struct work_struct *w)
{   /* what is missing for 50 ms will not come any more */
    int i, t;
    for (i = 0; i < MAX_STA; ++i) if (g_sta[i].state == JOINED) for (t = 0; t < 8; ++t) {
        struct reorder *r = &g_sta[i].ba[t];
        if (!r->held || compat_ms() - r->since < 50) continue;
        while (!r->f[r->head % BA_SIZE]) { r->head = (r->head + 1) & 0xfff; ++g_ba_late; }
        ba_ready(g_dev, &g_sta[i], t);
    }
    compat_queue(w, 10);
}
static struct work_struct g_ba_work = { ba_late };
/* action frames: block acknowledgement (A-MPDU) is agreed on or declined */
static void action(struct rtw_dev *d, struct station *s, const u8 *b, unsigned n)
{
    struct sk_buff *skb;
    u8 *p;
    if (n < 6 || b[0] != 3) return;
    if (b[1] == 2) {   /* DELBA: bit 11: 1 the one who sends the frames ends it */
        unsigned tid = b[3] >> 4;
        if ((b[3] & 8) && tid < 8) { ba_flush(d, s, tid); ba_end(&s->ba[tid]); } else if (!(b[3] & 8) && !tid) s->tx_ba = false;
        return;
    }
    if (b[1] == 1 && n >= 9) {   /* the answer to ours */
        if (b[2] == 1 && !(b[5] >> 2 & 15)) { s->tx_ba = !b[3] && !b[4]; printf("station %d: our A-MPDU %s\n", s->sta.aid, s->tx_ba ? "accepted" : "declined"); fflush(stdout); }
        return;
    }
    if (n < 9 || b[1] != 0) return;
    if ((g_ampdu & 1) && s->sta.wme && (b[3] & 2) && (b[3] >> 2 & 15) < 8) {
        unsigned tid = b[3] >> 2 & 15, size = (unsigned)(b[3] | b[4] << 8) >> 6; u16 par;
        struct reorder *r = &s->ba[tid];
        if (!size || size > BA_SIZE) size = BA_SIZE;
        ba_flush(d, s, tid); ba_end(r); r->on = true; r->head = (u16)(b[7] | b[8] << 8) >> 4;
        par = (u16)(2 | tid << 2 | size << 6);
        skb = mgmt(s->sta.addr, 0xd0, 9);
        p = skb->data + 24; p[0] = 3; p[1] = 1; p[2] = b[2]; p[5] = (u8)par; p[6] = (u8)(par >> 8);
        send(d, &s->sta, skb);
        printf("station %d: A-MPDU from it, class %u, window %u\n", s->sta.aid, tid, size); fflush(stdout);
        return;
    }
    skb = mgmt(s->sta.addr, 0xd0, 9);
    p = skb->data + 24; p[0] = 3; p[1] = 1; p[2] = b[2]; p[3] = 37; p[5] = b[3]; p[6] = b[4];
    send(d, &s->sta, skb);
}
/* one Ethernet frame to whoever uses us; b: LLC/SNAP, type, payload */
static void deliver(struct rtw_dev *d, const u8 *da, const u8 *sa, const u8 *b, unsigned n)
{
    u8 f[2400];
    if (n < 8 || n - 8 + 14 > sizeof(f) || memcmp(b, "\xaa\xaa\x03\0\0", 5)) return;
    memcpy(f, da, 6); memcpy(f + 6, sa, 6); memcpy(f + 12, b + 6, n - 6);
    ap_on_frame(d, f, n - 6 + 12);
}
void ap_receive(struct rtw_dev *d, struct sk_buff *skb)
{
    const struct ieee80211_rx_status *st = IEEE80211_SKB_RXCB(skb);
    const struct ieee80211_hdr *h = (const void *)skb->data;
    const u8 *b = skb->data;
    unsigned n = skb->len;
    u16 fc, sq, qos = 0;
    unsigned tid = 16;
    struct station *s;
    if (n < 16) return;
    fc = le16_to_cpu(h->frame_control);
    if ((fc & 0xfc) == 0xa4) {   /* PS-Poll: one waiting frame */
        struct sk_buff *w;
        s = find(h->addr2);
        if (!s || !s->asleep || !(w = skb_dequeue(&s->waiting))) return;
        if (skb_queue_len(&s->waiting)) ((struct ieee80211_hdr *)w->data)->frame_control |= cpu_to_le16(0x2000);
        else set_tim(d, s, false);
        send(d, &s->sta, w);
        return;
    }
    if ((fc & 0xfc) == 0x84) {   /* block ack request: it gave up on everything before this number */
        s = find(h->addr2);
        if (n >= 20 && s && s->state == JOINED && (b[17] >> 4) < 8 && s->ba[b[17] >> 4].on) {
            tid = b[17] >> 4; ba_to(d, s, tid, (u16)(b[18] | b[19] << 8) >> 4); ba_ready(d, s, tid);
        }
        return;
    }
    if (n < 24) return;
    if ((fc & 0xfc) == 0x40) {   /* probe request for any name or ours */
        if (n >= 26 && !b[24] && b[25] <= 32 && 26u + b[25] <= n &&
            (!b[25] || (b[25] == g_vif.cfg.ssid_len && !memcmp(b + 26, g_vif.cfg.ssid, b[25]))))
            send(d, NULL, announce(h->addr2, NULL));
        return;
    }
    if (memcmp(h->addr1, g_vif.addr, 6)) return;
    s = find(h->addr2);
    sq = le16_to_cpu(h->seq_ctrl);
    if ((fc & 0xcc) == 0x88 && n >= 26) { qos = (u16)(b[24] | b[25] << 8); tid = qos & 15; }
    if (s) {
        s->heard = compat_ms();
        if ((fc & 0x0800) && sq == s->last_seq[tid]) return;   /* repeated because our ACK was lost */
        s->last_seq[tid] = sq;
        if (s->state >= ASSOC) awake(d, s, fc & 0x1000);
    }
    switch (fc & 0xfc) {
    case 0xb0: authenticate(d, h, b + 24, n - 24); return;
    case 0x00: associate(d, h, b + 24, n - 24, false); return;
    case 0x20: associate(d, h, b + 24, n - 24, true); return;
    case 0xd0: if (s && s->state >= ASSOC) action(d, s, b + 24, n - 24); return;
    case 0xa0: case 0xc0: if (s) { if (s->state >= ASSOC) printf("reason %u: ", n > 25 ? b[24] : 0); drop(d, s, "left"); } return;
    }
    if ((fc & 0x0c) != 0x08 || (fc & 0x40) || (fc & 0x0300) != 0x0100) return;   /* data to the AP */
    if (!s || s->state < ASSOC) { deauth(d, h->addr2, 7); return; }
    ++g_rx_data; if (fc & 0x0800) ++g_rx_retry;
    if (st->encoding < 3 && st->rate_idx < 16) ++g_rx_rate[st->encoding][st->rate_idx][st->bw == RATE_INFO_BW_80 ? 2 : st->bw == RATE_INFO_BW_40 ? 1 : 0];
    if ((fc & 0x0400) || (sq & 15)) return;   /* pieces of a frame: nobody here sends them */
    if (tid < 8 && s->ba[tid].on && s->state == JOINED && (fc & 0x4000) && (st->flag & RX_FLAG_DECRYPTED)) { ba_in(d, s, tid, skb); return; }
    station_data(d, s, b, n, st->flag & RX_FLAG_DECRYPTED);
}
/* one data frame, 802.11 header included, in its turn */
static void station_data(struct rtw_dev *d, struct station *s, const u8 *b, unsigned n, bool decrypted)
{
    const struct ieee80211_hdr *h = (const void *)b;
    u16 fc = le16_to_cpu(h->frame_control), qos = 0;
    unsigned hl = 24 + ((fc & 0x80) ? 2 : 0), tid = 16;
    if ((fc & 0x80) && n >= 26) { qos = (u16)(b[24] | b[25] << 8); tid = qos & 15; }
    if (fc & 0x4000) {
        u64 pn;
        if (s->state != JOINED || !decrypted || n < hl + 8 + 8 + 8) return;
        b += hl; pn = b[0] | (u64)b[1] << 8 | (u64)b[4] << 16 | (u64)b[5] << 24 | (u64)b[6] << 32 | (u64)b[7] << 40;
        if (pn <= s->rx_pn[tid]) return;
        s->rx_pn[tid] = pn;
        b += 8; n -= hl + 16;
    } else {
        if (n < hl + 8) return;
        b += hl; n -= hl;
        if (b[6] != 0x88 || b[7] != 0x8e) return;   /* only the handshake comes unencrypted */
    }
    if (qos & 0x80) {   /* several in one (A-MSDU): DA, SA, length, LLC/SNAP and payload, filled up to 4 */
        unsigned k;
        if (!(fc & 0x4000) || n < 14 || !memcmp(b, "\xaa\xaa\x03\0\0", 6)) return;   /* the last: CVE-2020-24588 */
        for (; n >= 14; b += k, n -= k) {
            unsigned l = (unsigned)b[12] << 8 | b[13];
            if (l < 8 || 14 + l > n) return;
            if (memcmp(b + 14 + 6, "\x88\x8e", 2)) deliver(d, b, b + 6, b + 14, l);
            k = (14 + l + 3) & ~3u;
            if (k > n) return;
        }
        return;
    }
    if (n < 8 || memcmp(b, "\xaa\xaa\x03\0\0", 5)) return;
    if (b[6] == 0x88 && b[7] == 0x8e) { eapol(d, s, b + 8, n - 8); return; }
    deliver(d, h->addr3, h->addr2, b, n);
}
void ap_rates(char *b, unsigned n)
{
    static const char *kind[3] = { "older", "HT MCS", "VHT MCS" }; static const int mhz[3] = { 20, 40, 80 };
    unsigned k = 0; int i, e, r, w;
    k += (unsigned)snprintf(b + k, n - k, "isgirsta %u kadru, pakartotu %u;", g_rx_data, g_rx_retry);
    for (e = 0; e < 3; ++e) for (r = 0; r < 16; ++r) for (w = 0; w < 3; ++w)
        if (g_rx_rate[e][r][w] * 50 > g_rx_data && k + 40 < n) k += (unsigned)snprintf(b + k, n - k, " %s%d/%dMHz %u%%", kind[e], r, mhz[w], g_rx_rate[e][r][w] * 100 / g_rx_data);
    for (i = 0; i < MAX_STA; ++i) if (g_sta[i].state == JOINED && k + 60 < n) {
        const struct rtw_ra_report *q = &((struct rtw_sta_info *)g_sta[i].sta.drv_priv)->ra_report;
        k += (unsigned)snprintf(b + k, n - k, "; to a phone: %s%u bw%d", q->txrate.flags ? "MCS" : "older ", q->txrate.flags ? q->txrate.mcs : q->txrate.legacy, q->txrate.bw);
    }
    memset(g_rx_rate, 0, sizeof(g_rx_rate)); g_rx_data = g_rx_retry = 0;
}
int ap_start(struct rtw_dev *d, const char *name, const char *pass, int channel)
{
    static const struct ieee80211_tx_queue_params q[4] = { { 47, 3, 7, 2 }, { 94, 7, 15, 2 }, { 0, 15, 63, 3 }, { 0, 15, 1023, 7 } };
    struct ieee80211_bss_conf *b = &g_vif.bss_conf;
    int ac, rc;
    g_dev = d;
    g_channel = channel;
    g_ht = getenv("NBTWIFI_HT") ? atoi(getenv("NBTWIFI_HT")) != 0 : channel > 14;
    g_ampdu = !g_ht ? 0 : getenv("NBTWIFI_AMPDU") ? atoi(getenv("NBTWIFI_AMPDU")) : 3;
    d->hw->wiphy->rts_threshold = 0xffffffff;
    g_vif.type = NL80211_IFTYPE_AP;
    g_vif.txq = &g_vif_txq; g_vif_txq.vif = &g_vif;
    memcpy(g_vif.addr, d->efuse.addr, 6);
    g_vif.cfg.ssid_len = min_t(size_t, strlen(name), 32);
    memcpy(g_vif.cfg.ssid, name, g_vif.cfg.ssid_len);
    pbkdf2_sha1(pass, g_vif.cfg.ssid, (unsigned)g_vif.cfg.ssid_len, 4096, g_pmk, 32);
    b->bssid = g_vif.addr; b->beacon_int = 100; b->dtim_period = 2; b->enable_beacon = true; b->use_short_slot = true;
    rc = rtw_ops.add_interface(d->hw, &g_vif);
    if (rc) return rc;
    for (ac = 0; ac < 4; ++ac) rtw_ops.conf_tx(d->hw, &g_vif, 0, (u16)ac, &q[ac]);
    rtw_ops.bss_info_changed(d->hw, &g_vif, b, BSS_CHANGED_BSSID | BSS_CHANGED_BEACON_INT | BSS_CHANGED_ERP_SLOT);
    g_group.cipher = WLAN_CIPHER_SUITE_CCMP; g_group.keylen = 16; g_group.keyidx = 1;
    random_bytes(g_group.key, 16);
    rc = rtw_ops.set_key(d->hw, SET_KEY, &g_vif, NULL, &g_group);
    if (!rc) rc = rtw_ops.start_ap(d->hw, &g_vif, b);
    if (rc) return rc;
    rtw_ops.bss_info_changed(d->hw, &g_vif, b, BSS_CHANGED_BEACON | BSS_CHANGED_BEACON_ENABLED);
    compat_queue(&g_retry, 100);
    if (g_ampdu & 1) compat_queue(&g_ba_work, 10);
    return 0;
}
void ap_stop(struct rtw_dev *d)
{
    int i;
    for (i = 0; i < MAX_STA; ++i) if (g_sta[i].state != FREE) { deauth(d, g_sta[i].sta.addr, 3); drop(d, &g_sta[i], "network ends"); }
    compat_us(50000);
    printf("A-MPDU: %u frames waited for an earlier one, %u never came, %u too late or twice\n", g_ba_waited, g_ba_late, g_ba_old);
    printf("stations slept %u times, %llu ms, longest %llu ms; %u frames waited\n", g_ps.sleeps, (unsigned long long)g_ps.total, (unsigned long long)g_ps.longest, g_ps.held);
    rtw_ops.stop_ap(d->hw, &g_vif, &g_vif.bss_conf);
}

/* NBTWIFI_BCNTEST=<ms>: a new beacon that often, between frames to nobody (each is repeated by the radio): how often it fails */
void ap_beacon_test(struct rtw_dev *d, unsigned every)
{
    static const u8 nobody[6] = { 2, 0, 0, 0, 0, 1 };
    static u64 last; u64 now = compat_ms(); int i;
    if (now - last < every) return;
    last = now;
    for (i = 0; i < 6; ++i) send(d, NULL, announce(nobody, NULL));
    compat_queue(&d->update_beacon_work, 0);
}
