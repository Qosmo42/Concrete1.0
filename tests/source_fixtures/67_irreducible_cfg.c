/* Irreducible CFG and multiple-entry loops: goto into a loop body.
   These have no structured equivalent without duplicating code or
   adding state variables; the reconstruction must either keep goto
   (with an explicit note) or prove an equivalent form -- and in
   either case match the original behaviour on every input. */
int fx_irreducible(int a) {
    int x = 0;
    int i = 0;
    a &= 15;
    if (a & 1) goto mid;
loop:
    x += 3;
    i++;
    if (i > 40) return x;
mid:
    x += a;
    i++;
    if (i < 30) goto loop;
    return x;
}
int fx_multi_entry(int a) {
    int s = 0;
    int i = 0;
    a &= 31;
    if (a > 10) goto inner;
    while (i < 5) {
        s += i;
    inner:
        s += a;
        i++;
        if (s > 200) break;
    }
    return s;
}
int fx_shared_tail(int a) {
    int x = a & 63;
    if (x < 10) goto tail;
    x *= 2;
    if (x < 40) goto tail;
    x += 100;
tail:
    x += 7;
    return x;
}
