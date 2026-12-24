/*
 * Stock firmware interface: AVATTO N-TRV16 TRV (Tuya ZT3L + HC32L136, MCU PID "vjpaih9f", Keil, Tuya MCU SDK).
 * Code region 0x0000..0x7FFB; image sha256 of 0x0000..0xF9FF in patch_av.py.
 *
 * All addresses come from reverse engineering of that exact image (Ghidra).
 * Do NOT use this patch on another firmware build without re-checking.
 */
#ifndef STOCK_AV_H
#define STOCK_AV_H
#include <stdint.h>

#define V8(a)   (*(volatile uint8_t  *)(a))
#define V16(a)  (*(volatile uint16_t *)(a))
#define V32(a)  (*(volatile uint32_t *)(a))

/* --- ticks (set in the 1 s RTC tick FUN_00004548 / fast motor tick) ---- */
#define ST_TICK_REG    V8(0x20000027)   /* regulator pass requested (1 s tick or after a DP write)  */
#define ST_TICK_MEAS   V8(0x2000002b)   /* measurement pass requested                              */
#define ST_SEC_TOGGLE  V8(0x20000031)   /* toggles every second (only in FUN_00004548)             */

/* --- process values ---------------------------------------------------- */
#define ST_TEMP        V16(0x200000c6)  /* head temperature x10 (stock: compensated, 0.5 C steps)   */
#define ST_SETPOINT    V16(0x200000c8)  /* setpoint x10 (DP 4), 0.5 C steps                       */
#define ST_FLAG_4B     V8(0x2000004b)   /* stock heating branch: skip while non-zero (delay after start / motor)  */
#define ST_COMP_CNT    V16(0x2000006c)  /* heat compensation counter 0..1200 -> 0..1.7 C           */

/* --- modes / flags (settings block 0x20000128.., saved to 0xFC00) ------- */
#define ST_ON          V8(0x20000128)   /* DP 101 on/off (DP 2 = 6 switches it off)                  */
#define ST_FROST_EN    V8(0x2000012e)   /* DP 36                                                     */
#define ST_WINDOW      V8(0x2000002c)   /* open window detected                                     */
#define ST_SPECIAL     V8(0x200000a5)   /* special/boost mode handled by the stock regulator        */
#define ST_ANTISCALE   V8(0x200000ce)   /* anti-scaling state                                       */
#define ST_NTC_ERR     V8(0x2000003e)   /* NTC error                                                */
#define ST_BATT_DEAD   V8(0x20000056)   /* stock "battery dead" state (stock: closes, blocks input) */
#define ST_MOTOR_FAULT V8(0x2000002f)   /* adaptation pending / motor fault                         */

/* --- valve / motor ------------------------------------------------------ */
#define ST_VALVE_OPEN  V8(0x20000035)   /* DP 3: valve open                                         */
#define ST_OPEN_CODE   V8(0x2000005e)   /* 0 closed, 1 = 60 %, 2 = 65 %, else full stroke            */
#define ST_ADAPT       V8(0x200000a3)   /* adaptation state, 0 = normal                             */
#define ST_MOTOR_DIR   V8(0x200000a2)   /* 0 idle, 1 opening, 2 closing                             */
#define ST_MOTOR_DELAY V16(0x2000009e)  /* motor waits this many motor ticks after a command        */
#define ST_POS         V32(0x200000ac)  /* position, motor steps (0 = closed)                       */
#define ST_STROKE      V32(0x20000378)  /* full stroke, motor steps (adaptation)                    */

/* --- battery ------------------------------------------------------------ */
#define ST_BATT_ADC    V16(0x20000084)  /* battery ADC, 4096 = 5.00 V (stock: *500>>12 = 10 mV)      */
#define ST_BATT_PCT    V8(0x2000005d)   /* DP 6 battery %                                           */
#define ST_BATT_BARS   V8(0x2000005b)   /* LCD bars 0..3                                            */

/* --- faults / reports --------------------------------------------------- */
#define ST_REPORT      V16(0x20000094)  /* bit3: report DP 35 fault bitmap                          */
#define ST_FAULT_SHOW  V8(0x2000008f)   /* display fault for N seconds                              */
#define ST_FAULT_CODE  V8(0x20000090)   /* 4 = battery                                              */

/* --- stock functions (Thumb) -------------------------------------------- */
#define STOCK_FN(addr, type) ((type)((addr) | 1u))
#define STOCK_REGULATOR()      STOCK_FN(0x5a6c, void (*)(void))()
#define STOCK_MOTOR()          STOCK_FN(0x3960, void (*)(void))()
#define STOCK_MEASURE()        STOCK_FN(0x1e58, void (*)(void))()
#define STOCK_INIT()           STOCK_FN(0x4944, void (*)(void))()
#define STOCK_DP_HANDLE(r, a)  STOCK_FN(0x78b4, uint32_t (*)(volatile uint8_t *, uint32_t))(r, a)
#define STOCK_ALL_DP()         STOCK_FN(0x61d0, void (*)(void))()
#define STOCK_VALVE_CLOSE()    STOCK_FN(0x4050, void (*)(void))()
#define STOCK_VALVE_OPEN(c)    STOCK_FN(0x4114, void (*)(uint32_t))(c)
#define STOCK_DP_VALUE(dp, v)  STOCK_FN(0x6fae, uint32_t (*)(uint32_t, uint32_t))(dp, v)
#define STOCK_FLASH_SLOCK(m)   STOCK_FN(0x28b8, uint32_t (*)(uint32_t))(m)
#define STOCK_FLASH_MODE(m)    STOCK_FN(0x28ec, uint32_t (*)(uint32_t))(m)
#define STOCK_FLASH_ERASE(a)   STOCK_FN(0x292c, uint32_t (*)(uint32_t))(a)
#define STOCK_FLASH_PROG(a, s, n) STOCK_FN(0x2a18, uint32_t (*)(uint32_t, const void *, uint32_t))(a, s, n)
#define STOCK_FLASH_LOCK()     STOCK_FN(0x288c, uint32_t (*)(void))()

#define OPEN_CODE_OURS 3u               /* unused by stock; motor hook maps it to our position */
#define USER_CFG_ADDR  0xFA00u          /* free sector; stock settings live in 0xFC00/0xFE00 */
#define SLOCK_F800     0x80000000u      /* sector group 0xF800..0xFFFF, as the stock save uses */

#endif
