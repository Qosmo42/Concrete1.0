/*
 * BINORYX source fixture 63: sorting and searching algorithms.
 *
 * Insertion sort, recursive quicksort, heap sort (sift-down), merge sort
 * with an auxiliary buffer, counting sort, binary search and last-match
 * linear search. Inputs are derived from the seed with a small LCG.
 */

#define SN 24

static void fill_rand(int *v, int n, int seed)
{
    unsigned s = (unsigned)seed * 2654435761u + 12345u;
    int i;

    for (i = 0; i < n; i++) {
        s = s * 1664525u + 1013904223u;
        v[i] = (int)((s >> 16) & 0xFFu);
    }
}

static unsigned hash_arr(const int *v, int n)
{
    unsigned acc = 0;
    int i;

    for (i = 0; i < n; i++)
        acc = acc * 31u + (unsigned)v[i];
    return acc;
}

int fx_insertion_sort(int a)
{
    int v[SN];
    int i, j;

    fill_rand(v, SN, a);
    for (i = 1; i < SN; i++) {
        int tmp = v[i];

        for (j = i - 1; j >= 0 && v[j] > tmp; j--)
            v[j + 1] = v[j];
        v[j + 1] = tmp;
    }
    return (int)hash_arr(v, SN);
}

static void quicksort_rec(int *v, int lo, int hi)
{
    int i, j, pivot, tmp;

    if (lo >= hi)
        return;
    pivot = v[lo + (hi - lo) / 2];
    i = lo;
    j = hi;
    while (i <= j) {
        while (v[i] < pivot)
            i++;
        while (v[j] > pivot)
            j--;
        if (i <= j) {
            tmp = v[i];
            v[i] = v[j];
            v[j] = tmp;
            i++;
            j--;
        }
    }
    quicksort_rec(v, lo, j);
    quicksort_rec(v, i, hi);
}

int fx_quicksort(int a)
{
    int v[SN];

    fill_rand(v, SN, a);
    quicksort_rec(v, 0, SN - 1);
    return (int)hash_arr(v, SN);
}

static void sift_down(int *v, int root, int n)
{
    for (;;) {
        int child = root * 2 + 1;
        int tmp;

        if (child >= n)
            return;
        if (child + 1 < n && v[child] < v[child + 1])
            child++;
        if (v[root] >= v[child])
            return;
        tmp = v[root];
        v[root] = v[child];
        v[child] = tmp;
        root = child;
    }
}

int fx_heap_sort(int a)
{
    int v[SN];
    int i;

    fill_rand(v, SN, a);
    for (i = SN / 2 - 1; i >= 0; i--)
        sift_down(v, i, SN);
    for (i = SN - 1; i > 0; i--) {
        int tmp = v[0];

        v[0] = v[i];
        v[i] = tmp;
        sift_down(v, 0, i);
    }
    return (int)hash_arr(v, SN);
}

static void merge_rec(int *v, int *tmp, int lo, int hi)
{
    int mid, i, j, k;

    if (hi - lo < 2)
        return;
    mid = lo + (hi - lo) / 2;
    merge_rec(v, tmp, lo, mid);
    merge_rec(v, tmp, mid, hi);
    i = lo;
    j = mid;
    k = lo;
    while (i < mid && j < hi)
        tmp[k++] = (v[i] <= v[j]) ? v[i++] : v[j++];
    while (i < mid)
        tmp[k++] = v[i++];
    while (j < hi)
        tmp[k++] = v[j++];
    for (i = lo; i < hi; i++)
        v[i] = tmp[i];
}

int fx_merge_sort(int a)
{
    int v[SN];
    int tmp[SN];

    fill_rand(v, SN, a);
    merge_rec(v, tmp, 0, SN);
    return (int)hash_arr(v, SN);
}

int fx_counting_sort(int a)
{
    int v[SN];
    int counts[16];
    unsigned acc = 0;
    int i, val;

    fill_rand(v, SN, a);
    for (i = 0; i < 16; i++)
        counts[i] = 0;
    for (i = 0; i < SN; i++)
        counts[v[i] & 15]++;
    for (val = 0; val < 16; val++)
        for (i = 0; i < counts[val]; i++)
            acc = acc * 17u + (unsigned)val;
    return (int)acc;
}

int fx_binary_search(int a, int b)
{
    int v[SN];
    int lo = 0;
    int hi = SN - 1;
    int key;
    int found = -1;

    fill_rand(v, SN, a);
    quicksort_rec(v, 0, SN - 1);
    key = v[(unsigned)b % SN];
    while (lo <= hi) {
        int mid = lo + (hi - lo) / 2;

        if (v[mid] == key) {
            found = mid;
            break;
        }
        if (v[mid] < key)
            lo = mid + 1;
        else
            hi = mid - 1;
    }
    return found * 1000 + key;
}

int fx_search_last(int a, int b)
{
    int v[SN];
    int want;
    int last = -1;
    int i;

    fill_rand(v, SN, a);
    want = v[(unsigned)b % SN] & 15;
    for (i = 0; i < SN; i++)
        if ((v[i] & 15) == want)
            last = i;
    return last * 100 + want;
}
