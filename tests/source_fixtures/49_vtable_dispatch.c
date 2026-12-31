/*
 * BINORYX source fixture 49: vtable-style dispatch and state machines
 * whose states are function pointers returning the next state.
 */

struct shape_ops {
    int (*area)(int x, int y);
    int (*perim)(int x, int y);
    int bias;
};

struct shape {
    const struct shape_ops *ops;
    int x;
    int y;
};

static int rect_area(int x, int y) { return (int)((unsigned)x * (unsigned)y); }
static int rect_perim(int x, int y) { return 2 * (x + y); }
static int tri_area(int x, int y) { return (int)(((unsigned)x * (unsigned)y) >> 1); }
static int tri_perim(int x, int y) { return x + y + ((x > y) ? x : y); }
static int circ_area(int x, int y) { return (int)(((unsigned)x * (unsigned)x * 3u) + (unsigned)y); }
static int circ_perim(int x, int y) { return 6 * x + y; }

static const struct shape_ops rect_ops = { rect_area, rect_perim, 3 };
static const struct shape_ops tri_ops = { tri_area, tri_perim, 5 };
static const struct shape_ops circ_ops = { circ_area, circ_perim, 7 };
static const struct shape_ops *const all_ops[3] = { &rect_ops, &tri_ops, &circ_ops };

int fx_vtable_call(int a, int b)
{
    struct shape s;

    s.ops = all_ops[(unsigned)a % 3u];
    s.x = (a & 0xFF) + 1;
    s.y = (b & 0xFF) + 1;
    return s.ops->area(s.x, s.y) * 31 + s.ops->perim(s.x, s.y) + s.ops->bias;
}

int fx_vtable_seq(int a)
{
    struct shape shapes[4];
    unsigned acc = 0;
    int i;

    for (i = 0; i < 4; i++) {
        shapes[i].ops = all_ops[(unsigned)(a + i) % 3u];
        shapes[i].x = ((a >> (i * 3)) & 0x3F) + 1;
        shapes[i].y = i * 7 + 2;
        acc = acc * 13u + (unsigned)shapes[i].ops->area(shapes[i].x, shapes[i].y);
        acc += (unsigned)shapes[i].ops->perim(shapes[i].x, shapes[i].y);
    }
    return (int)acc;
}

/* State machine: each state consumes one input byte and returns the next
 * state function (through void* to keep the typedef simple). */
typedef void *(*state_fn)(int byte, int *acc);

static void *state_idle(int byte, int *acc);
static void *state_digits(int byte, int *acc);
static void *state_sign(int byte, int *acc);

static void *state_idle(int byte, int *acc)
{
    if (byte == '-')
        return (void *)state_sign;
    if (byte >= '0' && byte <= '9') {
        *acc = *acc * 10 + (byte - '0');
        return (void *)state_digits;
    }
    return (void *)state_idle;
}

static void *state_sign(int byte, int *acc)
{
    if (byte >= '0' && byte <= '9') {
        *acc = -(*acc * 10 + (byte - '0'));
        return (void *)state_digits;
    }
    return (void *)state_idle;
}

static void *state_digits(int byte, int *acc)
{
    if (byte >= '0' && byte <= '9') {
        *acc = *acc * 10 + (byte - '0');
        return (void *)state_digits;
    }
    if (byte == '-')
        return (void *)state_sign;
    return (void *)state_idle;
}

int fx_state_machine_fnptr(int a)
{
    static const char input[] = "ab-42x7-3zz105q-9";
    state_fn st = state_idle;
    int acc = 0;
    int i;
    int n = 8 + (int)((unsigned)a & 7u);

    for (i = 0; i < n && input[i] != 0; i++)
        st = (state_fn)st((unsigned char)input[i], &acc);
    return acc * 3 + (a & 0xFF);
}

typedef int (*binop2)(int a, int b);

static int d_add(int a, int b) { return (int)((unsigned)a + (unsigned)b); }
static int d_sub(int a, int b) { return (int)((unsigned)a - (unsigned)b); }
static int d_mul(int a, int b) { return (int)((unsigned)a * (unsigned)b); }
static int d_and(int a, int b) { return a & b; }
static int d_or(int a, int b) { return a | b; }
static int d_xor(int a, int b) { return a ^ b; }
static int d_min(int a, int b) { return a < b ? a : b; }
static int d_max(int a, int b) { return a > b ? a : b; }
static int d_avg(int a, int b) { return (int)(((unsigned)a >> 1) + ((unsigned)b >> 1)); }

static binop2 const dispatch2d[3][3] = {
    { d_add, d_sub, d_mul },
    { d_and, d_or, d_xor },
    { d_min, d_max, d_avg }
};

int fx_dispatch_2d(int a, int b)
{
    unsigned acc = 0;
    int i, j;

    for (i = 0; i < 3; i++)
        for (j = 0; j < 3; j++)
            acc = acc * 7u + (unsigned)dispatch2d[i][j](a >> i, b >> j);
    return (int)acc;
}

int fx_dispatch_pick(int a, int b)
{
    binop2 f = dispatch2d[(unsigned)a % 3u][(unsigned)b % 3u];

    return f(a & 0xFFFF, b & 0xFFFF) ^ f(b & 0xFF, a & 0xFF);
}
