/*
 * AVATTO TRV06 (ZT5 + HC32L130F8UA, 2 x AA) - PI regulator patch, v2
 *
 * The regulator is the shared core (common/trv_core.h), the same code as SEA802-Z01 v12 and AVATTO N-TRV16 v9;
 * this file adapts it to the TRV06 firmware. Zigbee interface as on the other heads. Hooks (see patch_t6.py):
 *   0x3936  bl 0x5120 -> t6_meas_hook   measurement: 0.1 C temperature, battery voltage and park
 *   0x393A  bl 0x47EC -> t6_fsm_hook    motor FSM: sub-second positioning, our minute work, reports, saving
 *   0x48C8  bl 0x52AC -> t6_reg_hook    regulator of the motor FSM (heating on, no window): PI
 *   0x3A7E  bl 0x5428 -> t6_dp_hook     DP downloads: ours first, the rest to the stock handler
 *   0x43EA  bl 0x4D18 -> t6_init_hook   end of main init: flash init, our RAM, settings restored
 *   0x39C4  literal 0x4FF9 -> t6_rtc_hook   RTC minute callback (IRQ): count minutes, then stock
 *
 * Stock behaviour kept: display, buttons, knob (1 C steps), schedule, OFF, frost protection, open-window detection,
 * adaptation at start (now also timed to the millisecond for our positioning), scale protection, child lock,
 * pairing, MCU OTA. Stock DPs unchanged.
 *
 * Differences vs stock:
 *   - temperature in 0.1 C (stock: whole degrees), head offset a parameter (default 3.0 C like stock)
 *   - PI (+ D with a room sensor) instead of 25 % steps every 5 min on whole-degree errors
 *   - valve position in permille from the measured stroke time, moves to 50 ms (stock: 10 s per 25 %)
 *   - closes to the end stop at least every rezero_h hours (position is time based)
 *   - battery: voltage, % from the cut-off, park at batt_park_pm below the cut-off (stock: nothing)
 *   - settings survive a battery change: setpoint, mode, calibration, child lock, frost/scale protection,
 *     schedule (stock keeps them in RAM only) and all patch settings (sector 0x7E00)
 *   - DPs 131..149 as on SEA802-Z01 (ignored by Tuya gateways), stock_thermostat (parameter 25)
 *   - v2: shared core, parameter numbers 26 rezero_h, 27 head_offset_dc, 28 batt_cal_pm (v1: 28, 26, 27;
 *     settings written by v1 are carried over)
 */
#include <stdint.h>
#include "stock_t6.h"

/* ======================================================================== */
/* Parameters: defaults in flash at 0x5A00 (setparams / flashing tool), RAM copy  */
/* ======================================================================== */
/* limits of the shared table (common/trv_core.h), 2 x AA */
#define CORE_LIMITS { \
    {1, 50}, {10, 600}, {0, 500}, {100, 1000}, {0, 200}, {0, 10}, {10, 300}, {60, 3600}, {50, 1000}, {0, 1000}, \
    {-50, 50}, {1, 20}, {0, 200}, {60, 3600}, {0, 1000}, {2000, 3000}, {300, 14400}, {30, 1440}, {0, 50}, {0, 1}, \
    {1800, 2600}, {2100, 2900}, {1800, 2600}, {0, 50}, {120, 1800}, {0, 1}, {0, 168}, {0, 60}, {800, 1300}, {0, 0}, \
}
#include "../../common/trv_core.h"

typedef struct {
    uint32_t magic;                /* 'TR6P' */
    uint16_t version;
    core_params_t c;               /* the shared table, DP 148 index = field order */
} t6_params_t;

#define PARAMS_MAGIC 0x50365254u   /* "TR6P" */

__attribute__((section(".params"), used))
const volatile t6_params_t t6_params = {
    .magic            = PARAMS_MAGIC,
    .version          = 12,       /* one version for all heads (was 2) */
    .c = {
        .kp_pm_per_dc     = 12,
        .ti_min           = 150,
        .open_pm          = 30,
        .max_pm           = 1000,
        .close_pm         = 20,
        .deadband_dc      = 1,
        .min_step_pm      = 20,
        .min_interval_s   = 300,
        .big_step_pm      = 100,
        .i_init_pm        = 200,
        .head_comp_dc     = 0,
        .boost_err_dc     = 3,
        .boost_pm         = 0,
        .boost_period_s   = 600,
        .batt_park_pm     = 100,
        .batt_exit_mv     = 2300,
        .ext_timeout_s    = 2700,
        .report_full_min  = 360,
        .int_band_dc      = 10,
        .batt_type        = 0,
        .nimh_park_mv     = 2200,
        .nimh_exit_mv     = 2600,
        .batt_park_mv     = 2000,
        .kd_pm            = 10,
        .d_sample_s       = 600,
        .stock_thermostat = 0,
        .rezero_h         = 24,
        .head_offset_dc   = 30,     /* the stock reads 3.0 C low of the NTC */
        .batt_cal_pm      = 1000,
        .sensor_comp      = 0,
    },
};

/* v1 numbered 26 head_offset, 27 batt_cal, 28 rezero */
static uint32_t x_map(uint32_t ver, uint32_t i)
{
    if (ver <= 1u && i >= 26u && i <= 28u)
        return i == 28u ? 26u : i + 1u;
    return i;
}

#define USER_CFG_ADDR 0x7E00u
#define USER_MAGIC 0x55565254u     /* "TRVU": same record layout as SEA802-Z01 (the flashing tool reads it) */
#define B_MAGIC    0x42533654u     /* "T6SB": stock settings block */
#define CUT_MIN_MV 1800u
#define CUT_MAX_MV 2600u
#define CUT_STEP_MV 50u
#define EXIT_MARGIN_MV 150u

