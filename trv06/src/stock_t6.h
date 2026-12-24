/*
 * Stock firmware interface: AVATTO TRV06 (Tuya ZT5 + HC32L130F8UA, MCU product "hvaxb2tc", app 1.0.0, Keil).
 * Addresses from the analysed dump (code sha256 ea02ec9a...). See ../../docs/pl/trv06-stock.md.
 *
 * Flash: 0x0000 bootloader, 0x1000..0x5863 application, 0x5A00.. this patch, 0x7E00 our settings,
 *        0x8000..0xEFFF MCU OTA staging (empty), 0xF000 chip signature (never touch), 0xF200 OTA flag.
 * Time:  TIM3 tick 5 ms while awake (scheduler); RTC interrupt once a minute (callback 0x4FF8, IRQ context).
 */
#ifndef STOCK_T6_H
#define STOCK_T6_H
#include <stdint.h>

#define V8(a)   (*(volatile uint8_t  *)(a))
#define V16(a)  (*(volatile uint16_t *)(a))
#define V32(a)  (*(volatile uint32_t *)(a))

/* ---- time (awake only) ---- */
#define ST_SECONDS     V32(0x20000060)  /* awake seconds (FUN_00001ED0)                                   */
#define ST_SUBTICK     V32(0x20000064)  /* 5 ms ticks within the second, 0..199                         */
#define ST_RTC_HOUR    V8(0x20000050)
#define ST_RTC_MIN     V8(0x20000051)

/* ---- application state ---- */
#define ST_TEMP        V16(0x20000102)  /* temperature x10 (DP 5, display, regulator, window, frost)      */
#define ST_SETPOINT    V16(0x20000104)  /* setpoint x10 (DP 4)                                            */
#define ST_MODE        V8(0x20000106)   /* 0 auto (schedule), 1 manual, 2 auto with a manual override     */
#define ST_NET         V8(0x20000107)   /* 0 offline, 1 pairing, 2 online, 3 online: report everything    */
#define ST_HEATING     V8(0x20000108)   /* DP 3: 0 heating, 1 idle                                        */
#define ST_FLAGS       V8(0x2000010B)   /* see F_*                                                         */
#define ST_WINDOW      V8(0x2000010C)   /* bit 0: window open (detected)                                   */
#define ST_CAL         (*(volatile int8_t *)0x2000010D)   /* calibration, whole degrees (DP 47)            */
#define ST_SCHED       ((volatile uint8_t *)0x20000110)    /* 7 days x 24 B (DP 28..34)                     */
#define SCHED_LEN      168u
#define F_BATT_LOW     0x01u
#define F_BATT_CRIT    0x02u            /* set by stock, never used by it                                  */
#define F_LOCK         0x04u            /* DP 7                                                            */
#define F_ON           0x08u            /* DP 2 != off                                                     */
#define F_NTC_ERR      0x10u
#define F_FROST        0x20u            /* DP 36                                                           */
#define F_SCALE        0x40u            /* DP 39                                                           */
#define F_WIN_EN       0x80u            /* window detection enabled (always set by stock)                  */

#define ST_WIN_MIN     V8(0x20000016)   /* minutes the detected window has been open (ends at 48)          */
#define ST_WIN_TMIN    V16(0x2000001A)  /* lowest temperature while open (ends at +3.0 C)                 */

/* ---- measurement FSM (FUN_00005120) ---- */
#define ST_MEAS        V8(0x200000F8)   /* 0 power sensor, 3 settle, 1 convert, 2 done                     */
#define ST_ADC_STATE   V8(0x20000040)   /* 3 = conversion done                                             */
#define ST_T_CHANGED   V8(0x200001CE)   /* stock: temperature changed -> DP 5 report at the next minute    */
#define ST_MOTOR_ON    V8(0x20000100)

/* ---- motor FSM (FUN_000047EC), base 0x200001B8 ---- */
#define ST_STROKE_S    V16(0x200001B8)  /* full stroke time from the adaptation, s                         */
#define ST_ENDSTOP     V8(0x200001BA)   /* 0 closed at the stop, 1 open at the stop, 2 in between          */
#define ST_SCALE_MIN   V16(0x200001C4)  /* minutes since the last full opening (scale protection)          */
#define ST_REG_MIN     V8(0x200001C9)   /* minutes since the last regulator run; > 4 runs it again         */
#define ST_FSM         V8(0x200001CA)   /* 0..2 adaptation, 3 regulate, 4 idle, 5 closing, 6 opening       */
#define ST_MV_TIME     V8(0x200001CB)   /* move time, s (0xFF = to the stop, max 300 s)                    */
#define ST_POS_Q       V8(0x200001CC)   /* stock position estimate, %                                     */
#define FSM_IDLE       4u
#define FSM_CLOSING    5u
#define FSM_OPENING    6u
#define CMD_CLOSE      0x55u            /* regulator result: (dir << 8) | seconds                          */
#define CMD_OPEN       0xAAu
#define CMD_STOP_END   0xFFu            /* run to the end stop                                             */

