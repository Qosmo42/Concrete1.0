/* prelude.c — functions discovery can only find the rizin way.
 *
 * Built with -fno-asynchronous-unwind-tables (no .eh_frame seeds) and fully
 * stripped, so each function below is recoverable by exactly one evidence
 * class:
 *   called_fn    a direct call target from the exported entry;
 *   table_fn     only a const function-pointer table in .rodata;
 *   orphan_fn    nothing references it at all — only its prologue prelude
 *                after alignment padding marks it (rizin `aap`);
 *   exported_fn  the sole .dynsym export, which must not suppress discovery
 *                of everything else (the stripped-Cython failure mode).
 * SPDX-License-Identifier: MIT
 */
#include <stdint.h>

#define NOINLINE __attribute__((noinline, used))

NOINLINE long called_fn(long x) {
    long a = x + 3;
    for (long i = 0; i < 5; ++i) a = a * 3 + i;
    return a;
}

NOINLINE long table_fn(long x) {
    long a = x ^ 0x5a5a;
    for (long i = 0; i < 7; ++i) a += (a << 1) ^ i;
    return a;
}

NOINLINE long orphan_fn(long x) {
    /* The call forces a real frame (stp x29,x30 / push rbp) on both targets;
       a leaf orphan would have no prologue for any prelude scan to find. */
    long a = x * x - 11;
    for (long i = 1; i < 9; ++i) a = (a >> 1) + i * 7;
    return a + called_fn(a);
}

typedef long (*fn_t)(long);
__attribute__((used)) static const fn_t kTable[1] = {table_fn};

__attribute__((visibility("default"))) long exported_fn(long x) {
    return called_fn(x) + kTable[0](x + 1);
}
