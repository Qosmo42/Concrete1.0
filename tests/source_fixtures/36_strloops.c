/*
 * BINORYX source fixture 36: hand-written memory and string primitives.
 *
 * memcpy, memset, strlen, strcmp, memmove (with overlap) and strchr written as
 * plain byte loops, driven by fixed-size local buffers. Nothing here calls into
 * libc, so the fixture links cleanly with -nostdlib.
 */

#define BUF 48

static void copy_bytes(char *dst, const char *src, int n)
{
    int i;

    for (i = 0; i < n; i++)
        dst[i] = src[i];
}

static void fill_bytes(char *dst, char v, int n)
{
    int i;

    for (i = 0; i < n; i++)
        dst[i] = v;
}

static int length_of(const char *s)
{
    int n = 0;

    while (s[n] != 0)
        n++;
    return n;
}

static int compare_str(const char *a, const char *b)
{
    int i = 0;

    while (a[i] != 0 && a[i] == b[i])
        i++;
    if (a[i] == b[i])
        return 0;
    return (unsigned char)a[i] < (unsigned char)b[i] ? -1 : 1;
}

/* Overlapping move, direction chosen at runtime like memmove does. */
static void move_bytes(char *dst, const char *src, int n)
{
    int i;

    if (dst < src) {
        for (i = 0; i < n; i++)
            dst[i] = src[i];
    } else if (dst > src) {
        for (i = n - 1; i >= 0; i--)
            dst[i] = src[i];
    }
}

static int find_byte(const char *s, char c)
{
    int i;

    for (i = 0; s[i] != 0; i++)
        if (s[i] == c)
            return i;
    return -1;
}

/* Build a small deterministic text from the seed. */
static int build_text(char *buf, int seed)
{
    int n = (int)((unsigned)seed % 20u) + 4;
    int i;

    for (i = 0; i < n; i++)
        buf[i] = (char)('a' + (int)(((unsigned)seed >> (i & 15)) & 7u));
    buf[n] = 0;
    return n;
}

int fx_manual_strlen(int seed)
{
    char buf[BUF];
    int n = build_text(buf, seed);

    return length_of(buf) * 100 + n;
}

int fx_manual_strcpy(int seed)
{
    char src[BUF];
    char dst[BUF];
    int n = build_text(src, seed);

    copy_bytes(dst, src, n + 1);
    return length_of(dst) * 7 + (int)(unsigned char)dst[0];
}

int fx_manual_strcmp(int seed)
{
    char a[BUF];
    char b[BUF];
    int n = build_text(a, seed);

    copy_bytes(b, a, n + 1);
    b[n / 2] = (char)(b[n / 2] + (seed & 1));
    return compare_str(a, b) * 10 + n;
}

int fx_manual_memmove(int seed)
{
    char buf[BUF];
    int n = build_text(buf, seed);
    int shift = (int)((unsigned)seed % 5u) + 1;

    move_bytes(buf + shift, buf, n);
    buf[n + shift] = 0;
    return length_of(buf) + (int)(unsigned char)buf[shift] * 256;
}

int fx_manual_memset(int seed)
{
    char buf[BUF];
    int n = (int)((unsigned)seed % 32u) + 1;
    int i;
    unsigned acc = 0;

    fill_bytes(buf, (char)(seed & 0x7F), n);
    for (i = 0; i < n; i++)
        acc = acc * 3u + (unsigned)(unsigned char)buf[i];
    return (int)acc;
}

int fx_manual_strchr(int seed)
{
    char buf[BUF];
    int n = build_text(buf, seed);
    char needle = (char)('a' + (int)((unsigned)seed & 7u));

    return find_byte(buf, needle) * 100 + n;
}
