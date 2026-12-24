/* Patch area inside the stock image.
 * 0xB884..0xB8FF : left free after the stock RW-init data (0xB850..0xB883)
 * 0xB900..0xF7FF : patch code
 * 0xF800..0xF9FF : settings written over Zigbee (not touched when flashing the patch)
 * 0xFA00..       : stock data sectors 0xFA00/0xFC00/0xFE00
 * RAM 0x20001F00..0x20001FFF : free, above the stock stack top (0x20001750)
 */
MEMORY
{
    PATCH (rx)  : ORIGIN = 0x0000B900, LENGTH = 0x0000F800 - 0x0000B900
    PRAM  (rw)  : ORIGIN = 0x20001F00, LENGTH = 0x100
}

ENTRY(trv_regulator)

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
