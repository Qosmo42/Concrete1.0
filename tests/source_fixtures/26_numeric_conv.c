/*
 * BINORYX source fixture 26: numeric conversion routines.
 *
 * Integer parsing from a digit buffer, base conversion back into a buffer,
 * gcd/lcm by Euclid and modular exponentiation by repeated squaring.
 */

#define FX_DIGITS 16

/* Magnitude of a signed int as an unsigned value; safe for INT_MIN. */
static unsigned fx_magnitude(int v)
{
    if (v < 0)
        return 0u - (unsigned)v;
    return (unsigned)v;
}

/* Render |seed| as decimal digits, most significant first, NUL terminated. */
static int fx_format_decimal(char buf[FX_DIGITS], int seed)
{
    unsigned v = fx_magnitude(seed);
    char tmp[FX_DIGITS];
    int n = 0;
    int i;

    do {
        tmp[n] = (char)('0' + (int)(v % 10u));
        v /= 10u;
        n++;
    } while (v != 0u && n < FX_DIGITS - 1);
    for (i = 0; i < n; i++)
        buf[i] = tmp[n - 1 - i];
    buf[n] = 0;
    return n;
}

/* Parse decimal digits into an unsigned value, saturating at 32 bits so the
 * magnitude of INT_MIN survives the round trip. */
static unsigned long fx_parse_decimal(const char *s)
{
    unsigned long acc = 0;

    while (*s != 0) {
        unsigned digit;

        if (*s < '0' || *s > '9')
            break;
        digit = (unsigned)(*s - '0');
        if (acc > (0xFFFFFFFFUL - (unsigned long)digit) / 10UL)
            return 0xFFFFFFFFUL; /* saturate rather than overflow */
        acc = acc * 10UL + (unsigned long)digit;
        s++;
    }
    return acc;
}

/* Unsigned gcd by Euclid; both operands are taken as magnitudes. */
unsigned fx_gcd(unsigned a, unsigned b)
{
    while (b != 0u) {
        unsigned r = a % b;

        a = b;
        b = r;
    }
    return a;
}

/* Parse a decimal rendering of the argument and fold it back in. */
int fx_parse_roundtrip(int seed)
{
    char buf[FX_DIGITS];
    int len = fx_format_decimal(buf, seed);
    unsigned long parsed = fx_parse_decimal(buf);
    unsigned mag = fx_magnitude(seed);

    if (parsed != (unsigned long)mag)
        return -1; /* round trip broke */
    return len * 1000 + (int)(mag % 1000u);
}

/* Convert |value| into `base` (2..16), returning a weighted checksum. */
int fx_base_convert(int value, int base)
{
    static const char digits[] = "0123456789abcdef";
    char buf[FX_DIGITS];
    unsigned v = fx_magnitude(value);
    int n = 0;
    unsigned acc = 0;
    int i;

    if (base < 2 || base > 16)
        base = 10;
    do {
        buf[n] = digits[v % (unsigned)base];
        v /= (unsigned)base;
        n++;
    } while (v != 0u && n < FX_DIGITS - 1);
    /* Most significant digit first, folded with a positional weight. */
    for (i = n - 1; i >= 0; i--)
        acc = acc * 17u + (unsigned)(buf[i] - '0');
    return (int)(acc * 32u + (unsigned)n);
}

/* lcm built on gcd, with an explicit overflow guard. */
unsigned fx_lcm(unsigned a, unsigned b)
{
    unsigned g;
    unsigned long long product;

    if (a == 0u || b == 0u)
        return 0u;
    g = fx_gcd(a, b);
    product = (unsigned long long)(a / g) * (unsigned long long)b;
    if (product > 0xFFFFFFFFULL)
        return 0xFFFFFFFFu; /* saturate: the true lcm needs more than 32 bits */
    return (unsigned)product;
}

/* Modular exponentiation by repeated squaring; modulus is forced above 1. */
unsigned fx_mod_pow(unsigned base, unsigned exp, unsigned mod)
{
    unsigned result = 1u;

    if (mod < 2u)
        mod = 2u;
    base %= mod;
    while (exp != 0u) {
        if (exp & 1u)
            result = (unsigned)((unsigned long long)result * base % mod);
        base = (unsigned)((unsigned long long)base * base % mod);
        exp >>= 1;
    }
    return result;
}

/* Combine gcd, lcm and modexp for one call. */
int fx_number_theory(int seed)
{
    unsigned a = fx_magnitude(seed);
    unsigned b = fx_magnitude(seed ^ 0x9E3779B9);
    unsigned g = fx_gcd(a, b);
    unsigned l = fx_lcm(a | 1u, (b | 1u) & 0xFFFFu);

    return (int)((g & 0xFFFFu) * 65536u + fx_mod_pow(l | 1u, g, 97u));
}
