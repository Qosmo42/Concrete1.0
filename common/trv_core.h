/*
 * Regulator core shared by every patched head: SEA802-Z01 (v12), AVATTO N-TRV16 (v9), AVATTO TRV06 (v2).
 *
 * Everything that decides where the valve should be lives here, once: PI (+ D on the room temperature,
 * optional dead-zone search), hold after a setpoint rise while too warm, closed/reopen hysteresis, the move
 * rules (min step, min interval, big openings at once), re-zero at the closed end stop, battery park decision,
 * bumpless return from the original regulator, and the parameter table with its Zigbee snapshot.
 *
 * A head file only adapts it to its stock firmware: where the temperature comes from, how a position in
 * permille becomes a motor command, which stock branches stay stock (OFF + frost protection, open window,
 * boost / special modes, anti-scaling, adaptation) and the original regulator for stock_thermostat = 1.
 *
 * Units: temperature 0.1 C, position permille of the stroke, time s (core clock: monotonic seconds).
 * Header only, static functions: every patch is one compilation unit. Before including, the head defines
 *   CORE_LIMITS  initializer of the {min, max} table, CORE_NP rows (battery limits differ per head)
 */
#ifndef TRV_CORE_H
#define TRV_CORE_H
#include <stdint.h>

#define CORE_FN static __attribute__((unused))   /* each head uses what it needs */

/* ------------------------------------------------------------------------ */
/* Parameters: the same order on every head = the same DP 148 index           */
/* ------------------------------------------------------------------------ */
typedef struct {
    uint16_t kp_pm_per_dc;         /* 0  proportional gain, permille per 0.1 C                 */
    uint16_t ti_min;               /* 1  integral time, minutes                                */
    uint16_t open_pm;              /* 2  output offset: smallest opening the PI uses           */
    uint16_t max_pm;               /* 3  largest opening                                       */
    uint16_t close_pm;             /* 4  output below this -> closed, 2x to reopen             */
    uint16_t deadband_dc;          /* 5  |error| <= this -> integrator frozen                  */
    uint16_t min_step_pm;          /* 6  smallest move                                         */
    uint16_t min_interval_s;       /* 7  min seconds between small moves                       */
    uint16_t big_step_pm;          /* 8  openings >= this move at once                         */
    uint16_t i_init_pm;            /* 9  integrator after an MCU reset                         */
    int16_t  head_comp_dc;         /* 10 head sensor correction at full opening (head sensor)  */
    uint16_t boost_err_dc;         /* 11 dead-zone search: error threshold                     */
    uint16_t boost_pm;             /* 12 dead-zone search step, 0 = off                        */
    uint16_t boost_period_s;       /* 13 dead-zone search period                               */
    uint16_t batt_park_pm;         /* 14 park opening below the cut-off                        */
    uint16_t batt_exit_mv;         /* 15 alkaline: leave park from (>= cut-off + margin)       */
    uint16_t ext_timeout_s;        /* 16 room temperature valid this long                      */
    uint16_t report_full_min;      /* 17 all reports again every                               */
    uint16_t int_band_dc;          /* 18 integrate only within this error (0 = always)         */
    uint16_t batt_type;            /* 19 0 alkaline / lithium, 1 NiMH                          */
    uint16_t nimh_park_mv;         /* 20 NiMH cut-off                                          */
    uint16_t nimh_exit_mv;         /* 21 NiMH: leave park from                                 */
    uint16_t batt_park_mv;         /* 22 alkaline cut-off                                      */
    uint16_t kd_pm;                /* 23 derivative, room sensor only (0 = off)                */
    uint16_t d_sample_s;           /* 24 derivative sampling period                            */
    uint16_t stock_thermostat;     /* 25 1 = original regulator of the head                    */
    uint16_t rezero_h;             /* 26 close to the end stop after N h without (0 = never)   */
    int16_t  head_offset_dc;       /* 27 subtracted from the head sensor (TRV06 only, else 0)  */
    uint16_t batt_cal_pm;          /* 28 battery voltage scale, permille                       */
    uint16_t sensor_comp;          /* 29 stock heat compensation of the head sensor (N-TRV16)  */
} core_params_t;

