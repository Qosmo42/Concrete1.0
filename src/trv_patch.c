/*
 * SEA802-Z01 / HC32L130 - replacement temperature regulator, v11
 *
 * Hooks (see patch.py):
 *   main @0xAA94  bl 0x91f4  ->  bl trv_init_hook   (zero our RAM, stock init)
 *   main @0xAAD2  bl 0x5140  ->  bl trv_rx_hook     (our Zigbee DPs, then stock RX dispatch)
 *   main @0xAB28  bl 0xa07c  ->  bl trv_regulator   (replaces stock FUN_0000a07c)
 *
 * Contract with stock code (same as the stock regulator):
 *   - called every ~30 s from main, only when adapted, motor idle, display off
 *   - reads ST_TEMP / ST_SETPOINT / flags, writes ST_TARGET (ticks, 0 = closed, ST_STROKE = open)
 *   - FUN_0000af30 (called right after) moves the motor when ST_TARGET changes
 *   - anti-scaling (FUN_00004bb4) is called at the end, like in stock
 *
 * Differences vs stock:
 *   - PI controller (fixed point) instead of 4-band step logic with 0.8 C dead zone
 *   - critical battery: park ONCE at batt_park_pm (default 10 %, chosen when flashing, DP 139)
 *     and stop moving (stock: forced 100 %); frost protection still opens fully below 5 C
 *   - NiMH cells (batt_type, chosen when flashing or DP 142): own % curve and park/exit thresholds
 *   - battery % counted from the cut-off voltage (0 % = park point)
 *   - cut-off voltage (2 cells at rest, 2.00..2.60 V in 50 mV steps), one per cell type,
 *     chosen when flashing or by DP 143; with a cut-off >= 2.15 V the stock critical level
 *     (< 2151 mV) parks as well, below that only our own threshold counts
 *   - movement rate limiting (min step / min interval)
 *   - extra Tuya DPs for zigbee2mqtt (ignored by Tuya gateways/app):
 *       reports  3 heating, 131 valve %, 132 battery mV, 133 PI demand %, 134 regulator mode,
 *                135 motor moves, 140 battery %, 141 control temperature
 *       writable 136 external (room) temperature, 137 Kp, 138 Ti, 139 park position %,
 *                142 battery type (0 alkaline/lithium, 1 NiMH), 143 cut-off voltage of that type, mV
 *                145 external window open: minutes to hold the valve closed (0 = closed window), v6+
 *                147 Kd: derivative gain used with the room sensor (0 = off), v9+
 *                148 any parameter: (index << 16) | value, answered with the value applied, v10+
 *                149 read a parameter: index, answered on DP 148; 255 = all of them, a few per cycle, v10+
 *   - stock_thermostat (parameter 25, DP 148, v11): the original regulator FUN_0000a07c (still in flash, only no
 *     longer called) runs again; battery park with our cut-off / park opening, reports and DP 145 stay ours
 *   - with a room sensor (DP 136) the PI gets a derivative term on the room temperature (v9): a fast
 *     rise means heat still stored in the radiator, so the valve closes before the setpoint is reached
 *   - OFF + frost protection, window-open, "On" (ring > 30 C) and mode 0x13C as in stock
 */
#include <stdint.h>
#include "stock.h"

/* ======================================================================== */
/* Parameters: defaults in flash at 0xB900 (tools/setparams.py can edit),    */
/* active copy in RAM, Kp/Ti/park overridable from Zigbee (sector 0xF800).   */
/* ======================================================================== */
/* limits of the shared table (common/trv_core.h), 2 x AA. As in tools/sea802_tool.py. */
#define CORE_LIMITS { \
    {1, 50}, {10, 600}, {0, 500}, {100, 1000}, {0, 200}, {0, 10}, {10, 300}, {60, 3600}, {50, 1000}, {0, 1000}, \
    {-50, 50}, {1, 20}, {0, 200}, {60, 3600}, {0, 1000}, {2100, 3000}, {300, 14400}, {30, 1440}, {0, 50}, {0, 1}, \
    {2000, 2600}, {2400, 2900}, {2000, 2600}, {0, 50}, {120, 1800}, {0, 1}, {0, 168}, {0, 0}, {800, 1300}, {0, 0}, \
}
#include "../common/trv_core.h"

typedef struct {
    uint32_t magic;                /* 'TRVP'                                         */
    uint16_t version;
    core_params_t c;               /* the shared table, DP 148 index = field order    */
} trv_params_t;

#define PARAMS_MAGIC 0x50565254u   /* "TRVP" */

