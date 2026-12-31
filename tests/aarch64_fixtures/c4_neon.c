/* NEON integer: movi / add v / eor v / dup / ldr q / str q, plus the vector-lane
 * extract that carries a result back to a general register. Every function takes
 * and returns scalars, so the execution driver can call it and compare bit for
 * bit; the inline asm pins the single instruction the compiler would otherwise
 * scalarise. */
typedef unsigned v4u __attribute__((vector_size(16)));
typedef unsigned char v16b __attribute__((vector_size(16)));

unsigned long fx_neon_add4s(unsigned long a, unsigned long b) {
    volatile unsigned long in0[2], in1[2], out[2];
    v4u x, y, z;
    in0[0] = a + 1; in0[1] = a ^ 0x5a5a5a5a;
    in1[0] = b + 3; in1[1] = b ^ 0x12345678;
    __builtin_memcpy((void *)&x, (const void *)in0, 16);
    __builtin_memcpy((void *)&y, (const void *)in1, 16);
    z = x + y;
    __builtin_memcpy((void *)out, (const void *)&z, 16);
    return out[0] ^ out[1];
}
unsigned long fx_neon_eor16b(unsigned long a, unsigned long b) {
    volatile unsigned long in0[2], in1[2], out[2];
    v4u x, y, z;
    in0[0] = a + 1; in0[1] = b + 2;
    in1[0] = b + 3; in1[1] = a + 4;
    __builtin_memcpy((void *)&x, (const void *)in0, 16);
    __builtin_memcpy((void *)&y, (const void *)in1, 16);
    z = x ^ y;
    __builtin_memcpy((void *)out, (const void *)&z, 16);
    return out[0] ^ out[1];
}
unsigned long fx_neon_roundtrip(unsigned long a, unsigned long b) {
    volatile unsigned long in[2], out[2];
    v4u x;
    in[0] = a + 5; in[1] = b + 6;
    __builtin_memcpy((void *)&x, (const void *)in, 16);
    __builtin_memcpy((void *)out, (const void *)&x, 16);
    return out[0] ^ out[1];
}
/* movi with a byte pattern, then read the low lane back through a general
 * register (movi v0.4s, #1 ; mov x0, v0.d[0]). */
unsigned long fx_neon_movi4s(unsigned long a) {
    unsigned long r;
    __asm__ volatile("movi v0.4s, #1\n\t"
                     "mov %0, v0.d[0]\n\t" : "=r"(r) : : "v0");
    return r + a;
}
/* movi with an element shift: every 16-bit lane becomes 0x0100. */
unsigned long fx_neon_movi8h(unsigned long a) {
    unsigned long r;
    __asm__ volatile("movi v0.8h, #1, lsl #8\n\t"
                     "mov %0, v0.d[1]\n\t" : "=r"(r) : : "v0");
    return r ^ a;
}
/* dup v0.16b, w0 then read two lanes back. */
unsigned long fx_neon_dup16b(unsigned long a) {
    unsigned long lo, hi;
    __asm__ volatile("dup v0.16b, %w2\n\t"
                     "mov %0, v0.d[0]\n\t"
                     "mov %1, v0.d[1]\n\t" : "=r"(lo), "=r"(hi) : "r"(a) : "v0");
    return lo ^ hi;
}
