/* Switch fallthrough, including grouped cases and a default that
   falls into a following case. */
int fx_fallthrough(int a) {
    int x = 0;
    switch (a & 7) {
        case 0: x += 1;
        case 1: x += 2; break;
        case 2: x += 4;
        case 3: x += 8;
        case 4: x += 16; break;
        case 5:
        case 6: x += 32; break;
        default: x -= 1;
    }
    return x;
}
int fx_fallthrough_loop(int a) {
    int s = 0;
    for (int i = 0; i < 6; i++) {
        switch ((a + i) & 3) {
            case 0: s += 1;
            case 1: s += 2; break;
            case 2: s += 4; break;
            default: s += 8;
            case 3: s += 16;
        }
    }
    return s;
}
