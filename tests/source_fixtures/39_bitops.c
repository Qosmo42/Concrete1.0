/*
 * BINORYX source fixture 39: bit manipulation idioms.
 *
 * Bit reversal, population count, leading/trailing zero counts and parity as
 * hand-written loops (the shapes compilers still emit at -O0 and the ones a
 * decompiler must recognise at -O2), plus the branch-free multiply tricks.
 */

unsigned fx_bitrev32(unsigned a)
{
    unsigned r = 0;
    int i;

    for (i = 0; i < 32; i++) {
        r = (r << 1) | (a & 1u);
        a >>= 1;
    }
    return r;
}

int fx_popcount_loop(unsigned a)
{
    int n = 0;

    while (a != 0u) {
        a &= a - 1u;
        n++;
    }
    return n;
}

int fx_popcount_shift(unsigned a)
{
    int n = 0;
    int i;

    for (i = 0; i < 32; i++) {
        n += (int)(a & 1u);
        a >>= 1;
    }
    return n;
}

int fx_clz_loop(unsigned a)
{
    int n = 0;

    if (a == 0u)
        return 32;
    while ((a & 0x80000000u) == 0u) {
        a <<= 1;
        n++;
    }
    return n;
}

int fx_ctz_loop(unsigned a)
{
    int n = 0;

    if (a == 0u)
        return 32;
    while ((a & 1u) == 0u) {
        a >>= 1;
        n++;
    }
    return n;
}

int fx_parity(unsigned a)
{
    a ^= a >> 16;
    a ^= a >> 8;
    a ^= a >> 4;
    a &= 0xFu;
    return (int)((0x6996u >> a) & 1u);
}

unsigned fx_next_pow2(unsigned a)
{
    a &= 0x00FFFFFFu;
    if (a == 0u)
        return 1u;
    a--;
    a |= a >> 1;
    a |= a >> 2;
    a |= a >> 4;
    a |= a >> 8;
    a |= a >> 16;
    return a + 1u;
}

unsigned fx_isolate_lowest(unsigned a)
{
    return a & (0u - a);
}

unsigned fx_clear_lowest(unsigned a)
{
    return a & (a - 1u);
}

/* Rotate by a runtime amount, both directions. */
unsigned fx_rotl_var(unsigned a, int n)
{
    unsigned k = (unsigned)n & 31u;

    return (a << k) | (a >> ((32u - k) & 31u));
}

unsigned fx_rotr_var(unsigned a, int n)
{
    unsigned k = (unsigned)n & 31u;

    return (a >> k) | (a << ((32u - k) & 31u));
}

/* Sum of the set-bit positions, bounded by the 32-bit width. */
int fx_bit_positions(unsigned a)
{
    int acc = 0;
    int i;

    for (i = 0; i < 32; i++)
        if (a & (1u << i))
            acc += i;
    return acc;
}
