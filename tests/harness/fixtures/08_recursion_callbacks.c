/* Harness fixture: recursion, mutual recursion, callbacks, variadic helper. */
#include <stdarg.h>

typedef long (*transform_fn)(long);

static long fib(long n)
{
    if (n < 2)
        return n;
    return fib(n - 1) + fib(n - 2);
}

static long is_even_rec(long n);
static long is_odd_rec(long n)
{
    if (n == 0)
        return 0;
    return is_even_rec(n - 1);
}
static long is_even_rec(long n)
{
    if (n == 0)
        return 1;
    return is_odd_rec(n - 1);
}

static long sum_variadic(int count, ...)
{
    va_list ap;
    va_start(ap, count);
    long acc = 0;
    for (int i = 0; i < count; i++)
        acc += va_arg(ap, int);
    va_end(ap);
    return acc;
}

static long apply_twice(transform_fn fn, long value)
{
    return fn(fn(value));
}

static long triple(long x) { return x * 3 + 1; }
static long negate_shift(long x) { return -(x << 2) + 5; }

long fx_recursion(long a, long b, long c)
{
    long n = (a & 15) + 1;
    long acc = fib(n);
    acc += is_even_rec(b & 31) * 100 + is_odd_rec(c & 31) * 10;
    acc += sum_variadic(4, (int)(a & 0xff), (int)(b & 0xff),
                        (int)(c & 0xff), 7);
    return acc;
}

long fx_callbacks(long a, long b, long c)
{
    transform_fn fn = (a & 1) ? triple : negate_shift;
    long value = apply_twice(fn, b & 0xfff);
    return value + apply_twice(triple, c & 0xff);
}
