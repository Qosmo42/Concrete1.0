/*
 * xor_switch.c -- BINORYX obfuscation fixture.
 *
 * The dispatcher switches on (state ^ KEY) with every case label also XOR
 * masked, so the real switch values only appear after folding. The state
 * variable is re-mixed with the key on every iteration.
 *
 * No libc, integer in / integer out, loops have a fixed trip count.
 */

typedef unsigned int u32;

#define SK 0x5A5A5A5Au

__attribute__((visibility("default")))
int fx_switch_dispatch(int a)
{
    u32 acc = (u32)a & 0xFFFFu;
    u32 st  = ((u32)a & 1u) ^ SK;           /* the state is kept masked */
    int i;

    for (i = 0; i < 12; i++) {
        switch (st) {                     /* st is stored masked */
        case (0u ^ SK):
            acc = (acc * 3u) + 1u;
            st  = (2u ^ SK);
            break;
        case (2u ^ SK):
            acc ^= 0x9E3779B9u;
            st  = (3u ^ SK);
            break;
        case (3u ^ SK):
            acc += acc >> 3;
            st  = (4u ^ SK);
            break;
        case (4u ^ SK):
            acc = (acc << 1) ^ 0x85EBCA6Bu;
            st  = (0u ^ SK);
            break;
        default:
            acc ^= 0xFFFFFFFFu;
            st  = (1u ^ SK);
            break;
        }

        st = (((st ^ SK) + (u32)i) ^ SK);   /* decode, advance, re-mask */
    }

    return (int)acc;
}

#define KM 0x1234u

__attribute__((visibility("default")))
int fx_switch_table(int a)
{
    u32 acc = (u32)a;
    u32 st  = ((u32)a & 3u) ^ KM;
    int i;

    for (i = 0; i < 10; i++) {
        switch (st) {                     /* st is stored masked */
        case (0u ^ KM):
            acc = (acc ^ 0x11111111u) + 5u;
            st  = 1u ^ KM;
            break;
        case (1u ^ KM):
            acc = (acc * 5u) ^ 0x22222222u;
            st  = 3u ^ KM;
            break;
        case (2u ^ KM):
            acc += acc >> 2;
            st  = 0u ^ KM;
            break;
        case (3u ^ KM):
            acc ^= (acc << 3);
            st  = 2u ^ KM;
            break;
        default:
            acc ^= 0xFFFFu;
            st  = 0u ^ KM;
            break;
        }

        st = ((st ^ KM) ^ ((u32)i * 7u)) & 3u;
        st ^= KM;
    }

    return (int)acc;
}
