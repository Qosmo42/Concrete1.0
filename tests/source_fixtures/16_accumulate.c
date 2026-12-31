/* Loops with several live variables. */
int fx_sum_sq(int n) {
    int s = 0;
    for (int i = 1; i <= n; i++) s += i * i;
    return s;
}
int fx_product(int n) {
    int p = 1;
    for (int i = 1; i <= n; i++) p *= 2;
    return p;
}
int fx_two_vars(int n) {
    int a = 0, b = 1;
    for (int i = 0; i < n; i++) {
        int t = a + b;
        a = b;
        b = t;
    }
    return a;
}
