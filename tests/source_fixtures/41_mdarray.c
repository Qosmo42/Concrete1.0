/*
 * BINORYX source fixture 41: multi-dimensional indexing.
 *
 * Row-major addressing with runtime bounds, a 3-D array indexed by runtime
 * coordinates, and a flattened view of the same storage. All indices are
 * masked so no access leaves the object.
 */

#define N 8

int fx_md_runtime(int a, int b)
{
    int m[N][N];
    int i, j;
    unsigned acc = 0;
    int rows = (int)((unsigned)a % (N + 1));
    int cols = (int)((unsigned)b % (N + 1));

    for (i = 0; i < N; i++)
        for (j = 0; j < N; j++)
            m[i][j] = (i * N + j) ^ (a & 0xFF);
    for (i = 0; i < rows; i++)
        for (j = 0; j < cols; j++)
            acc = acc * 31u + (unsigned)m[i][j];
    return (int)acc;
}

int fx_md_diag(int a)
{
    int m[N][N];
    int i;
    int acc = 0;

    for (i = 0; i < N; i++)
        for (int j = 0; j < N; j++)
            m[i][j] = (int)((unsigned)a + (unsigned)(i * 3 + j * 5));
    for (i = 0; i < N; i++)
        acc += m[i][i] - m[i][N - 1 - i];
    return acc;
}

int fx_md3(int a, int b, int c)
{
    int cube[4][4][4];
    int i, j, k;
    unsigned acc = 0;
    int x = (int)((unsigned)a & 3u);
    int y = (int)((unsigned)b & 3u);
    int z = (int)((unsigned)c & 3u);

    for (i = 0; i < 4; i++)
        for (j = 0; j < 4; j++)
            for (k = 0; k < 4; k++)
                cube[i][j][k] = (i << 8) | (j << 4) | k;
    for (i = 0; i <= x; i++)
        for (j = 0; j <= y; j++)
            for (k = 0; k <= z; k++)
                acc += (unsigned)cube[i][j][k];
    return (int)acc;
}

/* The same storage viewed both ways: 2-D indexing vs a flat pointer walk. */
int fx_md_flat_equiv(int a)
{
    int m[N][N];
    int *flat = &m[0][0];
    int i, j;
    unsigned acc = 0;
    int r = (int)((unsigned)a & (N - 1));

    for (i = 0; i < N; i++)
        for (j = 0; j < N; j++)
            m[i][j] = i * 10 + j;
    for (i = 0; i <= r; i++)
        acc += (unsigned)m[i][i];
    for (i = 0; i < N * N; i += 7)
        acc = acc * 3u + (unsigned)flat[i];
    return (int)acc;
}

/* Column-major traversal of row-major storage: strided access. */
int fx_md_column(int a)
{
    int m[N][N];
    int i, j;
    unsigned acc = 0;
    int step = (int)((unsigned)a % 4u) + 1;

    for (i = 0; i < N; i++)
        for (j = 0; j < N; j++)
            m[i][j] = (i + 1) * (j + 2);
    for (j = 0; j < N; j += step)
        for (i = 0; i < N; i++)
            acc ^= (unsigned)m[i][j];
    return (int)acc;
}
