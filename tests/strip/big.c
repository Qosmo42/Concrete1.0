/* big.c — several non-inlined functions, used to measure function discovery on
 * fully stripped builds.
 *
 * Every function is `noinline` so the ground-truth symbol table has exactly one
 * entry per function at both -O0 and -O1, and none of them is folded away. The
 * file is deliberately libc-free (no printf): it is linked with -nostdlib so
 * the resulting object contains nothing but the code under test, which makes
 * "functions found vs functions real" a statement about this file and not about
 * whatever C runtime happened to be linked in.
 */
#include <stdint.h>

#define NOINLINE __attribute__((noinline, used))

NOINLINE long add3(long a, long b, long c) { return a + b + c; }

NOINLINE long poly(long x) { return 3 * x * x + 7 * x - 11; }

NOINLINE long is_even(long x) { return (x & 1) == 0; }

NOINLINE long clamp(long x, long lo, long hi) {
    if (x < lo) return lo;
    if (x > hi) return hi;
    return x;
}

NOINLINE long gcd(long a, long b) {
    while (b) { long t = a % b; a = b; b = t; }
    return a;
}

NOINLINE long sum_to(long n) {
    long s = 0;
    for (long i = 1; i <= n; ++i) s += i;
    return s;
}

NOINLINE long classify(long x) {
    switch (x) {
        case 0: return 10;
        case 1: return 21;
        case 2: return 32;
        case 3: return 43;
        case 4: return 54;
        case 5: return 65;
        default: return -1;
    }
}

NOINLINE long fib(long n) { return n < 2 ? n : fib(n - 1) + fib(n - 2); }

NOINLINE long checksum(const unsigned char* p, long n) {
    long h = 0;
    for (long i = 0; i < n; ++i) h = (h * 31 + p[i]) ^ (h >> 7);
    return h;
}

NOINLINE long rotl(long x, long k) { return (long)(((unsigned long)x << k) | ((unsigned long)x >> (64 - k))); }

NOINLINE long maxv(const long* v, long n) {
    long m = v[0];
    for (long i = 1; i < n; ++i) if (v[i] > m) m = v[i];
    return m;
}

NOINLINE long mixed(long a, long b) {
    long r = 0;
    while (a > 0) {
        if (a & 1) r += b; else r -= a;
        a >>= 1;
        b += 3;
    }
    return r;
}

static const unsigned char kData[8] = {1, 2, 3, 4, 5, 6, 7, 8};

int main(void) {
    long v[4] = {4, 9, 2, 7};
    long r = add3(1, 2, 3) + poly(5) + is_even(7) + clamp(12, 0, 9) + gcd(48, 18);
    r += sum_to(10) + classify(3) + fib(10) + checksum(kData, 8);
    r += rotl(1, 5) + maxv(v, 4) + mixed(37, 11);
    return (int)(r & 0x7f);
}
