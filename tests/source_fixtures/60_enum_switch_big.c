/*
 * BINORYX source fixture 60: large enums and switches.
 *
 * A 36-case sparse switch (jump table territory), grouped fallthrough,
 * GNU case ranges, a switch inside a loop driving a state machine, nested
 * switches, and Duff's device.
 */

enum opcode {
    OP_NOP = 0, OP_ADD = 3, OP_SUB = 7, OP_MUL = 11, OP_DIV = 13,
    OP_MOD = 17, OP_AND = 19, OP_OR = 23, OP_XOR = 29, OP_SHL = 31,
    OP_SHR = 37, OP_ROL = 41, OP_ROR = 43, OP_NOT = 47, OP_NEG = 53,
    OP_INC = 59, OP_DEC = 61, OP_MIN = 67, OP_MAX = 71, OP_AVG = 73,
    OP_SQR = 79, OP_ABS = 83, OP_CLAMP = 89, OP_SIGN = 97, OP_SWAP = 101,
    OP_DUP = 103, OP_DROP = 107, OP_OVER = 109, OP_ROT = 113,
    OP_LOAD = 127, OP_STORE = 131, OP_JMP = 137, OP_CALL = 139,
    OP_RET = 149, OP_HALT = 151, OP_TRAP = 157
};

static const int opcode_values[36] = {
    OP_NOP, OP_ADD, OP_SUB, OP_MUL, OP_DIV, OP_MOD, OP_AND, OP_OR, OP_XOR,
    OP_SHL, OP_SHR, OP_ROL, OP_ROR, OP_NOT, OP_NEG, OP_INC, OP_DEC, OP_MIN,
    OP_MAX, OP_AVG, OP_SQR, OP_ABS, OP_CLAMP, OP_SIGN, OP_SWAP, OP_DUP,
    OP_DROP, OP_OVER, OP_ROT, OP_LOAD, OP_STORE, OP_JMP, OP_CALL, OP_RET,
    OP_HALT, OP_TRAP
};

static int exec_opcode(enum opcode op, int x, int y)
{
    switch (op) {
    case OP_NOP: return x;
    case OP_ADD: return (int)((unsigned)x + (unsigned)y);
    case OP_SUB: return (int)((unsigned)x - (unsigned)y);
    case OP_MUL: return (int)((unsigned)x * (unsigned)y);
    case OP_DIV: return x / ((y & 0xFF) + 1);
    case OP_MOD: return x % ((y & 0xFF) + 1);
    case OP_AND: return x & y;
    case OP_OR: return x | y;
    case OP_XOR: return x ^ y;
    case OP_SHL: return (int)((unsigned)x << (y & 15));
    case OP_SHR: return (int)((unsigned)x >> (y & 15));
    case OP_ROL: {
        int s = y & 31;
        return s ? (int)(((unsigned)x << s) | ((unsigned)x >> (32 - s))) : x;
    }
    case OP_ROR: {
        int s = y & 31;
        return s ? (int)(((unsigned)x >> s) | ((unsigned)x << (32 - s))) : x;
    }
    case OP_NOT: return ~x;
    case OP_NEG: return (int)(0u - (unsigned)x);
    case OP_INC: return (int)((unsigned)x + 1u);
    case OP_DEC: return (int)((unsigned)x - 1u);
    case OP_MIN: return x < y ? x : y;
    case OP_MAX: return x > y ? x : y;
    case OP_AVG: return (int)(((unsigned)x >> 1) + ((unsigned)y >> 1));
    case OP_SQR: return (int)((unsigned)x * (unsigned)x);
    case OP_ABS: return x < 0 ? (int)(0u - (unsigned)x) : x;
    case OP_CLAMP: return x < 0 ? 0 : (x > 1000 ? 1000 : x);
    case OP_SIGN: return (x > 0) - (x < 0);
    case OP_SWAP: return y * 1000 + (x & 0xFF);
    case OP_DUP: return x * 2;
    case OP_DROP: return y;
    case OP_OVER: return x + y * 2;
    case OP_ROT: return (x & 0xFF) * 100 + (y & 0xFF);
    case OP_LOAD: return x + 10000;
    case OP_STORE: return x - 10000;
    case OP_JMP: return x ^ 0x5555;
    case OP_CALL: return x + y + 777;
    case OP_RET: return x - y - 777;
    case OP_HALT: return 31337;
    case OP_TRAP: return -999;
    }
    return -1;
}

