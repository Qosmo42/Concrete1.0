/*
 * BINORYX source fixture 20: fixed-size integer matrices.
 *
 * 3x3 and 4x4 multiply, transpose and cofactor-expansion determinants on
 * stack arrays with constant bounds. Entries are masked to 0..7 so no
 * intermediate product can leave int range.
 */

#define FX_R3 3
#define FX_R4 4

/* Next state of a wrapping LCG; unsigned arithmetic wraps by definition. */
static unsigned fx_next(unsigned x)
{
    return x * 1664525u + 1013904223u;
}

/* Deterministic fill: mixing the seed through the LCG keeps every entry well
 * spread, so even seed 0 does not produce a rank-deficient matrix. */
static void fx_fill3(int m[3][3], int seed, int salt)
{
    unsigned x = (unsigned)seed * 2654435761u + (unsigned)salt;
    int r, c;

    for (r = 0; r < FX_R3; r++) {
        for (c = 0; c < FX_R3; c++) {
            x = fx_next(x);
            m[r][c] = (int)((x >> 13) & 7u);
        }
    }
}

static void fx_fill4(int m[4][4], int seed, int salt)
{
    unsigned x = (unsigned)seed * 2654435761u + (unsigned)salt;
    int r, c;

    for (r = 0; r < FX_R4; r++) {
        for (c = 0; c < FX_R4; c++) {
            x = fx_next(x);
            m[r][c] = (int)((x >> 13) & 7u);
        }
    }
}

/* Determinant of a 3x3 by direct cofactor expansion along row 0. */
static int fx_det3(const int m[3][3])
{
    int a = m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]);
    int b = m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]);
    int c = m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);

    return a - b + c;
}

static void fx_mul3(const int a[3][3], const int b[3][3], int out[3][3])
{
    int r, c, k;

    for (r = 0; r < FX_R3; r++) {
        for (c = 0; c < FX_R3; c++) {
            int sum = 0;

            for (k = 0; k < FX_R3; k++)
                sum += a[r][k] * b[k][c];
            out[r][c] = sum;
        }
    }
}

/* Determinant of the 3x3 minor obtained by dropping row 0 and skip_col. */
static int fx_minor3(const int m[4][4], int skip_col)
{
    int minor[3][3];
    int r, c, mr = 0;

    for (r = 1; r < FX_R4; r++) {
        int mc = 0;

        for (c = 0; c < FX_R4; c++) {
            if (c == skip_col)
                continue;
            minor[mr][mc] = m[r][c];
            mc++;
        }
        mr++;
    }
    return fx_det3(minor);
}

/* Determinant of a 4x4 by cofactor expansion along row 0. */
static int fx_det4(const int m[4][4])
{
    long total = 0;
    int c;

    for (c = 0; c < FX_R4; c++) {
        int minor = fx_minor3(m, c);
        long term = (long)m[0][c] * (long)minor;

        if (c & 1)
            total -= term;
        else
            total += term;
    }
    return (int)total;
}

/* C = A * B on 3x3 stacks; report trace(C) plus det(C). */
int fx_mat3_multiply(int seed)
{
    int a[3][3];
    int b[3][3];
    int c[3][3];
    int trace;

    fx_fill3(a, seed, 1);
    fx_fill3(b, seed, 5);
    fx_mul3(a, b, c);
    trace = c[0][0] + c[1][1] + c[2][2];
    return trace * 100 + fx_det3(c);
}

/* Transpose in place and fold every element into a checksum. */
int fx_mat3_transpose(int seed)
{
    int m[3][3];
    int r, c;
    int acc = 0;

    fx_fill3(m, seed, 2);
    for (r = 0; r < FX_R3; r++) {
        for (c = r + 1; c < FX_R3; c++) {
            int tmp = m[r][c];

            m[r][c] = m[c][r];
            m[c][r] = tmp;
        }
    }
    for (r = 0; r < FX_R3; r++)
        for (c = 0; c < FX_R3; c++)
            acc = acc * 3 + m[r][c];
    return acc;
}

int fx_mat4_determinant(int seed)
{
    int m[4][4];

    fx_fill4(m, seed, 3);
    return fx_det4(m);
}

/* 4x4 multiply, reporting only the trace so nothing can overflow. */
int fx_mat4_multiply_trace(int seed)
{
    int a[4][4];
    int b[4][4];
    int r, c, k;
    int trace = 0;

    fx_fill4(a, seed, 4);
    fx_fill4(b, seed, 6);
    for (r = 0; r < FX_R4; r++) {
        for (c = 0; c < FX_R4; c++) {
            int sum = 0;

            for (k = 0; k < FX_R4; k++)
                sum += a[r][k] * b[k][c];
            if (c == r)
                trace += sum;
        }
    }
    return trace;
}