/* ---- stock functions (Thumb: address | 1) ---- */
#define STOCK_FN(a, t)        ((t)((uint32_t)(a) | 1u))
#define STOCK_MEAS()          STOCK_FN(0x5120, void (*)(void))()
#define STOCK_FSM()           STOCK_FN(0x47EC, void (*)(void))()
#define STOCK_REGULATOR()     STOCK_FN(0x52AC, uint32_t (*)(void))()
#define STOCK_DP_DOWN(p)      STOCK_FN(0x5428, uint32_t (*)(const uint8_t *))(p)
#define STOCK_FLASH_INIT()    STOCK_FN(0x4D18, void (*)(void))()
#define STOCK_RTC_CB()        STOCK_FN(0x4FF8, void (*)(void))()
#define STOCK_ADC_AVG(ch)     STOCK_FN(0x2E98, uint32_t (*)(uint32_t))(ch)   /* 0 NTC, 1 battery, 2 motor current */
#define STOCK_NTC_DC(raw)     STOCK_FN(0x5284, uint32_t (*)(uint32_t))(raw)  /* 0.1 C, 0xFFFF = sensor error      */
#define STOCK_DP_VALUE(dp, v) STOCK_FN(0x4528, uint32_t (*)(uint32_t, uint32_t))(dp, v)
#define STOCK_DP_ENUM(dp, v)  STOCK_FN(0x4448, uint32_t (*)(uint32_t, uint32_t))(dp, v)
#define STOCK_PIN(id, v)      STOCK_FN(0x326C, uint32_t (*)(uint32_t, uint32_t))(id, v)   /* 1 = module wake */
#define STOCK_DELAY_MS(ms)    STOCK_FN(0x3B28, void (*)(uint32_t))(ms)
#define STOCK_DELAY_10US(n)   STOCK_FN(0x3AD8, void (*)(uint32_t))(n)   /* SysTick busy wait, n x 10 us */

/* HC32L130 ADC / BGR (register offsets from the SEA802-Z01 stock, same MCU; codes: HC32L13x user manual 29.11.1) */
#define HC_BGR_CR       (*(volatile uint32_t *)0x40002400u)   /* bit0 BGR enable                               */
#define HC_ADC_CR0      (*(volatile uint32_t *)0x40002404u)   /* En 0, CkDiv 3:2, SGLMUX 8:4, Ref 10:9, Buf 11,
                                                                 SAM 13:12, InRefEn 14, IE 15                   */
#define HC_ADC_CR1      (*(volatile uint32_t *)0x40002408u)   /* bit10 scan (sequence) mode                    */
#define HC_ADC_RESULT   (*(volatile uint32_t *)0x400024A0u)
#define HC_ADC_IFR      (*(volatile uint32_t *)0x400024B0u)   /* bit0 single conversion done                   */
#define HC_ADC_ICR      (*(volatile uint32_t *)0x400024B4u)   /* write 0 to a bit = clear that flag            */
#define HC_ADC_SGLSTART (*(volatile uint32_t *)0x400024C0u)
#define HC_ADC_CH_AVCC3 27u                                    /* 1/3 AVCC, needs Buf                           */
#define STOCK_MOTOR_STOP()    STOCK_FN(0x47CC, void (*)(void))()
#define STOCK_WIN_CLEAR()     STOCK_FN(0x37C8, void (*)(void))()
#define STOCK_BUSY()          STOCK_FN(0x3E5C, uint32_t (*)(void))()   /* 1 = stay awake (reports pending) */
#define STOCK_FLASH_ERASE(a)  STOCK_FN(0x190C, uint32_t (*)(uint32_t))(a)               /* 0 = ok        */
#define STOCK_FLASH_WORD(a, w) STOCK_FN(0x53FC, uint32_t (*)(uint32_t, uint32_t))(a, w)  /* 0 = ok, verified */

#endif
