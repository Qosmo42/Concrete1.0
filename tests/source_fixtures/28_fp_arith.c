/*
 * BINORYX source fixture 28: floating point arithmetic.
 *
 * Single and double precision add/sub/mul/div and a float accumulation loop.
 * Results are returned as integer bit patterns (or as truncations) so that the
 * harness, which compares 32/64-bit integer returns, can observe them.
 * Operands are derived from small magnitudes so no NaN or infinity is produced
 * and the result is bit-for-bit deterministic.
 */

static unsigned fbits(float f)
{
    union { float f; unsigned u; } x;

    x.f = f;
    return x.u;
}

static unsigned dbits_lo(double d)
{
    union { double d; unsigned long long u; } x;

    x.d = d;
    return (unsigned)x.u;
}

static unsigned dbits_hi(double d)
{
    union { double d; unsigned long long u; } x;

    x.d = d;
    return (unsigned)(x.u >> 32);
}

int fx_fadd_bits(int a, int b)
{
    float x = (float)(a & 0xFFFF);
    float y = (float)(b & 0xFFFF);

    return (int)fbits(x + y);
}

int fx_fsub_bits(int a, int b)
{
    float x = (float)(a & 0xFFFF);
    float y = (float)(b & 0x7FFF);

    return (int)fbits(x - y);
}

int fx_fmul_bits(int a, int b)
{
    float x = (float)(a & 0x3FF);
    float y = (float)(b & 0x3FF) + 0.5f;

    return (int)fbits(x * y);
}

int fx_fdiv_bits(int a, int b)
{
    float x = (float)(a & 0xFFFF);
    float y = (float)(b & 0xFF) + 1.0f;

    return (int)fbits(x / y);
}

int fx_dadd_lo(int a, int b)
{
    double x = (double)(a & 0xFFFF);
    double y = (double)(b & 0xFFFF);

    return (int)dbits_lo(x + y);
}

int fx_dadd_hi(int a, int b)
{
    double x = (double)(a & 0xFFFF);
    double y = (double)(b & 0xFFFF);

    return (int)dbits_hi(x + y);
}

int fx_dmul_trunc(int a, int b)
{
    double x = (double)(a & 0xFFFF) * 0.25;
    double y = (double)(b & 0x7FF) + 1.0;

    return (int)(x * y);
}

/* Harmonic-style accumulation in float and in double. */
int fx_fsum_loop(int n)
{
    float acc = 0.0f;
    int i;
    int k = n & 31;

    if (k < 1)
        k = 1;
    for (i = 1; i <= k; i++)
        acc += (float)i * 0.5f;
    return (int)fbits(acc);
}

int fx_dsum_loop(int n)
{
    double acc = 0.0;
    int i;
    int k = n & 31;

    if (k < 1)
        k = 1;
    for (i = 1; i <= k; i++)
        acc += 1.0 / (double)i;
    return (int)(acc * 1000.0);
}

/* Mixed precision: float products accumulated into a double. */
int fx_mixed_precision(int a, int b)
{
    float f = (float)(a & 0xFF) + 0.5f;
    double acc = 0.0;
    int i;

    for (i = 0; i < 8; i++) {
        acc += (double)(f * (float)i);
        f = f * 0.5f + 1.0f;
    }
    return (int)(acc * 4.0) ^ (int)(unsigned)(b & 0xFFFF);
}
