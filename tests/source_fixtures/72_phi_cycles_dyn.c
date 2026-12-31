/* Large / nested phi parallel-copy cycles (area A, 0.7.1).
   Rotations are single long cycles in the loop-header phi copies;
   a mis-sequentialised copy changes the result. All arithmetic is
   unsigned and masked: no UB on any input. */
int fx_phi_rot4(int a, int b) {
    unsigned a0 = ((unsigned)(a + 1) ^ (unsigned)(b * 3)) & 255u;
    unsigned a1 = ((unsigned)(a + 8) ^ (unsigned)(b * 4)) & 255u;
    unsigned a2 = ((unsigned)(a + 15) ^ (unsigned)(b * 5)) & 255u;
    unsigned a3 = ((unsigned)(a + 22) ^ (unsigned)(b * 6)) & 255u;
    for (int i = 0; i < 5 + (a & 7); i++) {
        unsigned n0 = (a1 + 0) & 1023u;
        unsigned n1 = (a2 + 1) & 1023u;
        unsigned n2 = (a3 + 2) & 1023u;
        unsigned n3 = (a0 + 3) & 1023u;
        a0 = n0;
        a1 = n1;
        a2 = n2;
        a3 = n3;
    }
    return (int)(a0 * 1u + a1 * 2u + a2 * 3u + a3 * 4u);
}
int fx_phi_rot8(int a, int b) {
    unsigned a0 = ((unsigned)(a + 1) ^ (unsigned)(b * 3)) & 255u;
    unsigned a1 = ((unsigned)(a + 8) ^ (unsigned)(b * 4)) & 255u;
    unsigned a2 = ((unsigned)(a + 15) ^ (unsigned)(b * 5)) & 255u;
    unsigned a3 = ((unsigned)(a + 22) ^ (unsigned)(b * 6)) & 255u;
    unsigned a4 = ((unsigned)(a + 29) ^ (unsigned)(b * 7)) & 255u;
    unsigned a5 = ((unsigned)(a + 36) ^ (unsigned)(b * 8)) & 255u;
    unsigned a6 = ((unsigned)(a + 43) ^ (unsigned)(b * 9)) & 255u;
    unsigned a7 = ((unsigned)(a + 50) ^ (unsigned)(b * 10)) & 255u;
    for (int i = 0; i < 4 + (b & 7); i++) {
        unsigned n0 = (a1 + 0) & 1023u;
        unsigned n1 = (a2 + 1) & 1023u;
        unsigned n2 = (a3 + 2) & 1023u;
        unsigned n3 = (a4 + 3) & 1023u;
        unsigned n4 = (a5 + 4) & 1023u;
        unsigned n5 = (a6 + 5) & 1023u;
        unsigned n6 = (a7 + 6) & 1023u;
        unsigned n7 = (a0 + 7) & 1023u;
        a0 = n0;
        a1 = n1;
        a2 = n2;
        a3 = n3;
        a4 = n4;
        a5 = n5;
        a6 = n6;
        a7 = n7;
    }
    return (int)(a0 * 1u + a1 * 2u + a2 * 3u + a3 * 4u + a4 * 5u + a5 * 6u + a6 * 7u + a7 * 8u);
}
int fx_phi_rot16(int a, int b) {
    unsigned a0 = ((unsigned)(a + 1) ^ (unsigned)(b * 3)) & 255u;
    unsigned a1 = ((unsigned)(a + 8) ^ (unsigned)(b * 4)) & 255u;
    unsigned a2 = ((unsigned)(a + 15) ^ (unsigned)(b * 5)) & 255u;
    unsigned a3 = ((unsigned)(a + 22) ^ (unsigned)(b * 6)) & 255u;
    unsigned a4 = ((unsigned)(a + 29) ^ (unsigned)(b * 7)) & 255u;
    unsigned a5 = ((unsigned)(a + 36) ^ (unsigned)(b * 8)) & 255u;
    unsigned a6 = ((unsigned)(a + 43) ^ (unsigned)(b * 9)) & 255u;
    unsigned a7 = ((unsigned)(a + 50) ^ (unsigned)(b * 10)) & 255u;
    unsigned a8 = ((unsigned)(a + 57) ^ (unsigned)(b * 11)) & 255u;
    unsigned a9 = ((unsigned)(a + 64) ^ (unsigned)(b * 12)) & 255u;
    unsigned a10 = ((unsigned)(a + 71) ^ (unsigned)(b * 13)) & 255u;
    unsigned a11 = ((unsigned)(a + 78) ^ (unsigned)(b * 14)) & 255u;
    unsigned a12 = ((unsigned)(a + 85) ^ (unsigned)(b * 15)) & 255u;
    unsigned a13 = ((unsigned)(a + 92) ^ (unsigned)(b * 16)) & 255u;
    unsigned a14 = ((unsigned)(a + 99) ^ (unsigned)(b * 17)) & 255u;
    unsigned a15 = ((unsigned)(a + 106) ^ (unsigned)(b * 18)) & 255u;
    for (int i = 0; i < 3 + ((a >> 2) & 7); i++) {
        unsigned n0 = (a1 + 0) & 1023u;
        unsigned n1 = (a2 + 1) & 1023u;
        unsigned n2 = (a3 + 2) & 1023u;
        unsigned n3 = (a4 + 3) & 1023u;
        unsigned n4 = (a5 + 4) & 1023u;
        unsigned n5 = (a6 + 5) & 1023u;
        unsigned n6 = (a7 + 6) & 1023u;
        unsigned n7 = (a8 + 7) & 1023u;
        unsigned n8 = (a9 + 8) & 1023u;
        unsigned n9 = (a10 + 9) & 1023u;
        unsigned n10 = (a11 + 10) & 1023u;
        unsigned n11 = (a12 + 11) & 1023u;
        unsigned n12 = (a13 + 12) & 1023u;
        unsigned n13 = (a14 + 13) & 1023u;
        unsigned n14 = (a15 + 14) & 1023u;
        unsigned n15 = (a0 + 15) & 1023u;
        a0 = n0;
        a1 = n1;
        a2 = n2;
        a3 = n3;
        a4 = n4;
        a5 = n5;
        a6 = n6;
        a7 = n7;
        a8 = n8;
        a9 = n9;
        a10 = n10;
        a11 = n11;
        a12 = n12;
        a13 = n13;
        a14 = n14;
        a15 = n15;
    }
    return (int)(a0 * 1u + a1 * 2u + a2 * 3u + a3 * 4u + a4 * 5u + a5 * 6u + a6 * 7u + a7 * 8u + a8 * 9u + a9 * 10u + a10 * 11u + a11 * 12u + a12 * 13u + a13 * 14u + a14 * 15u + a15 * 16u);
}

