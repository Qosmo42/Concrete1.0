/*
 * BINORYX source fixture 24: 64-bit arithmetic emulated from 32-bit halves.
 *
 * Multiply high/low halves via shifts and masks, add-with-carry emulation and
 * a repeated-doubling loop. No compiler builtins and no 128-bit types, so the
 * decompiler only has to recover shifts, masks, adds and compares.
 */

/* High 32 bits of a 32x32 -> 64 product, built from 16-bit limbs. */
unsigned fx_mulhi32(unsigned a, unsigned b)
{
    unsigned a_lo = a & 0xFFFFu;
    unsigned a_hi = a >> 16;
    unsigned b_lo = b & 0xFFFFu;
    unsigned b_hi = b >> 16;
    unsigned lo_lo = a_lo * b_lo;
    unsigned lo_hi = a_lo * b_hi;
    unsigned hi_lo = a_hi * b_lo;
    unsigned hi_hi = a_hi * b_hi;
    unsigned mid = (lo_lo >> 16) + (lo_hi & 0xFFFFu) + (hi_lo & 0xFFFFu);

    return hi_hi + (lo_hi >> 16) + (hi_lo >> 16) + (mid >> 16);
}

/* High 64 bits of a 64x64 -> 128 product, built from 32-bit limbs. */
unsigned long fx_mulhi64(unsigned long a, unsigned long b)
{
    unsigned long a_lo = a & 0xFFFFFFFFUL;
    unsigned long a_hi = a >> 32;
    unsigned long b_lo = b & 0xFFFFFFFFUL;
    unsigned long b_hi = b >> 32;
    unsigned long lo_lo = a_lo * b_lo;
    unsigned long lo_hi = a_lo * b_hi;
    unsigned long hi_lo = a_hi * b_lo;
    unsigned long hi_hi = a_hi * b_hi;
    unsigned long mid = (lo_lo >> 32) + (lo_hi & 0xFFFFFFFFUL) + (hi_lo & 0xFFFFFFFFUL);

    return hi_hi + (lo_hi >> 32) + (hi_lo >> 32) + (mid >> 32);
}

/* Carry out of an unsigned 32-bit add: the result wrapped below an operand. */
unsigned fx_add_carry(unsigned a, unsigned b)
{
    unsigned sum = a + b;

    return (sum < a) ? 1u : 0u;
}

/* Add two 64-bit values given as halves, returning the carry out. */
int fx_add64_carry(unsigned lo_a, unsigned hi_a, unsigned lo_b, unsigned hi_b)
{
    unsigned carry = fx_add_carry(lo_a, lo_b);
    unsigned high = hi_a + hi_b;

    if (carry)
        high += 1u;
    /* Second carry only exists when the low halves carried into a wrapped
     * high half; report it as 1, otherwise 0. */
    if (carry && high == 0u)
        return 1;
    return 0;
}

/* Repeated doubling, stopping before the value would wrap. */
unsigned long fx_double_until(unsigned long seed, int steps)
{
    unsigned long v = seed;
    int i;

    if (steps < 0 || steps > 63)
        steps = 8;
    for (i = 0; i < steps; i++) {
        if (v & 0x8000000000000000UL)
            break; /* doubling would overflow: stop instead of wrapping */
        v <<= 1;
    }
    return v;
}

/* Exercise mulhi32, mulhi64 and the carry helpers in one place. */
unsigned long fx_mul_fold(int seed, int factor)
{
    unsigned a = (unsigned)seed;
    unsigned b = (unsigned)factor;
    unsigned long wide_a = ((unsigned long)a << 32) | (unsigned long)(a ^ 0x5A5A5A5Au);
    unsigned long wide_b = ((unsigned long)b << 32) | (unsigned long)(b + 1u);
    unsigned long hi = fx_mulhi64(wide_a, wide_b);

    hi ^= (unsigned long)fx_mulhi32(a, b) << 1;
    hi += fx_add_carry(a, b);
    return hi;
}
