/* Counting loops: for, while, do/while. */
int fx_sum_to(int n) { int s = 0; for (int i = 0; i <= n; i++) s += i; return s; }
int fx_while(int n) { int s = 0; while (n > 0) { s += n; n--; } return s; }
int fx_dowhile(int n) { if (n < 0 || n > 100) n = 5; int s = 0; do { s += n; n--; } while (n > 0); return s; }
int fx_nested_loop(int n) {
    int s = 0;
    for (int i = 0; i < n; i++)
        for (int j = 0; j < n; j++) s += i * j;
    return s;
}