__attribute__((section(".params"), used))
const volatile trv_params_t trv_params = {
    .magic           = PARAMS_MAGIC,
    .version         = 12,
    .c = {
        .kp_pm_per_dc    = 12,    /* 12 %/C                                        */
        .ti_min          = 150,   /* 150 min                                       */
        .open_pm         = 30,    /* 3 % of stroke                                  */
        .max_pm          = 1000,
        .close_pm        = 20,    /* < 2 % -> closed, > 4 % -> reopen                */
        .deadband_dc     = 1,     /* 0.1 C                                          */
        .min_step_pm     = 20,    /* 2 % of stroke                                  */
        .min_interval_s  = 300,   /* 5 min                                          */
        .big_step_pm     = 100,   /* 10 %                                           */
        .i_init_pm       = 200,   /* 20 %                                           */
        .head_comp_dc    = 0,
        .boost_err_dc    = 3,
        .boost_pm        = 0,     /* off                                            */
        .boost_period_s  = 600,
        .batt_park_pm    = 100,   /* 10 % of stroke                                 */
        .batt_exit_mv    = 2300,
        .ext_timeout_s   = 2700,  /* 45 min                                         */
        .report_full_min = 360,   /* 6 h                                            */
        .int_band_dc     = 10,    /* integrate only within +-1.0 C of the setpoint   */
        .batt_type       = 0,     /* alkaline; NiMH chosen when flashing or by DP 142 */
        .nimh_park_mv    = 2300,  /* 1.15 V per cell AT REST: an empty Eneloop rests at 1.10-1.20 V */
        .nimh_exit_mv    = 2600,  /* 1.30 V per cell at rest: only freshly charged cells          */
        .batt_park_mv    = 2150,  /* = stock critical level                                       */
        .kd_pm           = 10,    /* 1 %/0.1 C over 20-30 min (simulation: plant_ext in README)   */
        .d_sample_s      = 600,   /* 10 min: rise measured over the last 20-30 min                */
        .stock_thermostat = 0,
        .rezero_h        = 24,    /* v12: close to the end stop after 24 h without                */
        .head_offset_dc  = 0,     /* TRV06 only                                                   */
        .batt_cal_pm     = 1000,
        .sensor_comp     = 0,     /* N-TRV16 only                                                 */
    },
};

/* settings written over Zigbee, persisted in sector 0xF800 */
typedef struct {
    uint32_t magic;            /* 'TRVU' */
    uint16_t kp_pm_per_dc;
    uint16_t ti_min;
    uint16_t batt_park_pm;
    uint16_t sum;              /* 16-bit sum of the 3 fields above + 0x5A5A (v2 reads only up to here) */
    uint16_t batt_type;        /* added in v3; erased (0xFFFF) in records written by v2  */
    uint16_t sum3;             /* 0xA5A5 + kp + ti + park + batt_type                    */
    uint16_t cut_alk_mv;       /* added in v4: cut-off voltages per cell type            */
    uint16_t cut_nimh_mv;
    uint16_t sum4;             /* 0x5AA5 + kp + ti + park + batt_type + both cut-offs    */
    uint16_t rsv;              /* 0xFFFF (v6 used it for the mode lock flag, ignored since v7) */
    uint16_t rsv2;             /* 0xFFFF (AVATTO: compensation flag, its sum and a reserved word */
    uint16_t rsv3;             /*         sit at these offsets; Kd is at offset 28 in both)    */
    uint16_t kd_pm;            /* added in v9                                                 */
    uint16_t sum_kd;           /* 0xA55A + kd_pm                                              */
} trv_user_cfg_t;

/* v10: right after it (offset 32) the parameter snapshot core_x_t (common/trv_core.h) */

typedef struct {
    trv_user_cfg_t a;
    core_x_t x;
} trv_user_rec_t;

#define CUT_MIN_MV 2000u
#define STOCK_CRIT_MV 2150u     /* stock level 2: < 2151 mV for 4 readings */
#define CUT_MAX_MV 2600u
#define CUT_STEP_MV 50u
#define EXIT_MARGIN_MV 150u

#define USER_MAGIC 0x55565254u     /* "TRVU" */

/* ======================================================================== */
/* RAM (0x20001F00.., above the stock stack, zeroed by trv_init_hook)        */
/* ======================================================================== */
typedef struct {
    uint32_t magic;            /* 'TRVS' when valid            */
    uint32_t last_sec;         /* RTC seconds of the last regulator call (day wrap) */
    uint32_t now;              /* core clock: monotonic seconds  */
    core_t   c;                /* shared regulator state         */
    uint16_t runs;             /* regulator calls                */
    uint8_t  win_frost;        /* frost protection latch while a window is open */
} trv_state_t;


typedef struct {
    core_ext_t ext;            /* room sensor (DP 136), core clock */
    uint8_t  net_prev;
    uint32_t full_age_s;       /* seconds since last full report                 */
    uint32_t batt_age_s;       /* seconds since last battery report              */
    uint16_t dirty;            /* bit per report item                            */
    uint16_t seq;
    uint16_t sent_mv;
    uint8_t  sent_heat, sent_valve, sent_demand, sent_mode, sent_batt_pct;
    uint8_t  sent_win;
    uint8_t  pdump;            /* v10: parameter dump in progress: next item + 1 (1 = header) */
    int16_t  sent_tctrl;       /* control temperature last reported (v8) */
    uint32_t win_left_s;       /* external window open: seconds left (0 = not open) */
    uint32_t pmask;            /* v10: parameters set over Zigbee (DP 148), kept in the snapshot */
} trv_link_t;

__attribute__((section(".pram.0"))) trv_state_t  trv_state;     /* fixed at 0x20001F00 */
__attribute__((section(".pram"))) trv_params_t trv_cfg;      /* active parameters */
__attribute__((section(".pram"))) trv_link_t   trv_link;

extern uint32_t __pram_start, __pram_end;

#define STATE_MAGIC 0x53565254u    /* "TRVS" */

/* ======================================================================== */

static uint32_t elapsed(uint32_t now, uint32_t then)
{
    return (now >= then) ? (now - then) : (now + 86400u - then);
}


