/* Harness fixture: float/double locals, signed/unsigned conversions. */
#include <stdint.h>

typedef double real_t;
typedef float ratio_t;

static real_t blend(real_t x, ratio_t y, int steps)
{
    real_t acc = x;
    for (int i = 0; i < steps; i++)
        acc = acc * 0.75 + (real_t)y * (i + 1);
    return acc;
}

long fx_fp(long a, long b, long c)
{
    real_t x = (real_t)((a & 0xfff) - 500) / 16.0;
    ratio_t y = (ratio_t)((b & 0xff) - 64) / 8.0f;
    int steps = (int)(c & 7) + 1;
    real_t result = blend(x, y, steps);
    long scaled = (long)(result * 1024.0);
    if (result < 0)
        scaled -= 7;
    return scaled;
}

long fx_conversions(long a, long b, long c)
{
    int32_t si = (int32_t)a;
    uint32_t ui = (uint32_t)b;
    int64_t sl = (int64_t)(si - (int32_t)c);
    uint64_t ul = (uint64_t)ui * 2654435761u;
    long acc = (long)(ul >> 33) + (long)(sl / 7) + (long)(si % 13);
    acc += (si < 0) ? -(long)(ui & 0xff) : (long)(ui & 0xff);
    acc += (long)((uint16_t)(a ^ b) >> 4);
    acc += (long)((int8_t)(c & 0xff));
    return acc;
}
