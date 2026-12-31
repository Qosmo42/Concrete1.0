/*
 * BINORYX source fixture 34: computed goto.
 *
 * A GNU computed goto threaded interpreter. The dispatch is irreducible from
 * the engine's point of view: the successor is selected from a label address
 * table. Iteration counts are clamped so every input vector terminates.
 */

int fx_cgoto(int a)
{
    static const void *const tbl[4] = { &&s0, &&s1, &&s2, &&s3 };
    unsigned acc = 0;
    int i = 0;
    unsigned state = (unsigned)a & 3u;

    goto *tbl[state];
s0:
    acc += 1u;
    i++;
    if (i < 8) {
        state = (state + 1u) & 3u;
        goto *tbl[state];
    }
    goto done;
s1:
    acc = acc * 3u + 7u;
    i++;
    if (i < 8) {
        state = (state + 2u) & 3u;
        goto *tbl[state];
    }
    goto done;
s2:
    acc ^= (unsigned)(a & 0xFF);
    i++;
    if (i < 8) {
        state = (state + 3u) & 3u;
        goto *tbl[state];
    }
    goto done;
s3:
    acc += (unsigned)i * 5u;
    i++;
    if (i < 8) {
        state = (state + 1u) & 3u;
        goto *tbl[state];
    }
done:
    return (int)(acc ^ (unsigned)i);
}

/* Two independent dispatch tables in one function. */
int fx_cgoto_dual(int a)
{
    static const void *const t1[3] = { &&p0, &&p1, &&p2 };
    static const void *const t2[3] = { &&q0, &&q1, &&q2 };
    unsigned acc = 0;
    int i = 0;

    goto *t1[(unsigned)a % 3u];
p0:
    acc += 3u;
    goto next1;
p1:
    acc = acc * 2u + 1u;
    goto next1;
p2:
    acc ^= 0x55u;
next1:
    i++;
    if (i < 6) {
        goto *t1[(unsigned)(a + i) % 3u];
    }
    goto *t2[(unsigned)(a >> 3) % 3u];
q0:
    acc += 11u;
    goto fin;
q1:
    acc = acc * 5u;
    goto fin;
q2:
    acc ^= (unsigned)a;
fin:
    return (int)(acc + (unsigned)i);
}

/* A bytecode-style interpreter: opcodes are derived from the seed. */
int fx_cgoto_vm(int seed)
{
    static const void *const ops[4] = { &&op_add, &&op_mul, &&op_xor, &&op_shl };
    unsigned acc = (unsigned)(seed & 0xFF);
    int pc = 0;
    int steps = 0;

    while (steps < 12) {
        unsigned op = ((unsigned)seed >> (steps & 15)) & 3u;

        steps++;
        goto *ops[op];
op_add:
        acc += (unsigned)steps;
        pc += 1;
        continue;
op_mul:
        acc *= 3u;
        pc += 2;
        continue;
op_xor:
        acc ^= (unsigned)(seed & 0xFF);
        pc += 3;
        continue;
op_shl:
        acc = (acc << 1) | (acc >> 31);
        pc += 4;
        continue;
    }
    return (int)(acc + (unsigned)pc);
}
