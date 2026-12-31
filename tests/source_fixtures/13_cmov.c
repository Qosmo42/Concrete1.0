/* Conditional moves and branches without side effects. */
int fx_select(int a, int b, int c) { return a ? b : c; }
int fx_absdiff(int a, int b) { return a > b ? a - b : b - a; }
int fx_clamp(int a, int lo, int hi) { return a < lo ? lo : (a > hi ? hi : a); }
