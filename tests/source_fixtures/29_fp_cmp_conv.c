/*
 * BINORYX source fixture 29: floating point comparison and conversion.
 *
 * Float/double comparisons lowered to ucomiss/ucomisd plus setcc, and
 * conversions in both directions (int -> float -> int, unsigned -> double,
 * float -> unsigned). NaN-free by construction.
 */

static float mku(unsigned u)
{
    union { float f; unsigned u; } x;

    x.u = u;
    return x.f;
}

int fx_fcmp_lt(int a, int b)
{
    float x = (float)(a & 0xFFF);
    float y = (float)(b & 0xFFF);

    return x < y;
}

int fx_fcmp_ge(int a, int b)
{
    float x = (float)(a & 0xFFF);
    float y = (float)(b & 0xFFF);

    return x >= y;
}

int fx_fcmp_eq(int a, int b)
{
    float x = (float)(a & 0x1F);
    float y = (float)(b & 0x1F);

    return x == y;
}

int fx_fcmp_ne_zero(int a)
{
    float x = (float)(a & 0x3F) - 3.0f;

    return x != 0.0f;
}

/* Float max/min via comparison. */
int fx_fmax_bits(int a, int b)
{
    float x = (float)(a & 0x7FF);
    float y = (float)(b & 0x7FF);
    float m = x > y ? x : y;

    return (int)(unsigned)(m * 1.0f);
}

/* int -> float -> int, truncating toward zero. */
int fx_i2f2i(int a)
{
    float f = (float)(a & 0xFFFFFF);
    int back = (int)f;

    return back - (a & 0x3F);
}

/* unsigned -> double -> unsigned long. */
unsigned long fx_u2d2u(unsigned a)
{
    double d = (double)(a & 0x00FFFFFFu);

    d = d * 1.5;
    return (unsigned long)(unsigned)d;
}

/* float -> unsigned (the cvttss2si / fcvtzu path). */
unsigned fx_f2u(int a)
{
    float f = (float)(a & 0xFFFF) + 0.75f;

    return (unsigned)f;
}

/* double compare against a constant, returning a 0/1 decision tree result. */
int fx_dcmp_class(int a)
{
    double d = (double)(a & 0xFFFF) * 0.5;

    if (d < 100.0)
        return 1;
    if (d < 1000.0)
        return 2;
    if (d < 10000.0)
        return 3;
    return 4;
}

/* Round-trip through float and compare against the original value. */
int fx_f_roundtrip(int a)
{
    float f = (float)a;
    int back = (int)f;

    return back == a ? 1 : 0;
}
