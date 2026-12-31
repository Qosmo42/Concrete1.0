/*
 * BINORYX source fixture 21: character-array algorithms without libc.
 *
 * Manual strlen, strcmp, in-place reverse, djb2 hashing and a caesar cipher
 * over a local char[64] initialised from the integer argument.
 */

#define FX_BUF 64

/* Build a deterministic lowercase run of 8..16 characters plus terminator. */
static int fx_build_text(char buf[FX_BUF], int seed, int salt)
{
    unsigned x = (unsigned)seed ^ (unsigned)(salt * 0x45D9F3Bu);
    int len = 8 + (int)(((unsigned)seed >> 3) % 9u);
    int i;

    if (len > FX_BUF - 1)
        len = FX_BUF - 1;
    for (i = 0; i < len; i++) {
        x = x * 1103515245u + 12345u;
        buf[i] = (char)('a' + (int)((x >> 17) % 26u));
    }
    buf[len] = 0;
    return len;
}

/* Hand-written strlen. The explicit bound stops the optimiser from
 * recognising the loop idiom and emitting a call to the libc routine. */
static int fx_text_len(const char *s)
{
    int n = 0;

    while (n < FX_BUF && s[n] != 0)
        n++;
    return n;
}

/* Hand-written strcmp: negative, zero or positive like the libc contract. */
static int fx_text_cmp(const char *a, const char *b)
{
    int i = 0;

    while (a[i] != 0 && a[i] == b[i])
        i++;
    if (a[i] == b[i])
        return 0;
    return (a[i] < b[i]) ? -1 : 1;
}

/* In-place reversal of the first len characters. */
static void fx_text_reverse(char *s, int len)
{
    int lo = 0;
    int hi = len - 1;

    while (lo < hi) {
        char tmp = s[lo];

        s[lo] = s[hi];
        s[hi] = tmp;
        lo++;
        hi--;
    }
}

/* djb2, the classic h = h * 33 + c hash. */
static unsigned fx_djb2(const char *s)
{
    unsigned h = 5381u;

    while (*s != 0) {
        h = (h << 5) + h + (unsigned)(unsigned char)*s;
        s++;
    }
    return h;
}

int fx_manual_strlen(int seed)
{
    char buf[FX_BUF];
    int built = fx_build_text(buf, seed, 1);
    int measured = fx_text_len(buf);

    /* The two must agree; fold any disagreement into the result so a
     * broken strlen shows up as a wrong value. */
    return measured * 16 + (measured == built ? 0 : 1);
}

int fx_manual_strcmp(int seed)
{
    char left[FX_BUF];
    char right[FX_BUF];
    int order;

    fx_build_text(left, seed, 1);
    fx_build_text(right, seed, 2);
    order = fx_text_cmp(left, right);
    /* Also compare a buffer against itself: must be equal. */
    if (fx_text_cmp(left, left) != 0)
        order = 99;
    return order;
}

int fx_reverse_hash(int seed)
{
    char buf[FX_BUF];
    int len = fx_build_text(buf, seed, 3);

    fx_text_reverse(buf, len);
    fx_text_reverse(buf, len); /* round trip must restore the original */
    fx_text_reverse(buf, len);
    return (int)(fx_djb2(buf) & 0xFFFFu);
}

int fx_caesar_hash(int seed, int shift)
{
    char buf[FX_BUF];
    int len = fx_build_text(buf, seed, 4);
    int i;

    shift %= 26;
    if (shift < 0)
        shift += 26;
    for (i = 0; i < len; i++) {
        int c = buf[i] - 'a';

        buf[i] = (char)('a' + (c + shift) % 26);
    }
    return (int)(fx_djb2(buf) & 0xFFFFu) ^ len;
}
