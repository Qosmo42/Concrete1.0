/* AVATTO TS0601 (HC32L136) patch area.
 * 0x0000..0x7FFB : stock code
 * 0x8000..0xF9FF : patch code (params first, at 0x8000)
 * 0xFA00..0xFBFF : settings written over Zigbee (not touched when flashing the patch)
 * 0xFC00..0xFFFF : stock settings / schedule
 * RAM 0x20001F00..0x20001FFF : free (stock RW/ZI ends at 0x20000530, heap+stack 0x200009D0..0x20000DD0)
 */
MEMORY
{
    PATCH (rx)  : ORIGIN = 0x00008000, LENGTH = 0x0000FA00 - 0x00008000
    PRAM  (rw)  : ORIGIN = 0x20001F00, LENGTH = 0x100
}

ENTRY(av_reg_hook)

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
