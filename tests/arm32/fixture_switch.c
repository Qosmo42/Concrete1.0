/* ARM32 Thumb jump-table fixture: switch statements the compiler lowers to
 * TBB (small table) and TBH (case bodies far enough apart that byte offsets
 * no longer reach). Built Thumb-only by run_arm32_tests.py and compared
 * against the original under qemu-arm over in-range, default and negative
 * inputs.
 * SPDX-License-Identifier: MIT */
__attribute__((noinline)) int sw_sink(int x) { return x * 7 + 1; }

int sw_stmt(int n) {
    int r = 0;
    switch (n) {
        case 0: r = sw_sink(1); break;
        case 1: r = sw_sink(2) + 10; break;
        case 2: r = sw_sink(3) * 3; break;
        case 3: r = sw_sink(4) - 5; break;
        case 4: r = sw_sink(5) ^ 0x55; break;
        case 5: r = sw_sink(6) << 2; break;
        case 6: r = sw_sink(7) + sw_sink(8); break;
        case 7: r = sw_sink(9) * sw_sink(2); break;
        default: r = -3; break;
    }
    return r;
}

int sw_fall(int n) {
    int r = 1;
    switch (n) {
        case 0: r += sw_sink(10); /* fall through */
        case 1: r += sw_sink(11); break;
        case 2: r += sw_sink(12); /* fall through */
        case 3: r += sw_sink(13); break;
        case 4: r += sw_sink(14); break;
        case 5: r += sw_sink(15); break;
        default: r = -9; break;
    }
    return r;
}

int sw_offset(int n) {
    switch (n) {
        case -2: return sw_sink(20);
        case -1: return sw_sink(21) + 1;
        case 0: return sw_sink(22) + 2;
        case 1: return sw_sink(23) + 3;
        case 2: return sw_sink(24) + 4;
        case 3: return sw_sink(25) + 5;
        case 4: return sw_sink(26) + 6;
        case 5: return sw_sink(27) + 7;
        default: return -7;
    }
}

/* Sixty-four cases with distinct bodies: the last case sits well over
 * 510 bytes from the table, so byte offsets (TBB) cannot reach it and the
 * compiler must use halfword offsets (TBH). */
#define BIG_CASE(i) \
    case i: r = sw_sink(i + 100) + sw_sink(i + 200) * 3 - (i); break;
int sw_big(int n) {
    int r = 0;
    switch (n) {
        BIG_CASE(0) BIG_CASE(1) BIG_CASE(2) BIG_CASE(3) BIG_CASE(4)
        BIG_CASE(5) BIG_CASE(6) BIG_CASE(7) BIG_CASE(8) BIG_CASE(9)
        BIG_CASE(10) BIG_CASE(11) BIG_CASE(12) BIG_CASE(13) BIG_CASE(14)
        BIG_CASE(15) BIG_CASE(16) BIG_CASE(17) BIG_CASE(18) BIG_CASE(19)
        BIG_CASE(20) BIG_CASE(21) BIG_CASE(22) BIG_CASE(23) BIG_CASE(24)
        BIG_CASE(25) BIG_CASE(26) BIG_CASE(27) BIG_CASE(28) BIG_CASE(29)
        BIG_CASE(30) BIG_CASE(31) BIG_CASE(32) BIG_CASE(33) BIG_CASE(34)
        BIG_CASE(35) BIG_CASE(36) BIG_CASE(37) BIG_CASE(38) BIG_CASE(39)
        BIG_CASE(40) BIG_CASE(41) BIG_CASE(42) BIG_CASE(43) BIG_CASE(44)
        BIG_CASE(45) BIG_CASE(46) BIG_CASE(47) BIG_CASE(48) BIG_CASE(49)
        BIG_CASE(50) BIG_CASE(51) BIG_CASE(52) BIG_CASE(53) BIG_CASE(54)
        BIG_CASE(55) BIG_CASE(56) BIG_CASE(57) BIG_CASE(58) BIG_CASE(59)
        BIG_CASE(60) BIG_CASE(61) BIG_CASE(62) BIG_CASE(63)
        default: r = -11; break;
    }
    return r;
}
