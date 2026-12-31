/*
 * BINORYX source fixture 22: sorting and searching on a local int[32].
 *
 * Bubble, insertion and selection sort, binary search over the sorted array,
 * and a Lomuto partition step. The array is filled deterministically from the
 * argument so every call sees the same data.
 */

#define FX_N 32

/* Simple wrapping LCG; unsigned arithmetic wraps by definition. */
static void fx_fill(int a[FX_N], int seed)
{
    unsigned x = (unsigned)seed;
    int i;

    for (i = 0; i < FX_N; i++) {
        x = x * 1664525u + 1013904223u;
        a[i] = (int)((x >> 16) & 0xFFu) - 128;
    }
}

/* Position-weighted sum; the weights make permutations distinguishable. */
static int fx_checksum(const int a[FX_N])
{
    long acc = 0;
    int i;

    for (i = 0; i < FX_N; i++)
        acc += (long)a[i] * (long)(i + 1);
    return (int)(acc & 0x7FFFFFFFL);
}

static void fx_bubble(int a[FX_N])
{
    int i, j;

    for (i = 0; i < FX_N - 1; i++) {
        int swapped = 0;

        for (j = 0; j < FX_N - 1 - i; j++) {
            if (a[j] > a[j + 1]) {
                int tmp = a[j];

                a[j] = a[j + 1];
                a[j + 1] = tmp;
                swapped = 1;
            }
        }
        if (!swapped)
            break;
    }
}

static void fx_insertion(int a[FX_N])
{
    int i;

    for (i = 1; i < FX_N; i++) {
        int key = a[i];
        int j = i - 1;

        while (j >= 0 && a[j] > key) {
            a[j + 1] = a[j];
            j--;
        }
        a[j + 1] = key;
    }
}

static void fx_selection(int a[FX_N])
{
    int i, j;

    for (i = 0; i < FX_N - 1; i++) {
        int best = i;

        for (j = i + 1; j < FX_N; j++)
            if (a[j] < a[best])
                best = j;
        if (best != i) {
            int tmp = a[i];

            a[i] = a[best];
            a[best] = tmp;
        }
    }
}

/* Classic binary search over an ascending array; returns index or -1. */
static int fx_binary_search(const int a[FX_N], int key)
{
    int lo = 0;
    int hi = FX_N - 1;

    while (lo <= hi) {
        int mid = lo + (hi - lo) / 2;

        if (a[mid] == key)
            return mid;
        if (a[mid] < key)
            lo = mid + 1;
        else
            hi = mid - 1;
    }
    return -1;
}

/* Lomuto partition around the middle element as pivot. */
static int fx_partition(int a[FX_N])
{
    int pivot = a[FX_N / 2];
    int store = 0;
    int i;

    for (i = 0; i < FX_N; i++) {
        if (a[i] < pivot) {
            int tmp = a[i];

            a[i] = a[store];
            a[store] = tmp;
            store++;
        }
    }
    return store;
}

int fx_sort_bubble(int seed)
{
    int a[FX_N];

    fx_fill(a, seed);
    fx_bubble(a);
    return fx_checksum(a);
}

int fx_sort_insertion(int seed)
{
    int a[FX_N];

    fx_fill(a, seed);
    fx_insertion(a);
    return fx_checksum(a);
}

int fx_sort_selection(int seed)
{
    int a[FX_N];

    fx_fill(a, seed);
    fx_selection(a);
    return fx_checksum(a);
}

/* Search for a value known to be present, then for one that is not. */
int fx_search_probe(int seed)
{
    int a[FX_N];
    int found;
    int missing;

    fx_fill(a, seed);
    fx_insertion(a);
    found = fx_binary_search(a, a[FX_N / 3]);
    missing = fx_binary_search(a, 1000);
    return found * 2 + (missing < 0 ? 1 : 0);
}

int fx_partition_probe(int seed)
{
    int a[FX_N];
    int split;

    fx_fill(a, seed);
    split = fx_partition(a);
    return split * 256 + fx_checksum(a) % 256;
}