int fx_big_switch(int a, int b)
{
    unsigned acc = 0;
    int i;

    for (i = 0; i < 36; i++)
        acc = acc * 3u + (unsigned)exec_opcode((enum opcode)opcode_values[i],
                                                (a & 0xFFFF) + i, (b & 0xFF) + i);
    return (int)acc;
}

int fx_switch_pick(int a, int b)
{
    int op = opcode_values[(unsigned)a % 36u];

    return exec_opcode((enum opcode)op, b & 0xFFFF, a & 0xFF);
}

int fx_switch_fallthrough(int a)
{
    int v = (int)((unsigned)a & 15u);
    int acc = a & 0xFF;

    switch (v) {
    case 0:
    case 1:
    case 2:
        acc += 100;
        /* fall through */
    case 3:
    case 4:
        acc += 10;
        break;
    case 5:
        acc += 5;
        /* fall through */
    case 6:
    case 7:
        acc += 7;
        /* fall through */
    default:
        acc += 1;
        break;
    }
    return acc * 100 + v;
}

int fx_switch_ranges(int a)
{
    int v = (int)((unsigned)a & 0xFFu);

    switch (v) {
    case 0 ... 9:
        return v * 1000 + 1;
    case 10 ... 99:
        return v * 100 + 2;
    case 100 ... 199:
        return v * 10 + 3;
    case 200 ... 255:
        return v + 4;
    }
    return -1;
}

int fx_switch_in_loop(int a)
{
    int state = 0;
    int acc = 0;
    int i;

    for (i = 0; i < 24; i++) {
        int bit = (int)(((unsigned)a >> (i & 15)) & 1u);

        switch (state) {
        case 0:
            acc += 1;
            state = bit ? 1 : 0;
            break;
        case 1:
            acc += 10;
            state = bit ? 2 : 0;
            break;
        case 2:
            acc += 100;
            state = bit ? 2 : 3;
            break;
        default:
            acc += 1000;
            state = 0;
            break;
        }
    }
    return acc * 10 + state;
}

int fx_nested_switch(int a, int b)
{
    int outer = (int)((unsigned)a & 3u);
    int inner = (int)((unsigned)b & 3u);
    int acc = 0;

    switch (outer) {
    case 0:
        switch (inner) {
        case 0: acc = 1; break;
        case 1: acc = 2; break;
        case 2: acc = 3; break;
        default: acc = 4; break;
        }
        break;
    case 1:
        switch (inner) {
        case 0: acc = 10; break;
        case 1: acc = 20; break;
        default: acc = 30; break;
        }
        break;
    case 2:
        acc = inner * 100;
        break;
    default:
        switch (inner) {
        case 0: acc = 1000; break;
        default: acc = 2000 + inner; break;
        }
        break;
    }
    return acc + (a & 0xF);
}

int fx_duff_copy(int a)
{
    char src[32];
    char dst[32];
    int n = (int)((unsigned)a & 31u) + 1;
    int count = n;
    const char *from = src;
    char *to = dst;
    unsigned acc = 0;
    int i;

    for (i = 0; i < 32; i++)
        src[i] = (char)('a' + (int)(((unsigned)a + (unsigned)i) % 26u));
    switch (count % 4) {
    case 0:
        do {
            *to++ = *from++;
            /* fall through */
    case 3:
            *to++ = *from++;
            /* fall through */
    case 2:
            *to++ = *from++;
            /* fall through */
    case 1:
            *to++ = *from++;
        } while ((count -= 4) > 0);
    }
    for (i = 0; i < n; i++)
        acc = acc * 13u + (unsigned char)dst[i];
    return (int)acc + n;
}
