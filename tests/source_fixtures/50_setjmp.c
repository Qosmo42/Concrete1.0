/*
 * BINORYX source fixture 50: setjmp / longjmp.
 *
 * Non-local exits from deep recursion, a retry loop driven by longjmp, and
 * nested jump buffers. setjmp returns twice, so a lifter that treats it as
 * an ordinary call will miscompile these; that is exactly what this fixture
 * probes. Locals live across setjmp are volatile where the standard
 * requires it.
 */

/* -nostdlib hides the libc headers, so declare the ABI directly.
 * The buffer is over-allocated (512 bytes) to cover glibc/musl/bionic. */
typedef long jmp_buf[64];
int setjmp(jmp_buf env) __attribute__((returns_twice));
void longjmp(jmp_buf env, int val) __attribute__((noreturn));

static jmp_buf g_jb;
static jmp_buf g_jb_outer;
static volatile int g_stage;

static int dive(int depth)
{
    if (depth <= 0)
        longjmp(g_jb, 40 + (g_stage & 7));
    return dive(depth - 1) + depth;
}

int fx_setjmp_basic(int a)
{
    volatile int v = a & 0xFF;
    int r = setjmp(g_jb);

    if (r != 0)
        return r * 1000 + v;
    g_stage = a;
    return dive((int)((unsigned)a & 7u) + 1) - 9999;
}

int fx_setjmp_local_buf(int a, int b)
{
    jmp_buf jb;
    volatile int tries = 0;
    int r = setjmp(jb);

    if (r != 0) {
        if (tries >= 3)
            return r * 100 + tries * 10 + (b & 0xF);
    }
    tries++;
    if (tries < 3)
        longjmp(jb, (a & 0xF) + 1);
    return -1;
}

static void maybe_throw(int code)
{
    if (code != 0)
        longjmp(g_jb, code);
}

int fx_setjmp_value(int a, int b)
{
    volatile int marker = (a & 0xFFFF) + 1;
    int r = setjmp(g_jb);

    if (r != 0)
        return r * 100000 + marker;
    maybe_throw((int)((unsigned)b & 15u) + 1);
    return -marker;
}

static int inner_guard(int a)
{
    volatile int local = a & 0xFF;
    int r = setjmp(g_jb);

    if (r != 0) {
        if (r > 20)
            longjmp(g_jb_outer, r + 100);
        return r * 10 + local;
    }
    maybe_throw((int)((unsigned)a & 31u) + 1);
    return -1;
}

int fx_setjmp_nested(int a)
{
    volatile int v = (a >> 4) & 0xFF;
    int r = setjmp(g_jb_outer);

    if (r != 0)
        return r * 1000 + v;
    return inner_guard(a) + v;
}

static int parse_step(int *pos, int limit, jmp_buf jb)
{
    if (*pos >= limit)
        longjmp(jb, 77);
    *pos += 3;
    return *pos * 2;
}

int fx_setjmp_parser(int a)
{
    jmp_buf jb;
    volatile int pos = 0;
    volatile int acc = 0;
    int limit = 5 + (int)((unsigned)a & 15u);
    int r = setjmp(jb);

    if (r != 0)
        return acc * 10 + pos + r;
    for (;;)
        acc += parse_step((int *)&pos, limit, jb);
}
