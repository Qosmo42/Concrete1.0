/*
 * BINORYX source fixture 55: real libc string/memory calls.
 *
 * Unlike 36 (hand-written loops), these call the actual libc functions, so
 * the object carries PLT imports for strlen/strcpy/strcmp/memcpy/memmove/
 * memset/memchr/strchr/strncmp/memcmp. Buffers are built from the seed at
 * runtime so the calls cannot be folded away.
 */

/* -nostdlib hides the libc headers, so declare the ABI directly. */
typedef unsigned long size_t;
size_t strlen(const char *s);
char *strcpy(char *dst, const char *src);
int strcmp(const char *a, const char *b);
int strncmp(const char *a, const char *b, size_t n);
void *memcpy(void *dst, const void *src, size_t n);
void *memmove(void *dst, const void *src, size_t n);
void *memset(void *dst, int c, size_t n);
void *memchr(const void *s, int c, size_t n);
char *strchr(const char *s, int c);
int memcmp(const void *a, const void *b, size_t n);

static int build(char *buf, int seed, int max)
{
    int n = (int)((unsigned)seed % (unsigned)max) + 4;
    int i;

    for (i = 0; i < n; i++)
        buf[i] = (char)('a' + (int)(((unsigned)seed >> (i & 15)) & 7u));
    buf[n] = 0;
    return n;
}

int fx_libc_strlen(int a)
{
    char buf[64];
    int n = build(buf, a, 40);

    return (int)strlen(buf) * 100 + n;
}

int fx_libc_strcpy(int a)
{
    char src[64];
    char dst[64];
    int n = build(src, a, 40);

    strcpy(dst, src);
    return (int)strlen(dst) * 7 + (unsigned char)dst[n / 2];
}

int fx_libc_strcmp(int a, int b)
{
    char x[64];
    char y[64];
    int nx = build(x, a, 32);
    int ny = build(y, b, 32);
    int c = strcmp(x, y);

    return (c < 0 ? -1 : (c > 0 ? 1 : 0)) * 1000 + nx * 10 + ny;
}

int fx_libc_strncmp(int a, int b)
{
    char x[64];
    char y[64];

    build(x, a, 32);
    build(y, a ^ (b & 0xFF), 32);
    return strncmp(x, y, (unsigned)((b & 15) + 1)) * 3 + (int)strlen(x);
}

int fx_libc_memcpy(int a)
{
    char src[64];
    char dst[64];
    int n = build(src, a, 48);
    unsigned acc = 0;
    int i;

    memcpy(dst, src, (unsigned)n + 1);
    for (i = 0; i < n; i++)
        acc = acc * 31u + (unsigned char)dst[i];
    return (int)acc;
}

int fx_libc_memmove(int a)
{
    char buf[64];
    int n = build(buf, a, 40);
    int shift = (int)((unsigned)a % 5u) + 1;

    memmove(buf + shift, buf, (unsigned)n + 1);
    memmove(buf, buf + shift, (unsigned)n + 1);
    return (int)strlen(buf) * 100 + (unsigned char)buf[shift];
}

int fx_libc_memset(int a, int b)
{
    char buf[64];
    int n = (int)((unsigned)a & 31u) + 1;
    unsigned acc = 0;
    int i;

    memset(buf, b & 0x7F, (unsigned)n);
    buf[n] = 0;
    for (i = 0; i < n; i++)
        acc = acc * 3u + (unsigned char)buf[i];
    return (int)acc;
}

int fx_libc_memchr(int a, int b)
{
    char buf[64];
    int n = build(buf, a, 48);
    char needle = (char)('a' + (int)((unsigned)b & 7u));
    const char *hit = (const char *)memchr(buf, needle, (unsigned)n);

    return hit ? (int)(hit - buf) * 100 + n : -n;
}

int fx_libc_strchr(int a, int b)
{
    char buf[64];
    int n = build(buf, a, 48);
    char needle = (char)('a' + (int)((unsigned)b & 7u));
    const char *hit = strchr(buf, needle);

    return hit ? (int)(hit - buf) : -1 - n;
}

int fx_libc_memcmp(int a, int b)
{
    char x[64];
    char y[64];
    int nx = build(x, a, 40);
    int ny = build(y, b, 40);
    int n = nx < ny ? nx : ny;
    int c = memcmp(x, y, (unsigned)n);

    return (c < 0 ? -100 : (c > 0 ? 100 : 0)) + nx - ny;
}
