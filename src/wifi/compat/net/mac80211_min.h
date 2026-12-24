/* The names of the Linux Wi-Fi stack the rtw88 sources use, with only the members they touch. Written for this
 * project; numeric values that appear on the air come from IEEE 802.11, all others are our own. */
#ifndef NBT_MAC80211_MIN_H
#define NBT_MAC80211_MIN_H
#define ETH_ALEN 6
#define ETH_P_PAE 0x888e
static inline bool ether_addr_equal(const u8 *a, const u8 *b) { return !memcmp(a, b, 6); }
static inline void ether_addr_copy(u8 *d, const u8 *s) { memcpy(d, s, 6); }
static inline void eth_zero_addr(u8 *d) { memset(d, 0, 6); }
static inline void eth_broadcast_addr(u8 *d) { memset(d, 0xff, 6); }
static inline bool is_multicast_ether_addr(const u8 *a) { return a[0] & 1; }
static inline bool is_broadcast_ether_addr(const u8 *a) { return (a[0] & a[1] & a[2] & a[3] & a[4] & a[5]) == 0xff; }
static inline bool is_zero_ether_addr(const u8 *a) { return !(a[0] | a[1] | a[2] | a[3] | a[4] | a[5]); }
static inline bool is_valid_ether_addr(const u8 *a) { return !is_multicast_ether_addr(a) && !is_zero_ether_addr(a); }
static inline void eth_random_addr(u8 *a) { get_random_bytes(a, 6); a[0] = (u8)((a[0] & 0xfe) | 2); }

enum nl80211_band { NL80211_BAND_2GHZ, NL80211_BAND_5GHZ, NL80211_BAND_60GHZ, NUM_NL80211_BANDS };
enum nl80211_iftype { NL80211_IFTYPE_UNSPECIFIED, NL80211_IFTYPE_ADHOC, NL80211_IFTYPE_STATION, NL80211_IFTYPE_AP,
    NL80211_IFTYPE_MESH_POINT, NL80211_IFTYPE_MONITOR, NL80211_IFTYPE_P2P_CLIENT, NL80211_IFTYPE_P2P_GO };
enum nl80211_chan_width { NL80211_CHAN_WIDTH_20_NOHT, NL80211_CHAN_WIDTH_20, NL80211_CHAN_WIDTH_40, NL80211_CHAN_WIDTH_80 };
enum nl80211_dfs_regions { NL80211_DFS_UNSET, NL80211_DFS_FCC, NL80211_DFS_ETSI, NL80211_DFS_JP };
enum nl80211_reg_initiator { NL80211_REGDOM_SET_BY_CORE, NL80211_REGDOM_SET_BY_USER, NL80211_REGDOM_SET_BY_DRIVER,
    NL80211_REGDOM_SET_BY_COUNTRY_IE };
enum nl80211_cqm_rssi_threshold_event { NL80211_CQM_RSSI_THRESHOLD_EVENT_LOW, NL80211_CQM_RSSI_THRESHOLD_EVENT_HIGH };
enum { NL80211_SAR_TYPE_POWER, NL80211_SCAN_FLAG_RANDOM_ADDR = 1, NL80211_SCAN_FLAG_RANDOM_SN = 2,
    NL80211_FEATURE_SCAN_RANDOM_MAC_ADDR = 4, NL80211_EXT_FEATURE_SET_SCAN_DWELL = 0,
    NL80211_EXT_FEATURE_SCAN_RANDOM_SN, NL80211_EXT_FEATURE_CAN_REPLACE_PTK0 };
