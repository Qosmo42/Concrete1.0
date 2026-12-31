/* Multiply-accumulate forms: madd / msub / umaddl / smaddl / umull / smull. */
unsigned fx_madd(unsigned a, unsigned b, unsigned c) { return a * b + c; }
unsigned fx_msub(unsigned a, unsigned b, unsigned c) { return c - a * b; }
unsigned long fx_umaddl(unsigned a, unsigned b, unsigned long c) {
    return (unsigned long)a * (unsigned long)b + c;
}
long fx_smaddl(int a, int b, long c) { return (long)a * (long)b + c; }
unsigned long fx_umull_w(unsigned a, unsigned b) { return (unsigned long)a * (unsigned long)b; }
long fx_smull_w(int a, int b) { return (long)a * (long)b; }
unsigned long fx_umulh(unsigned long a, unsigned long b) {
    return (unsigned long)(((unsigned __int128)a * b) >> 64);
}
long fx_smulh(long a, long b) { return (long)(((__int128)a * b) >> 64); }
