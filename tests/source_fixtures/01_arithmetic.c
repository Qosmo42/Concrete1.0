/* Integer arithmetic: the minimal semantic baseline. */
int fx_add(int a, int b) { return a + b; }
int fx_sub(int a, int b) { return a - b; }
int fx_mul(int a, int b) { return a * b; }
int fx_mix(int a, int b) { return a * 3 + b * 7 - 11; }
int fx_neg(int a) { return -a; }
int fx_chain(int a, int b) { return (a + b) * (a - b); }
