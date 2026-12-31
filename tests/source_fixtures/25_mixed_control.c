/*
 * BINORYX source fixture 25: deliberately tangled control flow.
 *
 * Deep if/else chains, early returns, a loop with two exits, and a nested
 * loop whose `continue` must still let the increment run. Every loop bound is
 * derived from a clamped value so all inputs terminate.
 */

static int fx_clamp_range(int n, int lo, int hi, int fallback)
{
    if (n < lo || n > hi)
        return fallback;
    return n;
}

/* Five-plus levels of nesting, each with its own else arm. */
int fx_deep_chain(int seed)
{
    int n = fx_clamp_range(seed, -50, 50, 0);

    if (n < 0) {
        if (n < -40) {
            if (n & 1) {
                if (n < -45) {
                    if (n % 3 == 0)
                        return -5;
                    else
                        return -4;
                } else {
                    return -3;
                }
            } else {
                return -2;
            }
        } else if (n < -20) {
            return -1;
        } else {
            return 0;
        }
    } else if (n == 0) {
        return 1;
    } else {
        if (n < 10) {
            if (n & 1)
                return 2;
            else
                return 3;
        } else if (n < 30) {
            if (n % 5 == 0)
                return 4;
            else
                return 5;
        } else {
            if (n > 45)
                return 7;
            else
                return 6;
        }
    }
}

/* Early returns from a guarded straight-line body. */
int fx_early_return(int seed, int mode)
{
    int n = fx_clamp_range(seed, -64, 64, 4);
    int acc = 0;
    int i;

    if (mode < 0)
        return -1;
    for (i = 0; i < n; i++) {
        if (i > 32)
            return acc; /* first early return: budget exhausted */
        if ((i & 3) == mode)
            continue;
        acc += i;
        if (acc > 1000)
            return acc + 1000; /* second early return: accumulator blew up */
    }
    return acc;
}

/* A single loop with two independent exits. */
int fx_two_exits(int seed)
{
    int limit = fx_clamp_range(seed & 0x7F, 0, 127, 12);
    int acc = 0;
    int i;

    for (i = 0; i < limit; i++) {
        acc = (acc + i * 7) & 0xFFFF;
        if ((acc & 0x3F) == 0x2A)
            break; /* exit one: the sentinel pattern appeared */
        if (i > 40 && (acc & 1))
            return -acc; /* exit two: give up on odd accumulators */
    }
    return acc;
}

/* Nested loop; the `continue` skips the body but must not skip the increment. */
int fx_continue_loop(int seed)
{
    int outer = fx_clamp_range(seed & 0xF, 0, 15, 4);
    int acc = 0;
    int r, c;

    for (r = 0; r < outer; r++) {
        for (c = 0; c < 8; c++) {
            if ((c + r) % 3 == 0)
                continue; /* counter must still advance */
            acc += r * 8 + c;
        }
        acc = (acc * 3 + 1) & 0xFFFF;
    }
    return acc;
}
