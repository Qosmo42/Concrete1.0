/*
 * BINORYX source fixture 38: recursion with accumulators.
 *
 * Bounded recursion (depth clamped to 10-64), tail recursion with an
 * accumulator, mutual recursion, and tree recursion. Every entry point clamps
 * its depth so an INT_MAX vector cannot recurse forever.
 */

static int sum_down(int n, int acc)
{
    if (n <= 0)
        return acc;
    return sum_down(n - 1, (int)((unsigned)acc + (unsigned)n));
}

static int is_odd_rec(int n);
static int is_even_rec(int n);

static int is_even_rec(int n)
{
    if (n == 0)
        return 1;
    return is_odd_rec(n - 1);
}

static int is_odd_rec(int n)
{
    if (n == 0)
        return 0;
    return is_even_rec(n - 1);
}

/* Depth-doubling tree recursion, 2^10 leaves at most. */
static int tree_count(int depth, int acc)
{
    if (depth <= 0)
        return acc + 1;
    return tree_count(depth - 1, acc) + tree_count(depth - 1, acc + 1);
}

int fx_rec_sum(int n)
{
    int k = (int)((unsigned)n % 65u);

    return sum_down(k, 0);
}

int fx_rec_sum_acc(int n, int seed)
{
    int k = (int)((unsigned)n % 33u);

    return sum_down(k, seed & 0xFF);
}

int fx_rec_mutual(int n)
{
    int k = (int)((unsigned)n % 31u);

    return is_even_rec(k) * 100 + is_odd_rec(k);
}

int fx_rec_tree(int n)
{
    int d = (int)((unsigned)n % 11u);

    return tree_count(d, 0);
}

/* Non-tail recursion whose result feeds an accumulator on the way back up. */
static int sum_sq_up(int n)
{
    if (n <= 0)
        return 0;
    return (int)((unsigned)(n * n) + (unsigned)sum_sq_up(n - 1));
}

int fx_rec_squares(int n)
{
    int k = (int)((unsigned)n % 40u);

    return sum_sq_up(k);
}

/* Recursion over a descending multiply, clamped so the product stays finite. */
static unsigned rec_mul(int n, unsigned acc)
{
    if (n <= 1)
        return acc;
    return rec_mul(n - 1, acc * (unsigned)n);
}

unsigned fx_rec_mul(int n)
{
    int k = (int)((unsigned)n % 13u);

    return rec_mul(k, 1u);
}

/* Recursion that branches on parity: exercises two recursive call sites. */
static int rec_alt(int n)
{
    if (n <= 0)
        return 1;
    if (n & 1)
        return rec_alt(n - 1) + 3;
    return rec_alt(n - 2) + 5;
}

int fx_rec_alt(int n)
{
    int k = (int)((unsigned)n % 41u);

    return rec_alt(k);
}