static uint16_t user_sum(const trv_user_cfg_t *u)
{
    return (uint16_t)(0x5A5Au + u->kp_pm_per_dc + u->ti_min + u->batt_park_pm);
}

static uint16_t user_sum3(const trv_user_cfg_t *u)
{
    return (uint16_t)(0xA5A5u + u->kp_pm_per_dc + u->ti_min + u->batt_park_pm + u->batt_type);
}

static uint16_t user_sum4(const trv_user_cfg_t *u)
{
    return (uint16_t)(0x5AA5u + u->kp_pm_per_dc + u->ti_min + u->batt_park_pm + u->batt_type
                      + u->cut_alk_mv + u->cut_nimh_mv);
}

static int cut_ok(uint32_t mv)
{
    return mv >= CUT_MIN_MV && mv <= CUT_MAX_MV;
}

static uint16_t *cut_of_type(void)
{
    return trv_cfg.c.batt_type == 1 ? &trv_cfg.c.nimh_park_mv : &trv_cfg.c.batt_park_mv;
}

static void cfg_load(void)
{
    const volatile uint16_t *src = (const volatile uint16_t *)&trv_params;
    uint16_t *dst = (uint16_t *)&trv_cfg;
    for (uint32_t i = 0; i < sizeof(trv_params_t) / 2; i++)
        dst[i] = src[i];
    trv_link.pmask = 0;

    const volatile trv_user_cfg_t *u = (const volatile trv_user_cfg_t *)USER_CFG_ADDR;
    trv_user_cfg_t c = { u->magic, u->kp_pm_per_dc, u->ti_min, u->batt_park_pm, u->sum, u->batt_type, u->sum3,
                         u->cut_alk_mv, u->cut_nimh_mv, u->sum4, 0, 0, 0, u->kd_pm, u->sum_kd };
    const volatile core_x_t *ux = (const volatile core_x_t *)(USER_CFG_ADDR + sizeof(trv_user_cfg_t));
    if (c.magic == USER_MAGIC && c.sum == user_sum(&c)) {
        if (c.kp_pm_per_dc >= 1 && c.kp_pm_per_dc <= 50) trv_cfg.c.kp_pm_per_dc = c.kp_pm_per_dc;
        if (c.ti_min >= 10 && c.ti_min <= 600)            trv_cfg.c.ti_min = c.ti_min;
        if (c.batt_park_pm <= 1000)                       trv_cfg.c.batt_park_pm = c.batt_park_pm;
        if (c.sum3 == user_sum3(&c) && c.batt_type <= 1)  trv_cfg.c.batt_type = c.batt_type;
        if (c.sum4 == user_sum4(&c)) {
            if (cut_ok(c.cut_alk_mv))  trv_cfg.c.batt_park_mv = c.cut_alk_mv;
            if (cut_ok(c.cut_nimh_mv)) trv_cfg.c.nimh_park_mv = c.cut_nimh_mv;
        }
        if (c.sum_kd == (uint16_t)(0xA55Au + c.kd_pm) && c.kd_pm <= CORE_KD_MAX) trv_cfg.c.kd_pm = c.kd_pm;
        core_x_load(ux, &trv_cfg.c, &trv_link.pmask, 0);
    }
}

static void cfg_save(void)
{
    trv_user_rec_t r;                       /* filled field by field: no memset/memcpy in this image */
    trv_user_cfg_t *c = &r.a;
    c->magic = USER_MAGIC;
    c->kp_pm_per_dc = trv_cfg.c.kp_pm_per_dc;
    c->ti_min = trv_cfg.c.ti_min;
    c->batt_park_pm = trv_cfg.c.batt_park_pm;
    c->batt_type = trv_cfg.c.batt_type;
    c->cut_alk_mv = trv_cfg.c.batt_park_mv;
    c->cut_nimh_mv = trv_cfg.c.nimh_park_mv;
    c->rsv = c->rsv2 = c->rsv3 = 0xFFFFu;
    c->kd_pm = trv_cfg.c.kd_pm;
    c->sum_kd = (uint16_t)(0xA55Au + trv_cfg.c.kd_pm);
    c->sum = user_sum(c);
    c->sum3 = user_sum3(c);
    c->sum4 = user_sum4(c);
    core_x_fill(&r.x, &trv_cfg.c, trv_link.pmask, trv_cfg.version);
    STOCK_FLASH_WRITE(USER_CFG_ADDR, &r, sizeof(r));
}

/* ======================================================================== */
/* Tuya MCU frames (protocol v2: 55 AA 02 seq16 cmd len16 data sum8)          */
/* ======================================================================== */
#define DP_T_BOOL  1
#define DP_T_VALUE 2
#define DP_T_ENUM  4

#define DP_HEATING     3
#define DP_VALVE_PCT   131
#define DP_BATT_MV     132
#define DP_DEMAND      133
#define DP_MODE        134
#define DP_MOVES       135
#define DP_EXT_TEMP    136
#define DP_KP          137
#define DP_TI          138
#define DP_PARK_PCT    139
#define DP_BATT_PCT    140
#define DP_TCTRL       141
#define DP_BATT_TYPE   142        /* value 0 alkaline/lithium, 1 NiMH (writable) */
#define DP_CUTOFF      143        /* value mV, cut-off of the selected cell type (writable) */
#define DP_WINDOW      145        /* value min: external window open, hold closed this long (0 = closed) */
#define DP_KD          147        /* value: derivative gain with the room sensor, 0..50 (writable, v9) */
#define DP_PARAM       148        /* value: (index << 16) | value, any parameter (writable, v10) */
#define DP_PARAM_READ  149        /* value: index to read (answer on DP 148), 255 = all (v10) */
#define PARAM_HDR      0xFFu      /* DP 148 index of the dump header: (params version << 8) | count */
#define WIN_MAX_MIN    1440u

