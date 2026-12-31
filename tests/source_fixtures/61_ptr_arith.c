/*
 * BINORYX source fixture 61: complex pointer arithmetic.
 *
 * Pointer differences, arrays of pointers, pointer-to-pointer, strided
 * walks, a ring buffer, byte-wise walks over aggregates, restrict
 * parameters, bounds-checked pointer search and negative indexing.
 */

static void fill_arr(int *v, int n, int seed)
{
    int i;

    for (i = 0; i < n; i++)
        v[i] = (int)(((unsigned)seed >> (i & 15)) & 0xFFu) + i * 7;
}

int fx_ptr_diff(int a, int b)
{
    int v[32];
    const int *p;
    const int *q;

    fill_arr(v, 32, a);
    p = &v[(unsigned)a & 15u];
    q = &v[16 + ((unsigned)b & 15u)];
    return (int)(q - p) * 1000 + *p + *q;
}

int fx_ptr_array(int a)
{
    int rows[4][6];
    int *ptrs[4];
    unsigned acc = 0;
    int i, j;

    for (i = 0; i < 4; i++) {
        fill_arr(rows[i], 6, a + i * 13);
        ptrs[i] = rows[i];
    }
    for (i = 0; i < 4; i++)
        for (j = 0; j < 6; j++)
            acc = acc * 7u + (unsigned)ptrs[i][j];
    return (int)acc;
}

int fx_ptr_to_ptr(int a, int b)
{
    int v[16];
    int *p = &v[(unsigned)a & 15u];
    int **pp = &p;
    int step = (int)((unsigned)b & 3u);

    fill_arr(v, 16, a);
    *pp += step;
    if (*pp >= v + 16)
        *pp = v;
    return **pp * 100 + (int)(*pp - v);
}

int fx_strided_walk(int a, int b)
{
    int v[64];
    const int *p;
    const int *end;
    int stride = (int)((unsigned)b & 3u) + 1;
    unsigned acc = 0;

    fill_arr(v, 64, a);
    for (p = v, end = v + 64; p < end; p += stride)
        acc = acc * 11u + (unsigned)*p;
    return (int)acc + stride;
}

int fx_ring_buffer(int a)
{
    int ring[16];
    int head = 0;
    int tail = 0;
    unsigned acc = 0;
    int i;

    for (i = 0; i < 16; i++)
        ring[i] = 0;
    for (i = 0; i < 40; i++) {
        ring[tail] = ((a >> (i & 15)) & 0xFF) + i;
        tail = (tail + 1) & 15;
        if (i >= 8) {
            acc = acc * 5u + (unsigned)ring[head];
            head = (head + 1) & 15;
        }
    }
    return (int)acc + head * 100 + tail;
}

struct blob {
    int x;
    short y;
    char tag[6];
    int z;
};

int fx_byte_walk(int a)
{
    struct blob bl;
    const unsigned char *p = (const unsigned char *)&bl;
    unsigned acc = 0;
    unsigned i;

    bl.x = a & 0xFFFF;
    bl.y = (short)(a >> 8);
    for (i = 0; i < 6; i++)
        bl.tag[i] = (char)('a' + (int)(((unsigned)a + i) % 26u));
    bl.z = (a ^ 0x5A5A) & 0xFFFF;
    /* Only the named fields are summed, via their byte offsets, so padding
     * bytes are never observed. */
    acc += p[0] + p[1] * 3u;
    acc += p[4] + p[5] * 5u;
    for (i = 0; i < 6; i++)
        acc = acc * 7u + p[6 + i];
    acc += p[12] + p[13] * 11u;
    return (int)acc;
}

static void restrict_add(int *restrict dst, const int *restrict x,
                         const int *restrict y, int n)
{
    int i;

    for (i = 0; i < n; i++)
        dst[i] = x[i] + y[i] * 2;
}

int fx_restrict_add(int a)
{
    int x[16], y[16], dst[16];
    unsigned acc = 0;
    int i;

    fill_arr(x, 16, a);
    fill_arr(y, 16, a ^ 0x1234);
    restrict_add(dst, x, y, 16);
    for (i = 0; i < 16; i++)
        acc = acc * 3u + (unsigned)dst[i];
    return (int)acc;
}

int fx_ptr_search(int a, int b)
{
    int v[24];
    const int *p = v;
    const int *end = v + 24;
    int want;

    fill_arr(v, 24, a);
    want = v[(unsigned)b % 24u];
    while (p < end && *p != want)
        p++;
    return p < end ? (int)(p - v) * 100 + want : -1;
}

int fx_negative_index(int a)
{
    int v[16];
    int *mid;
    unsigned acc = 0;
    int i;

    fill_arr(v, 16, a);
    mid = v + 8;
    for (i = -8; i < 8; i++)
        acc = acc * 13u + (unsigned)mid[i];
    return (int)acc;
}

int fx_ptr_cast_walk(int a)
{
    unsigned words[8];
    unsigned char *bytes = (unsigned char *)words;
    unsigned short *halves = (unsigned short *)words;
    unsigned acc = 0;
    int i;

    for (i = 0; i < 8; i++)
        words[i] = (unsigned)(a + i * 0x01010101);
    for (i = 0; i < 32; i += 3)
        acc = acc * 5u + bytes[i];
    for (i = 0; i < 16; i += 2)
        acc += halves[i];
    return (int)acc;
}
