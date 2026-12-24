/* ap.c without a radio: a make-believe phone joins (with a real WPA2 handshake) and sends frames; the time and the driver are make-believe */
#include "ap.c"
static u64 T = 1000000; static int bad, keys, delivered, deauths, sent; static u8 last[2600], eth[2600]; static unsigned got_id[400000], got_n; static u32 txflags; static unsigned lastn, ethn;
u64 compat_ms(void) { return T; }
void compat_us(unsigned u) {}
void compat_queue(struct work_struct *w, unsigned long d) {}
void compat_cancel(struct work_struct *w) {}
struct sk_buff *dev_alloc_skb(unsigned n) { struct sk_buff *s = calloc(1, sizeof(*s)); s->head = s->data = calloc(1, n); s->size = n; return s; }
void compat_free_skb(struct sk_buff *s) { if (s) { free(s->head); free(s); } }
static int joined_aid, left_aid; static char left_why[40];
void ap_on_join(struct rtw_dev *d, const u8 *m, int aid) { joined_aid = aid; }
void ap_on_leave(struct rtw_dev *d, const u8 *m, int aid, const char *why) { left_aid = aid; snprintf(left_why, sizeof(left_why), "%s", why); }
void ap_on_frame(struct rtw_dev *d, const u8 *e, unsigned n) { ++delivered; ethn = n; memcpy(eth, e, n); if (n >= 18 && got_n < 400000) { unsigned v; memcpy(&v, e + 14, 4); got_id[got_n++] = v; } }
static void tx(struct ieee80211_hw *h, struct ieee80211_tx_control *c, struct sk_buff *s)
{ if (s->len > s->size) { printf("OVERFLOW\n"); ++bad; } ++sent; txflags = IEEE80211_SKB_CB(s)->flags; lastn = s->len; memcpy(last, s->data, s->len); if ((last[0] & 0xfc) == 0xc0) ++deauths; compat_free_skb(s); }
static int set_key_(struct ieee80211_hw *h, int cmd, void *v, void *s, void *k) { if (s) keys += cmd == SET_KEY ? 1 : -1; return 0; }
static int ok0() { return 0; }
const struct ieee80211_ops rtw_ops = { .tx = (void *)tx, .set_key = (void *)set_key_, .sta_add = (void *)ok0, .sta_remove = (void *)ok0,
    .add_interface = (void *)ok0, .conf_tx = (void *)ok0, .bss_info_changed = (void *)ok0, .start_ap = (void *)ok0, .stop_ap = (void *)ok0 };
static struct ieee80211_hw hw; static struct wiphy wi; static struct rtw_dev *dev;
static const u8 AP[6] = { 0x60, 1, 2, 3, 4, 5 };
struct phone { u8 mac[6], tk[48]; u16 seq; u64 pn; };
#define OK(x, t) do { bool r_ = (x); printf("%s %s\n", r_ ? "  ok  " : "BAD   ", t); if (!r_) ++bad; } while (0)
static void rx(const u8 *f, unsigned n, bool dec)
{   /* memory of the exact size: ASan catches reading past the frame */
    struct sk_buff s = { 0 }; s.head = s.data = malloc(n ? n : 1); memcpy(s.data, f, n); s.len = s.size = n;
    IEEE80211_SKB_RXCB(&s)->flag = dec ? RX_FLAG_DECRYPTED : 0; ap_receive(dev, &s); free(s.head);
}
static unsigned hdr(struct phone *p, u8 *f, u16 fc, int tid)
{ unsigned n = 24; f[0] = (u8)fc; f[1] = (u8)(fc >> 8); f[2] = f[3] = 0; memcpy(f + 4, AP, 6); memcpy(f + 10, p->mac, 6); memcpy(f + 16, AP, 6);
  f[22] = (u8)(p->seq << 4); f[23] = (u8)(p->seq >> 4); ++p->seq; if (tid >= 0) { f[24] = (u8)tid; f[25] = 0; n = 26; } return n; }
