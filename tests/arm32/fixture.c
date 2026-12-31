/* ARM32 fixture: known-behaviour functions, built as A32
 * (arm-linux-gnueabihf) and Thumb (thumb-linux-gnueabihf) by
 * run_arm32_tests.py. Scalar code only (-fno-vectorize): NEON/VFP lifting
 * is a named limit of the ARM32 lifter.
 * SPDX-License-Identifier: MIT */
int add2(int a, int b) { return a + b; }
int fib(int n) {
    int a = 0, b = 1;
    for (int i = 0; i < n; i++) {
        int t = a + b;
        a = b;
        b = t;
    }
    return a;
}
int clamp_sum(int *a, int n) {
    int s = 0;
    for (int i = 0; i < n; i++) {
        int v = a[i];
        if (v < 0) v = 0;
        if (v > 100) v = 100;
        s += v;
    }
    return s;
}
static int helper(int x) { return x * 3 + 1; }
int use_helper(int x) { return helper(x) + helper(x + 1); }
int counter = 7;
int bump(void) { return ++counter; }
int gcd(int a, int b) {
    while (b) {
        int t = a % b;
        a = b;
        b = t;
    }
    return a;
}
unsigned umulhi(unsigned a, unsigned b) {
    return (unsigned)(((unsigned long long)a * b) >> 32);
}
int sel_max(int a, int b) { return a > b ? a : b; }
