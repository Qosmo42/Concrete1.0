/* if / else chains and early returns. */
int fx_classify(int a) {
    if (a < 0) return -1;
    if (a == 0) return 0;
    if (a < 10) return 1;
    if (a < 100) return 2;
    return 3;
}
int fx_nested(int a, int b) {
    if (a > 0) {
        if (b > 0) return a + b;
        else return a - b;
    } else {
        if (b > 0) return b - a;
        else return -(a + b);
    }
}
