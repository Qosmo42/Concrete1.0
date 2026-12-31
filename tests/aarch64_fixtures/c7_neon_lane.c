/* NEON lane constructs that the AArch64 lifter models through a helper call.
 *
 * One function per instruction, pinned with inline asm so the compiler cannot
 * scalarise it. The inputs are moved into the vector register file through the
 * general registers (`fmov d0, x` / `mov v0.d[1], x`) rather than through a
 * stack buffer, so the fixture tests the lane semantics and not the separate
 * stack-buffer recovery gap. Each function returns the xor of both halves of the
 * result register, so a wrong mask or a wrong lane order in either half fails.
 *
 * The execution driver in tests/run_aarch64_exec.py runs this file against the
 * reconstructed C under qemu-aarch64-static: it is the executable specification
 * of the lane helpers.
 */
typedef unsigned long u64;

/* v0 = { a, b } */
#define IN2                                                                    \
    "fmov d0, %1\n\t"                                                          \
    "mov v0.d[1], %2\n\t"
/* v1 = { c, d } */
#define IN3(c_, d_)                                                            \
    "fmov d1, " c_ "\n\t"                                                      \
    "mov v1.d[1], " d_ "\n\t"
#define OUT                                                                    \
    "mov x9, v0.d[0]\n\t"                                                      \
    "mov x10, v0.d[1]\n\t"                                                     \
    "eor %0, x9, x10\n\t"

#define FN2(name, body)                                                        \
    unsigned long name(unsigned long a, unsigned long b) {                     \
        unsigned long r;                                                       \
        __asm__ volatile(IN2 body OUT                                           \
                         : "=&r"(r) : "r"(a), "r"(b)                            \
                         : "x9", "x10", "v0", "v1", "v2", "v3", "v4", "v5");    \
        return r;                                                              \
    }

#define IN2B  "fmov d0, %1\n\t" "mov v0.d[1], %2\n\t"
#define IN1B  "fmov d1, %3\n\t" "mov v1.d[1], %4\n\t"

#define FN4(name, body)                                                        \
    unsigned long name(unsigned long a, unsigned long b) {                     \
        unsigned long r;                                                       \
        unsigned long c = a ^ 0x5555555555555555ull;                           \
        unsigned long d = b + 0x1111111111111111ull;                           \
        __asm__ volatile(IN2B IN1B body OUT                                     \
                         : "=&r"(r) : "r"(a), "r"(b), "r"(c), "r"(d)            \
                         : "x9", "x10", "v0", "v1", "v2", "v3", "v4", "v5");    \
        return r;                                                              \
    }

/* ---- neg -------------------------------------------------------------- */
FN2(fx_neon_neg4s, "neg v0.4s, v0.4s\n\t")
FN2(fx_neon_neg16b, "neg v0.16b, v0.16b\n\t")
/* ---- ext: the 16-byte shift across the two halves --------------------- */
FN2(fx_neon_ext4, "ext v0.16b, v0.16b, v0.16b, #4\n\t")
FN2(fx_neon_ext8, "ext v0.16b, v0.16b, v0.16b, #8\n\t")
FN2(fx_neon_ext12, "ext v0.16b, v0.16b, v0.16b, #12\n\t")
/* ---- per-lane variable shift ----------------------------------------- */
FN2(fx_neon_ushl4s,
    "fmov d1, %1\n\t" "mov v1.d[1], %2\n\t" "ushl v0.4s, v0.4s, v1.4s\n\t")