typedef struct {
    uint32_t magic;
    uint16_t kp_pm_per_dc, ti_min, batt_park_pm, sum;
    uint16_t batt_type, sum3;
    uint16_t cut_alk_mv, cut_nimh_mv, sum4;
    uint16_t rsv, rsv2, rsv3;
    uint16_t kd_pm, sum_kd;
} t6_user_cfg_t;


typedef struct {
    uint32_t magic;            /* 'T6SB' */
    uint16_t setpoint;         /* manual setpoint x10 */
    uint8_t  mode;             /* 0 auto, 1 manual */
    uint8_t  flags;            /* F_LOCK | F_ON | F_FROST | F_SCALE */
    int8_t   cal;
    uint8_t  rsv;
    uint16_t sum;              /* 0xA55A + all bytes above and the schedule */
    uint8_t  sched[SCHED_LEN];
} t6_stock_blk_t;

typedef struct {
    t6_user_cfg_t a;           /* offset 0   */
    core_x_t      x;           /* offset 32  */
    uint32_t      pad[(128u - sizeof(t6_user_cfg_t) - sizeof(core_x_t)) / 4u];
    t6_stock_blk_t b;          /* offset 128 */
} t6_rec_t;

/* ======================================================================== */
/* RAM (0x20001C00.., far above the stock stack at 0x20000C38)                */
/* ======================================================================== */
typedef struct {
    uint32_t magic;            /* 'TR6S' */
    uint32_t now;              /* core clock: RTC minutes x 60 since start (minute resolution) */
    core_t   c;                /* shared regulator state */
    uint16_t pos;              /* valve position estimate, permille */
    uint16_t mv;               /* battery mV at rest, 0 = not measured */
    uint16_t stock_t;          /* stock's own temperature value (whole degrees - 3.0 + calibration) */
    uint16_t raw_ntc;          /* last NTC temperature, 0.1 C, before offset/calibration */
    uint16_t our_t;            /* our temperature, 0.1 C (raw - offset + calibration) */
    uint32_t stroke_ms;        /* measured at the adaptation (closing), 0 = not yet */
    uint32_t adapt_ms;
    uint32_t mv_start;         /* ms of the move start */
    uint32_t mv_ms;            /* our timed move length, ms */
    uint32_t blk_hash;         /* stock settings block as last saved */
    uint8_t  min_ticks;        /* RTC minutes counted in the IRQ */
    uint8_t  min_seen;
    uint8_t  min_wait;
    uint8_t  mv_pending, mv_active, t_valid, save, blk_dirty;
} t6_state_t;

typedef struct {
    core_ext_t ext;            /* room sensor (DP 136) */
    uint32_t full_age;
    uint32_t batt_age;
    uint32_t temp_age;
    uint32_t win_left_s;
    uint32_t pmask;
    uint16_t dirty;
    uint16_t sent_mv;
    int16_t  sent_tctrl;
    int16_t  sent_temp;
    uint8_t  sent_heat, sent_valve, sent_demand, sent_mode, sent_win, pdump;
} t6_link_t;

#define STATE_MAGIC 0x53365254u    /* "TR6S" */

__attribute__((section(".pram.0"))) t6_state_t t6_state;
__attribute__((section(".pram"))) t6_params_t t6_cfg;
__attribute__((section(".pram"))) t6_link_t t6_link;
__attribute__((section(".pram"))) t6_rec_t t6_rec;          /* record buffer (too big for the stock stack) */

extern uint32_t __pram_start, __pram_end;

/* ======================================================================== */
static uint32_t now_ms(void)
{
    return ST_SECONDS * 1000u + ST_SUBTICK * 5u;
}

static int cut_ok(uint32_t mv)
{
    return mv >= CUT_MIN_MV && mv <= CUT_MAX_MV;
}

static uint16_t *cut_of_type(void)
{
    return t6_cfg.c.batt_type == 1 ? &t6_cfg.c.nimh_park_mv : &t6_cfg.c.batt_park_mv;
}

static uint16_t user_sum(const t6_user_cfg_t *u)
{
    return (uint16_t)(0x5A5Au + u->kp_pm_per_dc + u->ti_min + u->batt_park_pm);
}

static uint16_t user_sum3(const t6_user_cfg_t *u)
{
    return (uint16_t)(0xA5A5u + u->kp_pm_per_dc + u->ti_min + u->batt_park_pm + u->batt_type);
}

static uint16_t user_sum4(const t6_user_cfg_t *u)
{
    return (uint16_t)(0x5AA5u + u->kp_pm_per_dc + u->ti_min + u->batt_park_pm + u->batt_type
                      + u->cut_alk_mv + u->cut_nimh_mv);
}

/* ---- stock settings block ---- */
static uint16_t blk_sum(const volatile t6_stock_blk_t *b)
{
    uint32_t s = 0xA55Au + b->setpoint + b->mode + b->flags + (uint8_t)b->cal + b->rsv;
    for (uint32_t i = 0; i < SCHED_LEN; i++)
        s += b->sched[i];
    return (uint16_t)s;
}

/* current stock settings into t6_rec.b; the setpoint only in manual mode (auto follows the schedule) */
static void blk_capture(void)
{
    t6_stock_blk_t *b = &t6_rec.b;
    const volatile t6_stock_blk_t *old = (const volatile t6_stock_blk_t *)(USER_CFG_ADDR + 128u);
    uint8_t mode = ST_MODE == 1 ? 1 : 0;
    b->magic = B_MAGIC;
    b->mode = mode;
    if (mode == 1)
        b->setpoint = ST_SETPOINT;
    else
        b->setpoint = (old->magic == B_MAGIC) ? old->setpoint : 210;
    b->flags = ST_FLAGS & (F_LOCK | F_ON | F_FROST | F_SCALE);
    b->cal = ST_CAL;
    b->rsv = 0xFF;
    for (uint32_t i = 0; i < SCHED_LEN; i++)
        b->sched[i] = ST_SCHED[i];
    b->sum = blk_sum(b);
}

