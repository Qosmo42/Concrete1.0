/* Entry point for the -nostdlib PE fixture DLLs, so the image carries only
 * the fixture's own code (plus .pdata) and no CRT.
 * SPDX-License-Identifier: MIT */
int __stdcall DllMainCRTStartup(void *h, unsigned r, void *p) {
    (void)h;
    (void)r;
    (void)p;
    return 1;
}