static void secure(struct phone *p, int tid, u64 pn, const u8 *body, unsigned n)
{   /* tid -1: no QoS; 0x80 in tid: A-MSDU */
    u8 f[2600]; unsigned k = hdr(p, f, tid < 0 ? 0x4108 : 0x4188, tid);
    u8 c[8] = { (u8)pn, (u8)(pn >> 8), 0, 0x20, (u8)(pn >> 16), (u8)(pn >> 24), (u8)(pn >> 32), (u8)(pn >> 40) };
    memcpy(f + k, c, 8); memcpy(f + k + 8, body, n); memset(f + k + 8 + n, 0, 8); rx(f, k + n + 16, true);
}
static void auth(struct phone *p) { u8 f[40] = { 0 }; unsigned n = hdr(p, f, 0xb0, -1); f[n + 2] = 1; rx(f, n + 6, false); }
static void assoc(struct phone *p, bool ht)
{ u8 f[200] = { 0 }; unsigned n = hdr(p, f, 0x00, -1) + 4; static const u8 r[] = { 1, 8, 12, 18, 24, 36, 48, 72, 96, 108 }, w[] = { 221, 7, 0, 0x50, 0xf2, 2, 0, 1, 0 };
  memcpy(f + n, r, 10); n += 10; if (ht) { f[n] = 45; f[n + 1] = 26; f[n + 2] = 0x2c; f[n + 5] = 0xff; n += 28; memcpy(f + n, w, 9); n += 9; } rx(f, n, false); }
