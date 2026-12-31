/* PE32+ EXE fixture with a real CRT: imports, .pdata function discovery and
 * IAT call naming are measured on this image by run_pe_tests.py.
 * SPDX-License-Identifier: MIT */
#include <stdio.h>
#include <string.h>

static int sq(int x) { return x * x; }
int main(int argc, char **argv) {
    int s = 0;
    for (int i = 1; i < argc; i++) s += sq((int)strlen(argv[i]));
    printf("%d\n", s);
    return s & 1;
}
