/* PE fixture: exported functions with known behaviour, built as PE32+
 * (x86_64-windows-gnu) and PE32 (x86-windows-gnu) by run_pe_tests.py.
 * SPDX-License-Identifier: MIT */
__declspec(dllexport) int add2(int a, int b) { return a + b; }
__declspec(dllexport) int fib(int n) {
    int a = 0, b = 1;
    for (int i = 0; i < n; i++) {
        int t = a + b;
        a = b;
        b = t;
    }
    return a;
}
__declspec(dllexport) int clamp_sum(int *a, int n) {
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
__declspec(dllexport) int use_helper(int x) { return helper(x) + helper(x + 1); }
int counter = 7;
__declspec(dllexport) int bump(void) { return ++counter; }
