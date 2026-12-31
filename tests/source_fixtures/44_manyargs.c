/*
 * BINORYX source fixture 44: five to eight arguments.
 *
 * On both x86-64 and AArch64 the first six integer arguments arrive in
 * registers and the rest on the stack, so these functions exercise parameter
 * recovery for both cases. The harness's driver typedefs take up to eight
 * uint64_t arguments and pass the fixture vectors positionally.
 */

int fx_five(int a, int b, int c, int d, int e)
{
    return (int)((unsigned)a + (unsigned)b * 3u + (unsigned)c * 5u +
                 (unsigned)d * 7u + (unsigned)e * 11u);
}

int fx_six(int a, int b, int c, int d, int e, int f)
{
    return (int)((unsigned)a ^ (unsigned)b + (unsigned)c * 2u +
                 (unsigned)d * 3u + (unsigned)e * 4u + (unsigned)f * 5u);
}

int fx_seven(int a, int b, int c, int d, int e, int f, int g)
{
    return (int)((unsigned)a * 1u + (unsigned)b * 2u + (unsigned)c * 3u +
                 (unsigned)d * 4u + (unsigned)e * 5u + (unsigned)f * 6u +
                 (unsigned)g * 7u);
}

int fx_eight(int a, int b, int c, int d, int e, int f, int g, int h)
{
    return (int)((unsigned)a - (unsigned)b + (unsigned)c - (unsigned)d +
                 (unsigned)e - (unsigned)f + (unsigned)g - (unsigned)h);
}

/* Seven arguments with a branch on the last (stack-passed) one. */
int fx_seven_branch(int a, int b, int c, int d, int e, int f, int g)
{
    if (g > 0)
        return (int)((unsigned)a + (unsigned)b + (unsigned)c) * (g & 7);
    return (int)((unsigned)d + (unsigned)e + (unsigned)f) - g;
}

/* Five arguments with a loop over them held in locals. */
int fx_five_loop(int a, int b, int c, int d, int e)
{
    int v[5];
    int i;
    unsigned acc = 0;

    v[0] = a; v[1] = b; v[2] = c; v[3] = d; v[4] = e;
    for (i = 0; i < 5; i++)
        acc = acc * 3u + (unsigned)v[i];
    return (int)acc;
}

/* Eight arguments, 64-bit results. */
long fx_eight_wide(long a, long b, long c, long d, long e, long f, long g, long h)
{
    return (a & 0xFFFF) + (b & 0xFFFF) * 2 + (c & 0xFFFF) * 3 +
           (d & 0xFFFF) * 4 + (e & 0xFFFF) * 5 + (f & 0xFFFF) * 6 +
           (g & 0xFFFF) * 7 + (h & 0xFFFF) * 8;
}
