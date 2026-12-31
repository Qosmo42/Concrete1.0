/* 64-bit integer arithmetic. */
long fx_add64(long a, long b) { return a + b; }
long fx_mul64(long a, long b) { return a * b; }
long fx_shl64(long a, long n) { return a << (n & 63); }
unsigned long fx_mask64(unsigned long a) { return a & 0xffffffff00000000UL; }
