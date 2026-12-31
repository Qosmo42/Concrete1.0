/*
 * BINORYX source fixture 57: mutual and tree recursion.
 *
 * Even/odd mutual recursion, Ackermann (bounded), Fibonacci tree recursion,
 * a recursive-descent expression evaluator, Towers of Hanoi move counting,
 * recursive gcd / binary search / Collatz. Every depth is masked so the
 * harness vectors always terminate quickly.
 */

static int is_even_rec(int n);
static int is_odd_rec(int n);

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

int fx_mutual_even(int a)
{
    int n = (int)((unsigned)a & 63u);

    return is_even_rec(n) * 10 + is_odd_rec(n) + n;
}

static int ackermann(int m, int n)
{
    if (m == 0)
        return n + 1;
    if (n == 0)
        return ackermann(m - 1, 1);
    return ackermann(m - 1, ackermann(m, n - 1));
}

int fx_ackermann(int a, int b)
{
    int m = (int)((unsigned)a % 3u);
    int n = (int)((unsigned)b & 7u);

    return ackermann(m, n) * 100 + m * 10 + n;
}

static int tree_count(int n)
{
    if (n <= 1)
        return 1;
    return tree_count(n - 1) + tree_count(n - 2) + 1;
}

int fx_tree_recursion(int a)
{
    return tree_count((int)((unsigned)a & 15u) + 1);
}

/* Recursive-descent evaluator over a fixed set of expressions. */
static const char *const exprs[4] = {
    "2+3*4", "(2+3)*4-5", "10-2*3+1", "((7+1)*(3+2))-6"
};
static const char *cursor;

static int parse_expr(void);
static int parse_term(void);
static int parse_factor(void);

static int parse_factor(void)
{
    if (*cursor == '(') {
        int v;

        cursor++;
        v = parse_expr();
        if (*cursor == ')')
            cursor++;
        return v;
    }
    {
        int v = 0;

        while (*cursor >= '0' && *cursor <= '9') {
            v = v * 10 + (*cursor - '0');
            cursor++;
        }
        return v;
    }
}

static int parse_term(void)
{
    int v = parse_factor();

    while (*cursor == '*') {
        cursor++;
        v = v * parse_factor();
    }
    return v;
}

static int parse_expr(void)
{
    int v = parse_term();

    while (*cursor == '+' || *cursor == '-') {
        char op = *cursor++;

        if (op == '+')
            v = v + parse_term();
        else
            v = v - parse_term();
    }
    return v;
}

int fx_recursive_descent(int a)
{
    cursor = exprs[(unsigned)a & 3u];
    return parse_expr() * 10 + (int)(cursor - exprs[(unsigned)a & 3u]);
}

static int hanoi_moves(int n, int from, int to, int aux, int *checksum)
{
    if (n == 0)
        return 0;
    {
        int left = hanoi_moves(n - 1, from, aux, to, checksum);

        *checksum = *checksum * 3 + from * 10 + to;
        return left + 1 + hanoi_moves(n - 1, aux, to, from, checksum);
    }
}

int fx_hanoi(int a)
{
    int checksum = 0;
    int moves = hanoi_moves((int)((unsigned)a & 7u) + 1, 0, 2, 1, &checksum);

    return moves * 1000 + (checksum & 0xFFFF);
}

static int gcd_rec(int a, int b)
{
    if (b == 0)
        return a;
    return gcd_rec(b, a % b);
}

int fx_gcd_rec(int a, int b)
{
    int x = (int)((unsigned)a & 0xFFFFu) + 1;
    int y = (int)((unsigned)b & 0xFFFFu) + 1;

    return gcd_rec(x, y) * 100 + (x % 97);
}

static int bsearch_rec(const int *v, int lo, int hi, int key)
{
    int mid;

    if (lo > hi)
        return -1;
    mid = lo + (hi - lo) / 2;
    if (v[mid] == key)
        return mid;
    if (v[mid] < key)
        return bsearch_rec(v, mid + 1, hi, key);
    return bsearch_rec(v, lo, mid - 1, key);
}

int fx_bsearch_rec(int a, int b)
{
    int v[24];
    int i;

    for (i = 0; i < 24; i++)
        v[i] = i * 3 + ((a >> (i & 7)) & 1);
    return bsearch_rec(v, 0, 23, v[(unsigned)b % 24u]) * 10
           + bsearch_rec(v, 0, 23, -5);
}

static int collatz_steps(int n, int depth)
{
    if (n == 1 || depth > 500)
        return depth;
    if ((n & 1) == 0)
        return collatz_steps(n / 2, depth + 1);
    return collatz_steps(n * 3 + 1, depth + 1);
}

int fx_collatz_rec(int a)
{
    int n = (int)((unsigned)a & 0x3FFu) + 1;

    return collatz_steps(n, 0) * 1000 + n;
}
