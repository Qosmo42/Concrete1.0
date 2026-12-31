/*
 * BINORYX source fixture 64: bytecode / register-machine interpreters.
 *
 * A stack VM with a switch dispatch loop, an RPN evaluator over a token
 * array, an 8-register machine with encoded instructions, and a recursive
 * glob matcher. All programs are fixed tables; the seed only picks the
 * initial values, and step counts are bounded.
 */

enum vm_op {
    VM_PUSH, VM_ADD, VM_SUB, VM_MUL, VM_DUP, VM_SWAP, VM_DROP,
    VM_JMP_IF_ZERO, VM_LOAD, VM_STORE, VM_HALT
};

struct vm_insn {
    int op;
    int arg;
};

static const struct vm_insn program[] = {
    { VM_LOAD, 0 },        /* push mem[0]            */
    { VM_PUSH, 3 },
    { VM_MUL, 0 },
    { VM_PUSH, 7 },
    { VM_ADD, 0 },
    { VM_DUP, 0 },
    { VM_STORE, 1 },       /* mem[1] = top (kept)    */
    { VM_PUSH, 2 },
    { VM_SUB, 0 },
    { VM_JMP_IF_ZERO, 12 },
    { VM_PUSH, 100 },
    { VM_ADD, 0 },
    { VM_LOAD, 1 },
    { VM_ADD, 0 },
    { VM_HALT, 0 }
};

int fx_stack_vm(int a)
{
    int stack[32];
    int mem[4];
    int sp = 0;
    int pc = 0;
    int steps = 0;

    mem[0] = (a & 0xFF) + 1;
    mem[1] = 0;
    mem[2] = a & 0xF;
    mem[3] = 0;
    while (steps < 200) {
        struct vm_insn in = program[pc];

        steps++;
        pc++;
        switch (in.op) {
        case VM_PUSH:
            stack[sp++] = in.arg;
            break;
        case VM_ADD:
            sp--;
            stack[sp - 1] = (int)((unsigned)stack[sp - 1] + (unsigned)stack[sp]);
            break;
        case VM_SUB:
            sp--;
            stack[sp - 1] = (int)((unsigned)stack[sp - 1] - (unsigned)stack[sp]);
            break;
        case VM_MUL:
            sp--;
            stack[sp - 1] = (int)((unsigned)stack[sp - 1] * (unsigned)stack[sp]);
            break;
        case VM_DUP:
            stack[sp] = stack[sp - 1];
            sp++;
            break;
        case VM_SWAP: {
            int t = stack[sp - 1];

            stack[sp - 1] = stack[sp - 2];
            stack[sp - 2] = t;
            break;
        }
        case VM_DROP:
            sp--;
            break;
        case VM_JMP_IF_ZERO:
            if (stack[--sp] == 0)
                pc = in.arg;
            break;
        case VM_LOAD:
            stack[sp++] = mem[in.arg & 3];
            break;
        case VM_STORE:
            mem[in.arg & 3] = stack[sp - 1];
            break;
        case VM_HALT:
            return (sp > 0 ? stack[sp - 1] : -1) * 100 + steps;
        default:
            return -999;
        }
    }
    return -1;
}

/* RPN tokens: positive = literal, negative = operator code. */
static const int rpn_tokens[] = { 5, 3, -1, 2, -3, 10, -2, 4, -4, 0 };

int fx_rpn_eval(int a)
{
    int stack[16];
    int sp = 0;
    int i;

    stack[sp++] = a & 0xFF;
    for (i = 0; rpn_tokens[i] != 0; i++) {
        int tok = rpn_tokens[i];

        if (tok > 0) {
            stack[sp++] = tok;
        } else {
            int y = stack[--sp];
            int x = stack[--sp];
            int r;

            switch (tok) {
            case -1: r = (int)((unsigned)x + (unsigned)y); break;
            case -2: r = (int)((unsigned)x - (unsigned)y); break;
            case -3: r = (int)((unsigned)x * (unsigned)y); break;
            case -4: r = x / ((y & 0xFF) + 1); break;
            default: r = x ^ y; break;
            }
            stack[sp++] = r;
        }
    }
    return stack[sp - 1] * 10 + sp;
}

/* Register machine: insn = op<<24 | rd<<16 | rs<<8 | imm8 */
static const unsigned reg_program[] = {
    (1u << 24) | (0u << 16) | 10u,              /* r0 = 10        */
    (1u << 24) | (1u << 16) | 3u,               /* r1 = 3         */
    (2u << 24) | (2u << 16) | (0u << 8) | 1u,   /* r2 = r0 + r1   */
    (3u << 24) | (3u << 16) | (2u << 8) | 0u,   /* r3 = r2 * r0   */
    (4u << 24) | (4u << 16) | (3u << 8) | 1u,   /* r4 = r3 - r1   */
    (5u << 24) | (5u << 16) | (4u << 8) | 2u,   /* r5 = r4 ^ r2   */
    (6u << 24) | (6u << 16) | (5u << 8) | 1u,   /* r6 = r5 << r1  */
    (0u << 24)                                  /* halt           */
};

int fx_reg_machine(int a)
{
    int regs[8];
    int pc = 0;
    int i;
    unsigned acc = 0;

    for (i = 0; i < 8; i++)
        regs[i] = (a >> i) & 0xF;
    for (;;) {
        unsigned in = reg_program[pc++];
        int op = (int)(in >> 24);
        int rd = (int)((in >> 16) & 7u);
        int rs = (int)((in >> 8) & 7u);
        int imm = (int)(in & 0xFFu);

        if (op == 0)
            break;
        switch (op) {
        case 1: regs[rd] = imm + (a & 0xF); break;
        case 2: regs[rd] = (int)((unsigned)regs[rs] + (unsigned)regs[imm & 7]); break;
        case 3: regs[rd] = (int)((unsigned)regs[rs] * (unsigned)regs[imm & 7]); break;
        case 4: regs[rd] = (int)((unsigned)regs[rs] - (unsigned)regs[imm & 7]); break;
        case 5: regs[rd] = regs[rs] ^ regs[imm & 7]; break;
        case 6: regs[rd] = (int)((unsigned)regs[rs] << (regs[imm & 7] & 7)); break;
        default: regs[rd] = imm; break;
        }
    }
    for (i = 0; i < 8; i++)
        acc = acc * 13u + (unsigned)regs[i];
    return (int)acc;
}

static int glob_match(const char *pat, const char *str)
{
    if (*pat == '*') {
        while (*pat == '*')
            pat++;
        if (*pat == 0)
            return 1;
        while (*str != 0) {
            if (glob_match(pat, str))
                return 1;
            str++;
        }
        return glob_match(pat, str);
    }
    if (*pat == 0)
        return *str == 0;
    if (*str == 0)
        return 0;
    if (*pat != '?' && *pat != *str)
        return 0;
    return glob_match(pat + 1, str + 1);
}

int fx_glob_match(int a, int b)
{
    static const char *const pats[4] = { "*.txt", "a?c*", "*mid*", "exact" };
    static const char *const strs[4] = { "file.txt", "abcdef", "xxmidyy", "exact" };
    int pi = (int)((unsigned)a & 3u);
    int si = (int)((unsigned)b & 3u);

    return glob_match(pats[pi], strs[si]) * 100 + pi * 10 + si;
}
