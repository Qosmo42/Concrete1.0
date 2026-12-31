/*
 * BINORYX source fixture 27: magic-number division.
 *
 * Division and modulo by non-power-of-two constants. Every one of these is
 * lowered by the compiler into a multiply-high plus shift sequence, so the
 * fixture exercises the engine's reconstruction of magic-number constants and
 * the sign-correction steps that follow them. Dividends are clamped so the
 * original binary never traps on INT_MIN / -1 or divides by zero.
 */

static int clamp_big(int a)
{
    if (a > 0x10000000)
        return 0x10000000;
    if (a < -0x10000000)
        return -0x10000000;
    return a;
}

int fx_sdiv3(int a) { return clamp_big(a) / 3; }
int fx_sdiv7(int a) { return clamp_big(a) / 7; }
int fx_sdiv10(int a) { return clamp_big(a) / 10; }
int fx_sdiv641(int a) { return clamp_big(a) / 641; }
int fx_sdiv1000000(int a) { return clamp_big(a) / 1000000; }
int fx_smod10(int a) { return clamp_big(a) % 10; }
int fx_smod7(int a) { return clamp_big(a) % 7; }
int fx_smod641(int a) { return clamp_big(a) % 641; }

unsigned fx_udiv7(unsigned a) { return (a & 0x0FFFFFFFu) / 7u; }
unsigned fx_udiv1000(unsigned a) { return (a & 0x0FFFFFFFu) / 1000u; }
unsigned fx_umod641(unsigned a) { return (a & 0x0FFFFFFFu) % 641u; }

/* Several magic divisions chained: each quotient feeds the next divide. */
int fx_divmod_chain(int a)
{
    int x = clamp_big(a);
    int q = x / 3;
    int r = x % 3;
    int y = q / 7;
    int s = q % 7;

    return r * 1000 + s * 100 + (y & 0x3F);
}

/* Three unsigned divides of the same value, summed. */
unsigned fx_udiv_shift(unsigned a)
{
    unsigned x = a & 0xFFFFu;

    return x / 3u + x / 5u + x / 9u + x / 100u;
}

/* 64-bit signed divide by a constant (magic multiply with 128-bit high half). */
long fx_ldiv1000(long a)
{
    long x = a & 0x0FFFFFFFFFFFFFFFLL;

    return x / 1000;
}

/* 64-bit unsigned modulo by a constant. */
unsigned long fx_umod9_u64(unsigned long a)
{
    unsigned long x = a & 0x0FFFFFFFFFFFFFFFULL;

    return x % 9UL;
}
