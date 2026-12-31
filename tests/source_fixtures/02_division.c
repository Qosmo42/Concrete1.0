/* Signed and unsigned division and remainder. */
int fx_div(int a, int b) { if (b == 0) return 0; return a / b; }
int fx_mod(int a, int b) { if (b == 0) return 0; return a % b; }
unsigned fx_udiv(unsigned a, unsigned b) { if (b == 0) return 0; return a / b; }
unsigned fx_umod(unsigned a, unsigned b) { if (b == 0) return 0; return a % b; }
