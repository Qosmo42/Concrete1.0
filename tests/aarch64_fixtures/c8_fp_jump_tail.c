/* Scalar FP (fmaxnm/fminnm/fcmp), an offset jump table (adr + ldrsw + add
 * + br), add-with-carry flag polarity (adds/cmn + b.hs), and a direct tail
 * call (`b` out of the function). Results return as integer bit patterns so
 * the execution harness can observe them. */

static unsigned fbits(float f)
{
    union { float f; unsigned u; } x;
    x.f = f;
    return x.u;
}

int fx_fmax_bits(int a, int b)
{
    float x = (float)(a & 0x7FF) - 100.0f;
    float y = (float)(b & 0x7FF) - 100.0f;
    return (int)fbits(__builtin_fmaxf(x, y));
}

int fx_fmin_bits(int a, int b)
{
    float x = (float)(a & 0x7FF) - 100.0f;
    float y = (float)(b & 0x7FF) - 100.0f;
    return (int)fbits(__builtin_fminf(x, y));
}

int fx_fcmp_class(int a, int b)
{
    float x = (float)((a >> 2) & 0x7F) - 10.0f;
    float y = (float)((b >> 2) & 0x7F) - 10.0f;
    if (x < y)
        return 1;
    if (x > y)
        return 2;
    return 3;
}

int fx_dense_switch(int a, int b)
{
    int x = b & 0xFF;
    switch (a & 15) {
        case 0: x += 3; break;
        case 1: x = x * 2 + 1; break;
        case 2: x ^= 0x33; break;
        case 3: x = x * 3 - 2; break;
        case 4: x += x >> 2; break;
        case 5: x = ~x; break;
        case 6: x = x * 5 + 7; break;
        case 7: x -= 11; break;
        case 8: x = (x << 2) ^ 5; break;
        case 9: x += 100; break;
        case 10: x = x * x; break;
        case 11: x ^= x << 1; break;
        case 12: x = -x + 9; break;
        case 13: x = x / 3 + 1; break;
        case 14: x = x % 7 + 40; break;
        default: x = x * 7 - 3; break;
    }
    return x;
}

int fx_add_carry(unsigned a, unsigned b)
{
    unsigned r;
    int carry = __builtin_add_overflow(a, b, &r);
    return carry ? (int)(r ^ 0x5A5A) : (int)r;
}

__attribute__((noinline)) static int tail_helper(int a, int b, int c)
{
    return a * 3 + b * 5 - c;
}

int fx_tail_call(int a, int b)
{
    return tail_helper(a & 0xFF, b & 0xFF, (a ^ b) & 0xF);
}