static void answer(struct phone *p, bool m2, const u8 *snonce)
{   /* the answer to the last frame of the access point */
    u8 f[200] = { 0 }, mac[20]; unsigned k = (last[0] & 0x80 ? 26 : 24) + 8, n = hdr(p, f, 0x0108, -1); u8 *e;
    memcpy(f + n, "\xaa\xaa\x03\0\0\0\x88\x8e", 8); e = f + n + 8;
    e[0] = 1; e[1] = 3; e[3] = 95; e[4] = 2; e[5] = m2 ? 1 : 3; e[6] = 0x0a; memcpy(e + 9, last + k + 9, 8); if (m2) memcpy(e + 17, snonce, 32);
    hmac_sha1(p->tk, 16, e, 99, mac); memcpy(e + 81, mac, 16); rx(f, n + 8 + 99, false);
}
static void join(struct phone *p, bool ht)
{
    u8 x[76], sn[32]; unsigned k; bool lt = memcmp(AP, p->mac, 6) < 0; const u8 *an;
    p->pn = 0; auth(p); assoc(p, ht); k = (last[0] & 0x80 ? 26 : 24) + 8; an = last + k + 17; random_bytes(sn, 32);
    memcpy(x, lt ? AP : p->mac, 6); memcpy(x + 6, lt ? p->mac : AP, 6); lt = memcmp(an, sn, 32) < 0;
    memcpy(x + 12, lt ? an : sn, 32); memcpy(x + 44, lt ? sn : an, 32); prf(g_pmk, 32, "Pairwise key expansion", x, 76, p->tk, 48);
    answer(p, true, sn); answer(p, false, NULL);
}
static const u8 ip[] = "\xaa\xaa\x03\0\0\0\x08\0hello";
static int got(struct phone *p, int tid, u64 pn) { int d = delivered; secure(p, tid, pn, ip, 13); return delivered - d; }
static unsigned sub(u8 *o, const u8 *pl, unsigned n, u16 l) { memset(o, 0, 14); memcpy(o, AP, 6); o[6] = 2; o[12] = (u8)(l >> 8); o[13] = (u8)l; memcpy(o + 14, pl, n); return 14 + n; }
/* a frame with a number (the PN grows with it, as from a real sender) */
static void numbered(struct phone *p, int tid, unsigned id) { u8 b[40]; memcpy(b, ip, 8); memcpy(b + 8, &id, 4); memset(b + 12, 0, 8); p->seq = (u16)(id & 0xfff); secure(p, tid, 0x3000000000ULL + id, b, 20); }
static void bar(struct phone *p, int tid, unsigned sn) { u8 f[20] = { 0x84 }; memcpy(f + 4, AP, 6); memcpy(f + 10, p->mac, 6); f[16] = 5; f[17] = (u8)(tid << 4); f[18] = (u8)(sn << 4); f[19] = (u8)((sn & 0xfff) >> 4); rx(f, 20, false); }
static void session(struct phone *p, int tid, unsigned sn)
{ u8 f[60]; unsigned n = hdr(p, f, 0xd0, -1), par = 2 | tid << 2 | 64 << 6; u8 b[9] = { 3, 0, 9, (u8)par, (u8)(par >> 8), 0, 0, (u8)(sn << 4), (u8)((sn & 0xfff) >> 4) }; memcpy(f + n, b, 9); rx(f, n + 9, false); }
static bool order(unsigned from, unsigned n) { unsigned i; if (got_n != n) return false; for (i = 0; i < n; ++i) if (got_id[i] != from + i) return false; return true; }
int main(void)
{
    struct phone a = { { 2, 1, 1, 1, 1, 1 } }, q[8]; struct station *s; u8 f[2600], b[400]; int i, d, n0; unsigned n;
    dev = calloc(1, sizeof(*dev)); dev->hw = &hw; hw.wiphy = &wi; memcpy(dev->efuse.addr, AP, 6);
    OK(ap_start(dev, "TEST", "made-up-password", 36) == 0 && g_ht, "on channel 36 802.11n is on by itself");
    join(&a, true); s = find(a.mac);
    OK(s && s->state == JOINED && s->sta.wme && s->sta.deflink.ht_cap.ht_supported && keys == 1, "joined with WPA2, 802.11n and WMM");
    OK(got(&a, 0, 1) && got(&a, 0, 2) && got(&a, 0, 5), "growing PNs pass");
    OK(!got(&a, 0, 5) && !got(&a, 0, 3), "a repeated and an older PN are refused");
    OK(got(&a, 6, 1) && got(&a, 6, 2), "another class (TID 6) has its own PNs");
    OK(!got(&a, 6, 2) && !got(&a, 0, 4), "a repeat is refused in every class");
    OK(got(&a, -1, 1) && !got(&a, -1, 1), "frames without QoS have their own");
    OK(got(&a, 0, 0x123456789aULL) && !got(&a, 0, 0x1234567899ULL), "a PN of 48 bits");
    d = delivered; n = hdr(&a, f, 0x0188, 0); memcpy(f + n, ip, 13); rx(f, n + 13, false); OK(delivered == d, "data without encryption is refused");
    d = delivered; n = hdr(&a, f, 0x4188, 0); memset(f + n, 0xff, 8); f[n + 3] = 0x20; memcpy(f + n + 8, ip, 13); rx(f, n + 29, false); OK(delivered == d, "not decrypted (a wrong key): refused");
    n = sub(b, ip, 13, 13); while (n & 3) b[n++] = 0; n += sub(b + n, ip, 13, 13);
    d = delivered; secure(&a, 0x80, 0x2000000000ULL, b, n); OK(delivered == d + 2 && ethn == 19 && !memcmp(eth + 14, "hello", 5), "A-MSDU: both packets");
    n = sub(b, ip, 13, 900); d = delivered; secure(&a, 0x80, 0x2000000001ULL, b, n); OK(delivered == d, "an A-MSDU that lies about its length is refused");
    memcpy(b, ip, 13); memset(b + 13, 0, 60); d = delivered; secure(&a, 0x80, 0x2000000002ULL, b, 73); OK(delivered == d, "a CVE-2020-24588 frame is refused");
    n = sub(b, (const u8 *)"\xaa\xaa\x03\0\0\0\x88\x8e\x01\x03", 10, 10); d = delivered; secure(&a, 0x80, 0x2000000003ULL, b, n); OK(delivered == d, "EAPOL inside an A-MSDU is refused");
    d = delivered; n = hdr(&a, f, 0x4588, 0); memset(f + n, 0xff, 8); memcpy(f + n + 8, ip, 13); rx(f, n + 29, true); OK(delivered == d, "a fragment is refused");
    g_ampdu = 0; n = hdr(&a, f, 0xd0, -1); memcpy(f + n, "\x03\0\x07\x02\x10\0\0\0\0", 9); rx(f, n + 9, false);
    OK((last[0] & 0xfc) == 0xd0 && last[24] == 3 && last[25] == 1 && last[26] == 7 && last[27] == 37, "ADDBA is politely refused when A-MPDU is off"); g_ampdu = 3;
    memcpy(b, a.mac, 6); memcpy(b + 6, AP, 6); b[12] = 8; b[13] = 0; n0 = sent; ap_send(dev, b, 60);
    OK(sent == n0 + 1 && last[0] == 0x88 && (last[1] & 0x42) == 0x42 && last[26] == 1 && last[24] == 0, "our frame: QoS TID 0, PN from 1");
    /* sleep */
    n = hdr(&a, f, 0x1148, -1); rx(f, n, false); n0 = sent; ap_send(dev, b, 60); ap_send(dev, b, 60); OK(sent == n0 && s->tim, "frames for a sleeping phone wait");
    n = hdr(&a, f, 0x0148, -1); rx(f, n, false); OK(sent == n0 + 2 && !s->tim, "they are sent when it wakes");
    /* A-MPDU */
    n = hdr(&a, f, 0xd0, -1); memcpy(f + n, "\x03\x01\x01\0\0\x02\x10\0\0", 9); rx(f, n + 9, false); ap_send(dev, b, 60);
    OK(s->tx_ba && (txflags & IEEE80211_TX_CTL_AMPDU), "the phone agreed: our frames are marked A-MPDU");
    session(&a, 0, 100); OK(last[24] == 3 && last[25] == 1 && last[26] == 9 && !last[27] && !last[28] && ((last[29] | last[30] << 8) >> 6) == 64 && s->ba[0].on && s->ba[0].head == 100, "ADDBA accepted, window 64");
    got_n = 0; for (i = 100; i < 110; ++i) numbered(&a, 0, i); OK(order(100, 10), "those that come in order pass at once");
    got_n = 0; numbered(&a, 0, 111); numbered(&a, 0, 113); numbered(&a, 0, 112); OK(got_n == 0, "110 is missing: the others wait"); numbered(&a, 0, 110); OK(order(110, 4), "110 came: all in order");
    got_n = 0; numbered(&a, 0, 112); numbered(&a, 0, 115); numbered(&a, 0, 115); numbered(&a, 0, 114); OK(order(114, 2), "repeated and old ones are refused");
    got_n = 0; numbered(&a, 0, 117); numbered(&a, 0, 118); T += 40; ba_late(&g_ba_work); OK(got_n == 0, "after 40 ms they still wait"); T += 15; ba_late(&g_ba_work); OK(order(117, 2), "after 50 ms the lost frame is skipped"); numbered(&a, 0, 116); OK(got_n == 2, "a late one is no longer taken");
    got_n = 0; numbered(&a, 0, 120); numbered(&a, 0, 122); bar(&a, 0, 122); OK(got_n == 2 && got_id[0] == 120 && got_id[1] == 122, "BAR: the sender gave up, what is left goes on");
    got_n = 0; numbered(&a, 0, 130); numbered(&a, 0, 250); OK(got_n == 1 && got_id[0] == 130 && s->ba[0].held == 1, "after a jump ahead the window moves"); bar(&a, 0, 251);
    session(&a, 0, 4090); got_n = 0; for (i = 4090; i < 4110; i += 2) { numbered(&a, 0, i + 1); numbered(&a, 0, i); } OK(order(4090, 20), "numbers over 4095 -> 0");
    got_n = 0; numbered(&a, 0, 4112); secure(&a, 0, 5, ip, 13); OK(s->ba[0].held == 2, "two wait"); numbered(&a, 0, 4111); numbered(&a, 0, 4110); d = delivered; OK(got_n == 3 && got_id[2] == 4112, "an old PN in the queue is refused, the others pass");
    {   /* a random order within the window: 1 % of 200000 frames is lost */
        static u8 lost[200064]; unsigned next = 8192, base = 8192, end = 8192 + 200000, k, j, want = 0; bool good = true;
        session(&a, 5, 8192 & 0xfff); srand(7); got_n = 0; { unsigned q8[32]; 
        for (; next < end; next += 32) { for (k = 0; k < 32; ++k) q8[k] = next + k; for (k = 31; k; --k) { j = (unsigned)rand() % (k + 1); i = (int)q8[k]; q8[k] = q8[j]; q8[j] = (unsigned)i; }
            for (k = 0; k < 32; ++k) { if (rand() % 100 == 0) { lost[q8[k] - base] = 1; continue; } numbered(&a, 5, q8[k]); if (rand() % 20 == 0) numbered(&a, 5, q8[k]); } bar(&a, 5, (next + 32) & 0xfff); } }
        for (k = 0; k < 200000; ++k) if (!lost[k]) { if (want >= got_n || got_id[want] != base + k) { good = false; break; } ++want; }
        OK(good && want == got_n, "200 000 mixed up: every one came once and in order");
    }
    numbered(&a, 5, 208200 + 3);   /* stays in the queue until it leaves: the memory has to be freed */
    /* phones that vanished */
    T += 299000; idle(dev); OK(find(a.mac) != NULL, "silent for 299 s: still kept"); n = hdr(&a, f, 0x0148, -1); rx(f, n, false);
    T += 299000; idle(dev); OK(find(a.mac) != NULL, "one frame makes it longer");
    T += 2000; d = deauths; idle(dev); OK(!find(a.mac) && deauths == d + 1 && keys == 0, "silent for 5 min: removed, the key deleted");
    memset(q, 0, sizeof(q)); for (i = 0; i < 8; ++i) { memset(q[i].mac, 2, 6); q[i].mac[5] = (u8)(10 + i); }
    auth(&q[0]); OK(find(q[0].mac) != NULL, "began to join"); T += 5100; idle(dev); OK(!find(q[0].mac), "not done in 5 s: its place is free");
    for (i = 0; i < 4; ++i) { join(&q[i], i & 1); T += 1000; }
    OK(keys == 4 && !g_sta[0].sta.wme && g_sta[1].sta.wme, "4 phones, with 802.11n and without it");
    auth(&q[4]); OK(!find(q[4].mac) && last[28] == 17, "the 5th is refused while all are active");
    T += 31000; for (i = 0; i < 4; ++i) if (i != 2) { n = hdr(&q[i], f, 0x0148, -1); rx(f, n, false); }
    join(&q[4], true); OK(find(q[4].mac) && find(q[4].mac)->state == JOINED && !find(q[2].mac) && find(q[0].mac) && keys == 4, "the one that is silent for longest gives its place");
    join(&q[4], true); OK(keys == 4 && got(&q[4], 0, 1), "joined again: a new key, PNs from the beginning");
    /* who left is told, with a number and a reason */
    OK(joined_aid == find(q[4].mac)->sta.aid && left_aid == joined_aid && !strcmp(left_why, "joins again"), "joins again: told who and why");
    i = find(q[0].mac)->sta.aid; n = hdr(&q[0], f, 0xa0, -1); f[n] = 8; rx(f, n + 2, false); OK(left_aid == i && !strcmp(left_why, "left"), "said good-bye: told");
    left_aid = 0; auth(&q[0]); n = hdr(&q[0], f, 0xc0, -1); f[n] = 3; rx(f, n + 2, false); OK(!left_aid && !find(q[0].mac), "who had not joined is not told about");
    /* random rubbish: it must neither read past the frame nor crash (ASan, UBSan) */
    fflush(stdout); freopen("/dev/null", "w", stdout); srand(1);
    for (i = 0; i < 2000000; ++i) {
        n = (unsigned)rand() % 120; for (d = 0; d < (int)n; ++d) f[d] = (u8)rand();
        if (n >= 24) { struct phone *p = &q[rand() % 6]; static const u16 t[] = { 0x00, 0x20, 0xb0, 0xd0, 0xa4, 0x40, 0x4188, 0x4108, 0x0108, 0x0188, 0x4188, 0xc0, 0x84, 0xd0 };
            hdr(p, f, t[rand() % 14], -1); if ((f[0] & 0xfc) == 0xd0 && n >= 33) { f[24] = 3; f[25] = (u8)(rand() % 3); } if (n >= 26) { f[24] = (u8)(rand() & 0x87); } if (n > 60 && rand() & 1) memcpy(f + 34, ip, 8); }
        rx(f, n, rand() & 1); if (!(i & 1023)) { T += 700; retry(dev); idle(dev); ba_late(&g_ba_work); if (!(i & 8191)) join(&q[rand() % 6], true); }
    }
    ap_stop(dev); fprintf(stderr, "2 000 000 random frames: no crash, keys left %d\n%s\n", keys, bad || keys ? "ERRORS" : "ALL GOOD"); return bad || keys;
}