enum ieee80211_ac_numbers { IEEE80211_AC_VO, IEEE80211_AC_VI, IEEE80211_AC_BE, IEEE80211_AC_BK };
enum ieee80211_smps_mode { IEEE80211_SMPS_AUTOMATIC, IEEE80211_SMPS_OFF, IEEE80211_SMPS_STATIC };
enum ieee80211_sta_rx_bandwidth { IEEE80211_STA_RX_BW_20, IEEE80211_STA_RX_BW_40, IEEE80211_STA_RX_BW_80 };
enum rate_info_bw { RATE_INFO_BW_20, RATE_INFO_BW_40, RATE_INFO_BW_80 };
enum { RATE_INFO_FLAGS_MCS = 1, RATE_INFO_FLAGS_VHT_MCS = 2, RATE_INFO_FLAGS_SHORT_GI = 4 };
enum { RX_ENC_LEGACY, RX_ENC_HT, RX_ENC_VHT };
enum { RX_FLAG_FAILED_FCS_CRC = 1, RX_FLAG_DECRYPTED = 2, RX_FLAG_MACTIME_START = 4, RX_FLAG_NO_SIGNAL_VAL = 8,
    RX_FLAG_NO_PSDU = 16, RX_FLAG_MMIC_STRIPPED = 32, RX_FLAG_IV_STRIPPED = 64 };
#define IEEE80211_NUM_ACS 4
#define IEEE80211_NUM_TIDS 16
#define IEEE80211_MAX_SSID_LEN 32
#define IEEE80211_MAX_DATA_LEN 2304
#define IEEE80211_SCTL_SEQ 0xfff0
#define IEEE80211_HT_MCS_MASK_LEN 10
enum { IEEE80211_CONF_IDLE = 1, IEEE80211_CONF_PS = 2, IEEE80211_CONF_CHANGE_CHANNEL = 4, IEEE80211_CONF_CHANGE_IDLE = 8 };
enum { IEEE80211_CHAN_DISABLED = 1, IEEE80211_CHAN_NO_IR = 2, IEEE80211_CHAN_RADAR = 4, IEEE80211_CHAN_NO_80MHZ = 8,
    IEEE80211_CHAN_NO_HT40MINUS = 16, IEEE80211_CHAN_PASSIVE_SCAN = 2, IEEE80211_CHAN_NO_IBSS = 2 };
enum { IEEE80211_VIF_BEACON_FILTER = 1, IEEE80211_VIF_SUPPORTS_CQM_RSSI = 2, IEEE80211_RC_BW_CHANGED = 1, NL80211_STA_INFO_TX_BITRATE = 0 };
enum ieee80211_reconfig_type { IEEE80211_RECONFIG_TYPE_RESTART };
enum { IEEE80211_KEY_FLAG_GENERATE_MMIC = 2, IEEE80211_KEY_FLAG_SW_MGMT_TX = 4, IEEE80211_KEY_FLAG_GENERATE_IV = 8 };
enum { IEEE80211_KEY_FLAG_PAIRWISE = 1, IEEE80211_IFACE_ITER_NORMAL = 0 };
enum { IEEE80211_TX_CTL_AMPDU = 1, IEEE80211_TX_CTL_REQ_TX_STATUS = 2, IEEE80211_TX_STAT_ACK = 4,
    IEEE80211_TX_CTL_NO_ACK = 8, IEEE80211_TX_STAT_NOACK_TRANSMITTED = 16 };
/* HT and VHT capability bits (IEEE 802.11) */
enum { IEEE80211_HT_CAP_LDPC_CODING = 1, IEEE80211_HT_CAP_SUP_WIDTH_20_40 = 2, IEEE80211_HT_CAP_SGI_20 = 0x20,
    IEEE80211_HT_CAP_SGI_40 = 0x40, IEEE80211_HT_CAP_TX_STBC = 0x80, IEEE80211_HT_CAP_RX_STBC = 0x300,
    IEEE80211_HT_CAP_RX_STBC_SHIFT = 8, IEEE80211_HT_CAP_MAX_AMSDU = 0x800, IEEE80211_HT_CAP_DSSSCCK40 = 0x1000,
    IEEE80211_HT_MAX_AMPDU_64K = 3, IEEE80211_HT_MPDU_DENSITY_16 = 7, IEEE80211_HT_MCS_TX_DEFINED = 1 };