static void tuya_send(uint8_t cmd, uint16_t seq, uint8_t dp, uint8_t type, int32_t value)
{
    uint8_t f[20];
    uint8_t vlen = (type == DP_T_VALUE) ? 4 : 1;
    uint8_t n = 0;
    f[n++] = 0x55; f[n++] = 0xAA; f[n++] = 0x02;
    f[n++] = (uint8_t)(seq >> 8); f[n++] = (uint8_t)seq;
    f[n++] = cmd;
    f[n++] = 0; f[n++] = (uint8_t)(4 + vlen);
    f[n++] = dp; f[n++] = type; f[n++] = 0; f[n++] = vlen;
    if (vlen == 4) {
        f[n++] = (uint8_t)((uint32_t)value >> 24); f[n++] = (uint8_t)((uint32_t)value >> 16);
        f[n++] = (uint8_t)((uint32_t)value >> 8);
    }
    f[n++] = (uint8_t)value;
    uint8_t sum = 0;
    for (uint8_t i = 0; i < n; i++) sum = (uint8_t)(sum + f[i]);
    f[n++] = sum;

    /* same wake sequence as the stock senders */
    GPIO_PBOUT &= ~PB04_WAKE;
    STOCK_DELAY_MS(5);
    STOCK_UART_WRITE(n, f);
    STOCK_DELAY_MS(2);
    GPIO_PBOUT |= PB04_WAKE;
}

/* report items */
enum { R_HEAT, R_VALVE, R_DEMAND, R_MODE, R_BATT_MV, R_BATT_PCT, R_MOVES, R_TCTRL,
       R_EXT, R_KP, R_TI, R_PARK, R_BTYPE, R_CUT, R_WIN, R_KD, R_COUNT };   /* R_COUNT <= 16 (dirty is u16) */

/* Remaining capacity (permille) vs resting voltage of 2 cells (the head draws only uA between motor
 * moves). Approximate. NiMH: empty cells recover to ~1.10-1.20 V at rest, full ones rest at
 * ~1.38-1.42 V; with the default 2.30 V cut-off the battery % is 0/15/40/60/80/95/100 at the points.
 * Alkaline: linear 2.00 V = 0, 3.00 V = full (with the 2.15 V cut-off: the old 2.15..3.00 V scale). */
static const uint16_t nimh_mv[] = { 2000, 2300, 2400, 2480, 2540, 2600, 2700, 2780 };

static uint32_t capacity_pm(uint32_t mv)
{
    return core_capacity_pm(&trv_cfg.c, mv, nimh_mv, 2000, 3000);
}

/* battery voltage at rest (stock measurement every 30 s) with the battery scale, 0 = not measured yet */
static uint32_t batt_mv(void)
{
    return (uint32_t)ST_BATT_MV * trv_cfg.c.batt_cal_pm / 1000u;
}

/* core clock: monotonic seconds (the RTC counter wraps every day) */
static uint32_t mono_now(void)
{
    return trv_state.now + elapsed(ST_RTC_SECONDS, trv_state.last_sec);
}

/* battery % = capacity left above the cut-off: 0 % exactly where the valve parks */
static uint8_t batt_pct(uint32_t mv)
{
    uint32_t c0 = capacity_pm(*cut_of_type());
    uint32_t c = capacity_pm(mv);
    if (c0 >= 1000) return c >= 1000 ? 100 : 0;
    if (c <= c0) return 0;
    return (uint8_t)((c - c0) * 100u / (1000u - c0));
}

/* parameter i (or all for i >= CORE_NP) back to the image default; returns 1 if the record must be saved */
static uint32_t param_reset(uint32_t i)
{
    return (uint32_t)core_param_reset(&trv_cfg.c, &trv_params.c, &trv_link.pmask, i);
}

/* DP 148 frame for one parameter (or the header): (index << 16) | value as uint16 */
static void param_send(uint8_t cmd, uint16_t seq, uint32_t i)
{
    const uint16_t *cur = (const uint16_t *)&trv_cfg.c;
    uint32_t v = (i == PARAM_HDR) ? ((uint32_t)trv_cfg.version << 8) | CORE_NP : (i < CORE_NP ? cur[i] : 0xFFFFu);
    tuya_send(cmd, seq, DP_PARAM, DP_T_VALUE, (int32_t)((i << 16) | v));
}