static uint32_t blk_hash(const t6_stock_blk_t *b)
{
    uint32_t h = 2166136261u;
    const uint8_t *p = (const uint8_t *)b;
    for (uint32_t i = 0; i < sizeof(t6_stock_blk_t); i++)
        h = (h ^ p[i]) * 16777619u;
    return h;
}

static void blk_restore(void)
{
    const volatile t6_stock_blk_t *b = (const volatile t6_stock_blk_t *)(USER_CFG_ADDR + 128u);
    if (b->magic != B_MAGIC || b->sum != blk_sum(b))
        return;
    if (b->setpoint >= 50 && b->setpoint <= 350)
        ST_SETPOINT = b->setpoint;
    ST_MODE = b->mode ? 1 : 0;
    if (b->cal >= -9 && b->cal <= 9)
        ST_CAL = b->cal;
    ST_FLAGS = (uint8_t)((ST_FLAGS & ~(F_LOCK | F_ON | F_FROST | F_SCALE)) | (b->flags & (F_LOCK | F_ON | F_FROST | F_SCALE)));
    for (uint32_t i = 0; i < SCHED_LEN; i++)
        ST_SCHED[i] = b->sched[i];
}

/* ---- parameters ---- */
static void cfg_load(void)
{
    const volatile uint16_t *src = (const volatile uint16_t *)&t6_params;
    uint16_t *dst = (uint16_t *)&t6_cfg;
    for (uint32_t i = 0; i < sizeof(t6_params_t) / 2; i++)
        dst[i] = src[i];
    t6_link.pmask = 0;
    t6_cfg.c.head_offset_dc = (int16_t)core_clamp(t6_cfg.c.head_offset_dc, 0, 60);

    const volatile t6_user_cfg_t *u = (const volatile t6_user_cfg_t *)USER_CFG_ADDR;
    t6_user_cfg_t c;
    c.magic = u->magic; c.kp_pm_per_dc = u->kp_pm_per_dc; c.ti_min = u->ti_min; c.batt_park_pm = u->batt_park_pm;
    c.sum = u->sum; c.batt_type = u->batt_type; c.sum3 = u->sum3; c.cut_alk_mv = u->cut_alk_mv;
    c.cut_nimh_mv = u->cut_nimh_mv; c.sum4 = u->sum4; c.kd_pm = u->kd_pm; c.sum_kd = u->sum_kd;
    if (c.magic != USER_MAGIC || c.sum != user_sum(&c))
        return;
    if (c.kp_pm_per_dc >= 1 && c.kp_pm_per_dc <= 50) t6_cfg.c.kp_pm_per_dc = c.kp_pm_per_dc;
    if (c.ti_min >= 10 && c.ti_min <= 600)            t6_cfg.c.ti_min = c.ti_min;
    if (c.batt_park_pm <= 1000)                       t6_cfg.c.batt_park_pm = c.batt_park_pm;
    if (c.sum3 == user_sum3(&c) && c.batt_type <= 1)  t6_cfg.c.batt_type = c.batt_type;
    if (c.sum4 == user_sum4(&c)) {
        if (cut_ok(c.cut_alk_mv))  t6_cfg.c.batt_park_mv = c.cut_alk_mv;
        if (cut_ok(c.cut_nimh_mv)) t6_cfg.c.nimh_park_mv = c.cut_nimh_mv;
    }
    if (c.sum_kd == (uint16_t)(0xA55Au + c.kd_pm) && c.kd_pm <= CORE_KD_MAX) t6_cfg.c.kd_pm = c.kd_pm;
    core_x_load((const volatile core_x_t *)(USER_CFG_ADDR + sizeof(t6_user_cfg_t)), &t6_cfg.c, &t6_link.pmask, x_map);
}

/* whole sector: patch settings, parameter snapshot, stock settings */
static void cfg_save(void)
{
    t6_rec_t *r = &t6_rec;
    t6_user_cfg_t *c = &r->a;
    c->magic = USER_MAGIC;
    c->kp_pm_per_dc = t6_cfg.c.kp_pm_per_dc;
    c->ti_min = t6_cfg.c.ti_min;
    c->batt_park_pm = t6_cfg.c.batt_park_pm;
    c->batt_type = t6_cfg.c.batt_type;
    c->cut_alk_mv = t6_cfg.c.batt_park_mv;
    c->cut_nimh_mv = t6_cfg.c.nimh_park_mv;
    c->rsv = c->rsv2 = c->rsv3 = 0xFFFFu;
    c->kd_pm = t6_cfg.c.kd_pm;
    c->sum_kd = (uint16_t)(0xA55Au + t6_cfg.c.kd_pm);
    c->sum = user_sum(c);
    c->sum3 = user_sum3(c);
    c->sum4 = user_sum4(c);
    core_x_fill(&r->x, &t6_cfg.c, t6_link.pmask, t6_cfg.version);
    for (uint32_t i = 0; i < sizeof(r->pad) / 4u; i++)
        r->pad[i] = 0xFFFFFFFFu;
    blk_capture();
    t6_state.blk_hash = blk_hash(&r->b);

    if (STOCK_FLASH_ERASE(USER_CFG_ADDR) != 0)
        return;
    const uint32_t *w = (const uint32_t *)r;
    for (uint32_t i = 0; i < (sizeof(t6_rec_t) + 3u) / 4u; i++)
        STOCK_FLASH_WORD(USER_CFG_ADDR + 4u * i, w[i]);
}

