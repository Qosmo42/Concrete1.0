/*
 * AVATTO N-TRV16 TRV (HC32L136, 3 x AA) - PI regulator patch, v8
 *
 * Hooks (see patch_av.py):
 *   main  @0x6D7C  bl 0x4944 -> bl av_init_hook     (zero our RAM, stock init)
 *   main  @0x6D9A  bl 0x5A6C -> bl av_reg_hook      (seconds, battery park, stock regulator, reports)
 *   main  @0x6D9E  bl 0x3960 -> bl av_motor_hook    (open code 3 = our position)
 *   main  @0x6DA6  bl 0x1E58 -> bl av_meas_hook     (stock measurement, then battery %/park logic)
 *   sdk   @0x642C  bl 0x78B4 -> bl av_dp_hook       (our DP writes before the SDK DP table)
 *   sdk   @0x647A  bl 0x61D0 -> bl av_all_dp_hook   (all-DP query: stock + ours)
 *   reg   @0x5BB2  heating branch (4 states 0/60/65/100 %) -> bl av_pi_branch; b 0x5C3E
 *   meas  @0x2162  bl 0xCCC (round down to 0.5 C) -> bl av_temp_hook; *5 removed (0.1 C)
 *   meas  @0x1FC6  stock "battery dead" detection skipped (b 0x2038); av_meas_hook parks instead
 *
 * What stays stock: OFF + frost protection, window detection, anti-scaling, boost/special mode,
 * adaptation, NTC error, schedule, display, all stock DPs. The heating branch is the only part
 * of the stock regulator that is replaced.
 *
 * Differences vs stock:
 *   - PI controller with any valve position instead of 0 / 60 / 65 / 100 % and a 20 s lock-out
 *   - temperature in 0.1 C (DP 5, display, regulator) instead of rounding down to 0.5 C
 *   - heat compensation of the head sensor (up to 1.7 C) optional, default off (DP 144)
 *   - battery: % counted from the cut-off voltage, NiMH cells, cut-off 3.00..3.90 V per cell type;
 *     below it the valve parks at the chosen opening (default 10 %) and frost protection still works
 *     (stock: switches off and closes the valve)
 *   - re-zero: if the valve was not fully closed for rezero_h hours, close once to the end stop
 *   - extra Tuya DPs for zigbee2mqtt (ignored by Tuya gateways/app):
 *       reports  131 valve %, 132 battery mV, 133 PI demand %, 134 regulator mode, 135 motor moves,
 *                141 control temperature
 *       writable 136 external (room) temperature, 137 Kp, 138 Ti, 139 park position %,
 *                142 battery type, 143 cut-off voltage of that type (mV), 144 heat compensation 0/1,
 *                145 external window open: minutes to hold the valve closed (0 = closed window), v3+
 *                147 Kd: derivative gain used with the room sensor (0 = off), v6+
 *                148 any parameter: (index << 16) | value, answered with the value applied, v7+
 *                149 read a parameter: index, answered on DP 148; 255 = all of them, a few per cycle, v7+
 *   - stock_thermostat (parameter 26, DP 148, v8): the original heating branch (still in flash at 0x5BBA, only
 *     jumped over) runs again, with the stock 0.5 C temperature rounding; battery park with our cut-off and
 *     park opening, reports and DP 145 stay ours
 *   - with a room sensor (DP 136) the PI gets a derivative term on the room temperature (v6): a fast
 *     rise means heat still stored in the radiator, so the valve closes before the setpoint is reached
 */
#include <stdint.h>
#include "stock_av.h"

/* ======================================================================== */
/* Parameters: defaults in flash at 0x8000, active copy in RAM,              */
/* Zigbee writes persisted in sector 0xFA00.                                 */
/* ======================================================================== */
/* limits of the shared table (common/trv_core.h), 3 x AA */
#define CORE_LIMITS { \
    {1, 50}, {10, 600}, {0, 500}, {100, 1000}, {0, 200}, {0, 10}, {10, 300}, {60, 3600}, {50, 1000}, {0, 1000}, \
    {-50, 50}, {1, 20}, {0, 200}, {60, 3600}, {0, 1000}, {3100, 4500}, {300, 14400}, {30, 1440}, {0, 50}, {0, 1}, \
    {3000, 3900}, {3600, 4350}, {3000, 3900}, {0, 50}, {120, 1800}, {0, 1}, {0, 168}, {0, 0}, {800, 1300}, {0, 1}, \
}
#include "../../common/trv_core.h"

typedef struct {
    uint32_t magic;                /* 'TRVA'                                           */
    uint16_t version;
    core_params_t c;               /* the shared table, DP 148 index = field order      */
} av_params_t;

#define PARAMS_MAGIC 0x41565254u   /* "TRVA" */

