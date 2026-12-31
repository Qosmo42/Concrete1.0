/*
 * BINORYX source fixture 47: arrays of structs with embedded char arrays.
 *
 * Search, sort, sorted-insert and filtering over an array of records that
 * carry a fixed-size name array and mixed-width fields.
 */

struct rec {
    int key;
    int val;
    char name[8];
    short flags;
    short pad;
};

#define NREC 12

static void init_recs(struct rec *r, int seed)
{
    int i, j;

    for (i = 0; i < NREC; i++) {
        r[i].key = (int)(((unsigned)seed >> (i & 15)) & 0x3Fu) + i * 3;
        r[i].val = (seed ^ (i * 2654435761u >> 8)) & 0xFFFF;
        for (j = 0; j < 7; j++)
            r[i].name[j] = (char)('a' + (int)(((unsigned)seed + (unsigned)i + (unsigned)j) % 26u));
        r[i].name[7] = 0;
        r[i].flags = (short)(i * 5 + (seed & 3));
        r[i].pad = 0;
    }
}

static unsigned rec_hash(const struct rec *r, int n)
{
    unsigned acc = 0;
    int i, j;

    for (i = 0; i < n; i++) {
        acc = acc * 31u + (unsigned)r[i].key;
        acc = acc * 31u + (unsigned)r[i].val;
        for (j = 0; j < 7; j++)
            acc = acc * 7u + (unsigned char)r[i].name[j];
        acc += (unsigned)r[i].flags;
    }
    return acc;
}

int fx_rec_search(int a, int b)
{
    struct rec r[NREC];
    int want;
    int i;

    init_recs(r, a);
    want = r[(unsigned)b % NREC].key;
    for (i = 0; i < NREC; i++)
        if (r[i].key == want)
            return i * 1000 + r[i].val;
    return -1;
}

int fx_rec_sort_hash(int a)
{
    struct rec r[NREC];
    int i, j;

    init_recs(r, a);
    for (i = 1; i < NREC; i++) {
        struct rec tmp = r[i];

        for (j = i - 1; j >= 0 && r[j].key > tmp.key; j--)
            r[j + 1] = r[j];
        r[j + 1] = tmp;
    }
    return (int)rec_hash(r, NREC);
}

int fx_rec_insert(int a, int b)
{
    struct rec r[NREC + 1];
    struct rec nr;
    int pos = 0;
    int i, j;

    init_recs(r, a);
    /* sort first so the insert position is meaningful */
    for (i = 1; i < NREC; i++) {
        struct rec tmp = r[i];

        for (j = i - 1; j >= 0 && r[j].key > tmp.key; j--)
            r[j + 1] = r[j];
        r[j + 1] = tmp;
    }
    nr.key = (int)((unsigned)b & 0x7Fu);
    nr.val = b & 0xFFFF;
    for (j = 0; j < 7; j++)
        nr.name[j] = (char)('A' + j);
    nr.name[7] = 0;
    nr.flags = 9;
    nr.pad = 0;
    while (pos < NREC && r[pos].key < nr.key)
        pos++;
    for (i = NREC; i > pos; i--)
        r[i] = r[i - 1];
    r[pos] = nr;
    return (int)rec_hash(r, NREC + 1) + pos;
}

int fx_rec_filter(int a, int b)
{
    struct rec r[NREC];
    unsigned acc = 0;
    int i;
    int thresh = (int)((unsigned)b & 0x3Fu);

    init_recs(r, a);
    for (i = 0; i < NREC; i++)
        if (r[i].key >= thresh && (r[i].flags & 1) == 0)
            acc = acc * 17u + (unsigned)r[i].val + (unsigned char)r[i].name[0];
    return (int)acc;
}

int fx_rec_max(int a)
{
    struct rec r[NREC];
    int best = 0;
    int i;

    init_recs(r, a);
    for (i = 1; i < NREC; i++)
        if (r[i].val > r[best].val)
            best = i;
    return best * 100000 + r[best].key * 100 + (unsigned char)r[best].name[1];
}

int fx_rec_name_cmp(int a, int b)
{
    struct rec r[NREC];
    const struct rec *x;
    const struct rec *y;
    int i;

    init_recs(r, a);
    x = &r[(unsigned)a % NREC];
    y = &r[(unsigned)b % NREC];
    for (i = 0; i < 8; i++) {
        if (x->name[i] != y->name[i])
            return (int)(unsigned char)x->name[i] - (int)(unsigned char)y->name[i] + i * 1000;
        if (x->name[i] == 0)
            break;
    }
    return x->key - y->key;
}