static uint32_t param_reset(uint32_t i)
{
    return (uint32_t)core_param_reset(&t6_cfg.c, &t6_params.c, &t6_link.pmask, i);
}

/* ======================================================================== */
/* Battery                                                                   */
/* ======================================================================== */
static const uint16_t nimh_mv[] = { 2000, 2300, 2400, 2480, 2540, 2600, 2700, 2780 };   /* 2 cells at rest */

static uint32_t capacity_pm(uint32_t mv)
{
    return core_capacity_pm(&t6_cfg.c, mv, nimh_mv, 1800, 3000);
}

static uint8_t batt_pct(uint32_t mv)
{
    uint32_t c0 = capacity_pm(*cut_of_type());
    uint32_t c = capacity_pm(mv);
    if (!mv) return 0;
    if (c0 >= 1000) return c >= 1000 ? 100 : 0;
    if (c <= c0) return 0;
    return (uint8_t)((c - c0) * 100u / (1000u - c0));
}

/* Supply voltage (AVCC) in mV: one single conversion of 1/3 AVCC against the internal 1.5 V reference, between the
 * stock's scan conversions; the stock ADC setup is restored exactly (the 1/3 AVCC divider must not stay selected:
 * it draws current in sleep). 0 = no result. */
static uint32_t avcc_mv(void)
{
    uint32_t cr0 = HC_ADC_CR0, cr1 = HC_ADC_CR1, bgr = HC_BGR_CR;
    uint32_t sum = 0, n = 0;
    HC_BGR_CR = bgr | 1u;
    HC_ADC_CR1 = cr1 & ~0x400u;                                  /* single conversion mode */
    HC_ADC_CR0 = (cr0 & 0x0Cu) | 1u | (HC_ADC_CH_AVCC3 << 4) | (1u << 11) | (3u << 12) | (1u << 14);
    STOCK_DELAY_10US(10);                                        /* reference and buffer settle */
    for (uint32_t i = 0; i < 5u; i++) {
        uint32_t t = 0;
        HC_ADC_ICR = ~1u;
        HC_ADC_SGLSTART = 1u;
        while (!(HC_ADC_IFR & 1u) && ++t < 2000u)
            ;
        if (t >= 2000u)
            break;
        if (i) {                                                 /* first one discarded */
            sum += HC_ADC_RESULT & 0xFFFu;
            n++;
        }
    }
    HC_ADC_ICR = ~1u;
    HC_ADC_CR0 = cr0;
    HC_ADC_CR1 = cr1;
    HC_BGR_CR = bgr;
    if (n == 0)
        return 0;
    return (sum / n) * 4500u / 4096u;                            /* 3 x 1.5 V full scale */
}

/* Battery at rest. The stock reads PA02 (AIN2) against AVCC; on this board the MCU runs from the cells themselves,
 * so that ratio sits at the top of the scale (v1 reported a constant 3.30 V). The supply is measured against the
 * internal reference instead; PA02 / AVCC is used only while it is below full scale (a supply above the cells). */
static void battery_sample(t6_state_t *s, uint32_t raw)
{
    uint32_t avcc = avcc_mv();
    if (avcc == 0)
        return;
    uint32_t mv = (raw < 4000u) ? raw * avcc / 4096u : avcc;
    mv = mv * t6_cfg.c.batt_cal_pm / 1000u;
    s->mv = (uint16_t)mv;
    if (core_battery(&s->c, &t6_cfg.c, mv ? mv : 1u, EXIT_MARGIN_MV, 0))
        ST_REG_MIN = 5;                 /* regulator runs at once: to the park opening / back to the PI */
}

/* ======================================================================== */
/* Reports                                                                   */
/* ======================================================================== */
#define DP_TEMP        5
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
#define DP_BATT_TYPE   142
#define DP_CUTOFF      143
#define DP_WINDOW      145
#define DP_KD          147
#define DP_PARAM       148
#define DP_PARAM_READ  149
#define PARAM_HDR      0xFFu
#define WIN_MAX_MIN    1440u

enum { R_TEMP, R_HEAT, R_VALVE, R_DEMAND, R_MODE, R_BATT_MV, R_BATT_PCT, R_MOVES, R_TCTRL,
       R_EXT, R_KP, R_TI, R_PARK, R_BTYPE, R_CUT, R_WIN, R_COUNT };          /* R_KD sent with R_KP */

static void param_send(uint32_t i)
{
    const uint16_t *cur = (const uint16_t *)&t6_cfg.c;
    uint32_t v = (i == PARAM_HDR) ? ((uint32_t)t6_cfg.version << 8) | CORE_NP : (i < CORE_NP ? cur[i] : 0xFFFFu);
    STOCK_DP_VALUE(DP_PARAM, (i << 16) | v);
}

static uint8_t valve_pct(const t6_state_t *s)
{
    return (uint8_t)((s->pos + 5u) / 10u);
}