/* ---- reverse and popcount -------------------------------------------- */
FN2(fx_neon_rev64_4s, "rev64 v0.4s, v0.4s\n\t")
FN2(fx_neon_rev64_8h, "rev64 v0.8h, v0.8h\n\t")
FN2(fx_neon_cnt16b, "cnt v0.16b, v0.16b\n\t")
/* ---- bitwise select and replicated immediates ------------------------ */
FN4(fx_neon_bsl, "bsl v0.16b, v1.16b, v0.16b\n\t")
FN2(fx_neon_orr_imm, "orr v0.4s, #0x8\n\t")
/* ---- immediate lane shifts ------------------------------------------- */
FN2(fx_neon_shl4s, "shl v0.4s, v0.4s, #0x10\n\t")
FN2(fx_neon_ushr4s, "ushr v0.4s, v0.4s, #0xd\n\t")
FN2(fx_neon_sshr8h, "sshr v0.8h, v0.8h, #3\n\t")
/* ---- multiply-accumulate: the destination is an input ----------------- */
FN2(fx_neon_mla4s, "fmov d1, %1\n\t" "mov v1.d[1], %2\n\t" "mla v0.4s, v1.4s, v1.4s\n\t")
/* ---- narrow ---------------------------------------------------------- */
FN2(fx_neon_xtn, "xtn v0.4h, v0.4s\n\t")
FN2(fx_neon_shrn, "shrn v0.2s, v0.2d, #0x20\n\t")
FN2(fx_neon_usra,
    "fmov d1, %1\n\t" "mov v1.d[1], %2\n\t" "usra v0.4s, v1.4s, #4\n\t")
/* ---- interleave family ----------------------------------------------- */
FN4(fx_neon_zip1, "zip1 v0.4s, v0.4s, v1.4s\n\t")
FN4(fx_neon_zip2, "zip2 v0.4s, v0.4s, v1.4s\n\t")
FN4(fx_neon_zip2_2d, "zip2 v0.2d, v0.2d, v1.2d\n\t")
FN4(fx_neon_trn1, "trn1 v0.4s, v0.4s, v1.4s\n\t")
FN4(fx_neon_trn2, "trn2 v0.4s, v0.4s, v1.4s\n\t")
FN4(fx_neon_uzp1, "uzp1 v0.4s, v0.4s, v1.4s\n\t")
FN4(fx_neon_uzp2, "uzp2 v0.4s, v0.4s, v1.4s\n\t")
FN4(fx_neon_uzp1_8h, "uzp1 v0.8h, v0.8h, v1.8h\n\t")
/* ---- widening add and widening multiply ------------------------------ */
FN4(fx_neon_uaddw, "uaddw v0.4s, v0.4s, v1.4h\n\t")
FN4(fx_neon_uaddw2, "uaddw2 v0.4s, v0.4s, v1.8h\n\t")
FN4(fx_neon_umull, "umull v0.8h, v0.8b, v1.8b\n\t")
FN4(fx_neon_smull, "smull v0.4s, v0.4h, v1.4h\n\t")
FN4(fx_neon_umull2, "umull2 v0.4s, v0.8h, v1.8h\n\t")
FN4(fx_neon_ushll2, "ushll2 v0.8h, v1.16b, #0\n\t")
/* ---- register moves with a lane index -------------------------------- */
FN2(fx_neon_movi_d, "movi d0, #0x00ffff0000ffff\n\t")
FN2(fx_neon_ins_lane, "mov v0.s[1], w1\n\t")
FN2(fx_neon_dup_lane, "dup v0.4s, v0.s[1]\n\t")

/* ---- table lookup, single-lane access: the table lives in a global --- */
static unsigned long g_tbl[8] = {
    0x0123456789abcdefull, 0xfedcba9876543210ull, 0x00ff00ff00ff00ffull,
    0xff00ff00ff00ff00ull, 0x1111222233334444ull, 0xaaaabbbbccccdddduLL,
    0x5a5a5a5a5a5a5a5aull, 0xa5a5a5a5a5a5a5a5ull,
};

