/* Straight-line computations that should fold into single expressions. */
int fx_poly(int x) { return 3 * x * x + 2 * x + 1; }
int fx_shift_add(int a) { return (a << 4) + (a >> 2); }
int fx_mask(int a) { return a & 0xff; }
int fx_byteswap(int a) {
    return ((a & 0xff) << 24) | ((a & 0xff00) << 8) | ((a >> 8) & 0xff00) | ((a >> 24) & 0xff);
}