static void report_item(uint32_t item)
{
    t6_state_t *s = &t6_state;
    t6_link_t *l = &t6_link;
    switch (item) {
    case R_TEMP:     l->sent_temp = (int16_t)ST_TEMP; l->temp_age = 0; STOCK_DP_VALUE(DP_TEMP, ST_TEMP); break;
    case R_HEAT:     l->sent_heat = ST_HEATING; STOCK_DP_ENUM(DP_HEATING, ST_HEATING); break;
    case R_VALVE:    l->sent_valve = valve_pct(s); STOCK_DP_VALUE(DP_VALVE_PCT, l->sent_valve); break;
    case R_DEMAND:   l->sent_demand = (uint8_t)(s->c.u_pm / 10); STOCK_DP_VALUE(DP_DEMAND, l->sent_demand); break;
    case R_MODE:     l->sent_mode = s->c.mode; STOCK_DP_ENUM(DP_MODE, s->c.mode); break;
    case R_BATT_MV:  l->sent_mv = s->mv; STOCK_DP_VALUE(DP_BATT_MV, s->mv); break;
    case R_BATT_PCT: STOCK_DP_VALUE(DP_BATT_PCT, batt_pct(s->mv)); break;
    case R_MOVES:    STOCK_DP_VALUE(DP_MOVES, s->c.moves); break;
    case R_TCTRL:    l->sent_tctrl = s->c.tctrl_dc; STOCK_DP_VALUE(DP_TCTRL, (uint32_t)(int32_t)s->c.tctrl_dc); break;
    case R_EXT:      STOCK_DP_VALUE(DP_EXT_TEMP, l->ext.valid ? (uint32_t)(int32_t)l->ext.temp : 0); break;
    case R_KP:       STOCK_DP_VALUE(DP_KP, t6_cfg.c.kp_pm_per_dc); STOCK_DELAY_MS(20); STOCK_DP_VALUE(DP_KD, t6_cfg.c.kd_pm); break;
    case R_TI:       STOCK_DP_VALUE(DP_TI, t6_cfg.c.ti_min); break;
    case R_PARK:     STOCK_DP_VALUE(DP_PARK_PCT, t6_cfg.c.batt_park_pm / 10u); break;
    case R_BTYPE:    STOCK_DP_VALUE(DP_BATT_TYPE, t6_cfg.c.batt_type); break;
    case R_CUT:      STOCK_DP_VALUE(DP_CUTOFF, *cut_of_type()); break;
    case R_WIN:      l->sent_win = l->win_left_s ? 1 : 0; STOCK_DP_VALUE(DP_WINDOW, (l->win_left_s + 59u) / 60u); break;
    }
}

/* once a minute: mark what changed */
static void reports_mark(t6_state_t *s)
{
    t6_link_t *l = &t6_link;
    l->full_age += 60u;
    l->batt_age += 60u;
    l->temp_age += 60u;
    if (l->full_age >= (uint32_t)t6_cfg.c.report_full_min * 60u) {
        l->dirty = (uint16_t)((1u << R_COUNT) - 1u);
        l->full_age = 0;
        l->batt_age = 0;
    }
    int32_t dt = (int32_t)ST_TEMP - l->sent_temp;
    if (s->t_valid && (dt >= 2 || dt <= -2 || (l->temp_age >= 1800u && dt)))
        l->dirty |= 1u << R_TEMP;
    if (ST_HEATING != l->sent_heat) l->dirty |= 1u << R_HEAT;
    if (valve_pct(s) != l->sent_valve) l->dirty |= (1u << R_VALVE) | (1u << R_MOVES);
    uint8_t demand = (uint8_t)(s->c.u_pm / 10);
    if (demand + 2 <= l->sent_demand || demand >= l->sent_demand + 2)
        l->dirty |= (1u << R_DEMAND) | (1u << R_TCTRL);
    if (s->c.mode != l->sent_mode) l->dirty |= (1u << R_MODE) | (1u << R_TCTRL);
    if (s->c.tctrl_dc >= l->sent_tctrl + 2 || s->c.tctrl_dc + 2 <= l->sent_tctrl) l->dirty |= 1u << R_TCTRL;
    if ((l->win_left_s ? 1 : 0) != l->sent_win) l->dirty |= 1u << R_WIN;
    int32_t dmv = (int32_t)s->mv - (int32_t)l->sent_mv;
    if (s->mv && (l->batt_age >= 3600u || dmv >= 30 || dmv <= -30)) {
        l->dirty |= (1u << R_BATT_MV) | (1u << R_BATT_PCT) | (1u << R_MOVES);
        l->batt_age = 0;
    }
}

/* send what is pending (main context, module woken first), at most 4 frames + 4 parameters per call */
static void reports_send(void)
{
    t6_link_t *l = &t6_link;
    if (ST_NET != 2 || (!l->dirty && !l->pdump))
        return;
    STOCK_PIN(1, 0);
    STOCK_DELAY_MS(10);
    STOCK_PIN(1, 1);
    uint32_t sent = 0;
    for (uint32_t i = 0; i < R_COUNT && sent < 4; i++) {
        if (l->dirty & (1u << i)) {
            l->dirty &= (uint16_t)~(1u << i);
            if (sent) STOCK_DELAY_MS(20);
            report_item(i);
            sent++;
        }
    }
    for (uint32_t k = 0; l->pdump && k < 4; k++) {
        STOCK_DELAY_MS(20);
        param_send(l->pdump == 1 ? PARAM_HDR : l->pdump - 2u);
        l->pdump = (uint8_t)(l->pdump >= CORE_NP + 1u ? 0 : l->pdump + 1u);
    }
}

/* ======================================================================== */
/* DP downloads (hook of the stock per-DP handler)                           */
/* ======================================================================== */
static int32_t be32(const uint8_t *p)
{
    return (int32_t)(((uint32_t)p[0] << 24) | ((uint32_t)p[1] << 16) | ((uint32_t)p[2] << 8) | p[3]);
}

static void ext_window_apply(uint32_t on)
{
    if (on) {
        ST_WINDOW |= 1u;
        ST_FLAGS |= F_WIN_EN;
        ST_WIN_MIN = 0;
        ST_WIN_TMIN = ST_TEMP;
    } else {
        STOCK_WIN_CLEAR();
        t6_state.c.pend = 1;
    }
    ST_REG_MIN = 5;                     /* motor FSM: regulate at the next pass */
}