unsigned long fx_neon_tbl4(unsigned long a, unsigned long b) {
    unsigned long r;
    unsigned long idx0 = a & 0x3f3f3f3f3f3f3f3full;
    unsigned long idx1 = b | 0x4040404040404040ull;
    __asm__ volatile("fmov d5, %1\n\t" "mov v5.d[1], %2\n\t"
                     "ldr q1, [%3]\n\t" "ldr q2, [%3, #16]\n\t"
                     "ldr q3, [%3, #32]\n\t" "ldr q4, [%3, #48]\n\t"
                     "tbl v0.16b, {v1.16b, v2.16b, v3.16b, v4.16b}, v5.16b\n\t"
                     "mov x9, v0.d[0]\n\t" "mov x10, v0.d[1]\n\t"
                     "eor %0, x9, x10\n\t"
                     : "=&r"(r) : "r"(idx0), "r"(idx1), "r"(g_tbl)
                     : "x9", "x10", "v0", "v1", "v2", "v3", "v4", "v5", "memory");
    return r;
}
unsigned long fx_neon_tbl2(unsigned long a, unsigned long b) {
    unsigned long r;
    unsigned long idx0 = a & 0x3f3f3f3f3f3f3f3full;
    unsigned long idx1 = b | 0x4040404040404040ull;
    __asm__ volatile("fmov d5, %1\n\t" "mov v5.d[1], %2\n\t"
                     "ldr q1, [%3]\n\t" "ldr q2, [%3, #16]\n\t"
                     "tbl v0.16b, {v1.16b, v2.16b}, v5.16b\n\t"
                     "mov x9, v0.d[0]\n\t" "mov x10, v0.d[1]\n\t"
                     "eor %0, x9, x10\n\t"
                     : "=&r"(r) : "r"(idx0), "r"(idx1), "r"(g_tbl)
                     : "x9", "x10", "v0", "v1", "v2", "v5", "memory");
    return r;
}
unsigned long fx_neon_ld1_lane(unsigned long a, unsigned long b) {
    unsigned long r;
    __asm__ volatile("fmov d0, %1\n\t" "mov v0.d[1], %2\n\t"
                     "ld1 {v0.s}[2], [%3]\n\t"
                     "mov x9, v0.d[0]\n\t" "mov x10, v0.d[1]\n\t"
                     "eor %0, x9, x10\n\t"
                     : "=&r"(r) : "r"(a), "r"(b), "r"(g_tbl)
                     : "x9", "x10", "v0", "memory");
    return r;
}
unsigned long fx_neon_st1_lane(unsigned long a, unsigned long b) {
    unsigned long r;
    unsigned long keep = g_tbl[6];
    __asm__ volatile("fmov d0, %1\n\t" "mov v0.d[1], %2\n\t"
                     "st1 {v0.s}[2], [%3]\n\t"
                     "ldr x9, [%3]\n\t"
                     "mov %0, x9\n\t"
                     : "=&r"(r) : "r"(a), "r"(b), "r"(g_tbl + 6)
                     : "x9", "v0", "memory");
    return r + keep;
}
/* ---- bit counting on the general registers ---------------------------- */
unsigned long fx_clz_w(unsigned long a) {
    unsigned long r;
    __asm__ volatile("clz w9, w0\n\t" "mov %0, x9\n\t" : "=&r"(r) : "r"(a) : "x9");
    return r;
}
unsigned long fx_clz_x(unsigned long a) {
    unsigned long r;
    __asm__ volatile("clz x9, x0\n\t" "mov %0, x9\n\t" : "=&r"(r) : "r"(a) : "x9");
    return r;
}
unsigned long fx_cls_w(unsigned long a) {
    unsigned long r;
    __asm__ volatile("cls w9, w0\n\t" "mov %0, x9\n\t" : "=&r"(r) : "r"(a) : "x9");
    return r;
}
unsigned long fx_cls_x(unsigned long a) {
    unsigned long r;
    __asm__ volatile("cls x9, x0\n\t" "mov %0, x9\n\t" : "=&r"(r) : "r"(a) : "x9");
    return r;
}
unsigned long fx_rbit_x(unsigned long a) {
    unsigned long r;
    __asm__ volatile("rbit x9, x0\n\t" "mov %0, x9\n\t" : "=&r"(r) : "r"(a) : "x9");
    return r;
}
unsigned long fx_rbit_w(unsigned long a) {
    unsigned long r;
    __asm__ volatile("rbit w9, w0\n\t" "mov %0, x9\n\t" : "=&r"(r) : "r"(a) : "x9");
    return r;
}