__attribute__((section(".params"), used))
const volatile av_params_t av_params = {
    .magic           = PARAMS_MAGIC,
    .version         = 12,        /* one version for all heads (was 9) */
    .c = {
        .kp_pm_per_dc    = 12,
        .ti_min          = 150,
        .open_pm         = 30,
        .max_pm          = 1000,
        .close_pm        = 20,
        .deadband_dc     = 1,
        .min_step_pm     = 20,
        .min_interval_s  = 300,
        .big_step_pm     = 100,
        .i_init_pm       = 200,
        .head_comp_dc    = 0,         /* v9 (shared core) */
        .boost_err_dc    = 3,
        .boost_pm        = 0,
        .boost_period_s  = 600,
        .batt_park_pm    = 100,
        .batt_exit_mv    = 3750,
        .ext_timeout_s   = 2700,
        .report_full_min = 360,
        .int_band_dc     = 10,
        .batt_type       = 0,
        .nimh_park_mv    = 3450,      /* 1.15 V per cell at rest */
        .nimh_exit_mv    = 3900,      /* 1.30 V per cell at rest: recharged cells */
        .batt_park_mv    = 3450,      /* = stock "battery dead" threshold at rest */
        .kd_pm           = 10,
        .d_sample_s      = 600,
        .stock_thermostat = 0,
        .rezero_h        = 24,
        .head_offset_dc  = 0,         /* TRV06 only */
        .batt_cal_pm     = 1000,      /* v9 */
        .sensor_comp     = 0,         /* stock heat compensation (DP 144) */
    },
};

/* Snapshots written by v7/v8 use the old numbering: 0..9 as now, 10 berr .. 21 bpark (now +1), 22 comp (29),
 * 23 rezero (26), 24 kd (23), 25 d_sample (24), 26 stock (25). */
static uint32_t x_map(uint32_t ver, uint32_t i)
{
    static const uint8_t old[27] = { 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22,
                                     29, 26, 23, 24, 25 };
    if (ver <= 8u)
        return i < 27u ? old[i] : 0xFFu;
    return i;
}

/* settings written over Zigbee, persisted in sector 0xFA00 (same layout as SEA802 v4 + comp) */
typedef struct {
    uint32_t magic;            /* 'TRVU' */
    uint16_t kp_pm_per_dc;
    uint16_t ti_min;
    uint16_t batt_park_pm;
    uint16_t sum;              /* 0x5A5A + kp + ti + park                     */
    uint16_t batt_type;
    uint16_t sum3;             /* 0xA5A5 + kp + ti + park + type              */
    uint16_t cut_alk_mv;
    uint16_t cut_nimh_mv;
    uint16_t sum4;             /* 0x5AA5 + kp + ti + park + type + cut-offs    */
    uint16_t comp_en;
    uint16_t sum5;             /* 0x55AA + all of the above                   */
    uint16_t rsv;              /* 0xFFFF (v3 used it for the mode lock flag, ignored since v4) */
    uint16_t kd_pm;            /* added in v6, offset 28 as in SEA802 v9 */
    uint16_t sum_kd;           /* 0xA55A + kd_pm                         */
} av_user_cfg_t;


typedef struct {
    av_user_cfg_t a;
    core_x_t x;
} av_user_rec_t;

#define USER_MAGIC 0x55565254u     /* "TRVU" */

#define CUT_MIN_MV 3000u
#define CUT_MAX_MV 3900u
#define CUT_STEP_MV 50u
#define EXIT_MARGIN_MV 200u

/* ======================================================================== */
/* RAM (0x20001F00.., above the stock stack 0x20000DD0, zeroed by init hook) */
/* ======================================================================== */
typedef struct {
    uint32_t magic;            /* 'AVST' when valid            */
    uint32_t now;              /* core clock: seconds since start */
    core_t   c;                /* shared regulator state        */
    uint32_t pi_seen;          /* PI branch last entered       */
    uint32_t motor_busy;       /* motor last seen running      */
    uint32_t last_batt;        /* last resting battery sample  */
    uint16_t drive_pm;         /* position for open code 3      */
    uint16_t mv;               /* last resting battery voltage  */
    uint16_t t_raw;            /* head temperature without compensation */
    uint8_t  tick_prev;
    uint8_t  pct;
    uint8_t  frost;            /* frost protection latch while parked */
    uint8_t  win_frost;        /* frost protection latch while the external window is open */
} av_state_t;

#define STATE_MAGIC 0x54535641u    /* "AVST" */

typedef struct {
    core_ext_t ext;            /* room sensor (DP 136) */
    uint8_t  sent_win;
    uint32_t full_age_s;
    uint32_t batt_age_s;
    uint32_t svc_sec;
    uint16_t dirty;
    uint16_t sent_mv;
    uint8_t  sent_valve, sent_demand, sent_mode;
    uint8_t  pdump;            /* v7: parameter dump in progress: next item + 1 (1 = header) */
    int16_t  sent_tctrl;       /* control temperature last reported (v5) */
    uint16_t _p2;
    uint32_t win_left_s;       /* external window open: seconds left (0 = not open) */
    uint32_t pmask;            /* v7: parameters set over Zigbee (DP 148), kept in the snapshot */
} av_link_t;