#define CORE_NP 30u
/* fields with their own DP (Kp 137, Ti 138, park 139, type 142, cut-offs 143, Kd 147, compensation 144) and
 * their own record field: refused on DP 148, kept out of the snapshot */
#define CORE_LEGACY ((1u << 0) | (1u << 1) | (1u << 14) | (1u << 19) | (1u << 20) | (1u << 22) | (1u << 23) | (1u << 29))
#define CORE_X_MAGIC 0x58565254u   /* "TRVX" */
#define CORE_X_SLOTS ((CORE_NP + 2u) & ~1u)
#define CORE_PI_PERIOD 60u         /* PI once a minute on every head (TRV06 wakes once a minute) */
#define CORE_D_N 3
#define CORE_KD_MAX 50u

/* snapshot of every parameter written over DP 148, right after the 32-byte TRVU record */
typedef struct {
    uint32_t magic_x;              /* 'TRVX' */
    uint16_t n_x;                  /* values stored                                   */
    uint16_t ver_x;                /* params version that wrote it (index numbering)   */
    uint16_t mask[4];              /* bit i = parameter i set over Zigbee              */
    uint16_t vals[CORE_X_SLOTS];   /* n_x values, then 0x5A5A + n_x + masks + values   */
} core_x_t;

static const int16_t core_lim[CORE_NP][2] = CORE_LIMITS;

/* regulator_mode (DP 134), the same list on every head */
enum { MODE_PI = 0, MODE_OFF, MODE_FROST, MODE_WINDOW, MODE_FULL, MODE_SPECIAL, MODE_NOT_ADAPTED,
       MODE_BATT_PARK, MODE_PI_EXT, MODE_WINDOW_EXT, MODE_STOCK, MODE_SENSOR_ERR, MODE_ANTISCALE };

/* ------------------------------------------------------------------------ */
/* Regulator state                                                           */
/* ------------------------------------------------------------------------ */
typedef struct {
    int32_t  integ;                /* permille x 1000                          */
    uint32_t last_pi;              /* core clock of the last PI computation     */
    uint32_t last_move;            /* last committed move                       */
    uint32_t last_closed;          /* last time at the closed end stop          */
    uint32_t ref_sec;              /* dead-zone search reference                */
    uint32_t d_sec;                /* newest derivative sample                  */
    int16_t  u_pm, err_dc, tctrl_dc, ref_temp;
    int16_t  d_ring[CORE_D_N];
    uint16_t cmd_pm;               /* committed target                          */
    uint16_t tgt_pm;               /* last PI output                            */
    uint16_t last_setp;            /* 0 = none yet                              */
    uint16_t moves;
    uint8_t  closed, hold, d_n, d_i, rezero, stock, pend, mode;
    uint8_t  low_runs, park;
} core_t;

typedef struct {                   /* room sensor from Zigbee (DP 136) */
    uint32_t sec;                  /* core clock when it arrived */
    int16_t  temp;
    uint8_t  valid;
    uint8_t  lost;                 /* set when it timed out: report "0 = not used" */
} core_ext_t;

CORE_FN int32_t core_clamp(int32_t v, int32_t lo, int32_t hi)
{
    return v < lo ? lo : (v > hi ? hi : v);
}

/* ------------------------------------------------------------------------ */
/* Parameter table                                                           */
/* ------------------------------------------------------------------------ */
CORE_FN int core_param_ok(uint32_t i, int16_t v)
{
    return i < CORE_NP && v >= core_lim[i][0] && v <= core_lim[i][1];
}

