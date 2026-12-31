/* Android arm64-v8a prologue hints: PACIA/AUTIA and BTI must be transparent to
 * the value flow. The inline asm is the whole point of the fixture. */
unsigned long fx_pacia(unsigned long a, unsigned long b) {
    __asm__ volatile("bti c");
    __asm__ volatile("paciasp");
    unsigned long r = a * 3 + b;
    __asm__ volatile("autiasp");
    return r;
}
int fx_pacia_loop(int n) {
    __asm__ volatile("paciasp");
    int s = 0;
    for (int i = 0; i < n; ++i) s += i * i;
    __asm__ volatile("autiasp");
    return s;
}