__attribute__((section(".pram.0"))) av_state_t  av_state;     /* fixed at 0x20001F00 */
__attribute__((section(".pram"))) av_params_t av_cfg;
__attribute__((section(".pram"))) av_link_t   av_link;

extern uint32_t __pram_start, __pram_end;

static uint32_t elapsed(uint32_t now, uint32_t then)
{
    return now - then;
}

/* ======================================================================== */
/* settings                                                                  */
/* ======================================================================== */
static uint16_t sum_v2(const av_user_cfg_t *u) { return (uint16_t)(0x5A5Au + u->kp_pm_per_dc + u->ti_min + u->batt_park_pm); }
static uint16_t sum_v3(const av_user_cfg_t *u) { return (uint16_t)(0xA5A5u + u->kp_pm_per_dc + u->ti_min + u->batt_park_pm + u->batt_type); }
static uint16_t sum_v4(const av_user_cfg_t *u)
{
    return (uint16_t)(0x5AA5u + u->kp_pm_per_dc + u->ti_min + u->batt_park_pm + u->batt_type + u->cut_alk_mv + u->cut_nimh_mv);
}
static uint16_t sum_v5(const av_user_cfg_t *u)
{
    return (uint16_t)(0x55AAu + u->kp_pm_per_dc + u->ti_min + u->batt_park_pm + u->batt_type + u->cut_alk_mv
                      + u->cut_nimh_mv + u->comp_en);
}

static int cut_ok(uint32_t mv)
{
    return mv >= CUT_MIN_MV && mv <= CUT_MAX_MV;
}

static uint16_t *cut_of_type(void)
{
    return av_cfg.c.batt_type == 1 ? &av_cfg.c.nimh_park_mv : &av_cfg.c.batt_park_mv;
}

static void cfg_load(void)
{
    const volatile uint16_t *src = (const volatile uint16_t *)&av_params;
    uint16_t *dst = (uint16_t *)&av_cfg;
    for (uint32_t i = 0; i < sizeof(av_params_t) / 2; i++)
        dst[i] = src[i];
    av_link.pmask = 0;

    const volatile av_user_cfg_t *u = (const volatile av_user_cfg_t *)USER_CFG_ADDR;
    av_user_cfg_t c = { u->magic, u->kp_pm_per_dc, u->ti_min, u->batt_park_pm, u->sum, u->batt_type, u->sum3,
                        u->cut_alk_mv, u->cut_nimh_mv, u->sum4, u->comp_en, u->sum5, 0xFFFFu, u->kd_pm, u->sum_kd };
    if (c.magic != USER_MAGIC || c.sum != sum_v2(&c))
        return;
    if (c.kp_pm_per_dc >= 1 && c.kp_pm_per_dc <= 50) av_cfg.c.kp_pm_per_dc = c.kp_pm_per_dc;
    if (c.ti_min >= 10 && c.ti_min <= 600)            av_cfg.c.ti_min = c.ti_min;
    if (c.batt_park_pm <= 1000)                       av_cfg.c.batt_park_pm = c.batt_park_pm;
    if (c.sum3 == sum_v3(&c) && c.batt_type <= 1)     av_cfg.c.batt_type = c.batt_type;
    if (c.sum4 == sum_v4(&c)) {
        if (cut_ok(c.cut_alk_mv))  av_cfg.c.batt_park_mv = c.cut_alk_mv;
        if (cut_ok(c.cut_nimh_mv)) av_cfg.c.nimh_park_mv = c.cut_nimh_mv;
    }
    if (c.sum5 == sum_v5(&c) && c.comp_en <= 1)       av_cfg.c.sensor_comp = c.comp_en;
    if (c.sum_kd == (uint16_t)(0xA55Au + c.kd_pm) && c.kd_pm <= CORE_KD_MAX) av_cfg.c.kd_pm = c.kd_pm;
    core_x_load((const volatile core_x_t *)(USER_CFG_ADDR + sizeof(av_user_cfg_t)), &av_cfg.c, &av_link.pmask, x_map);
}

static void cfg_save(void)
{
    av_user_rec_t r;                        /* filled field by field: no memset/memcpy in this image */
    av_user_cfg_t *c = &r.a;
    c->magic = USER_MAGIC;
    c->kp_pm_per_dc = av_cfg.c.kp_pm_per_dc;
    c->ti_min = av_cfg.c.ti_min;
    c->batt_park_pm = av_cfg.c.batt_park_pm;
    c->batt_type = av_cfg.c.batt_type;
    c->cut_alk_mv = av_cfg.c.batt_park_mv;
    c->cut_nimh_mv = av_cfg.c.nimh_park_mv;
    c->comp_en = av_cfg.c.sensor_comp;
    c->rsv = 0xFFFFu;
    c->kd_pm = av_cfg.c.kd_pm;
    c->sum_kd = (uint16_t)(0xA55Au + av_cfg.c.kd_pm);
    c->sum = sum_v2(c);
    c->sum3 = sum_v3(c);
    c->sum4 = sum_v4(c);
    c->sum5 = sum_v5(c);
    core_x_fill(&r.x, &av_cfg.c, av_link.pmask, av_cfg.version);
    /* same sequence as the stock settings save (FUN_00002684) */
    STOCK_FLASH_SLOCK(SLOCK_F800);
    STOCK_FLASH_MODE(2);
    STOCK_FLASH_ERASE(USER_CFG_ADDR);
    STOCK_FLASH_MODE(1);
    STOCK_FLASH_PROG(USER_CFG_ADDR, &r, sizeof(r));
    STOCK_FLASH_MODE(0);
    STOCK_FLASH_LOCK();
}

