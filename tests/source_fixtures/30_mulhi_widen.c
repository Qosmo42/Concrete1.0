/*
 * BINORYX source fixture 30: widening multiply and multiply-high.
 *
 * 32x32 -> 64 widening multiplies, 64x64 -> 128 multiply-high, signed and
 * unsigned variants, and the carry-producing add-with-carry chains that
 * compilers build from them.
 */

/* Unsigned 32x32 -> high 32 bits (mul + edx). */
unsigned fx_mulhi_u32(unsigned a, unsigned b)
{
    unsigned long long p = (unsigned long long)a * (unsigned long long)b;

    return (unsigned)(p >> 32);
}

/* Signed 32x32 -> high 32 bits (imul + sar). */
int fx_mulhi_s32(int a, int b)
{
    long long p = (long long)a * (long long)b;

    return (int)(p >> 32);
}

/* Unsigned 64x64 -> high 64 bits (mulq / umulh). */
unsigned long fx_mulhi_u64(unsigned long a, unsigned long b)
{
    __int128 p = (__int128)a * (__int128)b;

    return (unsigned long)(p >> 64);
}

/* Signed 64x64 -> high 64 bits. */
long fx_mulhi_s64(long a, long b)
{
    __int128 p = (__int128)a * (__int128)b;

    return (long)(p >> 64);
}

/* Low 64 bits only, to contrast with the multiply-high above. */
unsigned long fx_mullo_u64(unsigned long a, unsigned long b)
{
    return a * b;
}

/* Widening multiply: int * int into a 64-bit result. */
long fx_widen_s32(int a, int b)
{
    return (long)a * (long)b;
}

unsigned long fx_widen_u32(unsigned a, unsigned b)
{
    return (unsigned long)a * (unsigned long)b;
}

/* Widening multiply plus a shifted term: exercises the 3-operand LEA-ish
 * pattern compilers emit for `x*3 + (x<<20)`. */
long fx_mul_add_wide(int a, int b)
{
    long long p = (long long)a * (long long)b;

    return p + ((long long)a << 20);
}

/* Both halves of one product, folded together. */
unsigned fx_mul_both_halves(unsigned a, unsigned b)
{
    unsigned long long p = (unsigned long long)(a & 0xFFFFu) * (unsigned long long)(b & 0xFFFFu);

    return (unsigned)(p >> 8) ^ (unsigned)(p & 0xFFFFu);
}

/* A 64x64 product split into halves and recombined. */
int fx_mul_split(unsigned long a, unsigned long b)
{
    __int128 p = (__int128)(a & 0xFFFFFFFFUL) * (__int128)(b & 0xFFFFFFFFUL);
    unsigned long hi = (unsigned long)(p >> 32);
    unsigned long lo = (unsigned long)p;

    return (int)(hi ^ lo);
}

/* Multiply-high driving a division-free modulo by 2^k of a product. */
unsigned fx_mulhi_mod(unsigned a, unsigned b)
{
    unsigned long long p = (unsigned long long)(a & 0xFFFFu) * (unsigned long long)(b & 0xFFFFu);

    return (unsigned)(p & 0x3FFu) + (unsigned)(p >> 60);
}
