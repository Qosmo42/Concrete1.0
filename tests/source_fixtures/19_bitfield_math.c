/*
 * BINORYX source fixture 19: bitfield arithmetic.
 *
 * Covers manual bit packing and unpacking, sign extension through
 * arithmetic shifts, and hand-written rotates. Every entry point takes only
 * integer arguments and returns an integer so the harness can drive it with
 * 0, 1, -1, INT_MIN and UINT_MAX.
 */

/* Clamp a loop count into a range that terminates for every input. */
static int fx_clamp_steps(int n)
{
    if (n < 0 || n > 64)
        return 8;
    return n;
}

/* Pack three 5-bit fields (lowest first) into the low 15 bits of a word. */
int fx_bit_pack(int a, int b, int c)
{
    unsigned packed = 0;

    packed |= (unsigned)a & 0x1Fu;
    packed |= ((unsigned)b & 0x1Fu) << 5;
    packed |= ((unsigned)c & 0x1Fu) << 10;
    return (int)packed;
}

/* Extract field `which` (0..2, clamped) from a packed word. */
int fx_bit_unpack(int packed, int which)
{
    int shift;

    if (which < 0 || which > 2)
        which = 0;
    shift = which * 5;
    return (int)(((unsigned)packed >> shift) & 0x1Fu);
}

/* Sign extend the low `bits` of value. The right shift of a negative signed
 * value is arithmetic on gcc/clang, which is exactly what we rely on. */
int fx_sign_extend(int value, int bits)
{
    unsigned field;

    if (bits < 1)
        bits = 1;
    if (bits > 31)
        bits = 31;
    field = ((unsigned)value & ((1u << bits) - 1u)) << (32 - bits);
    return (int)field >> (32 - bits);
}

/* Hand-written 32-bit rotates. The count is masked to 0..31 and the zero
 * case is special cased so we never shift a 32-bit value by 32. */
unsigned fx_rotl(unsigned x, int n)
{
    int s = n & 31;

    if (s == 0)
        return x;
    return (x << s) | (x >> (32 - s));
}

unsigned fx_rotr(unsigned x, int n)
{
    int s = n & 31;

    if (s == 0)
        return x;
    return (x >> s) | (x << (32 - s));
}

/* Fold packing, sign extension and rotation over a bounded step count. */
int fx_bitfield_checksum(int seed)
{
    int steps = fx_clamp_steps(seed & 0xFF);
    unsigned acc = 0x9E3779B9u;
    int i;

    for (i = 0; i < steps; i++) {
        int lo = fx_sign_extend((int)((unsigned)seed + (unsigned)i), 5);
        /* Multiply in unsigned so no input can overflow a signed product. */
        int hi = fx_sign_extend((int)((unsigned)seed * (unsigned)(i + 3)), 7);
        int packed = fx_bit_pack(lo, hi, i);

        acc = fx_rotl(acc ^ (unsigned)packed, 5);
        acc += (unsigned)fx_bit_unpack(packed, i % 3);
        acc = fx_rotr(acc, 3);
    }
    return (int)acc;
}
