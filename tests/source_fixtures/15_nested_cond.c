/* Deeply nested conditionals. */
int fx_deep(int a, int b, int c) {
    if (a > 0) {
        if (b > 0) {
            if (c > 0) return 7;
            return 6;
        } else if (c > 0) {
            return 5;
        }
        return 4;
    } else if (b > 0) {
        return 3;
    }
    return 2;
}
