/* Conditional select and conditional compare: csel / csinc / cset / csetm /
 * csneg / cinc / cinv / cneg, and ccmp / ccmn chains. */
int fx_csel(int a, int b, int c) { return a ? b : c; }
int fx_csinc(int a, int b, int c) { return a > b ? c + 1 : c; }
int fx_cset(int a, int b) { return a == b; }
int fx_csetm(int a, int b) { return a == b ? -1 : 0; }
int fx_csneg(int a, int b) { return a == b ? -b : b; }
int fx_cinc(int a, int b) { return a > b ? b + 1 : b; }
int fx_cinv(int a, int b) { return a > b ? ~b : b; }
int fx_cneg(int a, int b) { return a > b ? -b : b; }
int fx_ccmp_and(int a, int b, int c) { return (a > 0 && b > 0) ? c : 0; }
int fx_ccmp_or(int a, int b, int c) { return (a > 0 || b > 0) ? c : 0; }
int fx_ccmp_range(unsigned a, unsigned b) { return (a >= 10 && a <= 20) ? (int)b : 0; }
int fx_ccmp_three(int a, int b, int c) { return (a == 0 && b == 0 && c == 0) ? 1 : 0; }
int fx_ccmn(int a, int b, int c) { return (a + b > 0 && c > 0) ? 1 : 0; }