static void state_init(av_state_t *s)
{
    cfg_load();
    s->magic = STATE_MAGIC;
    core_init(&s->c, &av_cfg.c, s->now);
    s->c.closed = 1;
    s->tick_prev = ST_SEC_TOGGLE;
    av_link.dirty = 0;
    av_link.full_age_s = (uint32_t)av_cfg.c.report_full_min * 60u - 60u;   /* first full report after 1 min */
}

/* ======================================================================== */
/* battery (3 cells at rest)                                                 */
/* ======================================================================== */
/* Remaining capacity (permille) vs resting voltage of 3 cells. Approximate.
 * NiMH: the SEA802 table x1.5 (empty Eneloops rest at ~1.10-1.20 V per cell).
 * Alkaline: linear 3.00 V = 0, 4.50 V = full. */
static const uint16_t nimh_mv[] = { 3000, 3450, 3600, 3720, 3810, 3900, 4050, 4170 };

static uint32_t capacity_pm(uint32_t mv)
{
    return core_capacity_pm(&av_cfg.c, mv, nimh_mv, 3000, 4500);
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

/* stock side of the park state: DP 35 battery bit, display fault, buttons / mode writes blocked */
static void park_flags(const av_state_t *s)
{
    ST_BATT_DEAD = s->c.park;
    ST_FAULT_CODE = s->c.park ? 4 : 0;
    if (s->c.park)
        ST_FAULT_SHOW = 30;
    ST_REPORT |= 8u;
}

static void battery_sample(av_state_t *s, uint32_t mv)
{
    mv = mv * av_cfg.c.batt_cal_pm / 1000u;
    s->mv = (uint16_t)mv;
    if (core_battery(&s->c, &av_cfg.c, mv, EXIT_MARGIN_MV, 0))
        park_flags(s);
    s->pct = batt_pct(mv);
}

/* ======================================================================== */
/* reports (stock SDK sends them: dp_value_update -> cmd 0x06)               */
/* ======================================================================== */
#define DP_VALVE_PCT   131
#define DP_BATT_MV     132
#define DP_DEMAND      133
#define DP_MODE        134
#define DP_MOVES       135
#define DP_EXT_TEMP    136
#define DP_KP          137
#define DP_TI          138
#define DP_PARK_PCT    139
#define DP_TCTRL       141
#define DP_BATT_TYPE   142
#define DP_CUTOFF      143
#define DP_COMP        144
#define DP_WINDOW      145        /* value min: external window open, hold closed this long (0 = closed) */
#define DP_KD          147        /* value: derivative gain with the room sensor, 0..50 (writable, v6) */
#define DP_PARAM       148        /* value: (index << 16) | value, any parameter (writable, v7) */
#define DP_PARAM_READ  149        /* value: index to read (answer on DP 148), 255 = all (v7) */
#define PARAM_HDR      0xFFu      /* DP 148 index of the dump header: (params version << 8) | count */
#define WIN_MAX_MIN    1440u

enum { R_VALVE, R_DEMAND, R_MODE, R_BATT_MV, R_MOVES, R_TCTRL, R_EXT, R_KP, R_TI, R_PARK, R_BTYPE, R_CUT,
       R_COMP, R_WIN, R_KD, R_COUNT };   /* R_COUNT <= 16 (dirty is u16) */

static uint8_t valve_pct(void)
{
    uint32_t stroke = ST_STROKE;
    uint32_t pos = ST_POS;
    if (!stroke) return 0;
    if (pos > stroke) pos = stroke;
    return (uint8_t)((pos * 100u + stroke / 2) / stroke);
}

/* parameter i (or all for i >= CORE_NP) back to the image default; returns 1 if the record must be saved */
static uint32_t param_reset(uint32_t i)
{
    return (uint32_t)core_param_reset(&av_cfg.c, &av_params.c, &av_link.pmask, i);
}

/* DP 148 value for one parameter (or the header): (index << 16) | value as uint16 */
static void param_send(uint32_t i)
{
    const uint16_t *cur = (const uint16_t *)&av_cfg.c;
    uint32_t v = (i == PARAM_HDR) ? ((uint32_t)av_cfg.version << 8) | CORE_NP : (i < CORE_NP ? cur[i] : 0xFFFFu);
    STOCK_DP_VALUE(DP_PARAM, (i << 16) | v);
}

static void report_item(uint32_t item)
{
    av_state_t *s = &av_state;
    av_link_t *l = &av_link;
    switch (item) {
    case R_VALVE:   l->sent_valve = valve_pct(); STOCK_DP_VALUE(DP_VALVE_PCT, l->sent_valve); break;
    case R_DEMAND:  l->sent_demand = (uint8_t)(s->c.u_pm / 10); STOCK_DP_VALUE(DP_DEMAND, l->sent_demand); break;
    case R_MODE:    l->sent_mode = s->c.mode; STOCK_DP_VALUE(DP_MODE, s->c.mode); break;
    case R_BATT_MV: l->sent_mv = s->mv; STOCK_DP_VALUE(DP_BATT_MV, s->mv); break;
    case R_MOVES:   STOCK_DP_VALUE(DP_MOVES, s->c.moves); break;
    case R_TCTRL:   l->sent_tctrl = s->c.tctrl_dc; STOCK_DP_VALUE(DP_TCTRL, (uint32_t)(int32_t)s->c.tctrl_dc); break;
    case R_EXT:     STOCK_DP_VALUE(DP_EXT_TEMP, l->ext.valid ? (uint32_t)(int32_t)l->ext.temp : 0); break;
    case R_KP:      STOCK_DP_VALUE(DP_KP, av_cfg.c.kp_pm_per_dc); break;
    case R_TI:      STOCK_DP_VALUE(DP_TI, av_cfg.c.ti_min); break;
    case R_PARK:    STOCK_DP_VALUE(DP_PARK_PCT, av_cfg.c.batt_park_pm / 10u); break;
    case R_BTYPE:   STOCK_DP_VALUE(DP_BATT_TYPE, av_cfg.c.batt_type); break;
    case R_CUT:     STOCK_DP_VALUE(DP_CUTOFF, *cut_of_type()); break;
    case R_COMP:    STOCK_DP_VALUE(DP_COMP, av_cfg.c.sensor_comp); break;
    case R_WIN:     l->sent_win = l->win_left_s ? 1 : 0; STOCK_DP_VALUE(DP_WINDOW, (l->win_left_s + 59u) / 60u); break;
    case R_KD:      STOCK_DP_VALUE(DP_KD, av_cfg.c.kd_pm); break;
    }
}

/* every 10 s: mark changed items, send up to 2 of them */
static void reports_service(av_state_t *s)
{
    av_link_t *l = &av_link;
    uint32_t dt = elapsed(s->now, l->svc_sec);
    if (dt < 10u)
        return;
    l->svc_sec = s->now;
    l->full_age_s += dt;
    l->batt_age_s += dt;
    if (l->full_age_s >= (uint32_t)av_cfg.c.report_full_min * 60u) {
        l->dirty = (uint16_t)((1u << R_COUNT) - 1u);
        l->full_age_s = 0;
        l->batt_age_s = 0;
    }
    uint8_t demand = (uint8_t)(s->c.u_pm / 10);
    int32_t dmv = (int32_t)s->mv - (int32_t)l->sent_mv;
    if (ST_MOTOR_DIR == 0 && valve_pct() != l->sent_valve) l->dirty |= (1u << R_VALVE) | (1u << R_MOVES);
    if (demand + 2 <= l->sent_demand || demand >= l->sent_demand + 2)
        l->dirty |= (1u << R_DEMAND) | (1u << R_TCTRL);
    if (s->c.mode != l->sent_mode) l->dirty |= (1u << R_MODE) | (1u << R_TCTRL);
    if (s->c.tctrl_dc && (s->c.tctrl_dc >= l->sent_tctrl + 2 || s->c.tctrl_dc + 2 <= l->sent_tctrl))
        l->dirty |= 1u << R_TCTRL;                 /* v5: control temperature changed by >= 0.2 C */
    if ((l->win_left_s ? 1 : 0) != l->sent_win) l->dirty |= 1u << R_WIN;
    if (s->mv && (l->batt_age_s >= 3600u || dmv >= 30 || dmv <= -30)) {
        l->dirty |= (1u << R_BATT_MV) | (1u << R_TCTRL);
        l->batt_age_s = 0;
    }
    uint32_t sent = 0;
    for (uint32_t i = 0; i < R_COUNT && sent < 2; i++) {
        if (l->dirty & (1u << i)) {
            l->dirty &= (uint16_t)~(1u << i);
            report_item(i);
            sent++;
        }
    }
    for (; l->pdump && sent < 2; sent++) {          /* parameter dump uses what is left of the 2 frames */
        param_send(l->pdump == 1 ? PARAM_HDR : l->pdump - 2u);
        l->pdump = (uint8_t)(l->pdump >= CORE_NP + 1u ? 0 : l->pdump + 1u);
    }
}

/* ======================================================================== */
/* DP writes from Zigbee (before the SDK, which would reject unknown DPs)    */
/* ======================================================================== */
static int32_t be32(const volatile uint8_t *p)
{
    return (int32_t)(((uint32_t)p[0] << 24) | ((uint32_t)p[1] << 16) | ((uint32_t)p[2] << 8) | p[3]);
}

static int is_ours(uint32_t dp)
{
    return (dp >= DP_EXT_TEMP && dp <= DP_PARK_PCT) || dp == DP_BATT_TYPE || dp == DP_CUTOFF || dp == DP_COMP
           || dp == DP_WINDOW || dp == DP_KD || dp == DP_PARAM || dp == DP_PARAM_READ;
}

static void handle_write(uint32_t dp, int32_t v)
{
    av_state_t *s = &av_state;
    av_link_t *l = &av_link;
    uint32_t save = 0;
    switch (dp) {
    case DP_EXT_TEMP:
        if (v > -200 && v < 500 && v != 0) {
            if (!l->ext.valid)
                s->c.pend = 1;                 /* control source changes: PI at once */
            l->ext.temp = (int16_t)v;
            l->ext.sec = s->now;
            l->ext.valid = 1;
            l->ext.lost = 0;
        } else {
            l->ext.valid = 0;
        }
        report_item(R_EXT);
        return;
    case DP_KP:
        if (v >= 1 && v <= 50 && v != av_cfg.c.kp_pm_per_dc) { av_cfg.c.kp_pm_per_dc = (uint16_t)v; save = 1; }
        report_item(R_KP);
        break;
    case DP_TI:
        if (v >= 10 && v <= 600 && v != av_cfg.c.ti_min) { av_cfg.c.ti_min = (uint16_t)v; save = 1; }
        report_item(R_TI);
        break;
    case DP_KD:
        if (v >= 0 && v <= (int32_t)CORE_KD_MAX && v != av_cfg.c.kd_pm) { av_cfg.c.kd_pm = (uint16_t)v; save = 1; }
        report_item(R_KD);
        break;
    case DP_PARAM: {
        uint32_t i = ((uint32_t)v >> 16) & 0xFFu;
        if (core_param_write(&av_cfg.c, &av_link.pmask, i, (int16_t)(v & 0xFFFF))) {
            save = 1;                          /* now set over Zigbee: kept across image updates */
            s->c.pend = 1;
        }
        param_send(i < CORE_NP ? i : PARAM_HDR);
        break;
    }
    case DP_PARAM_READ:
        if (v == PARAM_HDR)
            l->pdump = 2;                          /* all of them with the regular reports (header sent now) */
        if (v >= 0x100 && v <= 0x1FF) {            /* back to the image default: one (0x100 + index) or all (0x1FF) */
            save = param_reset((uint32_t)v - 0x100u);
            v -= 0x100;
        }
        param_send((uint32_t)v < CORE_NP ? (uint32_t)v : PARAM_HDR);
        break;
    case DP_PARK_PCT:
        if (v >= 0 && v <= 100 && v * 10 != av_cfg.c.batt_park_pm) { av_cfg.c.batt_park_pm = (uint16_t)(v * 10); save = 1; }
        report_item(R_PARK);
        break;
    case DP_BATT_TYPE:
        if ((v == 0 || v == 1) && v != av_cfg.c.batt_type) {
            av_cfg.c.batt_type = (uint16_t)v;
            save = 1;
            if (s->mv) s->pct = batt_pct(s->mv);
            l->dirty |= 1u << R_CUT;
        }
        report_item(R_BTYPE);
        break;
    case DP_CUTOFF: {
        uint16_t *cut = cut_of_type();
        if (cut_ok((uint32_t)v)) {
            uint16_t mv = (uint16_t)(((uint32_t)v - CUT_MIN_MV + CUT_STEP_MV / 2) / CUT_STEP_MV * CUT_STEP_MV + CUT_MIN_MV);
            if (mv != *cut) {
                *cut = mv;
                save = 1;
                if (s->mv) s->pct = batt_pct(s->mv);
            }
        }
        report_item(R_CUT);
        break;
    }
    case DP_COMP:
        if ((v == 0 || v == 1) && v != av_cfg.c.sensor_comp) { av_cfg.c.sensor_comp = (uint16_t)v; save = 1; }
        report_item(R_COMP);
        break;
    case DP_WINDOW:
        if (v < 0) v = 0;
        if (v > (int32_t)WIN_MAX_MIN) v = (int32_t)WIN_MAX_MIN;
        l->win_left_s = (uint32_t)v * 60u;
        s->c.pend = 1;                       /* close now / resume PI now */
        ST_TICK_REG = 1;
        report_item(R_WIN);
        return;
    default:
        return;
    }
    if (save)
        cfg_save();
}

uint32_t av_dp_hook(volatile uint8_t *rec, uint32_t arg)
{
    av_state_t *s = &av_state;
    if (s->magic != STATE_MAGIC)
        state_init(s);
    uint32_t dp = rec[0];
    if (!is_ours(dp))
        return STOCK_DP_HANDLE(rec, arg);
    uint32_t len = ((uint32_t)rec[2] << 8) | rec[3];
    if (rec[1] == 2 && len == 4)
        handle_write(dp, be32(&rec[4]));
    return 1;
}

void av_all_dp_hook(void)
{
    STOCK_ALL_DP();
    av_link.dirty = (uint16_t)((1u << R_COUNT) - 1u);
    av_link.pdump = 1;                             /* v7: all parameters once, after the reports */
}

/* ======================================================================== */
/* temperature: replaces the stock "round down to 0.5 C"                     */
/* ======================================================================== */
/* t = average + calibration - compensation (0.1 C, clamped 0..999); returns what goes to ST_TEMP */
uint32_t av_temp_hook(uint32_t t, uint32_t five)
{
    av_state_t *s = &av_state;
    uint32_t comp = ((uint32_t)ST_COMP_CNT * 17u) / 1200u;     /* same formula as the stock */
    uint32_t raw = (t == 0) ? 0 : t + comp;
    if (raw > 999) raw = 999;
    s->t_raw = (uint16_t)raw;
    if (av_cfg.c.stock_thermostat)
        return (t / five) * five;               /* v8: exactly the replaced stock code (0.5 C steps) */
    return av_cfg.c.sensor_comp ? t : raw;
}

/* ======================================================================== */
/* regulator                                                                  */
/* ======================================================================== */
/* drive the stock valve state machine to s->c.cmd_pm (or a given permille) */
static void drive(uint32_t pm)
{
    if (pm == 0) {
        STOCK_VALVE_CLOSE();
    } else if (pm >= 1000) {
        STOCK_VALVE_OPEN(4);
    } else {
        av_state.drive_pm = (uint16_t)pm;
        STOCK_VALVE_OPEN(OPEN_CODE_OURS);
    }
}

/* Called by the stock regulator (every second or after a DP write) instead of its heating branch:
 * device on, no window / special mode / anti-scaling / error, adapted.
 * Returns 1 when the original heating branch must run (stock_thermostat, v8), see av_pi_branch. */
__attribute__((used)) uint32_t av_branch_c(void)
{
    av_state_t *s = &av_state;
    if (s->magic != STATE_MAGIC)
        state_init(s);
    const core_params_t *p = &av_cfg.c;
    uint32_t stroke = ST_STROKE, pos = ST_POS;
    uint32_t pos_pm = stroke ? ((pos > stroke ? stroke : pos) * 1000u) / stroke : 0;
    if (p->stock_thermostat && !av_link.win_left_s) {
        /* v8: the original heating branch decides; mode, demand and control temperature for the reports */
        s->pi_seen = s->now;
        core_stock(&s->c, pos_pm, ST_TEMP);
        return ST_FLAG_4B == 0;                  /* the replaced 'ldrb / cmp #0 / bne 0x5C3E' */
    }
    if (s->c.stock)
        core_bumpless(&s->c, p, pos_pm, ST_SETPOINT, s->now);
    /* the stock moved the valve in the meantime (window, boost, anti-scaling, off ...) */
    if (s->now - s->pi_seen > 2u)
        s->c.pend = 1;
    s->pi_seen = s->now;

    /* external window sensor (DP 145): closed, integrator frozen, frost protection like stock OFF */
    if (av_link.win_left_s) {
        static const uint32_t frost_on = 51, frost_off = 129;
        uint32_t t = ST_TEMP;
        if (ST_FROST_EN && t != 0 && t < frost_on)
            s->win_frost = 1;
        else if (!ST_FROST_EN || t > frost_off)
            s->win_frost = 0;
        s->c.mode = s->win_frost ? MODE_FROST : MODE_WINDOW_EXT;
        core_apply(&s->c, p, s->win_frost ? 1000u : 0u, 1, s->now);
        s->c.pend = 1;                       /* PI resumes at once when the window closes */
        drive(s->c.cmd_pm);
        return 0;
    }
    s->win_frost = 0;

    int force = 0;
    if (ST_TEMP != 0 && core_tick(&s->c, p, &av_link.ext, ST_TEMP, ST_SETPOINT, s->c.cmd_pm, s->now, &force)) {
        if (av_link.ext.lost) {
            av_link.ext.lost = 0;
            av_link.dirty |= 1u << R_EXT;
        }
        int at_stop = ST_POS == 0 && ST_MOTOR_DIR == 0 && !ST_VALVE_OPEN;
        uint32_t tgt = core_rezero(&s->c, p, s->c.tgt_pm, s->now, at_stop, &force);
        core_apply(&s->c, p, tgt, force, s->now);
    }
    drive(s->c.cmd_pm);
    return 0;
}

/* Site 0x5BB2 (bl av_pi_branch; b 0x5C3E) replaced 'ldr r0, =0x2000004b; ldrb r0, [r0]; cmp r0, #0'.
 * PI: return normally, the 'b 0x5C3E' after the call skips the stock branch.
 * stock_thermostat with 0x2000004b == 0: continue at 0x5BBA, where the stock code reloads all it needs
 * (r0, r4, r7; r1-r3 and lr are not used there). With 0x2000004b != 0 the stock code would branch to
 * 0x5C3E, so a normal return does the same. */
__attribute__((naked)) void av_pi_branch(void)
{
    __asm volatile(
        "push {r4, lr}\n"
        "bl   av_branch_c\n"
        "cmp  r0, #0\n"
        "bne  1f\n"
        "pop  {r4, pc}\n"
        "1:\n"
        "pop  {r4}\n"
        "pop  {r0}\n"                    /* drop the return address (0x5BB7) */
        "ldr  r0, =0x00005BBB\n"
        "bx   r0\n"
        ".ltorg\n");
}

/* Battery park: replaces the stock regulator while active. Frost protection like stock OFF mode. */
static void park_step(av_state_t *s)
{
    uint32_t t = ST_TEMP;
    uint32_t pm = av_cfg.c.batt_park_pm;
    static const uint32_t frost_on = 51, frost_off = 129;   /* stock: < 5.1 C open, > 12.9 C close */
    if (ST_FROST_EN && t < frost_on)
        s->frost = 1;
    else if (!ST_FROST_EN || t > frost_off)
        s->frost = 0;
    if (s->frost)
        pm = 1000;
    s->c.mode = MODE_BATT_PARK;
    s->c.cmd_pm = (uint16_t)pm;
    drive(pm);
}

static void mode_from_stock(av_state_t *s)
{
    if (s->c.park)                          s->c.mode = MODE_BATT_PARK;
    else if (s->now - s->pi_seen <= 2u) return;              /* core_pi set PI / PI_EXT */
    else if (ST_ADAPT || ST_MOTOR_FAULT)  s->c.mode = MODE_NOT_ADAPTED;
    else if (ST_NTC_ERR)                  s->c.mode = MODE_SENSOR_ERR;
    else if (ST_ANTISCALE)                s->c.mode = MODE_ANTISCALE;
    else if (ST_SPECIAL)                  s->c.mode = MODE_FULL;      /* boost: fully open */
    else if (ST_WINDOW)                   s->c.mode = MODE_WINDOW;
    else if (!ST_ON && ST_VALVE_OPEN)     s->c.mode = MODE_FROST;
    else                                  s->c.mode = MODE_OFF;
}

void av_reg_hook(void)
{
    av_state_t *s = &av_state;
    if (s->magic != STATE_MAGIC)
        state_init(s);
    int new_sec = 0;
    if (ST_SEC_TOGGLE != s->tick_prev) {
        s->tick_prev = ST_SEC_TOGGLE;
        s->now++;
        new_sec = 1;
    }
    if (s->c.park) {
        if (ST_TICK_REG) {
            ST_TICK_REG = 0;
            park_step(s);
        }
    } else {
        STOCK_REGULATOR();
    }
    if (ST_POS == 0 && !ST_VALVE_OPEN)
        s->c.last_closed = s->now;
    if (new_sec) {
        if (av_link.win_left_s && --av_link.win_left_s == 0)
            ST_TICK_REG = 1;
        mode_from_stock(s);
        reports_service(s);
    }
}

void av_motor_hook(void)
{
    av_state_t *s = &av_state;
    uint32_t stroke = ST_STROKE;
    uint32_t sub = 0;
    if (ST_OPEN_CODE == OPEN_CODE_OURS && ST_ADAPT == 0 && s->magic == STATE_MAGIC && stroke) {
        uint32_t tgt = stroke * s->drive_pm / 1000u;
        if (tgt == 0) tgt = 1;
        if (tgt < stroke) {
            ST_STROKE = tgt;           /* code 3 -> "full stroke" branch of FUN_00003960 = our target */
            sub = 1;
        }
    }
    STOCK_MOTOR();
    if (sub)
        ST_STROKE = stroke;
    if (ST_MOTOR_DIR != 0)
        s->motor_busy = s->now;
}

void av_meas_hook(void)
{
    av_state_t *s = &av_state;
    uint32_t pending = ST_TICK_MEAS;
    STOCK_MEASURE();
    if (!pending || s->magic != STATE_MAGIC)
        return;
    /* resting voltage: motor idle for 10 s, one sample per 30 s */
    if (ST_MOTOR_DIR == 0 && elapsed(s->now, s->motor_busy) >= 10u
        && (s->mv == 0 || elapsed(s->now, s->last_batt) >= 30u)) {
        s->last_batt = s->now;
        battery_sample(s, ((uint32_t)ST_BATT_ADC * 5000u) >> 12);
    }
    if (s->mv) {
        ST_BATT_PCT = s->pct;
        ST_BATT_BARS = s->pct >= 70 ? 3 : s->pct >= 35 ? 2 : s->pct >= 10 ? 1 : 0;
    }
}

void av_init_hook(void)
{
    for (uint32_t *p = &__pram_start; p < &__pram_end; p++)
        *p = 0;
    STOCK_INIT();
}
