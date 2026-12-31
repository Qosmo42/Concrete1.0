/* BINORYX acceptance-harness differential driver.
 * SPDX-License-Identifier: MIT
 *
 *   driver <shared-object> <function>
 *
 * dlopens the object, resolves <function> as long (*)(long,long,long)
 * and prints its result for every deterministic input vector, one per
 * line. The runner executes it in its own process per (object,
 * function) so a crash or hang in either the original or the
 * reconstruction is isolated and reported, never fatal to the harness.
 * Exit codes: 0 ok, 2 usage, 3 dlopen/dlsym failure.
 */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdio.h>
#include <stdlib.h>

typedef long (*fx_fn)(long, long, long);

static const long kInputs[][3] = {
    {0, 0, 0},       {1, 1, 1},       {2, 3, 4},       {7, 7, 7},
    {10, 20, 30},    {-1, 2, -3},     {-100, 100, 5},  {1000, 3, 7},
    {123456, 654321, 9}, {255, 256, 8}, {65535, 65536, 16},
    {-2147483647L, 2147483647L, 0},   {42, -17, 99},  {31337, 2718, 161},
};

int main(int argc, char **argv)
{
    if (argc != 3) {
        fprintf(stderr, "usage: driver <shared-object> <function>\n");
        return 2;
    }
    void *handle = dlopen(argv[1], RTLD_LAZY | RTLD_LOCAL);
    if (!handle) {
        fprintf(stderr, "dlopen: %s\n", dlerror());
        return 3;
    }
    dlerror();
    fx_fn fn = (fx_fn)dlsym(handle, argv[2]);
    const char *err = dlerror();
    if (err || !fn) {
        fprintf(stderr, "dlsym: %s\n", err ? err : "null symbol");
        return 3;
    }
    size_t n = sizeof(kInputs) / sizeof(kInputs[0]);
    for (size_t i = 0; i < n; i++) {
        long result = fn(kInputs[i][0], kInputs[i][1], kInputs[i][2]);
        printf("%ld\n", result);
        fflush(stdout);
    }
    return 0;
}