/* Two disjoint swap cycles on the same back edge. */
int fx_phi_two_cycles(int a, int b) {
    unsigned x = (unsigned)a & 255u, y = (unsigned)b & 255u;
    unsigned p = ((unsigned)a >> 3) & 255u, q = ((unsigned)b >> 2) & 255u;
    for (int i = 0; i < 4 + (a & 7); i++) {
        unsigned nx = (y + 1u) & 1023u, ny = (x + 2u) & 1023u;
        unsigned np = (q + 3u) & 1023u, nq = (p + 5u) & 1023u;
        x = nx; y = ny; p = np; q = nq;
    }
    return (int)(x * 1000000u + y * 10000u + p * 100u + q);
}
/* Nested loops, swap cycle in the inner loop, accumulator phi outside. */
int fx_phi_nested_swap(int a, int b) {
    unsigned x = (unsigned)a & 127u, y = (unsigned)b & 127u;
    unsigned acc = 0;
    for (int i = 0; i < 2 + (a & 3); i++) {
        for (int j = 0; j < 2 + (b & 3); j++) {
            unsigned nx = (y + (unsigned)j) & 511u;
            unsigned ny = (x + (unsigned)i + 1u) & 511u;
            x = nx; y = ny;
        }
        acc = (acc + x * 3u + y) & 65535u;
    }
    return (int)(acc * 1000u + x * 10u + (y & 9u));
}
/* Conditional swap inside a loop: join phi + back-edge cycle together. */
int fx_phi_cond_swap(int a, int b) {
    unsigned x = (unsigned)a & 255u, y = (unsigned)b & 255u;
    for (int i = 0; i < 5 + ((a >> 1) & 7); i++) {
        if ((x + (unsigned)i) & 1u) {
            unsigned t = x; x = (y + 1u) & 1023u; y = t;
        } else {
            x = (x + 3u) & 1023u; y = (y + 7u) & 1023u;
        }
    }
    return (int)(x * 10000u + y);
}
/* Three-cycle with a dependent non-cycle copy reading a cycle member. */
int fx_phi_cycle_dep(int a, int b) {
    unsigned x = (unsigned)a & 255u, y = (unsigned)b & 255u, z = 3u, w = 0;
    for (int i = 0; i < 4 + (b & 7); i++) {
        unsigned nx = y, ny = z, nz = (x + 1u) & 1023u;
        w = (w + x) & 65535u;   /* reads old x: must precede x = y */
        x = nx; y = ny; z = nz;
    }
    return (int)(w * 100000u + x * 10000u + y * 100u + z);
}