#define IEEE80211_VHT_CAP_MAX_MPDU_LENGTH_11454 2
#define IEEE80211_VHT_CAP_RXLDPC 0x10
#define IEEE80211_VHT_CAP_SHORT_GI_80 0x20
#define IEEE80211_VHT_CAP_TXSTBC 0x80
#define IEEE80211_VHT_CAP_RXSTBC_1 0x100
#define IEEE80211_VHT_CAP_RXSTBC_MASK 0x700
#define IEEE80211_VHT_CAP_SU_BEAMFORMER_CAPABLE 0x800
#define IEEE80211_VHT_CAP_SU_BEAMFORMEE_CAPABLE 0x1000
#define IEEE80211_VHT_CAP_BEAMFORMEE_STS_SHIFT 13
#define IEEE80211_VHT_CAP_SOUNDING_DIMENSIONS_SHIFT 16
#define IEEE80211_VHT_CAP_SOUNDING_DIMENSIONS_MASK (7 << 16)
#define IEEE80211_VHT_CAP_MU_BEAMFORMER_CAPABLE 0x80000
#define IEEE80211_VHT_CAP_MU_BEAMFORMEE_CAPABLE 0x100000
#define IEEE80211_VHT_CAP_HTC_VHT 0x400000
#define IEEE80211_VHT_CAP_MAX_A_MPDU_LENGTH_EXPONENT_MASK 0x3800000
enum { IEEE80211_VHT_MCS_SUPPORT_0_7, IEEE80211_VHT_MCS_SUPPORT_0_8, IEEE80211_VHT_MCS_SUPPORT_0_9,
    IEEE80211_VHT_MCS_NOT_SUPPORTED };
#define WLAN_CIPHER_SUITE_WEP40 0x000fac01
#define WLAN_CIPHER_SUITE_TKIP 0x000fac02
#define WLAN_CIPHER_SUITE_CCMP 0x000fac04
#define WLAN_CIPHER_SUITE_WEP104 0x000fac05
#define WLAN_CIPHER_SUITE_AES_CMAC 0x000fac06
#define WLAN_CIPHER_SUITE_GCMP 0x000fac08
#define WLAN_CIPHER_SUITE_GCMP_256 0x000fac09
#define WLAN_CIPHER_SUITE_CCMP_256 0x000fac0a
#define WLAN_CIPHER_SUITE_BIP_GMAC_128 0x000fac0b
#define WLAN_CIPHER_SUITE_BIP_GMAC_256 0x000fac0c
#define WLAN_CIPHER_SUITE_BIP_CMAC_256 0x000fac0d

/* frames */
struct ieee80211_hdr { __le16 frame_control, duration_id; u8 addr1[6], addr2[6], addr3[6]; __le16 seq_ctrl; u8 addr4[6]; } __packed __aligned(2);
struct ieee80211_hdr_3addr { __le16 frame_control, duration_id; u8 addr1[6], addr2[6], addr3[6]; __le16 seq_ctrl; } __packed __aligned(2);
struct ieee80211_mgmt {
    __le16 frame_control, duration; u8 da[6], sa[6], bssid[6]; __le16 seq_ctrl;
    union {
        struct { __le64 timestamp; __le16 beacon_int, capab_info; u8 variable[]; } __packed beacon;
        struct { __le64 timestamp; __le16 beacon_int, capab_info; u8 variable[]; } __packed probe_resp;
    } u;
} __packed __aligned(2);
static inline bool ieee80211_is_mgmt(__le16 fc) { return (fc & 0x0c) == 0; }
static inline bool ieee80211_is_ctl(__le16 fc) { return (fc & 0x0c) == 4; }
static inline bool ieee80211_is_data(__le16 fc) { return (fc & 0x0c) == 8; }
static inline bool ieee80211_is_data_qos(__le16 fc) { return (fc & 0x8c) == 0x88; }
static inline bool ieee80211_is_beacon(__le16 fc) { return (fc & 0xfc) == 0x80; }
static inline bool ieee80211_is_probe_resp(__le16 fc) { return (fc & 0xfc) == 0x50; }
static inline bool ieee80211_is_nullfunc(__le16 fc) { return (fc & 0xfc) == 0x48; }
static inline bool ieee80211_is_any_nullfunc(__le16 fc) { return (fc & 0x7c) == 0x48; }
static inline bool ieee80211_has_tods(__le16 fc) { return fc & 0x100; }
static inline bool ieee80211_has_fromds(__le16 fc) { return fc & 0x200; }
static inline bool ieee80211_has_protected(__le16 fc) { return fc & 0x4000; }
static inline unsigned ieee80211_hdrlen(__le16 fc)
{ return ieee80211_is_ctl(fc) ? 16 : 24 + (ieee80211_is_data(fc) ? ((fc & 0x300) == 0x300 ? 6 : 0) + ((fc & 0x80) ? 2 : 0) : 0); }
static inline u8 *ieee80211_get_SA(struct ieee80211_hdr *h) { return h->addr2; }
static inline u8 *ieee80211_get_DA(struct ieee80211_hdr *h) { return (h->frame_control & 0x100) ? h->addr3 : h->addr1; }

