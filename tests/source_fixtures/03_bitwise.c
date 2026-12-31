/* Bitwise operations and shifts. */
int fx_and(int a, int b) { return a & b; }
int fx_or(int a, int b) { return a | b; }
int fx_xor(int a, int b) { return a ^ b; }
int fx_not(int a) { return ~a; }
int fx_shl(int a, int n) { return a << (n & 31); }
int fx_shr(int a, int n) { return a >> (n & 31); }
unsigned fx_lshr(unsigned a, unsigned n) { return a >> (n & 31); }