/* DP 148 write; returns 1 when the value changed (or was not yet marked as set) */
CORE_FN int core_param_write(core_params_t *cur, uint32_t *pmask, uint32_t i, int16_t v)
{
    uint16_t *w = (uint16_t *)cur;
    if (i >= CORE_NP || (CORE_LEGACY & (1u << i)) || !core_param_ok(i, v))
        return 0;
    if (w[i] == (uint16_t)v && (*pmask & (1u << i)))
        return 0;
    w[i] = (uint16_t)v;
    *pmask |= 1u << i;
    return 1;
}

/* back to the flashed default: one parameter, or all with i >= CORE_NP */
CORE_FN int core_param_reset(core_params_t *cur, const volatile core_params_t *def, uint32_t *pmask, uint32_t i)
{
    uint16_t *w = (uint16_t *)cur;
    const volatile uint16_t *d = (const volatile uint16_t *)def;
    uint32_t m = (i < CORE_NP) ? (1u << i) : ((1u << CORE_NP) - 1u);
    m &= *pmask;
    for (uint32_t k = 0; k < CORE_NP; k++)
        if (m & (1u << k))
            w[k] = d[k];
    *pmask &= ~m;
    return m != 0;
}

/* apply a stored snapshot. map(ver, i) gives today's index of index i written by params version ver
 * (heads that renumbered), 0xFF = drop. */
CORE_FN void core_x_load(const volatile core_x_t *ux, core_params_t *cur, uint32_t *pmask,
                        uint32_t (*map)(uint32_t ver, uint32_t i))
{
    uint16_t *w = (uint16_t *)cur;
    uint32_t nx = ux->n_x;
    if (ux->magic_x != CORE_X_MAGIC || nx > 64u)       /* later versions may store more: sum follows the last */
        return;
    uint32_t sum = 0x5A5Au + nx + ux->mask[0] + ux->mask[1] + ux->mask[2] + ux->mask[3];
    uint32_t m = ux->mask[0] | ((uint32_t)ux->mask[1] << 16);
    for (uint32_t i = 0; i < nx; i++)
        sum += ux->vals[i];
    if ((uint16_t)sum != ux->vals[nx])
        return;
    for (uint32_t i = 0; i < nx && i < 32u; i++) {
        if (!(m & (1u << i)))
            continue;
        uint32_t j = map ? map(ux->ver_x, i) : i;
        if (j < CORE_NP && !(CORE_LEGACY & (1u << j)) && core_param_ok(j, (int16_t)ux->vals[i])) {
            w[j] = ux->vals[i];
            *pmask |= 1u << j;
        }
    }
}

CORE_FN void core_x_fill(core_x_t *x, const core_params_t *cur, uint32_t pmask, uint16_t version)
{
    const uint16_t *w = (const uint16_t *)cur;
    uint32_t m = pmask & ~CORE_LEGACY;
    uint32_t sum = 0x5A5Au + CORE_NP + (m & 0xFFFFu) + (m >> 16);
    x->magic_x = CORE_X_MAGIC;
    x->n_x = CORE_NP;
    x->ver_x = version;
    x->mask[0] = (uint16_t)m;
    x->mask[1] = (uint16_t)(m >> 16);
    x->mask[2] = x->mask[3] = 0;
    for (uint32_t i = 0; i < CORE_NP; i++) {
        x->vals[i] = w[i];
        sum += w[i];
    }
    x->vals[CORE_NP] = (uint16_t)sum;
    for (uint32_t i = CORE_NP + 1u; i < CORE_X_SLOTS; i++)
        x->vals[i] = 0xFFFFu;
}

/* ------------------------------------------------------------------------ */
/* Regulator                                                                 */
/* ------------------------------------------------------------------------ */
CORE_FN void core_init(core_t *c, const core_params_t *p, uint32_t now)
{
    c->integ = (int32_t)p->i_init_pm * 1000;
    c->last_pi = c->last_move = c->last_closed = c->ref_sec = now;
    c->pend = 1;
}

/* room sensor still valid at now; on a timeout it is dropped and x->lost set */
CORE_FN int core_ext_ok(core_ext_t *x, const core_params_t *p, uint32_t now)
{
    if (x->valid && now - x->sec <= p->ext_timeout_s)
        return 1;
    if (x->valid)
        x->lost = 1;
    x->valid = 0;
    return 0;
}