/* channels and capabilities */
struct ieee80211_channel { enum nl80211_band band; u32 center_freq; u16 hw_value; u32 flags; int max_power, max_reg_power; };
struct ieee80211_rate { u16 bitrate, hw_value, hw_value_short; u32 flags; };
struct ieee80211_mcs_info { u8 rx_mask[10]; __le16 rx_highest; u8 tx_params; u8 reserved[3]; } __packed;
struct ieee80211_sta_ht_cap { u16 cap; bool ht_supported; u8 ampdu_factor, ampdu_density; struct ieee80211_mcs_info mcs; };
struct ieee80211_vht_mcs_info { __le16 rx_mcs_map, rx_highest, tx_mcs_map, tx_highest; } __packed;
struct ieee80211_sta_vht_cap { bool vht_supported; u32 cap; struct ieee80211_vht_mcs_info vht_mcs; };
struct ieee80211_supported_band { struct ieee80211_channel *channels; struct ieee80211_rate *bitrates; enum nl80211_band band;
    int n_channels, n_bitrates; struct ieee80211_sta_ht_cap ht_cap; struct ieee80211_sta_vht_cap vht_cap; };
struct cfg80211_chan_def { struct ieee80211_channel *chan; enum nl80211_chan_width width; u32 center_freq1, center_freq2; };
struct cfg80211_ssid { u8 ssid[32]; u8 ssid_len; };
struct cfg80211_match_set { struct cfg80211_ssid ssid; };
struct cfg80211_sched_scan_plan { u32 interval, iterations; };
struct cfg80211_scan_info { bool aborted; };
struct cfg80211_scan_request { struct cfg80211_ssid *ssids; int n_ssids; u32 n_channels; const u8 *ie; size_t ie_len; u16 duration;
    bool duration_mandatory; u32 flags; u8 mac_addr[6], mac_addr_mask[6], bssid[6]; bool no_cck; struct ieee80211_channel *channels[64]; };
struct ieee80211_scan_ies { const u8 *ies[NUM_NL80211_BANDS]; size_t len[NUM_NL80211_BANDS]; const u8 *common_ies; size_t common_ie_len; };
struct ieee80211_scan_request { struct ieee80211_scan_ies ies; struct cfg80211_scan_request req; };
struct cfg80211_bitrate_mask { struct { u32 legacy; u8 ht_mcs[10]; u16 vht_mcs[8]; } control[NUM_NL80211_BANDS]; };
struct cfg80211_sar_freq_ranges { u32 start_freq, end_freq; };
struct cfg80211_sar_capa { int type; u32 num_freq_ranges; const struct cfg80211_sar_freq_ranges *freq_ranges; };
struct cfg80211_sar_sub_specs { s32 power; u32 freq_range_index; };
struct cfg80211_sar_specs { int type; u32 num_sub_specs; struct cfg80211_sar_sub_specs sub_specs[]; };
struct rate_info { u8 flags, bw, mcs, nss; u16 legacy; };
struct station_info { struct rate_info txrate; u64 filled; };
struct regulatory_request { enum nl80211_reg_initiator initiator; char alpha2[2]; enum nl80211_dfs_regions dfs_region; };
struct wiphy_wowlan_support { int d; };
struct ieee80211_iface_limit { u16 max, types; };
struct ieee80211_iface_combination { const struct ieee80211_iface_limit *limits; u32 num_different_channels; u16 max_interfaces;
    u8 n_limits; bool beacon_int_infra_match; };
