/* break and continue inside loops. */
int fx_break(int n) {
    int s = 0;
    for (int i = 0; i < n; i++) {
        if (i == 7) break;
        s += i;
    }
    return s;
}
int fx_continue(int n) {
    int s = 0;
    for (int i = 0; i < n; i++) {
        if ((i & 1) == 0) continue;
        s += i;
    }
    return s;
}
int fx_multi_exit(int n) {
    int s = 0;
    for (int i = 0; i < n; i++) {
        if (i > 100) break;
        if (i % 3 == 0) continue;
        s += i;
    }
    return s;
}
