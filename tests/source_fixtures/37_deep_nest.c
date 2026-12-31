/*
 * BINORYX source fixture 37: deep nesting and switch-in-loop.
 *
 * Eight-level nested conditionals with early returns, a switch inside a counted
 * loop, a loop inside a switch, and an if-chain of depth 10.
 */

int fx_deep_nest8(int a, int b, int c)
{
    if (a > 0) {
        if (b > 0) {
            if (c > 0) {
                if (a > b) {
                    if (b > c) {
                        if (a > c) {
                            if ((a & 1) != 0) {
                                if ((b & 1) == 0)
                                    return 1;
                                return 2;
                            }
                            return 3;
                        }
                        return 4;
                    }
                    return 5;
                }
                return 6;
            }
            return 7;
        }
        if (c > 0)
            return 8;
        return 9;
    }
    if (b < 0) {
        if (c < 0) {
            if (a < b)
                return 10;
            return 11;
        }
        return 12;
    }
    return 13;
}

int fx_switch_in_loop(int a)
{
    int acc = 0;
    int i;

    for (i = 0; i < 12; i++) {
        unsigned sel = ((unsigned)a >> (i & 15)) & 7u;

        switch (sel) {
        case 0: acc += 1; break;
        case 1: acc = (int)((unsigned)acc * 3u); break;
        case 2: acc ^= 0x55; break;
        case 3: acc -= i; break;
        case 4: acc += i * 2; break;
        case 5: if (acc & 1) acc += 7; else acc -= 7; break;
        case 6: acc = (int)((unsigned)acc >> 1); break;
        default: acc += 13; break;
        }
    }
    return acc;
}

int fx_loop_in_switch(int a)
{
    int acc = 0;
    int i = 0;

    switch ((unsigned)a & 3u) {
    case 0:
        for (i = 0; i < 5; i++)
            acc += i * 3;
        break;
    case 1:
        for (i = 0; i < 7; i++)
            acc = (int)((unsigned)acc * 2u + (unsigned)i);
        break;
    case 2:
        i = 0;
        while (i < 6) {
            acc += (a >> (i & 15)) & 1;
            i++;
        }
        break;
    default:
        do {
            acc += 11;
            i--;
        } while (i > -4);
        break;
    }
    return acc;
}

int fx_if_chain10(int a)
{
    int v = (int)((unsigned)a % 10u);

    if (v == 0) return 100;
    else if (v == 1) return 201;
    else if (v == 2) return 302;
    else if (v == 3) return 403;
    else if (v == 4) return 504;
    else if (v == 5) return 605;
    else if (v == 6) return 706;
    else if (v == 7) return 807;
    else if (v == 8) return 908;
    else if (v == 9) return 1009;
    return -1;
}

/* Nested switch: an inner switch inside two outer cases. */
int fx_nested_switch(int a, int b)
{
    int acc = 0;

    switch ((unsigned)a & 3u) {
    case 0:
        switch ((unsigned)b & 3u) {
        case 0: acc = 1; break;
        case 1: acc = 2; break;
        default: acc = 3; break;
        }
        break;
    case 1:
        switch ((unsigned)b & 7u) {
        case 2: acc = 10; break;
        case 3: acc = 20; break;
        case 4: acc = 30; break;
        default: acc = 40; break;
        }
        break;
    case 2:
        acc = 100 + (b & 0xF);
        break;
    default:
        acc = -1;
        break;
    }
    return acc;
}

/* Guard-clause style: many early exits from one body. */
int fx_guards(int a, int b, int c)
{
    if (a == 0)
        return 0;
    if (b == 0)
        return a;
    if (c == 0)
        return a + b;
    if (a < 0 && b < 0)
        return -1;
    if (a > 1000 || b > 1000)
        return 1;
    if (c > a && c > b)
        return c;
    return a + b + c;
}
