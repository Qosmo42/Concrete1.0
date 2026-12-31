/* Harness fixture: loops, nested control flow, switch fallthrough. */
long fx_collatz(long a, long b, long c)
{
    long n = (a & 0x3ff) + 1;
    long steps = 0;
    long peak = n;
    while (n != 1 && steps < 500) {
        if ((n & 1) == 0)
            n /= 2;
        else
            n = 3 * n + 1;
        if (n > peak)
            peak = n;
        steps++;
    }
    return steps * 100000 + peak + (b & 7) - (c & 3);
}

long fx_nested(long a, long b, long c)
{
    long acc = 0;
    long outer = (a & 7) + 1;
    for (long i = 0; i < outer; i++) {
        for (long j = 0; j < 8; j++) {
            if (j == (b & 7))
                continue;
            if (i + j > 12)
                break;
            acc += (i * 10 + j) ^ (c & 0xff);
        }
        if (acc > 100000)
            break;
    }
    long k = 0;
    do {
        acc += k * k;
        k++;
    } while (k < (c & 15));
    return acc;
}

long fx_switch_fall(long a, long b, long c)
{
    long acc = b & 0xff;
    switch (a & 7) {
    case 0:
        acc += 1;
        /* fallthrough */
    case 1:
        acc += 10;
        /* fallthrough */
    case 2:
        acc += 100;
        break;
    case 3:
    case 4:
        acc += 1000 + (c & 15);
        break;
    case 5:
        acc -= 5;
        break;
    default:
        acc += 777;
        break;
    }
    return acc;
}
