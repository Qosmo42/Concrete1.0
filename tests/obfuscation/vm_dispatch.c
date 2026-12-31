/*
 * vm_dispatch.c -- BINORYX obfuscation fixture.
 *
 * A tiny bytecode interpreter: the opcode array is held in a local buffer,
 * XOR-encrypted, and decrypted at run time (single-byte key in fx_vm_run,
 * position-dependent key in fx_vm_run2). The interpreter loop switches on the
 * opcode and drives an accumulator plus a small explicit stack.
 *
 * Every jump is forward-only and the step budget is clamped, so the loop
 * terminates for every input. No libc.
 */

typedef unsigned int  u32;
typedef unsigned char u8;

#define OP_PUSH    0x01
#define OP_POPADD  0x02
#define OP_XORI    0x03
#define OP_MULI    0x04
#define OP_SAVE    0x05
#define OP_REST    0x06
#define OP_ROL     0x07
#define OP_HALT    0x08
#define OP_JZSKIP  0x09

static u32 rotl32(u32 v, u32 n)
{
    n &= 31u;
    return n ? ((v << n) | (v >> (32u - n))) : v;
}

/* program: PUSH 11 / SAVE / PUSH 7 / POPADD / XORI 5A / ROL 3 / MULI 3 /
 *          REST / XORI C3 / HALT   -- XOR-encrypted with 0x6B */
__attribute__((visibility("default")))
int fx_vm_run(int a)
{
    unsigned char code[16] = {
        0x6A, 0x7A, 0x6E, 0x6A, 0x6C, 0x69, 0x68, 0x31,
        0x6C, 0x68, 0x6F, 0x68, 0x6D, 0x68, 0xA8, 0x63,
    };
    u32 stack[8];
    u32 sp = 0u, pc = 0u, steps = 0u;
    u32 acc = (u32)a;
    int i;

    for (i = 0; i < 16; i++) {
        code[i] = (u8)(code[i] ^ 0x6B);
    }

    while (pc < 16u && steps < 256u) {
        u8 op = code[pc++];
        steps++;

        switch (op) {
        case OP_PUSH:
            if (pc < 16u) { if (sp < 8u) stack[sp++] = (u32)code[pc]; pc++; }
            break;
        case OP_POPADD:
            if (sp > 0u) acc += stack[--sp]; else acc ^= 0xDEADBEEFu;
            break;
        case OP_XORI:
            if (pc < 16u) { acc ^= (u32)code[pc]; pc++; }
            break;
        case OP_MULI:
            if (pc < 16u) { acc *= (u32)code[pc]; pc++; }
            break;
        case OP_SAVE:
            if (sp < 8u) stack[sp++] = acc;
            break;
        case OP_REST:
            if (sp > 0u) acc += stack[--sp];
            break;
        case OP_ROL:
            if (pc < 16u) { acc = rotl32(acc, (u32)code[pc]); pc++; }
            break;
        case OP_HALT:
            pc = 16u;
            break;
        default:
            acc ^= 0x5A5A5A5Au;
            break;
        }
    }

    return (int)acc;
}

/* program: PUSH 3 / SAVE / PUSH 9 / POPADD / XORI A5 / JZSKIP 2 / MULI 7 /
 *          ROL 5 / REST / XORI 3C / HALT   -- key_i = 0x6B + 7*i */
__attribute__((visibility("default")))
int fx_vm_run2(int a)
{
    unsigned char code[18] = {
        0x6A, 0x71, 0x7C, 0x81, 0x8E, 0x8C, 0x96, 0x39,
        0xAA, 0xA8, 0xB5, 0xBF, 0xB8, 0xC3, 0xCB, 0xD7,
        0xE7, 0xEA,
    };
    u32 stack[8];
    u32 sp = 0u, pc = 0u, steps = 0u;
    u32 acc = (u32)a;
    int i;

    for (i = 0; i < 18; i++) {
        code[i] = (u8)(code[i] ^ (u8)(0x6B + 7 * i));
    }

    while (pc < 18u && steps < 256u) {
        u8 op = code[pc++];
        steps++;

        switch (op) {
        case OP_PUSH:
            if (pc < 18u) { if (sp < 8u) stack[sp++] = (u32)code[pc]; pc++; }
            break;
        case OP_POPADD:
            if (sp > 0u) acc += stack[--sp]; else acc ^= 0xDEADBEEFu;
            break;
        case OP_XORI:
            if (pc < 18u) { acc ^= (u32)code[pc]; pc++; }
            break;
        case OP_MULI:
            if (pc < 18u) { acc *= (u32)code[pc]; pc++; }
            break;
        case OP_SAVE:
            if (sp < 8u) stack[sp++] = acc;
            break;
        case OP_REST:
            if (sp > 0u) acc += stack[--sp];
            break;
        case OP_ROL:
            if (pc < 18u) { acc = rotl32(acc, (u32)code[pc]); pc++; }
            break;
        case OP_JZSKIP:                       /* forward-only conditional skip */
            if (pc < 18u) {
                u32 n = (u32)code[pc];
                if (n > 4u) n = 4u;
                pc += (acc == 0u) ? n : 1u;
            }
            break;
        case OP_HALT:
            pc = 18u;
            break;
        default:
            acc ^= 0x5A5A5A5Au;
            break;
        }
    }

    return (int)acc;
}
