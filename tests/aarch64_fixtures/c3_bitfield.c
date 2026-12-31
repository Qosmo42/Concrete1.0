/* Bitfield extract / insert, including the edge widths (1 bit, a whole
 * register, lsb 0 and the top bit). */
unsigned fx_ubfx_mid(unsigned a) { return (a >> 5) & 0x3f; }
int fx_sbfx_mid(int a) { return (a << 3) >> 26; }
unsigned fx_bfi_mid(unsigned a, unsigned b) { return (a & ~0x3f0u) | ((b << 4) & 0x3f0u); }
unsigned fx_bfxil_mid(unsigned a, unsigned b) { return (a & ~0x3fu) | ((b >> 4) & 0x3fu); }
unsigned fx_ubfx_one(unsigned a) { return (a >> 31) & 1; }
unsigned fx_ubfx_lowbit(unsigned a) { return a & 1; }
unsigned long fx_sbfx_w63(long a) { return (unsigned long)((a << 1) >> 1); }
unsigned long fx_bfi_w64(unsigned long a, unsigned long b) { return (a & 1) | (b & ~1ul); }
unsigned fx_ubfiz(unsigned a) { return (a & 0x1f) << 27; }
long fx_sbfiz(int a) { return ((long)(a & 0x7f) << 40) >> 40; }
unsigned fx_sbfx_byte(int a) { return (unsigned)(signed char)a; }
