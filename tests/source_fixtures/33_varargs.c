/*
 * BINORYX source fixture 33: variadic functions.
 *
 * Integer-only varargs (no SSE varargs), so the fixture stays inside the
 * integer calling convention on both targets. Variadic helpers are called
 * with fixed arities so the harness vectors fully determine the result.
 */

#include <stdarg.h>

static int sum_ints(int n, ...)
{
    va_list ap;
    int acc = 0;
    int i;

    va_start(ap, n);
    for (i = 0; i < n; i++)
        acc = (int)((unsigned)acc + (unsigned)va_arg(ap, int));
    va_end(ap);
    return acc;
}

static int weighted_sum(int n, ...)
{
    va_list ap;
    int acc = 0;
    int i;

    va_start(ap, n);
    for (i = 0; i < n; i++)
        acc = (int)((unsigned)acc + (unsigned)(va_arg(ap, int) * (i + 1)));
    va_end(ap);
    return acc;
}

static int max_of(int n, ...)
{
    va_list ap;
    int best;
    int i;

    if (n <= 0)
        return 0;
    va_start(ap, n);
    best = va_arg(ap, int);
    for (i = 1; i < n; i++) {
        int v = va_arg(ap, int);

        if (v > best)
            best = v;
    }
    va_end(ap);
    return best;
}

int fx_varargs3(int a, int b, int c)
{
    return sum_ints(3, a, b, c);
}

int fx_varargs5(int a, int b, int c)
{
    return sum_ints(5, a, b, c, a + b, c - a);
}

int fx_varargs_empty(int a)
{
    return sum_ints(0) + (a & 0xFF);
}

int fx_varargs_weighted(int a, int b)
{
    return weighted_sum(4, a, b, a ^ b, a & b);
}

int fx_varargs_max(int a, int b, int c)
{
    return max_of(3, a, b, c) - max_of(2, a, b);
}

int fx_varargs_nested(int a, int b)
{
    return sum_ints(2, sum_ints(2, a, b), sum_ints(3, a, b, a - b));
}