/* PI (+ D, dead-zone search) over dt seconds. t_head: head sensor; pos_pm: valve position for head_comp.
 * Returns the target in permille; sets c->mode to MODE_PI or MODE_PI_EXT; *force = move now (hold began). */
CORE_FN uint32_t core_pi(core_t *c, const core_params_t *p, core_ext_t *x, int32_t t_head, int32_t setp,
                        uint32_t pos_pm, uint32_t now, uint32_t dt, int *force)
{
    int32_t t = t_head;
    if (core_ext_ok(x, p, now)) {
        t = x->temp;
        c->mode = MODE_PI_EXT;
    } else {
        c->mode = MODE_PI;
        if (p->head_comp_dc)
            t -= ((int32_t)p->head_comp_dc * (int32_t)pos_pm) / 1000;
    }

    int32_t e = setp - t;
    int32_t kp = p->kp_pm_per_dc > 50 ? 50 : p->kp_pm_per_dc;
    int32_t pterm = kp * core_clamp(e, -1000, 1000);
    int32_t ei = (e > (int32_t)p->deadband_dc || e < -(int32_t)p->deadband_dc) ? core_clamp(e, -200, 200) : 0;
    if (p->int_band_dc && (e > (int32_t)p->int_band_dc || e < -(int32_t)p->int_band_dc))
        ei = 0;                                     /* no wind-up during a long warm-up / cool-down */
    int32_t ti = p->ti_min ? p->ti_min : 1;
    /* di[permille x 1000] = kp * e * dt * 1000 / (ti * 60) */
    int32_t di = (kp * ei * (int32_t)dt * 50) / (3 * ti);

    /* start, or setpoint raised, while the room is warmer than the new setpoint: closed until it cools
     * down to it, integrator frozen (the error is not the controller's doing). A lowered setpoint keeps
     * the normal PI landing. */
    if (setp > (int32_t)c->last_setp && e < 0) {
        if (!c->hold)
            *force = 1;
        c->hold = 1;
    }
    c->last_setp = (uint16_t)setp;
    if (e >= 0)
        c->hold = 0;

    /* derivative on the room temperature (room sensor only): a fast rise means heat still stored in the
     * radiator, so the valve closes before the setpoint; on the temperature, so setpoint steps give no kick.
     * The head sensor needs none of this: it sits at the radiator and already reads high while it is hot. */
    if (c->mode == MODE_PI_EXT && p->kd_pm && p->d_sample_s) {
        if (c->d_n && now - c->d_sec > 2u * p->d_sample_s)
            c->d_n = 0;                             /* gap (window, OFF, boost ...): start over */
        if (!c->d_n || now - c->d_sec >= p->d_sample_s) {
            c->d_ring[c->d_i] = (int16_t)t;
            if (++c->d_i >= CORE_D_N) c->d_i = 0;
            if (c->d_n < CORE_D_N) c->d_n++;
            c->d_sec = now;
        }
        if (c->d_n == CORE_D_N)                     /* oldest sample: 2-3 periods ago */
            pterm -= (int32_t)p->kd_pm * core_clamp(t - c->d_ring[c->d_i], -50, 50);
    } else {
        c->d_n = 0;
    }

    int32_t u_unsat = pterm + c->integ / 1000;
    int windup = (u_unsat >= 1000 && di > 0) || (u_unsat <= 0 && di < 0);
    if (!windup && !c->hold)
        c->integ = core_clamp(c->integ + di, 0, 1000000);

    if (p->boost_pm && now - c->ref_sec >= p->boost_period_s) {
        int32_t dtemp = t - c->ref_temp;
        int32_t be = p->boost_err_dc;
        int32_t u_now = pterm + c->integ / 1000;
        if (e >= be && dtemp <= 0 && u_now < 1000)
            c->integ = core_clamp(c->integ + (int32_t)p->boost_pm * 1000, 0, 1000000);
        else if (e <= -be && dtemp >= 0 && u_now > 0)
            c->integ = core_clamp(c->integ - (int32_t)p->boost_pm * 1000, 0, 1000000);
        c->ref_sec = now;
        c->ref_temp = (int16_t)t;
    }

    int32_t u = core_clamp(pterm + c->integ / 1000, 0, 1000);
    if (c->hold)
        u = 0;
    c->u_pm = (int16_t)u;
    c->err_dc = (int16_t)e;
    c->tctrl_dc = (int16_t)t;

    if (c->closed) {
        if (u >= 2 * (int32_t)p->close_pm) c->closed = 0;
    } else {
        if (u < (int32_t)p->close_pm) c->closed = 1;
    }
    if (c->closed)
        return 0;
    uint32_t open = p->open_pm, maxp = p->max_pm < p->open_pm ? p->open_pm : p->max_pm;
    return open + ((maxp - open) * (uint32_t)u) / 1000u;
}