static void report_item(uint32_t item)
{
    trv_state_t *s = &trv_state;
    trv_link_t *l = &trv_link;
    uint16_t seq = (uint16_t)(0x0E00u | item);   /* outside every seq the stock firmware tracks */

    switch (item) {
    case R_HEAT:
        l->sent_heat = s->c.cmd_pm ? 1 : 0;
        tuya_send(0x06, seq, DP_HEATING, DP_T_BOOL, l->sent_heat);
        break;
    case R_VALVE:
        l->sent_valve = (uint8_t)((s->c.cmd_pm + 5u) / 10u);
        tuya_send(0x06, seq, DP_VALVE_PCT, DP_T_VALUE, l->sent_valve);
        break;
    case R_DEMAND:
        l->sent_demand = (uint8_t)(s->c.u_pm / 10);
        tuya_send(0x06, seq, DP_DEMAND, DP_T_VALUE, l->sent_demand);
        break;
    case R_MODE:
        l->sent_mode = s->c.mode;
        tuya_send(0x06, seq, DP_MODE, DP_T_ENUM, l->sent_mode);
        break;
    case R_BATT_MV:
        l->sent_mv = (uint16_t)batt_mv();
        tuya_send(0x06, seq, DP_BATT_MV, DP_T_VALUE, l->sent_mv);
        break;
    case R_BATT_PCT:
        l->sent_batt_pct = batt_pct(batt_mv());
        tuya_send(0x06, seq, DP_BATT_PCT, DP_T_VALUE, l->sent_batt_pct);
        break;
    case R_MOVES:
        tuya_send(0x06, seq, DP_MOVES, DP_T_VALUE, s->c.moves);
        break;
    case R_TCTRL:
        l->sent_tctrl = s->c.tctrl_dc;
        tuya_send(0x06, seq, DP_TCTRL, DP_T_VALUE, s->c.tctrl_dc);
        break;
    case R_EXT:
        tuya_send(0x06, seq, DP_EXT_TEMP, DP_T_VALUE, l->ext.valid ? l->ext.temp : 0);
        break;
    case R_KP:
        tuya_send(0x06, seq, DP_KP, DP_T_VALUE, trv_cfg.c.kp_pm_per_dc);
        break;
    case R_TI:
        tuya_send(0x06, seq, DP_TI, DP_T_VALUE, trv_cfg.c.ti_min);
        break;
    case R_PARK:
        tuya_send(0x06, seq, DP_PARK_PCT, DP_T_VALUE, trv_cfg.c.batt_park_pm / 10);
        break;
    case R_BTYPE:
        tuya_send(0x06, seq, DP_BATT_TYPE, DP_T_VALUE, trv_cfg.c.batt_type);
        break;
    case R_CUT:
        tuya_send(0x06, seq, DP_CUTOFF, DP_T_VALUE, *cut_of_type());
        break;
    case R_WIN:
        l->sent_win = l->win_left_s ? 1 : 0;
        tuya_send(0x06, seq, DP_WINDOW, DP_T_VALUE, (int32_t)((l->win_left_s + 59u) / 60u));
        break;
    case R_KD:
        tuya_send(0x06, seq, DP_KD, DP_T_VALUE, trv_cfg.c.kd_pm);
        break;
    }
}

/* Called once per regulator cycle: mark changed items, send up to 3 of them. */
static void reports_service(uint32_t dt)
{
    trv_state_t *s = &trv_state;
    trv_link_t *l = &trv_link;
    uint8_t net = ST_NET_STATE;

    l->full_age_s += dt;
    l->batt_age_s += dt;

    if (net != 1) {
        l->net_prev = net;
        return;
    }
    if (l->net_prev != 1)
        l->pdump = 1;                              /* after start / rejoin: all parameters once */
    if (l->net_prev != 1 || l->full_age_s >= (uint32_t)trv_cfg.c.report_full_min * 60u) {
        l->dirty = (1u << R_COUNT) - 1u;
        l->full_age_s = 0;
        l->batt_age_s = 0;
    }
    l->net_prev = net;

    uint8_t heat = s->c.cmd_pm ? 1 : 0;
    uint8_t valve = (uint8_t)((s->c.cmd_pm + 5u) / 10u);
    uint8_t demand = (uint8_t)(s->c.u_pm / 10);
    uint32_t mv = batt_mv();
    int32_t dmv = (int32_t)mv - (int32_t)l->sent_mv;

    if (heat != l->sent_heat)   l->dirty |= 1u << R_HEAT;
    if (valve != l->sent_valve) l->dirty |= (1u << R_VALVE) | (1u << R_MOVES);
    if (demand + 2 <= l->sent_demand || demand >= l->sent_demand + 2)
        l->dirty |= (1u << R_DEMAND) | (1u << R_TCTRL);
    if (s->c.mode != l->sent_mode) l->dirty |= (1u << R_MODE) | (1u << R_TCTRL);
    if (s->c.tctrl_dc >= l->sent_tctrl + 2 || s->c.tctrl_dc + 2 <= l->sent_tctrl)
        l->dirty |= 1u << R_TCTRL;                 /* v8: control temperature changed by >= 0.2 C */
    if ((l->win_left_s ? 1 : 0) != l->sent_win) l->dirty |= 1u << R_WIN;
    if (l->batt_age_s >= 3600u || dmv >= 30 || dmv <= -30) {
        l->dirty |= (1u << R_BATT_MV) | (1u << R_BATT_PCT) | (1u << R_TCTRL) | (1u << R_MOVES);
        l->batt_age_s = 0;
    }

    uint32_t sent = 0;
    for (uint32_t i = 0; i < R_COUNT && sent < 3; i++) {
        if (l->dirty & (1u << i)) {
            l->dirty &= (uint16_t)~(1u << i);
            report_item(i);
            sent++;
        }
    }
    for (; l->pdump && sent < 3; sent++) {         /* parameter dump uses what is left of the 3 frames */
        param_send(0x06, (uint16_t)(0x0E20u + l->pdump), l->pdump == 1 ? PARAM_HDR : l->pdump - 2u);
        l->pdump = (uint8_t)(l->pdump >= CORE_NP + 1u ? 0 : l->pdump + 1u);
    }
}

