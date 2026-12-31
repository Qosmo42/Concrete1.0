/*
 * BINORYX source fixture 54: floating-point / integer conversions and
 * bit-level exponent manipulation, including subnormals and 64-bit
 * conversions in both directions.
 */

int fx_d2i_clamp(int a)
{
    double x = (double)(a & 0xFFFF) * 100000.0 - 3.0e9;
    long v;

    if (x > 2.0e9)
        x = 2.0e9;
    if (x < -2.0e9)
        x = -2.0e9;
    v = (long)x;
    return (int)(v >> 8) ^ (int)v;
}

int fx_u64_to_double(long a, int b)
{
    double d = (double)(unsigned long)a;
    double e = (double)(long)b * 0.5;

    return (int)(d / 4294967296.0) + (int)e;
}

int fx_double_to_u64_lo(int a, int b)
{
    double d = (double)((unsigned)a & 0xFFFFFFu) * 65536.0 + (double)(b & 0xFF);
    unsigned long long v = (unsigned long long)d;

    return (int)(v & 0xFFFFFFFFu) ^ (int)(v >> 32);
}

int fx_exponent_extract(int a)
{
    union { float f; unsigned u; } x;
    int exp_bits;
    int mantissa_hi;

    x.f = (float)((unsigned)a & 0xFFFFFu) * 0.375f + 0.5f;
    exp_bits = (int)((x.u >> 23) & 0xFFu);
    mantissa_hi = (int)((x.u >> 16) & 0x7Fu);
    return exp_bits * 1000 + mantissa_hi + (int)(x.u >> 31) * 100000;
}

int fx_subnormal_double_op(int a)
{
    union { unsigned u; float f; } x;
    union { unsigned u; float f; } y;

    x.u = (unsigned)a & 0x007FFFFFu; /* subnormal or zero */
    y.f = x.f * 4.0f + x.f;
    return (int)y.u;
}

int fx_scale_pow2(int a, int b)
{
    double x = (double)(a & 0x3FF) + 1.0;
    int k = (int)((unsigned)b & 15u);
    int i;

    for (i = 0; i < k; i++)
        x *= 2.0;
    for (i = 0; i < k / 2; i++)
        x /= 2.0;
    return (int)x;
}

int fx_float_int_compare(int a, int b)
{
    float fa = (float)a;
    double db = (double)b;
    int code = 0;

    code += (fa == (float)(a & 0xFFFFFF)) ? 1 : 0;
    code += (db > (double)(b - 1)) ? 2 : 0;
    code += ((int)fa == a) ? 4 : 0;
    code += ((long)db == (long)b) ? 8 : 0;
    return code * 100 + (a & 0xFF);
}

int fx_i64_fp_mix(long a, int b)
{
    long v = a / 1000000L;
    double d = (double)v * 1.5 + (double)(b & 0xFF);
    long back = (long)d;

    return (int)(back ^ (back >> 16));
}

int fx_f2i_unsigned(int a)
{
    float f = (float)((unsigned)a & 0xFFFFFFu) * 16.0f;
    unsigned u = (unsigned)f;
    double d = (double)((unsigned)a & 0xFFFFu) * 100000.0;
    unsigned long long w = (unsigned long long)d;

    return (int)(u >> 4) ^ (int)(w >> 20);
}
