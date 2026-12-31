/*
 * BINORYX source fixture 58: complex globals.
 *
 * An initialised nested-struct global with a string pointer, a table of
 * string literals, a 2-D initialised matrix, a large .bss array, pointers
 * to globals (relocations), and a function-local static.
 */

struct cfg {
    int version;
    int table[4];
    const char *name;
    struct {
        int x;
        int y;
    } origin;
    int flags;
};

static struct cfg g_cfg = {
    7, { 11, 22, 33, 44 }, "alpha-config", { 100, -50 }, 0x5A
};

static const char *const g_names[5] = {
    "zero", "one", "two", "three", "four"
};

static const int g_matrix[4][4] = {
    { 1, 2, 3, 4 },
    { 5, 6, 7, 8 },
    { 9, 10, 11, 12 },
    { 13, 14, 15, 16 }
};

static int g_bss[256];
static int g_counter = 1000;
static int *const g_counter_ptr = &g_counter;
static struct cfg *const g_cfg_ptr = &g_cfg;
static const double g_weights[4] = { 0.5, 1.25, 2.5, 3.75 };
static const float g_fweights[3] = { 0.5f, 1.5f, 2.25f };

int fx_global_cfg_hash(int a)
{
    unsigned acc = (unsigned)g_cfg.version;
    int i;

    for (i = 0; i < 4; i++)
        acc = acc * 31u + (unsigned)g_cfg.table[i];
    acc += (unsigned)g_cfg.origin.x * 3u + (unsigned)g_cfg.origin.y;
    acc += (unsigned)g_cfg.flags + (unsigned)(a & 0xFF);
    for (i = 0; g_cfg.name[i] != 0; i++)
        acc = acc * 7u + (unsigned char)g_cfg.name[i];
    return (int)acc;
}

int fx_global_names(int a, int b)
{
    const char *s = g_names[(unsigned)a % 5u];
    int n = 0;
    unsigned acc = 0;

    while (s[n] != 0) {
        acc = acc * 13u + (unsigned char)s[n];
        n++;
    }
    return (int)acc + n * 1000 + (b & 0xF);
}

int fx_global_matrix(int a)
{
    unsigned acc = 0;
    int i, j;

    for (i = 0; i < 4; i++)
        for (j = 0; j < 4; j++)
            acc = acc * 3u + (unsigned)g_matrix[i][j] * (unsigned)(i + j + 1)
                  + (unsigned)((a >> (i + j)) & 1);
    return (int)acc;
}

int fx_global_bss(int a)
{
    int idx = (int)((unsigned)a & 255u);
    unsigned acc = 0;
    int i;

    g_bss[idx] += (a & 0xFF) + 1;
    g_bss[(idx + 1) & 255] += 3;
    for (i = 0; i < 256; i += 17)
        acc = acc * 5u + (unsigned)g_bss[i];
    return (int)acc + g_bss[idx];
}

int fx_global_ptr_deref(int a)
{
    *g_counter_ptr += a & 7;
    g_cfg_ptr->flags ^= (a & 0xF);
    return *g_counter_ptr * 10 + (g_cfg.flags & 0xFF);
}

int fx_static_local(int a)
{
    static int calls;
    static int acc = 42;

    calls++;
    acc = acc * 3 + (a & 0xF);
    return calls * 100000 + (acc & 0xFFFF);
}

int fx_global_weights(int a)
{
    double d = 0.0;
    float f = 0.0f;
    int i;

    for (i = 0; i < 4; i++)
        d += g_weights[i] * (double)((a >> i) & 7);
    for (i = 0; i < 3; i++)
        f += g_fweights[i] * (float)(i + 1);
    return (int)(d * 100.0) + (int)(f * 10.0f);
}

int fx_global_string_char(int a, int b)
{
    const char *s = g_names[(unsigned)a % 5u];
    int len = 0;

    while (s[len] != 0)
        len++;
    return (unsigned char)s[(unsigned)b % (unsigned)len] * 100 + len;
}
