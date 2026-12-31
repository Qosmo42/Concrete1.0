/*
 * BINORYX source fixture 46: multi-dimensional arrays.
 *
 * 3-D and 4-D local arrays, pointer-to-array walks, a variable-length array
 * whose bound comes from the (masked) argument, and a ragged array built
 * from pointers to rows of different lengths.
 */

static void fill_cube(int cube[3][4][5], int seed)
{
    int i, j, k;

    for (i = 0; i < 3; i++)
        for (j = 0; j < 4; j++)
            for (k = 0; k < 5; k++)
                cube[i][j][k] = (int)(((unsigned)seed >> ((i + j + k) & 15)) & 0xFFu)
                                + i * 100 + j * 10 + k;
}

int fx_cube_sum(int a)
{
    int cube[3][4][5];
    unsigned acc = 0;
    int i, j, k;

    fill_cube(cube, a);
    for (i = 0; i < 3; i++)
        for (j = 0; j < 4; j++)
            for (k = 0; k < 5; k++)
                acc = acc * 3u + (unsigned)cube[i][j][k];
    return (int)acc;
}

int fx_cube_slice(int a, int b)
{
    int cube[3][4][5];
    int plane = (int)((unsigned)b % 3u);
    unsigned acc = 0;
    int j, k;

    fill_cube(cube, a);
    for (j = 0; j < 4; j++)
        for (k = 0; k < 5; k++)
            acc += (unsigned)cube[plane][j][k] * (unsigned)(j + k + 1);
    return (int)acc;
}

int fx_cube_ptr_walk(int a)
{
    int cube[3][4][5];
    int (*p)[4][5] = cube;
    unsigned acc = 0;
    int i, j, k;

    fill_cube(cube, a);
    for (i = 0; i < 3; i++, p++)
        for (j = 0; j < 4; j++)
            for (k = 0; k < 5; k++)
                acc += (unsigned)(*p)[j][k] ^ (unsigned)(i * j * k);
    return (int)acc;
}

int fx_array4d(int a)
{
    int arr[2][3][2][4];
    unsigned acc = 0;
    int i, j, k, l;

    for (i = 0; i < 2; i++)
        for (j = 0; j < 3; j++)
            for (k = 0; k < 2; k++)
                for (l = 0; l < 4; l++) {
                    arr[i][j][k][l] = ((a >> (l & 7)) & 0x3F) + i * 7 + j * 3 + k;
                    acc = acc * 5u + (unsigned)arr[i][j][k][l];
                }
    return (int)acc;
}

int fx_vla_sum(int a, int b)
{
    int n = (int)((unsigned)a & 7u) + 1;
    int m = (int)((unsigned)b & 3u) + 1;
    int vla[n][m];
    unsigned acc = 0;
    int i, j;

    for (i = 0; i < n; i++)
        for (j = 0; j < m; j++) {
            vla[i][j] = i * m + j + (a & 0xFF);
            acc = acc * 7u + (unsigned)vla[i][j];
        }
    return (int)acc + n * 1000 + m;
}

static const int row0[3] = { 5, 9, 2 };
static const int row1[5] = { 7, 1, 8, 3, 6 };
static const int row2[2] = { 4, 0 };
static const int row3[4] = { 9, 9, 1, 2 };
static const int *const ragged[4] = { row0, row1, row2, row3 };
static const int ragged_len[4] = { 3, 5, 2, 4 };

int fx_ragged_sum(int a)
{
    unsigned acc = (unsigned)(a & 0xFF);
    int i, j;

    for (i = 0; i < 4; i++)
        for (j = 0; j < ragged_len[i]; j++)
            acc = acc * 11u + (unsigned)ragged[i][j] + (unsigned)((a >> i) & 3);
    return (int)acc;
}

int fx_md_transpose(int a)
{
    int m[4][6];
    int t[6][4];
    unsigned acc = 0;
    int i, j;

    for (i = 0; i < 4; i++)
        for (j = 0; j < 6; j++)
            m[i][j] = (int)(((unsigned)a >> ((i * 6 + j) & 15)) & 0x3Fu) + i - j;
    for (i = 0; i < 4; i++)
        for (j = 0; j < 6; j++)
            t[j][i] = m[i][j] * 2;
    for (i = 0; i < 6; i++)
        for (j = 0; j < 4; j++)
            acc = acc * 13u + (unsigned)t[i][j];
    return (int)acc;
}