/* ======================================================================== */
/* RX hook: consume DP writes for our DPs before the stock dispatcher       */
/* ======================================================================== */
static int32_t be32(const volatile uint8_t *p)
{
    return (int32_t)(((uint32_t)p[0] << 24) | ((uint32_t)p[1] << 16) | ((uint32_t)p[2] << 8) | p[3]);
}

static void handle_write(uint16_t seq, uint8_t dp, int32_t v)
{
    trv_link_t *l = &trv_link;
    uint32_t save = 0;

    switch (dp) {
    case DP_EXT_TEMP:
        if (v > -200 && v < 500 && v != 0) {
            if (!l->ext.valid)
                trv_state.c.pend = 1;    /* control source changes: PI at once */
            l->ext.temp = (int16_t)v;
            l->ext.sec = mono_now();
            l->ext.valid = 1;
            l->ext.lost = 0;
        } else {
            l->ext.valid = 0;            /* 0 / out of range = stop using external temp */
        }
        tuya_send(0x05, seq, DP_EXT_TEMP, DP_T_VALUE, l->ext.valid ? l->ext.temp : 0);
        return;
    case DP_KP:
        if (v >= 1 && v <= 50 && v != trv_cfg.c.kp_pm_per_dc) { trv_cfg.c.kp_pm_per_dc = (uint16_t)v; save = 1; }
        tuya_send(0x05, seq, DP_KP, DP_T_VALUE, trv_cfg.c.kp_pm_per_dc);
        break;
    case DP_TI:
        if (v >= 10 && v <= 600 && v != trv_cfg.c.ti_min) { trv_cfg.c.ti_min = (uint16_t)v; save = 1; }
        tuya_send(0x05, seq, DP_TI, DP_T_VALUE, trv_cfg.c.ti_min);
        break;
    case DP_KD:
        if (v >= 0 && v <= (int32_t)CORE_KD_MAX && v != trv_cfg.c.kd_pm) { trv_cfg.c.kd_pm = (uint16_t)v; save = 1; }
        tuya_send(0x05, seq, DP_KD, DP_T_VALUE, trv_cfg.c.kd_pm);
        break;
    case DP_PARAM: {
        uint32_t i = ((uint32_t)v >> 16) & 0xFFu;
        if (core_param_write(&trv_cfg.c, &trv_link.pmask, i, (int16_t)(v & 0xFFFF))) {
            save = 1;                                   /* now set over Zigbee: kept across image updates */
            trv_state.c.pend = 1;
        }
        param_send(0x05, seq, i < CORE_NP ? i : PARAM_HDR);
        break;
    }
    case DP_PARAM_READ:
        if (v == PARAM_HDR) {
            l->pdump = 2;                          /* all of them with the regular reports (header sent now) */
            param_send(0x05, seq, PARAM_HDR);
        } else if (v >= 0x100 && v <= 0x1FF) {     /* back to the image default: one (0x100 + index) or all (0x1FF) */
            save = param_reset((uint32_t)v - 0x100u);
            param_send(0x05, seq, (uint32_t)v - 0x100u < CORE_NP ? (uint32_t)v - 0x100u : PARAM_HDR);
        } else {
            param_send(0x05, seq, (uint32_t)v < CORE_NP ? (uint32_t)v : PARAM_HDR);
        }
        break;
    case DP_PARK_PCT:
        if (v >= 0 && v <= 100 && v * 10 != trv_cfg.c.batt_park_pm) { trv_cfg.c.batt_park_pm = (uint16_t)(v * 10); save = 1; }
        tuya_send(0x05, seq, DP_PARK_PCT, DP_T_VALUE, trv_cfg.c.batt_park_pm / 10);
        break;
    case DP_BATT_TYPE:
        if ((v == 0 || v == 1) && v != trv_cfg.c.batt_type) {
            trv_cfg.c.batt_type = (uint16_t)v;
            save = 1;
            l->dirty |= (1u << R_BATT_PCT) | (1u << R_CUT);   /* curve and active cut-off changed */
        }
        tuya_send(0x05, seq, DP_BATT_TYPE, DP_T_VALUE, trv_cfg.c.batt_type);
        break;
    case DP_CUTOFF: {
        uint16_t *cut = cut_of_type();
        if (cut_ok((uint32_t)v)) {
            uint16_t mv = (uint16_t)(((uint32_t)v - CUT_MIN_MV + CUT_STEP_MV / 2) / CUT_STEP_MV * CUT_STEP_MV + CUT_MIN_MV);
            if (mv > CUT_MAX_MV) mv = CUT_MAX_MV;
            if (mv != *cut) { *cut = mv; save = 1; l->dirty |= 1u << R_BATT_PCT; }   /* % scale starts at the cut-off */
        }
        tuya_send(0x05, seq, DP_CUTOFF, DP_T_VALUE, *cut);
        break;
    }
    case DP_WINDOW:
        if (v < 0) v = 0;
        if (v > (int32_t)WIN_MAX_MIN) v = (int32_t)WIN_MAX_MIN;
        l->win_left_s = (uint32_t)v * 60u;
        l->sent_win = v ? 1 : 0;
        ST_REG_EVENT = 1;                /* stock calls the regulator again soon */
        tuya_send(0x05, seq, DP_WINDOW, DP_T_VALUE, v);
        return;
    default:
        return;
    }
    if (save)
        cfg_save();
}