uint32_t t6_dp_hook(const uint8_t *p)
{
    t6_link_t *l = &t6_link;
    uint8_t dp = p[0];
    if (dp < DP_EXT_TEMP || dp > DP_PARAM_READ || p[1] != 2 || p[2] != 0 || p[3] != 4)
        return STOCK_DP_DOWN(p);
    int32_t v = be32(p + 4);
    uint32_t save = 0;
    switch (dp) {
    case DP_EXT_TEMP:
        if (v > -200 && v < 500 && v != 0) {
            l->ext.temp = (int16_t)v;
            if (!l->ext.valid)
                t6_state.c.pend = 1;    /* control source changes: PI at once */
            l->ext.sec = t6_state.now;
            l->ext.valid = 1;
            l->ext.lost = 0;
        } else {
            l->ext.valid = 0;
        }
        STOCK_DP_VALUE(DP_EXT_TEMP, l->ext.valid ? (uint32_t)(int32_t)l->ext.temp : 0);
        return 1;
    case DP_KP:
        if (v >= 1 && v <= 50 && v != t6_cfg.c.kp_pm_per_dc) { t6_cfg.c.kp_pm_per_dc = (uint16_t)v; save = 1; }
        STOCK_DP_VALUE(DP_KP, t6_cfg.c.kp_pm_per_dc);
        break;
    case DP_TI:
        if (v >= 10 && v <= 600 && v != t6_cfg.c.ti_min) { t6_cfg.c.ti_min = (uint16_t)v; save = 1; }
        STOCK_DP_VALUE(DP_TI, t6_cfg.c.ti_min);
        break;
    case DP_KD:
        if (v >= 0 && v <= (int32_t)CORE_KD_MAX && v != t6_cfg.c.kd_pm) { t6_cfg.c.kd_pm = (uint16_t)v; save = 1; }
        STOCK_DP_VALUE(DP_KD, t6_cfg.c.kd_pm);
        break;
    case DP_PARAM: {
        uint32_t i = ((uint32_t)v >> 16) & 0xFFu;
        if (core_param_write(&t6_cfg.c, &l->pmask, i, (int16_t)(v & 0xFFFF))) {
            save = 1;
            t6_state.c.pend = 1;
        }
        param_send(i < CORE_NP ? i : PARAM_HDR);
        break;
    }
    case DP_PARAM_READ:
        if (v == PARAM_HDR) {
            l->pdump = 2;
            param_send(PARAM_HDR);
        } else if (v >= 0x100 && v <= 0x1FF) {
            save = param_reset((uint32_t)v - 0x100u);
            param_send((uint32_t)v - 0x100u < CORE_NP ? (uint32_t)v - 0x100u : PARAM_HDR);
        } else {
            param_send((uint32_t)v < CORE_NP ? (uint32_t)v : PARAM_HDR);
        }
        break;
    case DP_PARK_PCT:
        if (v >= 0 && v <= 100 && v * 10 != t6_cfg.c.batt_park_pm) { t6_cfg.c.batt_park_pm = (uint16_t)(v * 10); save = 1; }
        STOCK_DP_VALUE(DP_PARK_PCT, t6_cfg.c.batt_park_pm / 10u);
        break;
    case DP_BATT_TYPE:
        if ((v == 0 || v == 1) && v != t6_cfg.c.batt_type) {
            t6_cfg.c.batt_type = (uint16_t)v;
            save = 1;
            l->dirty |= (1u << R_BATT_PCT) | (1u << R_CUT);
        }
        STOCK_DP_VALUE(DP_BATT_TYPE, t6_cfg.c.batt_type);
        break;
    case DP_CUTOFF: {
        uint16_t *cut = cut_of_type();
        if (cut_ok((uint32_t)v)) {
            uint16_t mv = (uint16_t)(((uint32_t)v - CUT_MIN_MV + CUT_STEP_MV / 2) / CUT_STEP_MV * CUT_STEP_MV + CUT_MIN_MV);
            if (mv > CUT_MAX_MV) mv = CUT_MAX_MV;
            if (mv != *cut) { *cut = mv; save = 1; l->dirty |= 1u << R_BATT_PCT; }
        }
        STOCK_DP_VALUE(DP_CUTOFF, *cut);
        break;
    }
    case DP_WINDOW:
        if (v < 0) v = 0;
        if (v > (int32_t)WIN_MAX_MIN) v = (int32_t)WIN_MAX_MIN;
        l->win_left_s = (uint32_t)v * 60u;
        l->sent_win = v ? 1 : 0;
        ext_window_apply(v != 0);
        STOCK_DP_VALUE(DP_WINDOW, (uint32_t)v);
        return 1;
    default:
        return 1;                       /* 144, 146: unused, swallowed */
    }
    if (save)
        t6_state.save = 1;              /* written by the FSM hook when the motor stands */
    return 1;
}

/* ======================================================================== */
/* Regulator                                                                 */
/* ======================================================================== */
/* motor FSM command to reach tgt from the current position estimate (core_commit already done) */
static uint32_t command(t6_state_t *s, uint32_t tgt)
{
    uint32_t pos = s->pos;
    ST_HEATING = tgt ? 0 : 1;
    if (tgt == 0) {
        s->pos = 0;
        return (CMD_CLOSE << 8) | CMD_STOP_END;
    }
    if (tgt >= 1000) {
        s->pos = 1000;
        return (CMD_OPEN << 8) | CMD_STOP_END;
    }
    uint32_t stroke = s->stroke_ms ? s->stroke_ms : 40000u;
    uint32_t d = tgt > pos ? tgt - pos : pos - tgt;
    uint32_t ms = d * stroke / 1000u;
    if (ms < 100u)
        return 0;
    s->mv_ms = ms;
    s->mv_pending = 1;
    s->pos = (uint16_t)tgt;
    uint32_t sec = ms / 1000u + 2u;     /* stock timer only as a backstop: we stop it to 50 ms */
    if (sec > 250u) sec = 250u;
    return ((tgt > pos ? CMD_OPEN : CMD_CLOSE) << 8) | sec;
}

