/* Harness fixture: enums with explicit values, typedef chains, fn pointers. */
typedef enum state {
    STATE_IDLE = 0,
    STATE_RUN = 10,
    STATE_WAIT = 20,
    STATE_DONE = 30,
    STATE_ERROR = -1
} state_t;

typedef long (*op_fn)(long, long);
typedef op_fn op_table_t[4];

static long op_add(long x, long y) { return x + y; }
static long op_sub(long x, long y) { return x - y; }
static long op_mul(long x, long y) { return (x & 0xfff) * (y & 0xfff); }
static long op_xor(long x, long y) { return x ^ (y << 3); }

static state_t next_state(state_t cur, long event)
{
    switch (cur) {
    case STATE_IDLE:
        return event ? STATE_RUN : STATE_IDLE;
    case STATE_RUN:
        return (event & 2) ? STATE_WAIT : STATE_DONE;
    case STATE_WAIT:
        return (event & 4) ? STATE_RUN : STATE_WAIT;
    case STATE_DONE:
        return STATE_IDLE;
    default:
        return STATE_ERROR;
    }
}

long fx_state_machine(long a, long b, long c)
{
    state_t state = STATE_IDLE;
    long steps = (a & 15) + 1;
    long acc = 0;
    for (long i = 0; i < steps; i++) {
        state = next_state(state, b >> (i & 7));
        acc += (long)state * (i + 1);
        if (state == STATE_ERROR)
            break;
    }
    return acc + (c & 0xff);
}

long fx_dispatch(long a, long b, long c)
{
    op_table_t table = {op_add, op_sub, op_mul, op_xor};
    op_fn chosen = table[a & 3];
    long value = chosen(b & 0xffff, c & 0xffff);
    return value + chosen(value & 0xff, a & 0xff);
}
