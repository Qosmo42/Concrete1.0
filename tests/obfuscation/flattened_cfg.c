/*
 * flattened_cfg.c -- BINORYX obfuscation fixture.
 *
 * Control-flow flattening: a masked `state` variable drives a while loop with
 * a switch, and every case computes the next state with XOR arithmetic
 * (decode state, advance it, re-encode). fx_flat_nested flattens twice: the
 * outer state machine contains a second flattened loop.
 *
 * The state graph is strictly forward (0..7, HALT at 7) and there is an extra
 * step clamp, so both functions terminate for every input. No libc.
 */

typedef unsigned int u32;

#define FK  0x5A5A5A5Au
#define FK2 0x3C3C3C3Cu

__attribute__((visibility("default")))
int fx_flat_dispatch(int a)
{
    u32 x     = (u32)a;
    u32 acc   = 0x1234u;
    u32 state = (0u ^ FK);          /* masked entry state */
    u32 steps = 0u;

    while ((state ^ FK) != 7u) {    /* 7 == HALT */
        if (steps++ > 64u) break;   /* hard clamp */

        switch (state ^ FK) {
        case 0u:
            acc = (acc * 3u) + (x & 0xFFu);
            state = (((state ^ FK) + 1u) ^ FK);                     /* 0 -> 1 */
            break;
        case 1u:
            acc ^= (x << 3);
            state = (((state ^ FK) + 1u) ^ FK);                     /* 1 -> 2 */
            break;
        case 2u:
            acc += acc >> 2;
            state = ((((state ^ FK) + 1u) ^ ((x & 1u) ? 0u : 1u)) ^ FK);  /* 2 -> 3 | 4 */
            break;
        case 3u:
            acc ^= 0x9E3779B9u;
            state = (((state ^ FK) + 2u) ^ FK);                     /* 3 -> 5 */
            break;
        case 4u:
            acc = (acc << 1) | (acc >> 31);
            state = (((state ^ FK) + 1u) ^ FK);                     /* 4 -> 5 */
            break;
        case 5u:
            acc += (x & 0xFFFFu);
            state = ((((state ^ FK) + 1u) ^ ((acc & 1u) ? 0u : 1u)) ^ FK); /* 5 -> 6 | 7 */
            break;
        case 6u:
            acc ^= (acc >> 5);
            state = (((state ^ FK) + 1u) ^ FK);                     /* 6 -> 7 */
            break;
        default:
            acc ^= 0xFFFFFFFFu;
            state = (7u ^ FK);
            break;
        }
    }

    return (int)acc;
}

__attribute__((visibility("default")))
int fx_flat_nested(int a)
{
    u32 x     = (u32)a;
    u32 acc   = 0u;
    u32 outer = (0u ^ FK2);
    u32 inner;
    u32 steps = 0u;

    while ((outer ^ FK2) != 3u) {
        if (steps++ > 64u) break;

        switch (outer ^ FK2) {
        case 0u:
            inner = (0u ^ FK2);
            while ((inner ^ FK2) != 4u) {
                if (steps++ > 64u) break;
                switch (inner ^ FK2) {
                case 0u:
                    acc += (x & 0x7u);
                    inner = (((inner ^ FK2) + 1u) ^ FK2);
                    break;
                case 1u:
                    acc ^= (acc << 2);
                    inner = (((inner ^ FK2) + 1u) ^ FK2);
                    break;
                case 2u:
                    acc += 0x100u;
                    inner = (((inner ^ FK2) + 1u) ^ FK2);
                    break;
                case 3u:
                    acc = (acc >> 1) | (acc << 31);
                    inner = (((inner ^ FK2) + 1u) ^ FK2);
                    break;
                default:
                    inner = (4u ^ FK2);
                    break;
                }
            }
            outer = (((outer ^ FK2) + 1u) ^ FK2);
            break;
        case 1u:
            acc ^= (x * 7u);
            outer = (((outer ^ FK2) + 1u) ^ FK2);
            break;
        case 2u:
            acc += 0x55u;
            outer = (((outer ^ FK2) + 1u) ^ FK2);
            break;
        default:
            outer = (3u ^ FK2);
            break;
        }
    }

    return (int)acc;
}
