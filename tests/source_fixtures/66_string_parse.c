/*
 * BINORYX source fixture 66: string parsing and formatting by hand.
 *
 * Decimal/hex parsing with sign and whitespace, integer-to-string in
 * several bases, tokenising, word counting, trimming, and an FNV checksum
 * over generated text.
 */

static int parse_int_str(const char *s)
{
    int sign = 1;
    int v = 0;

    while (*s == ' ' || *s == '\t')
        s++;
    if (*s == '-') {
        sign = -1;
        s++;
    } else if (*s == '+') {
        s++;
    }
    while (*s >= '0' && *s <= '9') {
        v = v * 10 + (*s - '0');
        s++;
    }
    return sign * v;
}

int fx_parse_int(int a)
{
    static const char *const samples[4] = {
        "  -12345", "+987", "  42xyz", "-7"
    };
    const char *s = samples[(unsigned)a & 3u];

    return parse_int_str(s) * 3 + (a & 0xF);
}

static int parse_hex_str(const char *s)
{
    unsigned v = 0;

    if (s[0] == '0' && (s[1] == 'x' || s[1] == 'X'))
        s += 2;
    for (;;) {
        char c = *s;
        unsigned digit;

        if (c >= '0' && c <= '9')
            digit = (unsigned)(c - '0');
        else if (c >= 'a' && c <= 'f')
            digit = (unsigned)(c - 'a' + 10);
        else if (c >= 'A' && c <= 'F')
            digit = (unsigned)(c - 'A' + 10);
        else
            break;
        v = v * 16u + digit;
        s++;
    }
    return (int)v;
}

int fx_parse_hex(int a)
{
    static const char *const samples[4] = {
        "0xDEADBEEF", "ff", "0X10g", "123abc"
    };

    return parse_hex_str(samples[(unsigned)a & 3u]) ^ (a & 0xFF);
}

static int format_base(unsigned v, unsigned base, char *out)
{
    char rev[40];
    int r = 0;
    int n = 0;

    if (v == 0)
        rev[r++] = '0';
    while (v != 0) {
        unsigned digit = v % base;

        rev[r++] = (char)(digit < 10 ? '0' + (int)digit
                                     : 'a' + (int)digit - 10);
        v /= base;
    }
    while (r > 0)
        out[n++] = rev[--r];
    out[n] = 0;
    return n;
}

int fx_format_base(int a, int b)
{
    char buf[48];
    unsigned base = (unsigned)(b & 15) + 2u;
    int n = format_base((unsigned)a & 0xFFFFFFu, base, buf);
    unsigned acc = 0;
    int i;

    for (i = 0; i < n; i++)
        acc = acc * 31u + (unsigned char)buf[i];
    return (int)acc + n * 1000 + (int)base;
}

int fx_int_to_str_roundtrip(int a)
{
    char buf[48];
    int v = (int)((unsigned)a & 0xFFFFFu) - 524288;
    int n;
    int back;

    if (v < 0) {
        buf[0] = '-';
        n = format_base((unsigned)-v, 10, buf + 1) + 1;
    } else {
        n = format_base((unsigned)v, 10, buf);
    }
    back = parse_int_str(buf);
    return back * 3 + n + (back == v ? 777000 : 0);
}

int fx_tokenize_sum(int a, int b)
{
    static const char *const texts[3] = {
        "10,20,30,40", "1;2;3;4;5", "100|200|300"
    };
    static const char delims[3] = { ',', ';', '|' };
    const char *s = texts[(unsigned)a % 3u];
    char delim = delims[(unsigned)a % 3u];
    int sum = 0;
    int tokens = 0;
    int cur = 0;
    int in_num = 0;

    (void)b;
    for (;;) {
        char c = *s++;

        if (c >= '0' && c <= '9') {
            cur = cur * 10 + (c - '0');
            in_num = 1;
        } else {
            if (in_num) {
                sum += cur;
                tokens++;
                cur = 0;
                in_num = 0;
            }
            if (c == 0)
                break;
            if (c != delim)
                sum -= 1;
        }
    }
    return sum * 10 + tokens;
}

int fx_count_words(int a)
{
    static const char *const texts[4] = {
        "the quick brown fox", "  spaced   out  words ",
        "one", ""
    };
    const char *s = texts[(unsigned)a & 3u];
    int words = 0;
    int in_word = 0;
    int chars = 0;

    while (*s != 0) {
        if (*s == ' ' || *s == '\t') {
            in_word = 0;
        } else {
            if (!in_word) {
                words++;
                in_word = 1;
            }
            chars++;
        }
        s++;
    }
    return words * 1000 + chars;
}

int fx_trim_len(int a)
{
    static const char *const texts[4] = {
        "   hello   ", "\t\nworld\n", "x", "     "
    };
    const char *s = texts[(unsigned)a & 3u];
    const char *start = s;
    const char *end;
    unsigned acc = 0;

    while (*start == ' ' || *start == '\t' || *start == '\n')
        start++;
    end = start;
    while (*end != 0)
        end++;
    while (end > start && (end[-1] == ' ' || end[-1] == '\t' || end[-1] == '\n'))
        end--;
    while (start < end) {
        acc = acc * 13u + (unsigned char)*start;
        start++;
    }
    return (int)acc;
}

int fx_fnv_checksum(int a)
{
    char buf[64];
    unsigned hash = 2166136261u;
    int n = (int)((unsigned)a & 31u) + 1;
    int i;

    for (i = 0; i < n; i++)
        buf[i] = (char)('a' + (int)(((unsigned)a >> (i & 15)) & 25u) % 26);
    for (i = 0; i < n; i++) {
        hash ^= (unsigned char)buf[i];
        hash *= 16777619u;
    }
    return (int)hash;
}
