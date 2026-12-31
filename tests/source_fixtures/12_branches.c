/* Boolean expression combinations. */
int fx_and3(int a, int b, int c) { return (a > 0 && b > 0 && c > 0) ? 1 : 0; }
int fx_or3(int a, int b, int c) { return (a > 0 || b > 0 || c > 0) ? 1 : 0; }
int fx_mixed(int a, int b) { return (a > 0 && b < 0) || (a < 0 && b > 0) ? 1 : 0; }
int fx_range(int a) { return (a >= 10 && a <= 20) ? 1 : 0; }