struct wiphy { struct ieee80211_supported_band *bands[NUM_NL80211_BANDS]; u32 interface_modes, flags, features, regulatory_flags, rts_threshold;
    u32 available_antennas_tx, available_antennas_rx; int max_scan_ssids; u16 max_scan_ie_len; const struct wiphy_wowlan_support *wowlan;
    const struct cfg80211_sar_capa *sar_capa; const struct ieee80211_iface_combination *iface_combinations; int n_iface_combinations;
    int max_sched_scan_ssids, max_match_sets; u32 max_sched_scan_ie_len; struct device dev; char name[8]; u8 perm_addr[6];
    void (*reg_notifier)(struct wiphy *, struct regulatory_request *); void *priv; };
enum { REGULATORY_STRICT_REG = 1, REGULATORY_COUNTRY_IE_IGNORE = 2 };
#define wiphy_name(w) ((w)->name)
#define wiphy_dev(w) (&(w)->dev)
#define wiphy_ext_feature_set(w, f) ((void)(w))
enum { WIPHY_FLAG_SUPPORTS_TDLS = 1, WIPHY_FLAG_TDLS_EXTERNAL_SETUP = 2 };

/* interface, station, keys */
struct ieee80211_conf { u32 flags; struct cfg80211_chan_def chandef; };
struct ieee80211_vif; struct ieee80211_bss_conf; struct ieee80211_sta; struct ieee80211_tx_control; struct ieee80211_key_conf;
struct ieee80211_tx_queue_params; struct ieee80211_hw;
enum set_key_cmd { SET_KEY, DISABLE_KEY };
enum ieee80211_ampdu_mlme_action { IEEE80211_AMPDU_RX_START, IEEE80211_AMPDU_RX_STOP, IEEE80211_AMPDU_TX_START,
    IEEE80211_AMPDU_TX_STOP_CONT, IEEE80211_AMPDU_TX_STOP_FLUSH, IEEE80211_AMPDU_TX_STOP_FLUSH_CONT, IEEE80211_AMPDU_TX_OPERATIONAL };
