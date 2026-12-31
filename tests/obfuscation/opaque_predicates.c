/*
 * opaque_predicates.c -- BINORYX obfuscation fixture.
 *
 * Branches are guarded by comparisons that are always true or always false
 * but are built from XOR and arithmetic identities. The real logic sits in
 * the arm an analysis would call unreachable.
 *
 * No libc, integer in / integer out, all loops bounded.
 */

typedef unsigned int u32;

__attribute__((visibility("default")))
int fx_opq_basic(int a)
{
    u32 x = (u32)a;
    u32 r;

    if (((x ^ x) | 1u) == 0u) {             /* opaque false */
        r = 0xBADBADu;                      /* dead */
    } else {
        r = (x * 3u) ^ 0x5A5A5A5Au;         /* real logic in the "unreachable" arm */
    }

    if (((x ^ x) | 1u) == 1u) {             /* opaque true */
        r += (x >> 2) & 0xFFu;
    } else {
        r ^= 0xDEADu;                       /* dead */
    }

    if ((x | 1u) != 0u)            r ^= 0x1234u;     /* opaque true  */
    if (((x >> 5) << 5) > x)       r += 0xFFFFu;     /* opaque false */
    if ((x ^ 0xFFFFFFFFu) != x)    r += 1u;          /* opaque true  */

    return (int)r;
}

__attribute__((visibility("default")))
int fx_opq_loop(int a)
{
    u32 x = (u32)a;
    u32 acc = 1u;
    int i;

    for (i = 0; i < 8; i++) {
        if ((((x ^ x) + 1u) & 1u) == 1u) {   /* opaque true */
            acc = (acc * 3u) ^ (u32)(i * 7);
        } else {
            acc += 0xFFFFu;                  /* never executed */
        }
    }

    i = 0;
    while (i < 6 && ((x ^ x) == 0u)) {       /* opaque guard, bounded by i */
        if (((x ^ 0x5A5A5A5Au) ^ 0x5A5A5A5Au) == x) {   /* opaque true */
            acc ^= (u32)i * 0x01010101u;
        } else {
            acc -= 1u;                       /* dead */
        }
        i++;
    }

    return (int)(acc ^ (x & 0xFFu));
}

__attribute__((visibility("default")))
int fx_opq_arith(int a)
{
    u32 x = (u32)a;
    u32 r;

    /* (x+1)^2 - x^2 - 2x == 1 for every u32 x */
    if ((((x + 1u) * (x + 1u)) - (x * x) - (2u * x)) == 1u) {
        r = x ^ 0xA5A5A5A5u;                 /* real logic */
    } else {
        r = 0xDEADDEADu;                     /* dead */
    }

    if (((x & 0u) ^ (x | 0u)) == x)  r += 0x11u; else r += 0x22u;   /* opaque true */
    if (((x * (x + 1u)) & 1u) == 0u) r ^= (x << 1); else r ^= 0x77u;/* opaque true */

    return (int)r;
}
