/* AVATTO TRV06 (HC32L130F8UA) patch area.
 * 0x0000..0x0FFF bootloader, 0x1000..0x5863 stock application (sector 0x5800 holds its data-init image)
 * 0x5A00..0x7DFF patch code (params first, at 0x5A00)
 * 0x7E00..0x7FFF settings (Zigbee + stock settings block), not touched when flashing the patch
 * 0x8000..0xEFFF MCU OTA staging, 0xF000 chip signature, 0xF200 OTA flag: never touched
 * RAM: stock RW/ZI and stack end at 0x20000C38; patch uses 0x20001C00..0x20001FFF
 */
MEMORY
{
    PATCH (rx)  : ORIGIN = 0x00005A00, LENGTH = 0x00007E00 - 0x00005A00
    PRAM  (rw)  : ORIGIN = 0x20001C00, LENGTH = 0x400
}

ENTRY(t6_fsm_hook)

SECTIONS
{
    .text :
    {
        KEEP(*(.params))
        . = ALIGN(4);
        *(.text*)
        *(.rodata*)
        . = ALIGN(4);
    } > PATCH

    .data :
    {
        *(.data*)
    } > PATCH
    ASSERT(SIZEOF(.data) == 0, "no initialised data allowed in patch")

    .pram (NOLOAD) :
    {
        . = ALIGN(4);
        __pram_start = .;
        KEEP(*(.pram.0))
        *(.pram*)
        *(.bss*)
        *(COMMON)
        . = ALIGN(4);
        __pram_end = .;
    } > PRAM

    /DISCARD/ : { *(.ARM.exidx*) *(.ARM.attributes) *(.comment) }
}
