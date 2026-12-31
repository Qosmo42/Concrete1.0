/* Phi elimination: loop-carried swaps (parallel-copy cycles), a join
   phi whose inputs agree, and an ordinary join phi.  Behaviour must
   match the original exactly; a mis-sequentialised swap phi changes
   the result. */
int fx_phi_swap(int a, int b) {
    a &= 255;
    b &= 255;
    for (int i = 0; i < 10; i++) {
        int t = a;
        a = b;
        b = t + 1;
    }
    return a * 1000 + b;
}
int fx_phi_join_const(int a) {
    int x;
    if (a > 0) x = 42; else x = 42;
    return x + (a & 31);
}
int fx_phi_join(int a, int b) {
    int x;
    if (a > b) x = a; else x = b;
    return x * 2 - a;
}
int fx_phi_loop(int a) {
    int x = a & 15;
    int y = 1;
    for (int i = 0; i < 8; i++) {
        int nx = y;
        y = x + y;
        x = nx;
    }
    return x * 100 + y;
}
