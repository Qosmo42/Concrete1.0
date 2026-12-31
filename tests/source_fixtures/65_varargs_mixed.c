/*
 * BINORYX source fixture 65: mixed-type varargs.
 *
 * Unlike 33 (integer-only), these pass doubles and long longs through
 * varargs, mix types under a format mask, and use va_copy. FP varargs are
 * a known weak spot on x86-64; this fixture measures exactly that.
 */

#include <stdarg.h>

static double sum_doubles(int n, ...)
{
    va_list ap;
    double acc = 0.0;
    int i;

    va_start(ap, n);
    for (i = 0; i < n; i++)
        acc += va_arg(ap, double);
    va_end(ap);
    return acc;
}

int fx_varargs_double(int a, int b)
{
    double s = sum_doubles(3, (double)(a & 0xFF) * 0.5,
                           (double)(b & 0xFF) * 0.25, 1.5);

    return (int)(s * 100.0);
}

int fx_varargs_double5(int a)
{
    double s = sum_doubles(5, 1.0, 2.0, (double)(a & 0xF), 0.5, 0.25);

    return (int)(s * 1000.0) + (a & 0xFF);
}

static long long sum_ll(int n, ...)
{
    va_list ap;
    long long acc = 0;
    int i;

    va_start(ap, n);
    for (i = 0; i < n; i++)
        acc += va_arg(ap, long long);
    va_end(ap);
    return acc;
}

int fx_varargs_ll(int a, int b)
{
    long long s = sum_ll(3, (long long)(a & 0xFFFF) * 1000000LL,
                         (long long)(b & 0xFFFF), 123456789LL);

    return (int)(s >> 16) ^ (int)s;
}

/* Format-mask driven: bit i set means argument i is a double, clear means
 * int. The caller below uses the fixed pattern int,double,int,double. */
static int mixed_sum(unsigned mask, int n, ...)
{
    va_list ap;
    double dacc = 0.0;
    long long iacc = 0;
    int i;

    va_start(ap, n);
    for (i = 0; i < n; i++) {
        if (mask & (1u << i))
            dacc += va_arg(ap, double);
        else
            iacc += va_arg(ap, int);
    }
    va_end(ap);
    return (int)(dacc * 100.0) + (int)iacc;
}

int fx_varargs_mixed(int a, int b)
{
    return mixed_sum(0xAu, 4, a & 0xFF, (double)(b & 0xFF) * 0.5,
                     b & 0xFF, 2.25);
}

static int sum_twice_va(int n, ...)
{
    va_list ap;
    va_list copy;
    int acc1 = 0;
    int acc2 = 0;
    int i;

    va_start(ap, n);
    va_copy(copy, ap);
    for (i = 0; i < n; i++)
        acc1 += va_arg(ap, int);
    for (i = 0; i < n; i++)
        acc2 += va_arg(copy, int) * (i + 1);
    va_end(copy);
    va_end(ap);
    return acc1 * 1000 + acc2;
}

int fx_varargs_copy(int a, int b)
{
    return sum_twice_va(4, a & 0xFF, b & 0xFF, (a ^ b) & 0xFF, 7);
}

static double weighted_doubles(double scale, int n, ...)
{
    va_list ap;
    double acc = 0.0;
    int i;

    va_start(ap, n);
    for (i = 0; i < n; i++)
        acc += va_arg(ap, double) * (double)(i + 1);
    va_end(ap);
    return acc * scale;
}

int fx_varargs_fp_first(int a, int b)
{
    double s = weighted_doubles(0.5, 3, (double)(a & 0xFF),
                                (double)(b & 0xFF) * 0.25, 4.0);

    return (int)(s * 10.0);
}
