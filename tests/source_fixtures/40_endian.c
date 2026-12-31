/*
 * BINORYX source fixture 40: byte swapping and endian conversion.
 *
 * bswap idioms written three ways (shift/mask, byte loop, union), plus
 * little-to-big-endian conversion of a word array and a 64-bit swap.
 */

unsigned fx_bswap32_shift(unsigned a)
{
    return ((a & 0x000000FFu) << 24) |
           ((a & 0x0000FF00u) << 8) |
           ((a & 0x00FF0000u) >> 8) |
           ((a & 0xFF000000u) >> 24);
}

unsigned fx_bswap32_loop(unsigned a)
{
    union { unsigned w; unsigned char b[4]; } u;
    unsigned char t;

    u.w = a;
    t = u.b[0]; u.b[0] = u.b[3]; u.b[3] = t;
    t = u.b[1]; u.b[1] = u.b[2]; u.b[2] = t;
    return u.w;
}

unsigned long fx_bswap64(unsigned long a)
{
    unsigned long r = 0;
    int i;

    for (i = 0; i < 8; i++) {
        r = (r << 8) | (a & 0xFFUL);
        a >>= 8;
    }
    return r;
}

unsigned fx_bswap16(unsigned a)
{
    unsigned v = a & 0xFFFFu;

    return ((v & 0x00FFu) << 8) | ((v & 0xFF00u) >> 8);
}

/* Convert an array of 32-bit words to big-endian and checksum it. */
int fx_to_big_endian(int seed)
{
    unsigned words[8];
    unsigned acc = 0;
    int i;

    for (i = 0; i < 8; i++)
        words[i] = (unsigned)seed * (unsigned)(i + 1) + (unsigned)i;
    for (i = 0; i < 8; i++) {
        unsigned w = words[i];

        words[i] = ((w & 0x000000FFu) << 24) | ((w & 0x0000FF00u) << 8) |
                   ((w & 0x00FF0000u) >> 8) | ((w & 0xFF000000u) >> 24);
        acc = acc * 31u + words[i];
    }
    return (int)acc;
}

/* Round trip: swap twice and confirm the identity, then perturb. */
int fx_bswap_roundtrip(int a)
{
    unsigned x = fx_bswap32_shift((unsigned)a);

    x = fx_bswap32_shift(x);
    return (int)x ^ (a & 0xFF);
}

/* Endian-aware word assembly from bytes. */
unsigned fx_assemble_le(int seed)
{
    unsigned char b[4];

    b[0] = (unsigned char)(seed & 0xFF);
    b[1] = (unsigned char)((seed >> 8) & 0xFF);
    b[2] = (unsigned char)((seed >> 16) & 0xFF);
    b[3] = (unsigned char)((seed >> 24) & 0xFF);
    return (unsigned)b[0] | ((unsigned)b[1] << 8) |
           ((unsigned)b[2] << 16) | ((unsigned)b[3] << 24);
}

unsigned fx_assemble_be(int seed)
{
    unsigned char b[4];

    b[0] = (unsigned char)(seed & 0xFF);
    b[1] = (unsigned char)((seed >> 8) & 0xFF);
    b[2] = (unsigned char)((seed >> 16) & 0xFF);
    b[3] = (unsigned char)((seed >> 24) & 0xFF);
    return ((unsigned)b[0] << 24) | ((unsigned)b[1] << 16) |
           ((unsigned)b[2] << 8) | (unsigned)b[3];
}
