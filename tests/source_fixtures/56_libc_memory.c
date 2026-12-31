/*
 * BINORYX source fixture 56: libc allocation and utility calls.
 *
 * malloc/calloc/realloc/free, qsort and bsearch with a comparator callback
 * into libc, atoi, abs/labs and div. Results hash the contents, never the
 * addresses, so they are deterministic.
 */

/* -nostdlib hides the libc headers, so declare the ABI directly. */
typedef unsigned long size_t;
void *malloc(size_t n);
void *calloc(size_t n, size_t sz);
void *realloc(void *p, size_t n);
void free(void *p);
void *memset(void *dst, int c, size_t n);
void qsort(void *base, size_t n, size_t sz,
           int (*cmp)(const void *, const void *));
void *bsearch(const void *key, const void *base, size_t n, size_t sz,
              int (*cmp)(const void *, const void *));
int atoi(const char *s);
int abs(int v);
long labs(long v);
typedef struct { int quot; int rem; } div_t;
div_t div(int num, int denom);

int fx_malloc_hash(int a)
{
    int n = (int)((unsigned)a & 63u) + 1;
    unsigned char *p = (unsigned char *)malloc((unsigned)n);
    unsigned acc = 0;
    int i;

    if (!p)
        return -1;
    for (i = 0; i < n; i++)
        p[i] = (unsigned char)((a >> (i & 15)) + i * 7);
    for (i = 0; i < n; i++)
        acc = acc * 31u + p[i];
    free(p);
    return (int)acc;
}

int fx_calloc_sum(int a)
{
    int n = (int)((unsigned)a & 31u) + 1;
    int *p = (int *)calloc((unsigned)n, sizeof(int));
    unsigned acc = 0;
    int i;

    if (!p)
        return -1;
    for (i = 0; i < n; i++)
        acc += (unsigned)p[i] + (unsigned)i;
    p[n - 1] = a & 0xFFFF;
    acc += (unsigned)p[n - 1];
    free(p);
    return (int)acc;
}

int fx_realloc_grow(int a)
{
    int n = (int)((unsigned)a & 15u) + 4;
    int *p = (int *)malloc((unsigned)n * sizeof(int));
    unsigned acc = 0;
    int i;

    if (!p)
        return -1;
    for (i = 0; i < n; i++)
        p[i] = i * 3 + (a & 0xFF);
    p = (int *)realloc(p, (unsigned)(n * 2) * sizeof(int));
    if (!p)
        return -2;
    for (i = n; i < n * 2; i++)
        p[i] = p[i - n] * 2;
    for (i = 0; i < n * 2; i++)
        acc = acc * 13u + (unsigned)p[i];
    free(p);
    return (int)acc;
}

static int cmp_ints(const void *pa, const void *pb)
{
    int a = *(const int *)pa;
    int b = *(const int *)pb;

    return (a > b) - (a < b);
}

static void fill_ints(int *v, int n, int seed)
{
    int i;

    for (i = 0; i < n; i++)
        v[i] = (int)(((unsigned)seed >> (i & 15)) & 0xFFu) + i * 5;
}

int fx_qsort_hash(int a)
{
    int v[20];
    unsigned acc = 0;
    int i;

    fill_ints(v, 20, a);
    qsort(v, 20, sizeof(int), cmp_ints);
    for (i = 0; i < 20; i++)
        acc = acc * 17u + (unsigned)v[i];
    return (int)acc;
}

int fx_bsearch_idx(int a, int b)
{
    int v[20];
    int key;
    const int *hit;

    fill_ints(v, 20, a);
    qsort(v, 20, sizeof(int), cmp_ints);
    key = v[(unsigned)b % 20u];
    hit = (const int *)bsearch(&key, v, 20, sizeof(int), cmp_ints);
    return hit ? (int)(hit - v) * 1000 + key : -1;
}

int fx_atoi_parse(int a)
{
    char buf[16];
    int v = (int)((unsigned)a & 0xFFFFu) - 32768;
    int n = 0;
    int neg = v < 0;
    unsigned u = neg ? (unsigned)-v : (unsigned)v;
    char rev[12];
    int r = 0;
    int i;

    if (u == 0)
        rev[r++] = '0';
    while (u != 0) {
        rev[r++] = (char)('0' + (int)(u % 10u));
        u /= 10u;
    }
    if (neg)
        buf[n++] = '-';
    for (i = r - 1; i >= 0; i--)
        buf[n++] = rev[i];
    buf[n] = 0;
    return atoi(buf) * 3 + n;
}

int fx_abs_div(int a, int b)
{
    int denom = (int)((unsigned)b & 0xFFu) + 1;
    div_t d = div(a & 0xFFFF, denom);
    long lv = labs((long)(a & 0xFFFFFF) - 8000000L);

    return d.quot * 1000 + d.rem + abs((a & 0xFFF) - 2048) + (int)(lv >> 8);
}

int fx_malloc_struct(int a)
{
    struct node {
        int val;
        int next_off;
        char tag[8];
    };
    struct node *nodes = (struct node *)malloc(8 * sizeof(struct node));
    unsigned acc = 0;
    int i;

    if (!nodes)
        return -1;
    for (i = 0; i < 8; i++) {
        nodes[i].val = ((a >> i) & 0xFF) + i;
        nodes[i].next_off = (i + 1) & 7;
        memset(nodes[i].tag, 'a' + i, 7);
        nodes[i].tag[7] = 0;
    }
    i = (int)((unsigned)a & 7u);
    for (int step = 0; step < 8; step++) {
        acc = acc * 19u + (unsigned)nodes[i].val + (unsigned char)nodes[i].tag[0];
        i = nodes[i].next_off;
    }
    free(nodes);
    return (int)acc;
}
