/*
 * BINORYX source fixture 32: function pointers and indirect calls.
 *
 * A dispatch table of binary operators, a locally selected function pointer,
 * a pointer stored in a struct, and an indirect call inside a loop.
 */

typedef int (*binop)(int a, int b);

struct op_entry {
    binop fn;
    int bias;
};

static int op_add(int a, int b) { return (int)((unsigned)a + (unsigned)b); }
static int op_sub(int a, int b) { return (int)((unsigned)a - (unsigned)b); }
static int op_mul(int a, int b) { return (int)((unsigned)a * (unsigned)b); }
static int op_min(int a, int b) { return a < b ? a : b; }
static int op_max(int a, int b) { return a > b ? a : b; }
static int op_xor(int a, int b) { return a ^ b; }
static int op_shl(int a, int b) { return a << (b & 15); }

static binop const table[7] = {
    op_add, op_sub, op_mul, op_min, op_max, op_xor, op_shl
};

static const struct op_entry entries[4] = {
    { op_add, 3 },
    { op_mul, 5 },
    { op_max, 7 },
    { op_xor, 11 }
};

int fx_indirect(int a, int b)
{
    int i = (int)((unsigned)a % 7u);

    return table[i](a, b);
}

int fx_indirect_chain(int a, int b)
{
    unsigned acc = 0;
    int i;

    for (i = 0; i < 7; i++)
        acc = acc * 3u + (unsigned)table[i](a, b);
    return (int)acc;
}

int fx_indirect_select(int a, int b)
{
    binop f = ((unsigned)b & 1u) ? op_add : op_sub;

    return f(a, b);
}

int fx_indirect_local(int a)
{
    binop f = table[(unsigned)a % 7u];

    return f(a, a >> 1);
}

int fx_indirect_struct(int a)
{
    const struct op_entry *e = &entries[(unsigned)a & 3u];

    return e->fn(a, a >> 2) + e->bias;
}

int fx_indirect_compare(int a, int b)
{
    int (*hi)(int, int) = op_max;
    int (*lo)(int, int) = op_min;

    return hi(a, b) - lo(a, b);
}

/* A function pointer passed into a static helper. */
static int apply_twice(binop f, int a, int b)
{
    return f(f(a, b), b);
}

int fx_indirect_twice(int a, int b)
{
    return apply_twice(table[(unsigned)b % 7u], a, b);
}