void trv_rx_hook(void)
{
    if (trv_cfg.magic != PARAMS_MAGIC)
        cfg_load();
    {
        for (uint32_t i = 0; i < RXQ_COUNT; i++) {
            volatile uint8_t *f = (volatile uint8_t *)(RXQ_BASE + i * RXQ_SLOT);
            if (!f[RXQ_VALID])
                continue;
            if (f[0] != 0x55 || f[1] != 0xAA || f[5] != 0x04)
                continue;
            uint8_t dp = f[8];
            if ((dp < DP_EXT_TEMP || dp > DP_PARK_PCT) && dp != DP_BATT_TYPE && dp != DP_CUTOFF
                && dp != DP_WINDOW && dp != DP_KD && dp != DP_PARAM && dp != DP_PARAM_READ)
                continue;
            uint8_t len = f[7];
            if (len != 8 || f[9] != DP_T_VALUE)
                continue;
            uint8_t sum = 0;
            for (uint32_t k = 0; k < 8u + len; k++) sum = (uint8_t)(sum + f[k]);
            uint16_t seq = (uint16_t)((f[3] << 8) | f[4]);
            int32_t v = be32(&f[12]);
            f[RXQ_VALID] = 0;               /* consumed - stock dispatcher never sees it */
            if (sum != f[8 + len])
                continue;
            handle_write(seq, dp, v);
        }
    }
    STOCK_RX_DISPATCH();
}

/* ======================================================================== */
/* Regulator                                                                 */
/* ======================================================================== */

static uint32_t pm_to_ticks(uint32_t pm, uint32_t stroke)
{
    return pm >= 1000u ? stroke : (stroke * pm + 500u) / 1000u;
}

/* a target outside the PI (park, OFF, window, MAX ...): immediate, written to the stock motor target */
static void set_target(trv_state_t *s, uint32_t pm, uint32_t stroke)
{
    core_apply(&s->c, &trv_cfg.c, pm, 1, s->now);
    ST_TARGET = (uint16_t)pm_to_ticks(s->c.cmd_pm, stroke);
}

/* OFF and window: frost protection exactly like stock (open fully < 5.0 C, close again >= 8.0 C) */
static int frost(uint8_t *latch, int32_t temp)
{
    if (ST_FROST_EN != 1)
        *latch = 0;
    else if (temp <= 49)
        *latch = 1;
    else if (temp >= 80)
        *latch = 0;
    return *latch;
}

