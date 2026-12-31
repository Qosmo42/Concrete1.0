/*
 * BINORYX source fixture 45: unions, nested in structs and arrays.
 *
 * Type punning through unions (integer/byte/halfword views, float bits),
 * a tagged union dispatched on its tag, and an array of unions. Padding is
 * never read: every view that is read was fully written first, except the
 * byte/halfword views of a fully written 32-bit word.
 */

union word {
    unsigned u;
    unsigned char b[4];
    unsigned short h[2];
    struct {
        unsigned lo : 16;
        unsigned hi : 16;
    } halves;
};

struct tagged {
    int tag;
    union {
        int i;
        float f;
        char s[8];
        int arr[2];
    } v;
    int tail;
};

struct holder {
    union word w;
    int arr[3];
    union {
        int i;
        unsigned char b[4];
    } inner;
};

int fx_union_bytes(int a)
{
    union word w;
    unsigned acc = 0;
    int i;

    w.u = (unsigned)a * 2654435761u;
    for (i = 0; i < 4; i++)
        acc = acc * 31u + w.b[i] * (unsigned)(i + 1);
    return (int)acc;
}

int fx_union_halves(int a)
{
    union word w;

    w.u = (unsigned)a ^ 0xA5A5A5A5u;
    return (int)(w.h[0] * 3u + w.h[1] * 5u + w.halves.lo + w.halves.hi * 7u);
}

int fx_union_write_bytes(int a, int b)
{
    union word w;
    int i;

    for (i = 0; i < 4; i++)
        w.b[i] = (unsigned char)((a >> (i * 3)) + b + i * 17);
    return (int)w.u;
}

int fx_union_float_pun(int a)
{
    union {
        float f;
        unsigned u;
    } x;

    x.f = (float)(a & 0xFFFF) * 0.5f + 1.25f;
    x.u ^= 0x00010000u;
    return (int)(x.f * 4.0f) ^ (int)(x.u >> 16);
}

static int tagged_eval(const struct tagged *t)
{
    switch (t->tag & 3) {
    case 0:
        return t->v.i * 3 + t->tail;
    case 1:
        return (int)(t->v.f * 8.0f) + t->tail;
    case 2: {
        int acc = 0;
        int i;

        for (i = 0; i < 8 && t->v.s[i] != 0; i++)
            acc = acc * 13 + (unsigned char)t->v.s[i];
        return acc + t->tail;
    }
    default:
        return t->v.arr[0] * 31 + t->v.arr[1] + t->tail;
    }
}

int fx_tagged_dispatch(int a, int b)
{
    struct tagged t;
    int i;

    t.tag = a & 3;
    t.tail = b & 0xFF;
    switch (t.tag) {
    case 0:
        t.v.i = (a >> 2) & 0xFFFF;
        break;
    case 1:
        t.v.f = (float)(a & 0x3FF) * 0.25f;
        break;
    case 2:
        for (i = 0; i < 7; i++)
            t.v.s[i] = (char)('a' + (int)(((unsigned)a >> (i & 7)) & 7u));
        t.v.s[7] = 0;
        break;
    default:
        t.v.arr[0] = a & 0xFFF;
        t.v.arr[1] = b & 0xFFF;
        break;
    }
    return tagged_eval(&t);
}

int fx_union_array(int a)
{
    union word arr[5];
    unsigned acc = 0;
    int i;

    for (i = 0; i < 5; i++) {
        arr[i].u = (unsigned)(a + i * 7919) * 40503u;
        acc += arr[i].b[i & 3] + arr[i].h[i & 1];
    }
    return (int)acc;
}

int fx_nested_union_struct(int a, int b)
{
    struct holder h;
    unsigned acc;
    int i;

    h.w.u = (unsigned)a * 97u + (unsigned)b;
    for (i = 0; i < 3; i++)
        h.arr[i] = (a >> (i * 4)) & 0xFF;
    h.inner.i = b ^ 0x12345678;
    acc = h.w.b[1] + h.w.h[0];
    for (i = 0; i < 3; i++)
        acc = acc * 17u + (unsigned)h.arr[i];
    acc += h.inner.b[2] * 3u;
    return (int)acc;
}

int fx_union_copy(int a)
{
    union word w;
    union word cp;

    w.u = (unsigned)a + 0x01020304u;
    cp = w;
    cp.b[0] ^= 0xFFu;
    return (int)(cp.u ^ w.u) + (int)cp.h[1];
}
