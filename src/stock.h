/*
 * Stock firmware interface: Saswell SEA802-Z01, HC32L130, "CLAP801-APP" 1.0.0
 * Image sha256 98a1c7784ef4c0ab466d19fbd72ae69f02a698332154f6a271018b0c973a39a6
 *
 * All addresses come from reverse engineering of that exact image.
 * Do NOT use this patch on another firmware build without re-checking.
 */
#ifndef STOCK_H
#define STOCK_H
#include <stdint.h>

#define V8(a)   (*(volatile uint8_t  *)(a))
#define V16(a)  (*(volatile uint16_t *)(a))
#define VS16(a) (*(volatile int16_t  *)(a))
#define V32(a)  (*(volatile uint32_t *)(a))

/* --- process values ---------------------------------------------------- */
#define ST_TEMP        VS16(0x20000410)  /* head temperature, 0.1 C, incl. calibration DP 0x1B */
#define ST_SETPOINT    VS16(0x20000412)  /* setpoint, 0.1 C, 50..300                           */

/* --- flags ---------------------------------------------------------------
 * FLAGS_9E: bit0 = ON (DP 0x65), bit1 = away (DP 0x6A), bit3 = "On" (ring > 30 C),
 *           bit6 = display active
 * FLAGS_9C: bit6 = frost protection active
 */
#define ST_FLAGS_9E    V16(0x2000009e)
#define ST_FLAGS_9C    V16(0x2000009c)
#define F9E_ON         (1u << 0)
#define F9E_AWAY       (1u << 1)
#define F9E_MAX_ON     (1u << 3)
#define F9C_FROST      (1u << 6)

#define ST_FROST_EN    V8(0x200000ce)    /* DP 0x0A                                          */
#define ST_WINDOW_OPEN V8(0x200000ff)    /* open-window detected (FUN_00009af8)              */
#define ST_MODE_13C    V8(0x2000013c)    /* special mode, stock always 0 in normal use        */
#define ST_MODE_13C_LAST V8(0x200000e8)
#define ST_REG_EVENT   V8(0x200000e5)    /* 0/1 = re-init requested (setpoint/mode change)    */

/* --- valve ------------------------------------------------------------- */
#define ST_STROKE      V16(0x200000b0)   /* full stroke in motor ticks (adaptation)           */
#define ST_POS         V16(0x200000b4)   /* current position, ticks (0 = closed)              */
#define ST_TARGET      V16(0x200000f4)   /* regulator output, applied by FUN_0000af30         */

/* --- time -------------------------------------------------------------- */
#define ST_RTC_SECONDS V32(0x200001c4)   /* +1 every second (RTC 1 Hz IRQ), wraps at 86400    */
#define RTC_HOUR_REG   V32(0x40001410)

/* --- battery / network ------------------------------------------------- */
#define ST_BATT_LEVEL  V8(0x20000063)    /* 0 ok, 1 low (<2301 mV), 2 critical (<2151 mV)      */
#define ST_BATT_MV     V16(0x20000064)   /* last measured battery voltage, mV (at rest)        */
#define ST_NET_STATE   V8(0x2000017a)    /* 1 = Zigbee module reports network online           */

/* --- Tuya link: LPUART0, PB04 = wake line to TYZS3 (active low) ---------- */
#define GPIO_PBOUT     V32(0x40020d48)
#define PB04_WAKE      (1u << 4)

/* RX queue filled by the LPUART0 RX callback, consumed by tuya_rx_dispatch */
#define RXQ_BASE       0x2000048cu
#define RXQ_SLOT       0x34u
#define RXQ_COUNT      10u
#define RXQ_VALID      0x33u             /* byte offset of the "slot full" flag */

/* --- functions (Thumb, called through pointers) ------------------------- */
typedef void     (*fn_void_t)(void);
typedef uint32_t (*fn_antiscale_t)(uint32_t hour, uint32_t pos);
typedef void     (*fn_uart_write_t)(uint32_t len, const uint8_t *buf);
typedef void     (*fn_delay_t)(uint32_t ms);
typedef uint32_t (*fn_flash_write_t)(uint32_t addr, const void *src, uint32_t len); /* erase+program, <=256 B, 0 = ok */

#define STOCK_MAIN_INIT   ((fn_void_t)        (0x000091f4u | 1u))
#define STOCK_REGULATOR   ((fn_void_t)        (0x0000a07cu | 1u))
#define STOCK_ANTISCALE   ((fn_antiscale_t)   (0x00004bb4u | 1u))
#define STOCK_RX_DISPATCH ((fn_void_t)        (0x00005140u | 1u))
#define STOCK_UART_WRITE  ((fn_uart_write_t)  (0x000035f8u | 1u))
#define STOCK_DELAY_MS    ((fn_delay_t)       (0x0000a3dcu | 1u))
#define STOCK_FLASH_WRITE ((fn_flash_write_t) (0x00004668u | 1u))

/* --- patch sites (BL instructions in main @0xAA90) ----------------------- */
#define PATCH_SITE_INIT        0x0000aa94u   /* bl 0x91f4 */
#define PATCH_SITE_RX          0x0000aad2u   /* bl 0x5140 */
#define PATCH_SITE_REGULATOR   0x0000ab28u   /* bl 0xa07c */

/* --- flash sector for settings written from Zigbee (free in stock) ------ */
#define USER_CFG_ADDR          0x0000f800u

#endif
