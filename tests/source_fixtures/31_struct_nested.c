/*
 * BINORYX source fixture 31: aggregates.
 *
 * Nested structs passed by value and by pointer, structs returned by value,
 * arrays of structs, and struct copies. All fields are written explicitly so
 * no padding is ever read.
 */

struct pt {
    int x;
    int y;
};

struct seg {
    struct pt a;
    struct pt b;
    int w[3];
};

struct shape {
    struct seg s[2];
    struct pt centroid;
    int tag;
    int pad[2];
};

static void make_pt(struct pt *p, int seed, int salt)
{
    p->x = (seed & 0xFFFF) - (salt & 0xFF);
    p->y = (seed >> 4) & 0x3FFF;
}

static struct pt make_pt_val(int seed)
{
    struct pt p;

    p.x = seed & 0x7FF;
    p.y = (seed >> 3) & 0x7FF;
    return p;
}

static void init_shape(struct shape *sh, int seed)
{
    int i;

    for (i = 0; i < 2; i++) {
        make_pt(&sh->s[i].a, seed + i, seed >> 2);
        make_pt(&sh->s[i].b, seed - i, seed >> 3);
        sh->s[i].w[0] = (seed + i) & 0xFF;
        sh->s[i].w[1] = (seed - i) & 0xFF;
        sh->s[i].w[2] = (seed ^ i) & 0xFF;
    }
    make_pt(&sh->centroid, seed, 0);
    sh->tag = seed & 0xF;
    sh->pad[0] = 0;
    sh->pad[1] = 0;
}

static int shape_hash(const struct shape *sh)
{
    unsigned acc = 0;
    int i;

    for (i = 0; i < 2; i++) {
        acc = acc * 31u + (unsigned)sh->s[i].a.x;
        acc = acc * 31u + (unsigned)sh->s[i].a.y;
        acc = acc * 31u + (unsigned)sh->s[i].b.x;
        acc = acc * 31u + (unsigned)sh->s[i].b.y;
        acc = acc * 17u + (unsigned)sh->s[i].w[0];
        acc = acc * 17u + (unsigned)sh->s[i].w[1];
        acc = acc * 17u + (unsigned)sh->s[i].w[2];
    }
    acc = acc * 31u + (unsigned)sh->centroid.x;
    acc = acc * 31u + (unsigned)sh->centroid.y;
    acc = acc * 7u + (unsigned)sh->tag;
    return (int)acc;
}

int fx_struct_byval(int seed)
{
    struct shape sh;

    init_shape(&sh, seed);
    return shape_hash(&sh);
}

int fx_struct_copy(int seed)
{
    struct shape sh;
    struct shape cp;

    init_shape(&sh, seed);
    cp = sh;
    cp.tag += 7;
    cp.s[1].w[2] ^= 0x5A;
    return shape_hash(&cp) ^ shape_hash(&sh);
}

int fx_struct_ret_val(int seed)
{
    struct pt p = make_pt_val(seed);

    return p.x * 31 + p.y;
}

int fx_struct_array(int seed)
{
    struct pt arr[6];
    unsigned acc = 0;
    int i;
    int k = (unsigned)seed & 5u;

    for (i = 0; i < 6; i++)
        make_pt(&arr[i], seed + i * 7, i);
    for (i = 0; i <= k; i++)
        acc = acc * 13u + (unsigned)arr[i].x + (unsigned)arr[i].y;
    return (int)acc;
}

int fx_struct_ptr_walk(int seed)
{
    struct seg segs[3];
    struct seg *p = segs;
    unsigned acc = 0;
    int i;

    for (i = 0; i < 3; i++) {
        make_pt(&segs[i].a, seed + i, i);
        make_pt(&segs[i].b, seed - i, i + 1);
        segs[i].w[0] = i;
        segs[i].w[1] = i * 3;
        segs[i].w[2] = i * 7;
    }
    for (i = 0; i < 3; i++, p++)
        acc += (unsigned)(p->a.x + p->b.y + p->w[1]);
    return (int)acc;
}

/* Nested struct passed by value into a static helper. */
static int seg_sum(struct seg s)
{
    return s.a.x + s.a.y + s.b.x + s.b.y + s.w[0] + s.w[1] + s.w[2];
}

int fx_struct_byval_nested(int seed)
{
    struct shape sh;

    init_shape(&sh, seed);
    return seg_sum(sh.s[0]) * 3 + seg_sum(sh.s[1]);
}