/* PI once a minute, at once on an event: setpoint change, start, room sensor appeared, back from
 * window / OFF / stock / park / a parameter write (c->pend). Returns 1 when it ran (c->tgt_pm new);
 * *force = the move must not wait for min_interval. */
CORE_FN int core_tick(core_t *c, const core_params_t *p, core_ext_t *x, int32_t t_head, int32_t setp,
                     uint32_t pos_pm, uint32_t now, int *force)
{
    int ev = c->pend || setp != (int32_t)c->last_setp;
    uint32_t dt = now - c->last_pi;
    if (!ev && dt < CORE_PI_PERIOD)
        return 0;
    if (dt > 3600u) dt = 3600u;
    c->pend = 0;
    c->last_pi = now;
    if (ev)
        *force = 1;
    c->tgt_pm = (uint16_t)core_pi(c, p, x, t_head, setp, pos_pm, now, dt, force);
    return 1;
}

/* Re-zero. The position is counted from motor run time on every head; the closed end stop is the only
 * reference and the stock re-zeroes at each full close. The PI may hold a partial opening for days, so after
 * rezero_h hours without a full close (while heating) the valve closes to the stop once, then returns.
 * at_stop: the valve is at the closed end stop now. Returns the target to use. */
CORE_FN uint32_t core_rezero(core_t *c, const core_params_t *p, uint32_t tgt, uint32_t now, int at_stop, int *force)
{
    if (at_stop)
        c->last_closed = now;
    if (p->rezero_h && tgt && !c->rezero && now - c->last_closed >= (uint32_t)p->rezero_h * 3600u)
        c->rezero = 1;
    if (!c->rezero)
        return tgt;
    *force = 1;
    if (at_stop && c->cmd_pm == 0) {
        c->rezero = 0;                              /* closed at the stop: back to the PI target now */
        return tgt;
    }
    return 0;
}

/* would a move to tgt be made now */
CORE_FN int core_move_due(const core_t *c, const core_params_t *p, uint32_t tgt, int force, uint32_t now)
{
    uint32_t cur = c->cmd_pm;
    uint32_t diff = tgt > cur ? tgt - cur : cur - tgt;
    if (diff == 0)
        return 0;
    if (force)
        return 1;
    if (now - c->last_move >= p->min_interval_s)
        return tgt == 0 || cur == 0 || diff >= p->min_step_pm;
    return tgt > cur && diff >= p->big_step_pm;
}

CORE_FN void core_commit(core_t *c, uint32_t tgt, uint32_t now)
{
    c->cmd_pm = (uint16_t)tgt;
    c->last_move = now;
    c->moves++;
}

/* the valve is closed at the end stop (any reason: OFF, window, stock): re-zero satisfied */
CORE_FN void core_closed_stop(core_t *c, uint32_t now)
{
    c->last_closed = now;
}

