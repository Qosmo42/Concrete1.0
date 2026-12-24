// start / end of the shared library: what crtbegin does in the official build (DT_INIT runs the constructors, __cxa_atexit's list at the end)
typedef void (*Fn)();
extern "C" {
extern Fn __init_array_start[] __attribute__((visibility("hidden"))), __init_array_end[] __attribute__((visibility("hidden")));
void __cxa_finalize(void *) __attribute__((weak));
__attribute__((visibility("hidden"))) void *__dso_handle = &__dso_handle;
void _init() { for (Fn *f = __init_array_start; f != __init_array_end; ++f) (*f)(); }
void _fini() { if (__cxa_finalize) __cxa_finalize(&__dso_handle); }
// 64 bit division (gcc's libgcc has it; the car's libraries do not export it)
__attribute__((visibility("hidden"))) unsigned long long __udivdi3(unsigned long long a, unsigned long long b) {
    unsigned long long q = 0, r = 0;
    for (int i = 63; i >= 0; --i) { r = r << 1 | ((a >> i) & 1); if (r >= b) { r -= b; q |= 1ull << i; } }
    return q;
}
__attribute__((visibility("hidden"))) long long __divdi3(long long a, long long b) {
    const unsigned long long q = __udivdi3(a < 0 ? 0ull - a : a, b < 0 ? 0ull - b : b);
    return (a < 0) != (b < 0) ? (long long)(0ull - q) : (long long)q;
}
}