enum { IEEE80211_AMPDU_TX_START_IMMEDIATE = 1 };
struct ieee80211_ampdu_params { enum ieee80211_ampdu_mlme_action action; struct ieee80211_sta *sta; u16 tid, ssn, buf_size; };
/* typed: the calls our program makes; void *: calls only the kernel would make */
struct ieee80211_ops {
    int (*start)(struct ieee80211_hw *); void (*stop)(struct ieee80211_hw *, bool);
    void (*tx)(struct ieee80211_hw *, struct ieee80211_tx_control *, struct sk_buff *);
    int (*config)(struct ieee80211_hw *, u32);
    int (*add_interface)(struct ieee80211_hw *, struct ieee80211_vif *);
    void (*remove_interface)(struct ieee80211_hw *, struct ieee80211_vif *);
    void (*configure_filter)(struct ieee80211_hw *, unsigned, unsigned *, u64);
    void (*bss_info_changed)(struct ieee80211_hw *, struct ieee80211_vif *, struct ieee80211_bss_conf *, u64);
    int (*start_ap)(struct ieee80211_hw *, struct ieee80211_vif *, struct ieee80211_bss_conf *);
    void (*stop_ap)(struct ieee80211_hw *, struct ieee80211_vif *, struct ieee80211_bss_conf *);
    int (*conf_tx)(struct ieee80211_hw *, struct ieee80211_vif *, unsigned, u16, const struct ieee80211_tx_queue_params *);
    int (*sta_add)(struct ieee80211_hw *, struct ieee80211_vif *, struct ieee80211_sta *);
    int (*sta_remove)(struct ieee80211_hw *, struct ieee80211_vif *, struct ieee80211_sta *);
    int (*set_key)(struct ieee80211_hw *, enum set_key_cmd, struct ieee80211_vif *, struct ieee80211_sta *, struct ieee80211_key_conf *);
    int (*ampdu_action)(struct ieee80211_hw *, struct ieee80211_vif *, struct ieee80211_ampdu_params *);
    void *add_chanctx, *remove_chanctx, *change_chanctx, *switch_vif_chanctx, *wake_tx_queue, *change_interface, *set_tim,
        *can_aggregate_in_amsdu, *sw_scan_start, *sw_scan_complete, *mgd_prepare_tx, *set_rts_threshold, *sta_statistics, *flush,
        *set_bitrate_mask, *set_antenna, *get_antenna, *reconfig_complete, *hw_scan, *cancel_hw_scan, *link_sta_rc_update, *set_sar_specs;
};
#define ieee80211_emulate_add_chanctx NULL
#define ieee80211_emulate_remove_chanctx NULL
#define ieee80211_emulate_change_chanctx NULL
#define ieee80211_emulate_switch_vif_chanctx NULL
enum { BSS_CHANGED_ASSOC = 1, BSS_CHANGED_BSSID = 2, BSS_CHANGED_BEACON_INT = 4, BSS_CHANGED_BEACON = 8, BSS_CHANGED_BEACON_ENABLED = 16,
    BSS_CHANGED_CQM = 32, BSS_CHANGED_MU_GROUPS = 64, BSS_CHANGED_ERP_SLOT = 128, BSS_CHANGED_PS = 256 };
enum { FIF_ALLMULTI = 1, FIF_OTHER_BSS = 2, FIF_FCSFAIL = 4, FIF_BCN_PRBRESP_PROMISC = 8 };

struct ieee80211_hw { struct ieee80211_conf conf; struct wiphy *wiphy; void *priv; u16 queues; int extra_tx_headroom, sta_data_size,
    vif_data_size, txq_data_size, chanctx_data_size; u16 max_rx_aggregation_subframes, max_tx_aggregation_subframes; };
#define ieee80211_hw_set(hw, f) ((void)(hw))
#define SET_IEEE80211_DEV(hw, d) ((void)(hw))
#define SET_IEEE80211_PERM_ADDR(hw, a) memcpy((hw)->wiphy->perm_addr, a, 6)
struct ieee80211_mu_group_data { u8 membership[8], position[16]; };
struct ieee80211_bss_conf { const u8 *bssid; u8 bssid_storage[6]; u16 aid_unused, beacon_int; u8 dtim_period; bool assoc_unused, use_short_slot, he_support;
    struct ieee80211_mu_group_data mu_group; struct cfg80211_chan_def chandef; bool enable_beacon; u32 basic_rates; s32 cqm_rssi_thold; u32 cqm_rssi_hyst; bool mu_mimo_owner; };
struct ieee80211_vif_cfg { bool assoc, ps; u16 aid; u8 ssid[32]; size_t ssid_len; };
struct ieee80211_txq { struct ieee80211_vif *vif; struct ieee80211_sta *sta; u8 tid, ac; u8 drv_priv[64] __aligned(8); };
struct ieee80211_vif { enum nl80211_iftype type; struct ieee80211_bss_conf bss_conf; struct ieee80211_vif_cfg cfg; u8 addr[6]; bool p2p; u32 driver_flags;
    struct ieee80211_txq *txq; u8 drv_priv[2048] __aligned(8); };
