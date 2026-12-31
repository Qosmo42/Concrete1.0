/* Nested loops / multi-exit / irreducible CFG (area A, 0.7.1).
   Goto must be retained (with an explicit note) where structuring is
   unsafe; behaviour must match on every input regardless. */
int fx_nested_break_outer(int a, int b) {
    int s = 0;
    a &= 63; b &= 63;
    for (int i = 0; i < 8; i++) {
        for (int j = 0; j < 8; j++) {
            s += i * j + a;
            if (s > 300 + b) goto done;
            if (j == 3) continue;
            s += 1;
        }
        s += 10;
    }
done:
    return s;
}
int fx_nested_continue_outer(int a) {
    int s = 0;
    a &= 31;
    for (int i = 0; i < 6; i++) {
        for (int j = 0; j < 6; j++) {
            if (j == i) goto next_i;
            s += i + j + a;
        }
        s += 100;
    next_i:
        s += 1;
    }
    return s;
}
int fx_loop_multi_exit(int a) {
    int x = a & 127, s = 0;
    for (int i = 0; i < 20; i++) {
        x = (x * 3 + 1) & 255;
        if (x == 17) { s += 1000; break; }
        if (x == 99) { s += 2000; goto tail; }
        s += x;
    }
    s += 5;
tail:
    return s + x;
}
int fx_irreducible_nested(int a) {
    int x = 0, i = 0;
    a &= 15;
    if (a & 1) goto mid;
    while (i < 6) {
        x += 2;
    mid:
        for (int j = 0; j < 3; j++) x += a + j;
        i++;
        if (x > 200) break;
    }
    return x;
}
int fx_dowhile_nested(int a, int b) {
    int s = 0, i = 0;
    a &= 15; b &= 15;
    do {
        int j = 0;
        do {
            s += i * 10 + j + a;
            j++;
        } while (j < 3 + (b & 3));
        i++;
    } while (i < 4);
    return s;
}
int fx_while_rotated(int a) {
    int x = a & 255, s = 0;
    while (x > 1) {
        s += x;
        x = (x >> 1) + (x & 1) * 7;
        if (s > 500) break;
    }
    return s;
}
