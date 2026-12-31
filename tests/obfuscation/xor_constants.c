/*
 * xor_constants.c -- BINORYX obfuscation fixture.
 *
 * Every integer literal is written as (K ^ MASK) and then re-XORed with the
 * same MASK so the value is only recoverable by folding. Several distinct
 * masks are used, some of them XOR chains themselves, and one block spreads
 * a single mask over three literals and removes it once at the end.
 *
 * No libc, no external data, integer in / integer out, all loops bounded.
 */

typedef unsigned int  u32;

#define MA 0xA5A5A5A5u
#define MB 0x3C3C3C3Cu
#define MC 0x0F0F0F0Fu
#define MD 0x96699669u
#define ML 0xFFFFFFE0u          /* low 5 bits clear: keeps shift counts legal */

/* (K ^ MASK) ^ MASK -- the mask is written twice, on purpose. */
#define C(v, m) (((u32)(v) ^ (u32)(m)) ^ (u32)(m))

__attribute__((visibility("default")))
int fx_const_mix(int a)
{
    u32 x = (u32)a;

    x ^= C(0xDEADBEEFu, MA);
    x  = x * C(0x01000193u, MB);
    x += C(0x9E3779B9u, (MA ^ MC));             /* mask is itself an XOR chain */
    x ^= C(0x85EBCA6Bu, (MB ^ MD ^ MA));        /* 3-deep mask chain */
    x  = (x >> (C(13u, ML) & 31u)) | (x << (C(19u, ML) & 31u));
    x  = x * C(0xC2B2AE35u, MD);
    x ^= C(0x27D4EB2Fu, (MC ^ MB));

    return (int)x;
}

__attribute__((visibility("default")))
int fx_const_cmp(int a)
{
    u32 x = (u32)a ^ C(0x5A5A5A5Au, MD);
    u32 r;

    if (x < C(0x1000u, MB))                 r = C(1u, MC);
    else if (x < C(0x80000000u, MC))        r = C(2u, MD);
    else                                    r = C(3u, MA);

    r = r * C(0x01010101u, (MA ^ MB)) + (x & C(0xFFFFu, MB));
    return (int)r;
}

__attribute__((visibility("default")))
int fx_const_nested(int a)
{
    u32 x = (u32)a;

    /* the same literal three times behind three different masks */
    x ^= C(0x0BADC0DEu, MA) ^ C(0x0BADC0DEu, MB) ^ C(0x0BADC0DEu, MC);
    x  = x * C(0x00000007u, ML);

    /* one mask over three literals, removed once at the end */
    {
        u32 m   = (MA ^ MD);
        u32 acc = (0x11111111u ^ m) ^ (0x22222222u ^ m) ^ (0x33333333u ^ m);
        x ^= acc ^ m;
    }

    x += C(0x0Fu, ML) & 31u;
    x ^= C(0xFFFF0000u, (MA ^ MD ^ MB ^ MC));
    x ^= (x >> (C(5u, ML) & 31u));

    return (int)x;
}
