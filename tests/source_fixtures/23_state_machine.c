/*
 * BINORYX source fixture 23: a four-state machine driven by input bits.
 *
 * The loop walks a fixed number of bits of the argument, dispatches through a
 * switch inside the loop, and accumulates a value that depends on the state
 * it was in. Iteration count is clamped so it always terminates.
 */

enum fx_state {
    FX_IDLE = 0,
    FX_ACCUM = 1,
    FX_FLUSH = 2,
    FX_HOLD = 3
};

static int fx_clamp_bits(int n)
{
    if (n < 0 || n > 32)
        return 16;
    return n;
}

/* One transition per bit; the next state depends on the current one and bit. */
static int fx_step(int state, int bit, int index)
{
    switch (state) {
    case FX_IDLE:
        return bit ? FX_ACCUM : FX_IDLE;
    case FX_ACCUM:
        if (bit)
            return FX_ACCUM;
        return (index & 1) ? FX_FLUSH : FX_HOLD;
    case FX_FLUSH:
        return bit ? FX_HOLD : FX_IDLE;
    case FX_HOLD:
        return (bit && (index & 2)) ? FX_FLUSH : FX_HOLD;
    default:
        return FX_IDLE;
    }
}

/* Value contributed by one state/bit pair. */
static unsigned fx_contribute(int state, int bit, int index)
{
    unsigned weight = (unsigned)(index + 1);

    switch (state) {
    case FX_IDLE:
        return bit ? weight : 0u;
    case FX_ACCUM:
        return (unsigned)bit * weight * 3u;
    case FX_FLUSH:
        return weight ^ (unsigned)bit;
    case FX_HOLD:
    default:
        return weight >> 1;
    }
}

int fx_state_run(int seed)
{
    unsigned x = (unsigned)seed;
    int state = FX_IDLE;
    unsigned acc = 0x1234u;
    int bits = fx_clamp_bits((int)(x & 0x3F));
    int i;

    for (i = 0; i < bits; i++) {
        int bit = (int)((x >> (i & 31)) & 1u);

        acc += fx_contribute(state, bit, i);
        acc = (acc * 31u + (unsigned)i) & 0xFFFFu;
        state = fx_step(state, bit, i);
    }
    return (int)((acc << 2) | (unsigned)state);
}

/* Same machine, but count only the visits to one requested state. */
int fx_state_visits(int seed, int wanted)
{
    unsigned x = (unsigned)seed;
    int state = FX_IDLE;
    int hits = 0;
    int bits = fx_clamp_bits((int)(x & 0x1F));
    int i;

    if (wanted < 0 || wanted > 3)
        wanted = FX_ACCUM;
    for (i = 0; i < bits; i++) {
        int bit = (int)((x >> (i & 31)) & 1u);

        if (state == wanted)
            hits++;
        state = fx_step(state, bit, i);
    }
    return hits;
}

/* Run the machine until it settles in FX_HOLD or the budget runs out. */
int fx_state_settle(int seed)
{
    unsigned x = (unsigned)seed;
    int state = FX_IDLE;
    int budget = fx_clamp_bits((int)(x & 0x1F));
    int spent = 0;
    int i = 0;

    while (spent < budget) {
        int bit = (int)((x >> (i & 31)) & 1u);

        state = fx_step(state, bit, i);
        spent++;
        i++;
        if (state == FX_HOLD)
            break;
    }
    return spent * 4 + state;
}