static int at_stop(const t6_state_t *s)
{
    return s->pos == 0 && ST_ENDSTOP == 0;
}

/* move through the core's rate limits; nothing to do when already closed at the stop */
static uint32_t move(t6_state_t *s, uint32_t tgt, int force)
{
    if (tgt == 0 && at_stop(s)) {
        s->c.cmd_pm = 0;
        return 0;
    }
    if (!core_apply(&s->c, &t6_cfg.c, tgt, force, s->now)) {
        ST_HEATING = s->c.cmd_pm ? 0 : 1;
        return 0;
    }
    return command(s, tgt);
}

/* PI computation: once a minute (minute_work) and on events (setpoint, mode, parameters) */
static void pi_run(t6_state_t *s, int *force)
{
    core_tick(&s->c, &t6_cfg.c, &t6_link.ext, ST_TEMP, ST_SETPOINT, s->pos, s->now, force);
    if (t6_link.ext.lost) {
        t6_link.ext.lost = 0;
        t6_link.dirty |= 1u << R_EXT;
    }
}

/* Called by the motor FSM (state 3) when heating is on and no window is open, instead of FUN_000052AC. */
uint32_t t6_reg_hook(void)
{
    t6_state_t *s = &t6_state;
    const core_params_t *p = &t6_cfg.c;

    if (s->magic != STATE_MAGIC || !s->t_valid)
        return 0;
    if (s->c.park) {
        s->c.mode = MODE_BATT_PARK;
        s->c.closed = (p->batt_park_pm == 0);
        return move(s, p->batt_park_pm, 1);
    }
    if (p->stock_thermostat && !t6_link.win_left_s) {
        uint32_t r = STOCK_REGULATOR();
        s->mv_pending = 0;
        s->pos = (uint16_t)(ST_POS_Q * 10u);
        core_stock(&s->c, s->pos, ST_TEMP);
        if (r >> 8)
            s->c.last_move = s->now;
        return r;
    }
    int force = 0;
    if (s->c.stock)
        core_bumpless(&s->c, p, s->pos, ST_SETPOINT, s->now);
    pi_run(s, &force);
    uint32_t tgt = core_rezero(&s->c, p, s->c.tgt_pm, s->now, at_stop(s), &force);
    return move(s, tgt, force);
}

/* ======================================================================== */
/* Mode for the reports                                                       */
/* ======================================================================== */
static void mode_update(t6_state_t *s)
{
    if (ST_FSM < 3)
        s->c.mode = MODE_NOT_ADAPTED;
    else if (s->c.park)
        s->c.mode = MODE_BATT_PARK;
    else if (!(ST_FLAGS & F_ON))
        s->c.mode = ((ST_FLAGS & F_FROST) && s->pos >= 1000 && ST_TEMP < 80) ? MODE_FROST : MODE_OFF;
    else if ((ST_FLAGS & F_WIN_EN) && (ST_WINDOW & 1u))
        s->c.mode = t6_link.win_left_s ? MODE_WINDOW_EXT : MODE_WINDOW;
    else if (t6_cfg.c.stock_thermostat)
        s->c.mode = MODE_STOCK;
    else if (s->c.mode != MODE_PI && s->c.mode != MODE_PI_EXT)
        s->c.mode = MODE_PI;
}

static void minute_work(t6_state_t *s)
{
    t6_link_t *l = &t6_link;
    s->now += 60u;

    /* external window (DP 145): keep the stock window state up, count down */
    if (l->win_left_s) {
        l->win_left_s = l->win_left_s > 60u ? l->win_left_s - 60u : 0;
        if (l->win_left_s) {
            ST_WINDOW |= 1u;
            ST_WIN_MIN = 0;
            ST_WIN_TMIN = ST_TEMP;
        } else {
            ext_window_apply(0);
        }
    }
    if (s->c.park)
        ST_SCALE_MIN = 0;               /* no scale-protection adaptation on a dying battery */

    /* PI every minute while it is in charge */
    if (s->t_valid && ST_FSM >= 3 && (ST_FLAGS & F_ON) && !(ST_WINDOW & 1u) && !s->c.park && !t6_cfg.c.stock_thermostat) {
        int force = 0;
        pi_run(s, &force);
        uint32_t tgt = core_rezero(&s->c, &t6_cfg.c, s->c.tgt_pm, s->now, at_stop(s), &force);
        if (force)
            s->c.pend = 1;              /* the regulator pass moves now (event, re-zero) */
        if (ST_FSM == FSM_IDLE && (s->c.pend || core_move_due(&s->c, &t6_cfg.c, tgt, 0, s->now)))
            ST_REG_MIN = 5;
    } else if (!(ST_FLAGS & F_ON) || (ST_WINDOW & 1u)) {
        s->c.pend = 1;                  /* PI takes over at once when heating resumes */
        s->c.u_pm = 0;
        s->c.tctrl_dc = (int16_t)ST_TEMP;
    }
    mode_update(s);
    reports_mark(s);

    /* stock settings: save when changed and stable for 2 minutes */
    blk_capture();
    if (blk_hash(&t6_rec.b) != s->blk_hash) {
        if (++s->blk_dirty >= 2)
            s->save = 1;
    } else {
        s->blk_dirty = 0;
    }
}

