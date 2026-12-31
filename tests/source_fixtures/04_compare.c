/* Comparison-driven conditionals. */
int fx_max(int a, int b) { return a > b ? a : b; }
int fx_min(int a, int b) { return a < b ? a : b; }
int fx_sign(int a) { return a > 0 ? 1 : (a < 0 ? -1 : 0); }
unsigned fx_umax(unsigned a, unsigned b) { return a > b ? a : b; }
int fx_abs(int a) { return a < 0 ? -a : a; }