void trv_regulator(void)
{
    trv_state_t *s = &trv_state;
    const core_params_t *p = &trv_cfg.c;
    uint32_t rtc = ST_RTC_SECONDS;
    uint32_t stroke = ST_STROKE;
    uint16_t f9e = ST_FLAGS_9E;
    int32_t temp = ST_TEMP;
    int antiscale = 1;

    if (s->magic != STATE_MAGIC) {
        cfg_load();
        s->magic = STATE_MAGIC;
        s->last_sec = rtc;
        core_init(&s->c, p, s->now);
        s->c.cmd_pm = (uint16_t)(stroke ? (ST_TARGET * 1000u + stroke / 2) / stroke : 0);
        s->c.ref_temp = (int16_t)temp;
    }
    s->runs++;
    if (ST_REG_EVENT <= 1)                  /* stock event: setpoint / mode / button change */
        s->c.pend = 1;

    uint32_t dt = elapsed(rtc, s->last_sec);
    if (dt > 3600u) dt = 3600u;
    s->last_sec = rtc;
    s->now += dt;

    /* external window: count down (reports_service reports the end) */
    {
        trv_link_t *l = &trv_link;
        l->win_left_s = (l->win_left_s > dt) ? l->win_left_s - dt : 0;
    }
    if (ST_POS == 0 && ST_TARGET == 0)
        core_closed_stop(&s->c, s->now);     /* closed to the end stop (any reason): position re-zeroed */

    /* --- special mode 0x13C: identical to stock (returns without anti-scaling) */
    uint8_t m = ST_MODE_13C;
    if (m != ST_MODE_13C_LAST) {
        ST_MODE_13C_LAST = m;
        if ((m == 1 || m == 2) && (f9e & F9E_ON))
            set_target(s, 1000, stroke);
    }
    if (m != 0) {
        s->c.mode = MODE_SPECIAL;
        s->c.pend = 1;
        if (!(f9e & F9E_ON))
            set_target(s, 0, stroke);
        else if (f9e & F9E_MAX_ON)
            set_target(s, 1000, stroke);
        reports_service(dt);
        return;
    }

    if (stroke == 0) {
        s->c.mode = MODE_NOT_ADAPTED;
        goto tail;
    }

    /* --- battery park (stock: forced 100 %). Stock level 2 (< 2151 mV, 4 readings) counts only when the
     * cut-off is not set below it; besides the stock regulator, only the DP 0x69 fault report uses it. */
    core_battery(&s->c, p, batt_mv(), EXIT_MARGIN_MV, ST_BATT_LEVEL == 2 && core_cut_mv(p) >= STOCK_CRIT_MV);
    if (s->c.park) {
        uint32_t tgt = p->batt_park_pm;
        if (ST_FROST_EN == 1) {                     /* frost protection keeps priority */
            if (temp <= 49)      ST_FLAGS_9C |= F9C_FROST;
            else if (temp >= 80) ST_FLAGS_9C &= (uint16_t)~F9C_FROST;
            if (ST_FLAGS_9C & F9C_FROST)
                tgt = 1000;
        }
        s->c.mode = MODE_BATT_PARK;
        s->c.closed = (tgt == 0);
        set_target(s, tgt, stroke);
        antiscale = 0;                              /* no valve exercise on a dying battery */
        goto tail;
    }

    if (p->stock_thermostat && !trv_link.win_left_s) {
        /* v11: the original regulator decides. It handles OFF, frost, window, MAX, the event counter and
         * anti-scaling itself. Its forced 100 % on a critical battery stays off: our park above decides,
         * with our cut-off and park opening, so the stock never sees the critical level. */
        uint8_t lvl = ST_BATT_LEVEL;
        if (lvl == 2) ST_BATT_LEVEL = 1;
        STOCK_REGULATOR();
        if (lvl == 2 && ST_BATT_LEVEL == 1) ST_BATT_LEVEL = 2;
        uint32_t pm = (ST_TARGET * 1000u + stroke / 2) / stroke;
        core_stock(&s->c, pm > 1000u ? 1000u : pm, temp);
        if (!(f9e & F9E_ON))                         s->c.mode = (ST_FLAGS_9C & F9C_FROST) ? MODE_FROST : MODE_OFF;
        else if (ST_WINDOW_OPEN)                     s->c.mode = MODE_WINDOW;
        else if ((f9e & F9E_MAX_ON) && !(f9e & F9E_AWAY)) s->c.mode = MODE_FULL;
        reports_service(dt);
        return;
    }
    if (s->c.stock) {
        uint32_t pm = (ST_TARGET * 1000u + stroke / 2) / stroke;
        core_bumpless(&s->c, p, pm > 1000u ? 1000u : pm, ST_SETPOINT, s->now);
    }

    if (!(f9e & F9E_ON)) {
        /* OFF: frost protection exactly like stock (open < 5.0 C, close >= 8.0 C) */
        uint32_t tgt;
        if (ST_FROST_EN == 1) {
            if (temp <= 49) {
                ST_FLAGS_9C |= F9C_FROST;
                tgt = 1000;
                s->c.mode = MODE_FROST;
            } else if (temp >= 80) {
                ST_FLAGS_9C &= (uint16_t)~F9C_FROST;
                tgt = 0;
                s->c.mode = MODE_OFF;
            } else {
                tgt = s->c.cmd_pm;         /* hysteresis band: hold */
            }
        } else {
            tgt = 0;
            s->c.mode = MODE_OFF;
        }
        s->c.closed = (tgt == 0);
        s->c.pend = 1;                     /* PI at once when heating resumes */
        set_target(s, tgt, stroke);
        goto tail;
    }

    ST_FLAGS_9C &= (uint16_t)~F9C_FROST;

    if (ST_WINDOW_OPEN || trv_link.win_left_s) {
        /* stock open-window detection or external window sensor (DP 145): closed, integrator frozen;
         * frost protection as in OFF */
        uint32_t tgt = frost(&s->win_frost, temp) ? 1000u : 0u;
        s->c.mode = s->win_frost ? MODE_FROST : (trv_link.win_left_s ? MODE_WINDOW_EXT : MODE_WINDOW);
        s->c.closed = (tgt == 0);
        s->c.pend = 1;
        set_target(s, tgt, stroke);
        goto tail;
    }
    s->win_frost = 0;

    if ((f9e & F9E_MAX_ON) && !(f9e & F9E_AWAY)) {
        s->c.mode = MODE_FULL;
        s->c.pend = 1;
        set_target(s, 1000, stroke);
        goto tail;
    }

    /* --- PI (shared core): once a minute, at once on events */
    if (temp != 0 || trv_link.ext.valid) {
        int force = 0;
        if (core_tick(&s->c, p, &trv_link.ext, temp, ST_SETPOINT, s->c.cmd_pm, s->now, &force)) {
            if (trv_link.ext.lost) {
                trv_link.ext.lost = 0;
                trv_link.dirty |= 1u << R_EXT;      /* timed out: report "0 = not used" */
            }
            uint32_t tgt = core_rezero(&s->c, p, s->c.tgt_pm, s->now, ST_POS == 0 && ST_TARGET == 0, &force);
            core_apply(&s->c, p, tgt, force, s->now);
        }
    }
    ST_TARGET = (uint16_t)pm_to_ticks(s->c.cmd_pm, stroke);

tail:
    ST_REG_EVENT = 3;
    reports_service(dt);
    if (antiscale)
        STOCK_ANTISCALE(RTC_HOUR_REG & 0xffu, ST_POS);
}

/* Called once from main instead of FUN_000091f4. */
void trv_init_hook(void)
{
    for (uint32_t *p = &__pram_start; p < &__pram_end; p++)
        *p = 0;
    STOCK_MAIN_INIT();
}

