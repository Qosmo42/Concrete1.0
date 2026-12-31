/* Local variables of different widths and signedness. */
int fx_bytes(int a) {
    signed char c = (signed char)a;
    short s = (short)(a >> 8);
    return c + s;
}
unsigned fx_truncate(unsigned a) { return (unsigned char)a; }
long fx_widen(int a) { return (long)a * 1000L; }
int fx_swap(int a, int b) {
    int t = a;
    a = b;
    b = t;
    return a - b;
}
