/*
 * BINORYX source fixture 48: callbacks with context pointers.
 *
 * Higher-order helpers (map / filter / reduce / sort / visit) that take a
 * function pointer plus an opaque context pointer, callback composition,
 * and a factory that returns a function pointer.
 */

typedef int (*unop_ctx)(int v, void *ctx);
typedef int (*pred_ctx)(int v, void *ctx);
typedef int (*cmp_ctx)(int a, int b, void *ctx);

struct affine {
    int mul;
    int add;
};

struct range {
    int lo;
    int hi;
};

static int cb_affine(int v, void *ctx)
{
    const struct affine *af = (const struct affine *)ctx;

    return (int)((unsigned)v * (unsigned)af->mul + (unsigned)af->add);
}

static int cb_square_shift(int v, void *ctx)
{
    int shift = *(const int *)ctx;

    return (int)(((unsigned)v * (unsigned)v) >> (shift & 7));
}

static int cb_in_range(int v, void *ctx)
{
    const struct range *r = (const struct range *)ctx;

    return v >= r->lo && v <= r->hi;
}

static int cb_cmp_dir(int a, int b, void *ctx)
{
    int dir = *(const int *)ctx;

    if (a == b)
        return 0;
    return ((a < b) ? -1 : 1) * dir;
}

static void fill_vals(int *v, int n, int seed)
{
    int i;

    for (i = 0; i < n; i++)
        v[i] = (int)(((unsigned)seed >> (i & 15)) & 0xFFu) - 64 + i * 3;
}

static unsigned map_sum(const int *v, int n, unop_ctx f, void *ctx)
{
    unsigned acc = 0;
    int i;

    for (i = 0; i < n; i++)
        acc = acc * 31u + (unsigned)f(v[i], ctx);
    return acc;
}

int fx_callback_map(int a, int b)
{
    int v[16];
    struct affine af;

    fill_vals(v, 16, a);
    af.mul = (b & 7) + 1;
    af.add = b & 0xFF;
    return (int)map_sum(v, 16, cb_affine, &af);
}

int fx_callback_filter(int a, int b)
{
    int v[16];
    struct range r;
    unsigned acc = 0;
    int i;
    int kept = 0;

    fill_vals(v, 16, a);
    r.lo = (b & 0x3F) - 32;
    r.hi = r.lo + 40;
    for (i = 0; i < 16; i++)
        if (cb_in_range(v[i], &r)) {
            acc = acc * 13u + (unsigned)v[i];
            kept++;
        }
    return (int)acc + kept * 100000;
}

static int reduce_vals(const int *v, int n, unop_ctx f, void *ctx, int init)
{
    unsigned acc = (unsigned)init;
    int i;

    for (i = 0; i < n; i++)
        acc = acc * 17u + (unsigned)f(v[i], ctx);
    return (int)acc;
}

int fx_callback_reduce(int a)
{
    int v[12];
    int shift = a & 3;

    fill_vals(v, 12, a);
    return reduce_vals(v, 12, cb_square_shift, &shift, a & 0xFF);
}

int fx_callback_sort(int a, int b)
{
    int v[14];
    int dir = (b & 1) ? -1 : 1;
    unsigned acc = 0;
    int i, j;

    fill_vals(v, 14, a);
    for (i = 1; i < 14; i++) {
        int tmp = v[i];

        for (j = i - 1; j >= 0 && cb_cmp_dir(v[j], tmp, &dir) > 0; j--)
            v[j + 1] = v[j];
        v[j + 1] = tmp;
    }
    for (i = 0; i < 14; i++)
        acc = acc * 19u + (unsigned)v[i];
    return (int)acc;
}

struct visitor {
    unsigned acc;
    int count;
    int limit;
};

static void visit_one(int v, void *ctx)
{
    struct visitor *vis = (struct visitor *)ctx;

    if (vis->count < vis->limit) {
        vis->acc = vis->acc * 23u + (unsigned)v;
        vis->count++;
    }
}

int fx_callback_visit(int a, int b)
{
    int v[16];
    struct visitor vis;
    int i;

    fill_vals(v, 16, a);
    vis.acc = 0;
    vis.count = 0;
    vis.limit = (int)((unsigned)b & 15u) + 1;
    for (i = 0; i < 16; i++)
        visit_one(v[i], &vis);
    return (int)vis.acc + vis.count * 7;
}

static unop_ctx pick_unop(int which)
{
    return (which & 1) ? cb_square_shift : cb_affine;
}

int fx_callback_factory(int a, int b)
{
    int v[10];
    struct affine af;
    int shift = 2;
    unop_ctx f = pick_unop(b);
    void *ctx;

    fill_vals(v, 10, a);
    af.mul = 3;
    af.add = 11;
    ctx = (b & 1) ? (void *)&shift : (void *)&af;
    return (int)map_sum(v, 10, f, ctx);
}

int fx_callback_compose(int a)
{
    int v[10];
    struct affine af;
    int shift = 1;
    unsigned acc = 0;
    int i;

    fill_vals(v, 10, a);
    af.mul = 5;
    af.add = -7;
    for (i = 0; i < 10; i++)
        acc = acc * 29u + (unsigned)cb_square_shift(cb_affine(v[i], &af), &shift);
    return (int)acc;
}