/* ======================================================================== */
/* Hooks                                                                     */
/* ======================================================================== */

/* 0x3936: measurement FSM. The stock keeps computing its whole-degree value (compared with its own last value,
 * so its change detection works as before); we replace it with 0.1 C after each completed measurement. */
void t6_meas_hook(void)
{
    t6_state_t *s = &t6_state;
    uint8_t before = ST_MEAS;
    if (s->magic != STATE_MAGIC) {
        STOCK_MEAS();
        return;
    }
    if (before == 1 && ST_ADC_STATE == 3 && s->t_valid)
        ST_TEMP = s->stock_t;
    STOCK_MEAS();
    if (before != 1 || ST_MEAS != 2)
        return;
    s->stock_t = ST_TEMP;
    uint32_t ntc = STOCK_NTC_DC(STOCK_ADC_AVG(0));
    if (ntc != 0xFFFFu) {
        int32_t t = (int32_t)ntc + (int32_t)ST_CAL * 10 - (int32_t)t6_cfg.c.head_offset_dc;
        s->raw_ntc = (uint16_t)ntc;
        s->our_t = (uint16_t)core_clamp(t, 0, 500);
        s->t_valid = 1;
    }
    if (s->t_valid && !t6_cfg.c.stock_thermostat)
        ST_TEMP = s->our_t;
    if (ST_T_CHANGED == 1)
        ST_T_CHANGED = 0;               /* DP 5 is reported by us (>= 0.2 C, or every 30 min) */
    if (ST_FSM == FSM_IDLE && !ST_MOTOR_ON) {
        uint32_t raw = STOCK_ADC_AVG(1);
        if (raw != 0xFFFFu)
            battery_sample(s, raw);
    }
}

/* 0x393A: motor FSM */
void t6_fsm_hook(void)
{
    t6_state_t *s = &t6_state;
    t6_link_t *l = &t6_link;
    if (s->magic != STATE_MAGIC) {
        STOCK_FSM();
        return;
    }
    /* minute work once the measurement of this wake-up is done (fresh temperature), or after 2 s anyway */
    if (s->min_seen != s->min_ticks && (ST_MEAS == 2 || ++s->min_wait >= 40u)) {
        while (s->min_seen != s->min_ticks) {
            s->min_seen++;
            minute_work(s);
        }
        s->min_wait = 0;
    }
    if (ST_NET == 3) {                  /* (re)joined: the stock reports its DPs, we follow with ours */
        l->dirty = (uint16_t)((1u << R_COUNT) - 1u);
        l->pdump = 1;
        l->full_age = 0;
    }

    uint8_t prev = ST_FSM;
    STOCK_FSM();
    uint8_t st = ST_FSM;
    uint32_t ms = now_ms();

    if (prev == 1 && st == 2)
        s->adapt_ms = ms;               /* adaptation: open stop reached, closing starts */
    if (prev == 2 && st == 3) {
        uint32_t d = ms - s->adapt_ms;
        if (d >= 5000u && d <= 200000u)
            s->stroke_ms = d;
        s->pos = 0;
        s->c.cmd_pm = 0;
        s->c.last_closed = s->now;
        s->c.pend = 1;
    }
    if (prev == 3) {
        if (st == FSM_CLOSING || st == FSM_OPENING) {
            s->mv_start = ms;
            s->mv_active = s->mv_pending;
        }
        s->mv_pending = 0;
    }
    if ((st == FSM_CLOSING || st == FSM_OPENING) && s->mv_active && ms - s->mv_start >= s->mv_ms) {
        STOCK_MOTOR_STOP();             /* exactly what the stock does when its move time is up */
        ST_ENDSTOP = 2;
        ST_FSM = FSM_IDLE;
        ST_REG_MIN = 0;
        st = FSM_IDLE;
    }
    if (st == FSM_IDLE && (prev == FSM_CLOSING || prev == FSM_OPENING)) {
        s->mv_active = 0;
        if (ST_ENDSTOP == 0) {          /* at an end stop (ours, the stock's OFF/window/frost moves, or drift) */
            s->pos = 0;
            s->c.last_closed = s->now;
            if (s->c.rezero)
                ST_REG_MIN = 5;         /* re-zero done: reopen now */
        } else if (ST_ENDSTOP == 1) {
            s->pos = 1000;
        }
        s->c.cmd_pm = s->pos;
    }
    if (st == FSM_IDLE && !ST_MOTOR_ON) {
        reports_send();
        if (s->save) {
            s->save = 0;
            s->blk_dirty = 0;
            cfg_save();
        }
    }
}

/* 0x3DC6: sleep check. Stay awake while our reports are pending (online only). */
uint32_t t6_busy_hook(void)
{
    if (STOCK_BUSY())
        return 1;
    return ST_NET == 2 && t6_state.magic == STATE_MAGIC && (t6_link.dirty || t6_link.pdump);
}

/* RTC minute callback (IRQ) */
void t6_rtc_hook(void)
{
    t6_state.min_ticks++;
    STOCK_RTC_CB();
}

/* 0x43EA: last call of the main init (stock: flash init) */
void t6_init_hook(void)
{
    STOCK_FLASH_INIT();
    for (uint32_t *p = &__pram_start; p < &__pram_end; p++)
        *p = 0;
    t6_state_t *s = &t6_state;
    cfg_load();
    blk_restore();
    blk_capture();
    s->blk_hash = blk_hash(&t6_rec.b);
    core_init(&s->c, &t6_cfg.c, s->now);
    s->c.mode = MODE_NOT_ADAPTED;
    t6_link.sent_mode = 0xFF;
    s->magic = STATE_MAGIC;
}
