/* Harness fixture: nested structs, union, bitfields, array members. */
#include <stdint.h>

struct inner {
    int lo;
    int hi;
    unsigned flags : 5;
    unsigned mode : 3;
    int reserved : 8;
};

union word {
    uint32_t u;
    int32_t s;
    uint8_t bytes[4];
    struct inner as_inner;
};

struct outer {
    struct inner head;
    union word payload;
    int samples[5];
    struct inner *next;
    long total;
};

typedef struct outer outer_t;

static long outer_sum(const outer_t *o)
{
    long acc = o->head.lo + o->head.hi + o->head.flags * 10 + o->head.mode;
    acc += (long)(o->payload.u & 0xffff);
    acc += o->payload.bytes[1] * 3;
    for (int i = 0; i < 5; i++)
        acc += o->samples[i] * (i + 1);
    if (o->next)
        acc += o->next->lo - o->next->hi;
    return acc + o->total;
}

long fx_outer(long a, long b, long c)
{
    struct inner tail = {(int)(c & 0xff), (int)((c >> 8) & 0xff), 3, 2, 0};
    outer_t o;
    o.head.lo = (int)(a & 0x3ff);
    o.head.hi = (int)(b & 0x3ff);
    o.head.flags = (unsigned)(a & 31);
    o.head.mode = (unsigned)(b & 7);
    o.head.reserved = 0;
    o.payload.u = (uint32_t)(a * 31 + b * 17 + c);
    for (int i = 0; i < 5; i++)
        o.samples[i] = (int)((a >> i) & 15) - i;
    o.next = (c & 1) ? &tail : (struct inner *)0;
    o.total = (a ^ b ^ c) & 0xfff;
    return outer_sum(&o);
}

long fx_union_bytes(long a, long b, long c)
{
    union word w;
    w.u = (uint32_t)(a * 2654435761u + (unsigned)b);
    long acc = w.bytes[0] + w.bytes[1] * 2 + w.bytes[2] * 3 + w.bytes[3] * 4;
    acc += (w.s < 0) ? -(long)(w.s & 0xff) : (long)(w.s & 0xff);
    acc += c & 7;
    return acc;
}