struct ieee80211_link_sta { struct ieee80211_sta *sta; u32 supp_rates[NUM_NL80211_BANDS]; struct ieee80211_sta_ht_cap ht_cap; struct ieee80211_sta_vht_cap vht_cap;
    enum ieee80211_sta_rx_bandwidth bandwidth; u8 rx_nss; int smps_mode; struct { u16 max_amsdu_len, max_rc_amsdu_len; } agg; };
struct ieee80211_sta { u8 addr[6]; u16 aid; bool wme, tdls; u8 max_sp; struct ieee80211_link_sta deflink; struct ieee80211_txq *txq[17];
    u8 drv_priv[2048] __aligned(8); };
struct ieee80211_key_conf { void *d; u64 tx_pn; u32 cipher; u8 icv_len, iv_len, hw_key_idx; s8 keyidx; u16 flags; u8 keylen; u8 key[32]; };
struct ieee80211_tx_queue_params { u16 txop, cw_min, cw_max; u8 aifs; bool acm; };
struct ieee80211_tx_control { struct ieee80211_sta *sta; };
struct ieee80211_tx_info {
    u32 flags; u8 band, hw_queue;
    struct { struct ieee80211_vif *vif; struct ieee80211_key_conf *hw_key; u32 flags; bool use_rts, short_preamble, use_cts_prot; } control;
    struct { u8 status_driver_data[16]; } status;
};
#define IEEE80211_SKB_CB(s) ((struct ieee80211_tx_info *)(void *)(s)->cb)
_Static_assert(sizeof(struct ieee80211_tx_info) <= 64, "tx info");
struct ieee80211_rx_status { u64 mactime; u32 flag; u16 freq; u8 enc_flags, encoding, bw, rate_idx, nss; s8 signal; u8 chains; s8 chain_signal[4];
    u8 antenna, band; u32 ampdu_reference; u8 zero_length_psdu_type; };
#define IEEE80211_SKB_RXCB(s) ((struct ieee80211_rx_status *)(void *)(s)->cb)
enum { RX_ENC_FLAG_SHORT_GI = 1, RX_ENC_FLAG_LDPC = 2, RX_ENC_FLAG_STBC_MASK = 4 };

static inline int ieee80211_channel_to_frequency(int c, enum nl80211_band b)
{ return b == NL80211_BAND_2GHZ ? (c == 14 ? 2484 : 2407 + 5 * c) : 5000 + 5 * c; }
static inline bool cfg80211_ssid_eq(struct cfg80211_ssid *a, struct cfg80211_ssid *b)
{ return a->ssid_len == b->ssid_len && !memcmp(a->ssid, b->ssid, a->ssid_len); }
static inline int cfg80211_get_ies_channel_number(const u8 *ie, size_t n, enum nl80211_band b)
{ size_t i; (void)b; for (i = 0; i + 2 < n; i += 2u + ie[i + 1]) { if (ie[i] == 3) return ie[i + 2]; if (ie[i] == 61) return ie[i + 2]; } return -1; }
static inline void ieee80211_tx_info_clear_status(struct ieee80211_tx_info *i) { memset(&i->status, 0, sizeof(i->status)); }
#define ieee80211_vif_is_mld(v) 0
static inline bool ieee80211_vif_is_mesh(struct ieee80211_vif *v) { return v->type == NL80211_IFTYPE_MESH_POINT; }

