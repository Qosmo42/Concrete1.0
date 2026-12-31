/*
 * BINORYX source fixture 42: pointer arithmetic.
 *
 * Pointer walking, negative offsets from a mid-array base pointer, pointer
 * differences, comparisons between pointers, and a pointer that is adjusted in
 * a loop. Indices are clamped into the buffer.
 */

#define LEN 16

int fx_ptr_forward(int a)
{
    int buf[LEN];
    int *p = buf;
    int i;
    unsigned acc = 0;
    int n = (int)((unsigned)a % (LEN + 1));

    for (i = 0; i < LEN; i++)
        buf[i] = i * 3 + (a & 0x0F);
    for (i = 0; i < n; i++, p++)
        acc = acc * 5u + (unsigned)*p;
    return (int)acc;
}

int fx_ptr_negative(int a)
{
    int buf[LEN];
    int *mid = buf + (LEN / 2);
    int i;
    unsigned acc = 0;
    int n = (int)((unsigned)a % (LEN / 2 + 1));

    for (i = 0; i < LEN; i++)
        buf[i] = (a & 0xFF) + i;
    for (i = 0; i <= n; i++)
        acc += (unsigned)mid[-i] + (unsigned)mid[i];
    return (int)acc;
}

int fx_ptr_diff(int a, int b)
{
    int buf[LEN];
    int *lo = buf;
    int *hi = buf + LEN;
    int n = (int)((unsigned)a % (LEN + 1));

    lo += n;
    hi -= (b & 3);
    return (int)(hi - lo);
}

int fx_ptr_compare(int a)
{
    int buf[LEN];
    int *p = buf;
    int *end = buf + LEN;
    int i;
    unsigned acc = 0;
    int limit = (int)((unsigned)a % (LEN + 1));

    for (i = 0; i < LEN; i++)
        buf[i] = i ^ (a & 7);
    for (i = 0; i < limit && p < end; i++, p++)
        acc += (unsigned)*p;
    return (int)(acc + (unsigned)(end - p));
}

/* Pointer to pointer: walk a table of row pointers. */
int fx_ptr_rowwalk(int a)
{
    int rows[4][4];
    int *ptrs[4];
    int i, j;
    unsigned acc = 0;

    for (i = 0; i < 4; i++) {
        ptrs[i] = rows[i];
        for (j = 0; j < 4; j++)
            rows[i][j] = (i << 4) | j;
    }
    for (i = 0; i < 4; i++) {
        int *r = ptrs[(unsigned)(a + i) & 3u];

        for (j = 0; j < 4; j++)
            acc += (unsigned)r[j];
    }
    return (int)acc;
}

/* Two pointers walking towards each other. */
int fx_ptr_converge(int a)
{
    int buf[LEN];
    int *lo = buf;
    int *hi = buf + LEN - 1;
    int i;
    unsigned acc = 0;

    for (i = 0; i < LEN; i++)
        buf[i] = i * (1 + (a & 1));
    while (lo <= hi) {
        acc = acc * 3u + (unsigned)(*lo + *hi);
        lo++;
        hi--;
    }
    return (int)acc;
}
