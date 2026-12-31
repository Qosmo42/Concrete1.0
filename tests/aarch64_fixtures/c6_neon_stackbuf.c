/* KNOWN GAP: a vector loaded from a stack buffer that was written with computed
 * values is mis-reconstructed. The lifter produces the right binoryx_vadd calls, but
 * the store into the buffer is dropped by the recovery stage, so the load reads
 * an uninitialised local. Kept as an executable reproducer of that gap; see
 * ARM64B.md. */
typedef unsigned long u64;

/* add v.8h and add v.16b on a pair of 128-bit values held in memory. */
unsigned long fx_neon_add8h(unsigned long a, unsigned long b) {
    unsigned long r;
    volatile unsigned long in[2];
    in[0] = a + 7; in[1] = b + 8;
    __asm__ volatile("ldr q0, [%1]\n\t"
                     "ldr q1, [%1]\n\t"
                     "add v0.8h, v0.8h, v1.8h\n\t"
                     "mov %0, v0.d[0]\n\t"
                     : "=r"(r) : "r"(in) : "v0", "v1", "memory");
    return r;
}
unsigned long fx_neon_add16b(unsigned long a, unsigned long b) {
    unsigned long r;
    volatile unsigned long in[2];
    in[0] = a + 9; in[1] = b + 10;
    __asm__ volatile("ldr q0, [%1]\n\t"
                     "ldr q1, [%1]\n\t"
                     "add v0.16b, v0.16b, v1.16b\n\t"
                     "mov %0, v0.d[1]\n\t"
                     : "=r"(r) : "r"(in) : "v0", "v1", "memory");
    return r;
}
