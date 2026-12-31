/*
 * BINORYX source fixture 43: large stack frames.
 *
 * Kilobyte-scale local buffers, a big local integer array touched sparsely, and
 * a call chain where each level allocates its own large frame. Buffers are
 * fully written before being read.
 */

#define BIG 1024

int fx_big_buffer(int a)
{
    char buf[BIG];
    int i;
    unsigned acc = 0;
    int n = (int)((unsigned)a % (BIG + 1));

    for (i = 0; i < BIG; i++)
        buf[i] = (char)(i ^ (a & 0xFF));
    for (i = 0; i < n; i++)
        acc = acc * 7u + (unsigned)(unsigned char)buf[i];
    return (int)acc;
}

int fx_big_int_array(int a)
{
    int arr[BIG / 4];
    int i;
    long acc = 0;
    int stride = (int)((unsigned)a % 9u) + 1;

    for (i = 0; i < BIG / 4; i++)
        arr[i] = (i * 3) ^ (a & 0x1FF);
    for (i = 0; i < BIG / 4; i += stride)
        acc += arr[i];
    return (int)acc;
}

/* Two kilobyte buffers in one frame, copied between. */
int fx_two_buffers(int a)
{
    char a_buf[512];
    char b_buf[512];
    int i;
    unsigned acc = 0;

    for (i = 0; i < 512; i++)
        a_buf[i] = (char)(i + (a & 0x7F));
    for (i = 0; i < 512; i++)
        b_buf[i] = a_buf[511 - i];
    for (i = 0; i < 512; i += 3)
        acc ^= (unsigned)(unsigned char)b_buf[i];
    return (int)acc;
}

/* Recursive frame growth: each level owns a 256-byte buffer. */
static int frame_chain(int depth, int seed)
{
    char local[256];
    int i;
    unsigned acc = 0;

    for (i = 0; i < 256; i++)
        local[i] = (char)(seed + i);
    for (i = 0; i < 256; i += 16)
        acc += (unsigned)(unsigned char)local[i];
    if (depth > 0)
        acc += (unsigned)frame_chain(depth - 1, seed + 1);
    return (int)acc;
}

int fx_frame_chain(int n)
{
    int d = (int)((unsigned)n % 6u);

    return frame_chain(d, n & 0xFF);
}

/* Stack buffer used as scratch space for a computation, then reduced. */
int fx_stack_scratch(int a)
{
    unsigned short scratch[256];
    int i;
    unsigned acc = 0;

    for (i = 0; i < 256; i++)
        scratch[i] = (unsigned short)((i * (1 + (a & 3))) & 0xFFFF);
    for (i = 0; i < 256; i++)
        acc = acc * 13u + scratch[i];
    return (int)acc;
}
