/*
 * BINORYX source fixture 59: real C bitfields and packed structs.
 *
 * Signed and unsigned bitfields of assorted widths (including a 40-bit
 * field in a 64-bit unit), an array of bitfield structs, _Bool fields, and
 * a packed struct with unaligned members.
 */

struct flags {
    unsigned a : 3;
    unsigned b : 5;
    signed c : 4;
    unsigned d : 20;
    unsigned e : 1;
};

struct wide_bf {
    unsigned long x : 40;
    unsigned long y : 24;
};

struct bool_fields {
    _Bool p;
    _Bool q;
    int v;
    _Bool r;
};

struct packed_rec {
    char c;
    int i;
    short s;
    char d;
} __attribute__((packed));

int fx_bitfield_pack(int a, int b)
{
    struct flags f;

    f.a = (unsigned)a & 7u;
    f.b = (unsigned)b & 31u;
    f.c = (signed)((a >> 4) & 0xF);
    f.d = (unsigned)(a ^ b) & 0xFFFFFu;
    f.e = (unsigned)(b >> 3) & 1u;
    return (int)(f.a * 100000 + f.b * 1000 + (unsigned)(f.c + 8) * 10 + f.e)
           + (int)(f.d & 0xFFu);
}

int fx_bitfield_signed(int a)
{
    struct flags f;
    int i;
    int acc = 0;

    for (i = 0; i < 8; i++) {
        f.a = (unsigned)i;
        f.b = (unsigned)(i * 3);
        f.c = (signed)(((unsigned)a >> i) & 0xFu);
        f.d = (unsigned)(a + i) & 0xFFFFFu;
        f.e = (unsigned)(i & 1);
        acc = acc * 7 + f.c * 100 + (int)f.a * 10 + (int)f.b;
    }
    return acc;
}

int fx_bitfield_increment(int a)
{
    struct flags f;
    int i;
    unsigned acc = 0;

    f.a = (unsigned)a & 7u;
    f.b = (unsigned)(a >> 3) & 31u;
    f.c = 0;
    f.d = (unsigned)a & 0xFFFFFu;
    f.e = 0;
    for (i = 0; i < 16; i++) {
        f.a++;
        f.b += 3;
        f.d += 0x12345u;
        f.e ^= 1u;
        acc = acc * 3u + f.a + f.b * 8u + (f.d & 0xFFu) + f.e;
    }
    return (int)acc;
}

long fx_wide_bitfield(int a, int b)
{
    struct wide_bf w;

    w.x = ((unsigned long)(unsigned)a << 8) | (unsigned)(b & 0xFF);
    w.y = (unsigned long)((unsigned)b & 0xFFFFFFu);
    w.x += 0x123456789ul;
    return (long)(w.x ^ (w.y << 16));
}

int fx_bitfield_array(int a)
{
    struct flags arr[6];
    unsigned acc = 0;
    int i;

    for (i = 0; i < 6; i++) {
        arr[i].a = (unsigned)(a + i) & 7u;
        arr[i].b = (unsigned)(a >> i) & 31u;
        arr[i].c = (signed)(i - 3);
        arr[i].d = (unsigned)(a * (i + 1)) & 0xFFFFFu;
        arr[i].e = (unsigned)(i & 1);
        acc = acc * 11u + arr[i].a + arr[i].b * 3u + (arr[i].d & 0xFFu)
              + (unsigned)(arr[i].c + 8);
    }
    return (int)acc;
}

int fx_bool_fields(int a, int b)
{
    struct bool_fields bf;

    bf.p = (a & 1) != 0;
    bf.q = (b & 2) != 0;
    bf.v = (a & 0xFFFF) - (b & 0xFF);
    bf.r = bf.p && bf.q;
    return bf.p * 1000 + bf.q * 100 + bf.r * 10 + (bf.v & 0xFF);
}

int fx_packed_struct(int a, int b)
{
    struct packed_rec arr[4];
    unsigned acc = 0;
    int i;

    for (i = 0; i < 4; i++) {
        arr[i].c = (char)(a + i);
        arr[i].i = (int)(((unsigned)a >> (i & 7)) & 0xFFFFu) + i * 100;
        arr[i].s = (short)(b + i * 7);
        arr[i].d = (char)(b >> i);
        acc = acc * 13u + (unsigned)arr[i].i + (unsigned char)arr[i].c
              + (unsigned)(unsigned short)arr[i].s + (unsigned char)arr[i].d;
    }
    return (int)acc + (int)sizeof(struct packed_rec);
}

int fx_bitfield_ptr(int a)
{
    struct flags f;
    struct flags *p = &f;

    p->a = (unsigned)a & 7u;
    p->b = (unsigned)(a >> 3) & 31u;
    p->c = (signed)((a >> 8) & 0xF);
    p->d = (unsigned)a & 0xFFFFFu;
    p->e = 1;
    p->b += p->a;
    return (int)(p->a * 100 + p->b * 10 + p->e) + p->c;
}