/* rate-limited move to tgt; returns 1 when committed (c->cmd_pm = tgt) */
CORE_FN int core_apply(core_t *c, const core_params_t *p, uint32_t tgt, int force, uint32_t now)
{
    if (!core_move_due(c, p, tgt, force, now))
        return 0;
    core_commit(c, tgt, now);
    return 1;
}

/* the original regulator is in charge: keep the core in step for the reports and a bumpless return */
CORE_FN void core_stock(core_t *c, uint32_t pos_pm, int32_t t)
{
    c->stock = 1;
    c->mode = MODE_STOCK;
    c->cmd_pm = (uint16_t)pos_pm;
    c->closed = (pos_pm == 0);
    c->u_pm = (int16_t)pos_pm;
    c->tctrl_dc = (int16_t)t;
}

/* back from the original regulator: the PI continues from the position it left */
CORE_FN void core_bumpless(core_t *c, const core_params_t *p, uint32_t pos_pm, int32_t setp, uint32_t now)
{
    uint32_t open = p->open_pm, maxp = p->max_pm;
    int32_t u = (maxp > open && pos_pm > open) ? (int32_t)(((pos_pm - open) * 1000u) / (maxp - open)) : 0;
    c->stock = 0;
    c->cmd_pm = (uint16_t)pos_pm;
    c->closed = (pos_pm == 0);
    c->integ = core_clamp(u, 0, 1000) * 1000;
    c->hold = 0;
    c->last_setp = (uint16_t)setp;
    c->d_n = 0;
    c->last_move = now;
    c->pend = 1;
}

/* ------------------------------------------------------------------------ */
/* Battery                                                                   */
/* ------------------------------------------------------------------------ */
CORE_FN uint32_t core_cut_mv(const core_params_t *p)
{
    return p->batt_type == 1 ? p->nimh_park_mv : p->batt_park_mv;
}

/* one reading at rest: 4 readings below the cut-off (or crit, a stock condition of the head) park,
 * exit_mv (at least cut-off + margin) leaves. Returns 1 when the park state changed. */
CORE_FN int core_battery(core_t *c, const core_params_t *p, uint32_t mv, uint32_t margin_mv, int crit)
{
    uint32_t cut = core_cut_mv(p);
    if (mv != 0 && mv < cut) {
        if (c->low_runs < 255) c->low_runs++;
    } else {
        c->low_runs = 0;
    }
    uint32_t exit_mv = p->batt_type == 1 ? p->nimh_exit_mv : p->batt_exit_mv;
    if (exit_mv < cut + margin_mv)
        exit_mv = cut + margin_mv;
    if (!c->park && (c->low_runs >= 4 || crit)) {
        c->park = 1;
        c->pend = 1;
        return 1;
    }
    if (c->park && !crit && mv >= exit_mv) {
        c->park = 0;
        c->low_runs = 0;
        c->pend = 1;
        return 1;
    }
    return 0;
}

/* battery % = capacity left above the cut-off: 0 % exactly where the valve parks.
 * nimh_mv: NiMH curve of the head's cell count; alk_lo/alk_hi: linear alkaline range. */
CORE_FN uint32_t core_capacity_pm(const core_params_t *p, uint32_t mv, const uint16_t *nimh_mv, uint32_t alk_lo, uint32_t alk_hi)
{
    static const uint16_t cap[] = { 0, 30, 176, 418, 612, 806, 952, 1000 };
    if (p->batt_type == 1) {
        if (mv <= nimh_mv[0]) return 0;
        for (uint32_t i = 1; i < 8u; i++)
            if (mv < nimh_mv[i])
                return cap[i - 1] + (mv - nimh_mv[i - 1]) * (uint32_t)(cap[i] - cap[i - 1])
                                    / (uint32_t)(nimh_mv[i] - nimh_mv[i - 1]);
        return 1000;
    }
    if (mv <= alk_lo) return 0;
    if (mv >= alk_hi) return 1000;
    return (mv - alk_lo) * 1000u / (alk_hi - alk_lo);
}

#endif