/* what the rest of our program provides */
struct sk_buff *ieee80211_beacon_get_tim(struct ieee80211_hw *, struct ieee80211_vif *, u16 *tim, u16 *len, u32 link);
struct sk_buff *ieee80211_proberesp_get(struct ieee80211_hw *, struct ieee80211_vif *);
struct sk_buff *ieee80211_pspoll_get(struct ieee80211_hw *, struct ieee80211_vif *);
struct sk_buff *ieee80211_nullfunc_get(struct ieee80211_hw *, struct ieee80211_vif *, int link, bool qos);
struct sk_buff *ieee80211_probereq_get(struct ieee80211_hw *, const u8 *addr, const u8 *ssid, size_t n, size_t extra);
struct ieee80211_sta *ieee80211_find_sta(struct ieee80211_vif *, const u8 *addr);
struct ieee80211_sta *ieee80211_find_sta_by_ifaddr(struct ieee80211_hw *, const u8 *addr, const u8 *local);
void ieee80211_iterate_stations_atomic(struct ieee80211_hw *, void (*)(void *, struct ieee80211_sta *), void *);
void ieee80211_iterate_active_interfaces_atomic(struct ieee80211_hw *, u32, void (*)(void *, u8 *, struct ieee80211_vif *), void *);
void ieee80211_tx_status_irqsafe(struct ieee80211_hw *, struct sk_buff *);
void ieee80211_rx_irqsafe(struct ieee80211_hw *, struct sk_buff *);
static inline void ieee80211_rx_napi(struct ieee80211_hw *h, void *s, struct sk_buff *b, void *n) { (void)s; (void)n; ieee80211_rx_irqsafe(h, b); }
static inline void ieee80211_free_txskb(struct ieee80211_hw *h, struct sk_buff *s) { (void)h; compat_free_skb(s); }
static inline struct sk_buff *ieee80211_tx_dequeue(struct ieee80211_hw *h, struct ieee80211_txq *q) { (void)h; (void)q; return NULL; }
static inline void ieee80211_txq_get_depth(struct ieee80211_txq *q, unsigned long *f, unsigned long *b) { (void)q; *f = 0; if (b) *b = 0; }
static inline int ieee80211_start_tx_ba_session(struct ieee80211_sta *s, u16 tid, u16 t) { (void)s; (void)tid; (void)t; return -EINVAL; }
#define ieee80211_vif_type_p2p(v) ((v)->type)
static inline void ieee80211_stop_tx_ba_cb_irqsafe(struct ieee80211_vif *v, const u8 *a, u16 t) { (void)v; (void)a; (void)t; }
static inline void ieee80211_connection_loss(struct ieee80211_vif *v) { (void)v; }
static inline void ieee80211_cqm_rssi_notify(struct ieee80211_vif *v, enum nl80211_cqm_rssi_threshold_event e, s32 l, gfp_t g) { (void)v; (void)e; (void)l; (void)g; }
static inline void ieee80211_restart_hw(struct ieee80211_hw *h) { (void)h; compat_log("err", "chip asks for a restart\n"); }
static inline void ieee80211_scan_completed(struct ieee80211_hw *h, struct cfg80211_scan_info *i) { (void)h; (void)i; }
static inline void ieee80211_stop_queues(struct ieee80211_hw *h) { (void)h; }
static inline void ieee80211_wake_queues(struct ieee80211_hw *h) { (void)h; }
static inline void ieee80211_request_smps(struct ieee80211_vif *v, u32 l, enum ieee80211_smps_mode m) { (void)v; (void)l; (void)m; }
static inline int ieee80211_register_hw(struct ieee80211_hw *h) { (void)h; return 0; }
static inline void ieee80211_unregister_hw(struct ieee80211_hw *h) { (void)h; }
static inline u32 cfg80211_calculate_bitrate(struct rate_info *r) { (void)r; return 0; }
static inline struct ieee80211_hw *wiphy_to_ieee80211_hw(struct wiphy *w) { return w->priv; }
static inline int regulatory_hint(struct wiphy *w, const char *a) { (void)w; (void)a; return 0; }
#define ieee80211_iter_keys_rcu(h, v, f, d) do { (void)(h); (void)(v); (void)(f); (void)(d); } while (0)
#define ieee80211_iter_keys(h, v, f, d) ieee80211_iter_keys_rcu(h, v, f, d)
#define ieee80211_queue_work(h, w) ((void)(h), compat_queue(w, 0))
#define ieee80211_queue_delayed_work(h, w, d) ((void)(h), compat_queue(&(w)->work, d))
#endif
