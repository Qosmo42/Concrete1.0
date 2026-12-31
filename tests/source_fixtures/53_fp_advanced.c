/*
 * BINORYX source fixture 53: advanced floating point.
 *
 * FMA, sqrt, fabs/copysign/fmin/fmax builtins, NaN and infinity
 * classification, Kahan summation, Horner evaluation and rounding modes.
 * Results are returned as integers (bit patterns or classifications) so the
 * harness can observe them exactly.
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

/* The harness driver does not link libm, so force the hardware FMA
 * instruction on x86-64 instead of a call to fma(). AArch64 has FMA in
 * the base ISA. */
#if defined(__x86_64__)
__attribute__((target("fma")))
#endif
static double do_fma(double x, double y, double z)
{
    return __builtin_fma(x, y, z);
}

#if defined(__x86_64__)
__attribute__((target("fma")))
#endif
static float do_fmaf(float x, float y, float z)
{
    return __builtin_fmaf(x, y, z);
}

/* The harness driver does not link libm, so sqrt/floor/ceil/round must
 * lower to instructions (sqrtsd/roundsd on x86-64, fsqrt/frint on
 * AArch64), not libm calls. The elementwise builtins do that. */
static double hw_sqrt(double x) { return __builtin_elementwise_sqrt(x); }
static float hw_sqrtf(float x) { return __builtin_elementwise_sqrt(x); }
#if defined(__x86_64__)
__attribute__((target("sse4.1")))
#endif
static double hw_floor(double x) { return __builtin_elementwise_floor(x); }
#if defined(__x86_64__)
__attribute__((target("sse4.1")))
#endif
static double hw_ceil(double x) { return __builtin_elementwise_ceil(x); }
#if defined(__x86_64__)
__attribute__((target("sse4.1")))
#endif
static double hw_round(double x) { return __builtin_elementwise_round(x); }

int fx_fma_bits(int a, int b)
{
    double x = (double)(a & 0x3FF) * 0.125;
    double y = (double)(b & 0x3FF) * 0.25 + 1.0;
    double z = (double)((a ^ b) & 0xFF) * 0.5;

    return (int)(dbits_lo(do_fma(x, y, z)) ^ dbits_hi(do_fma(x, y, z)) * 31u);
}

int fx_fmaf_bits(int a, int b)
{
    float x = (float)(a & 0xFF) * 0.5f;
    float y = (float)(b & 0xFF) * 0.25f;
    float z = 1.5f;

    return (int)fbits(do_fmaf(x, y, z));
}

int fx_sqrt_trunc(int a)
{
    double x = (double)((unsigned)a & 0xFFFFFu) + 1.0;
    float y = (float)((unsigned)a & 0xFFFFu) + 0.25f;

    return (int)(hw_sqrt(x) * 100.0) + (int)(hw_sqrtf(y) * 10.0f);
}

int fx_fabs_copysign(int a, int b)
{
    double x = -((double)(a & 0xFFF) * 0.5) - 0.25;
    double y = __builtin_copysign(__builtin_fabs(x), (b & 1) ? -1.0 : 1.0);

    return (int)(y * 4.0) + (int)(__builtin_fabsf((float)x) * 2.0f);
}

int fx_fmin_fmax(int a, int b)
{
    double x = (double)((a & 0xFFFF) - 32768) * 0.25;
    double y = (double)((b & 0xFFFF) - 32768) * 0.25;
    double lo = __builtin_fmin(x, y);
    double hi = __builtin_fmax(x, y);

    return (int)(lo * 4.0) * 1000 + (int)(hi * 4.0);
}

static int classify(double d)
{
    if (d != d)
        return 1; /* NaN */
    if (d > 1.0e308)
        return 2; /* +inf */
    if (d < -1.0e308)
        return 3; /* -inf */
    if (d == 0.0)
        return 4; /* zero */
    return 5;     /* finite nonzero */
}

int fx_nan_inf_classify(int a)
{
    union { unsigned long long u; double d; } nanv;
    double big = 1.0e308;
    double inf = big * ((a & 3) + 2.0);
    double nan2 = inf - inf;
    int code = 0;

    nanv.u = 0x7FF8000000000000ull | (unsigned)(a & 0xFFFF);
    code = code * 10 + classify(nanv.d);
    code = code * 10 + classify(inf);
    code = code * 10 + classify(-inf);
    code = code * 10 + classify(nan2);
    code = code * 10 + classify((double)(a & 0xFF));
    code = code * 10 + classify(0.0);
    return code;
}

int fx_kahan_sum(int a)
{
    double sum = 0.0;
    double c = 0.0;
    int i;
    int n = (int)((unsigned)a & 63u) + 1;

    for (i = 1; i <= n; i++) {
        double y = 1.0 / (double)i - c;
        double t = sum + y;

        c = (t - sum) - y;
        sum = t;
    }
    return (int)(sum * 100000.0);
}

int fx_fp_horner(int a, int b)
{
    double x = (double)(a & 0x3F) * 0.0625 - 1.0;
    double acc = 0.0;
    int i;

    for (i = 8; i >= 0; i--)
        acc = acc * x + (double)(((b >> i) & 7) + 1) * 0.25;
    return (int)(acc * 1000.0);
}

int fx_fp_rounding(int a)
{
    double x = (double)((a & 0xFFFF) - 32768) * 0.0625;
    int trunc_v = (int)x;
    int floor_v = (int)hw_floor(x);
    int ceil_v = (int)hw_ceil(x);
    int round_v = (int)hw_round(x);

    return trunc_v * 1000000 + floor_v * 1000 + ceil_v * 10 + (round_v & 7);
}

int fx_fp_compare_chain(int a, int b)
{
    float x = (float)(a & 0xFFFF) * 0.5f;
    float y = (float)(b & 0xFFFF) * 0.5f;
    int code = 0;

    code += (x < y) ? 1 : 0;
    code += (x <= y) ? 2 : 0;
    code += (x == y) ? 4 : 0;
    code += (x >= y) ? 8 : 0;
    code += (x > y) ? 16 : 0;
    code += (x != y) ? 32 : 0;
    return code;
}
