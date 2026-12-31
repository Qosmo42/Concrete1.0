/* PE32 fixture: the 32-bit Windows calling conventions and return shapes,
 * built as x86-windows-gnu by run_pe_tests.py and differentially executed
 * (reconstruction recompiled for x86-linux-gnu under qemu-i386).
 * SPDX-License-Identifier: MIT */

/* stdcall: callee pops 12 bytes; export name is decorated std_sum3@12. */
__declspec(dllexport) int __stdcall std_sum3(int a, int b, int c) {
    return a + b + c;
}
/* fastcall: ecx, edx, then one stack argument; export @fast_mul@12. */
__declspec(dllexport) int __fastcall fast_mul(int a, int b, int c) {
    return a * b + c;
}
/* cdecl with six stack arguments. */
__declspec(dllexport) int cdecl6(int a, int b, int c, int d, int e, int f) {
    return a + 2 * b + 3 * c + 4 * d + 5 * e + 6 * f;
}
/* 64-bit return in edx:eax, 64-bit arguments as slot pairs. */
__declspec(dllexport) long long make64(int hi, int lo) {
    return ((long long)hi << 32) | (unsigned int)lo;
}
__declspec(dllexport) long long add64(long long a, long long b) {
    return a + b;
}
__declspec(dllexport) long long mul64(long long a, long long b) {
    return a * b;
}
/* Callers, one per convention, so call-site argument assembly is measured
 * as well as the callees. */
__declspec(dllexport) int call_std(int x) { return std_sum3(x, x + 1, x + 2); }
__declspec(dllexport) int call_fast(int x) { return fast_mul(x, 3, 7); }
__declspec(dllexport) int call_cdecl(int x) {
    return cdecl6(x, x + 1, x + 2, x + 3, x + 4, x + 5);
}
/* Recursion and a jump-table switch. */
__declspec(dllexport) int fact(int n) {
    return n <= 1 ? 1 : n * fact(n - 1);
}
__declspec(dllexport) int sw(int n) {
    switch (n) {
        case 0: return 10;
        case 1: return 20;
        case 2: return 35;
        case 3: return 47;
        case 4: return 59;
        case 5: return 71;
        default: return -1;
    }
}
/* Byte loop over a pointer argument, globals, and a string literal. */
__declspec(dllexport) int sum_bytes(const unsigned char *p, int n) {
    int s = 0;
    for (int i = 0; i < n; i++) s += p[i];
    return s;
}
static int table[4] = {5, 10, 15, 20};
__declspec(dllexport) int table_at(int i) {
    if (i < 0 || i > 3) return -1;
    return table[i];
}
__declspec(dllexport) const char *greeting(void) { return "pe32-ok"; }
/* Indirect call through a function-pointer argument. */
__declspec(dllexport) int apply(int (*f)(int), int x) { return f(x) + 1; }
static int twice(int x) { return 2 * x; }
__declspec(dllexport) int apply_twice(int x) { return apply(twice, x); }
/* x87 double argument/return (the 32-bit Windows FP ABI) and SSE scalar. */
__declspec(dllexport) double dadd(double a, double b) { return a + b; }
__declspec(dllexport) double dscale(double a, int n) { return a * n; }
__declspec(dllexport) float fadd(float a, float b) { return a + b; }
/* 64-bit division helper territory: unsigned/signed div and mod. */
__declspec(dllexport) unsigned udivmod(unsigned a, unsigned b, unsigned *r) {
    *r = a % b;
    return a / b;
}
__declspec(dllexport) int sdivmod(int a, int b, int *r) {
    *r = a % b;
    return a / b;
}
