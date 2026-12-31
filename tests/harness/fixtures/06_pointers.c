/* Harness fixture: pointer arithmetic, linked nodes, out-parameters. */
#include <stddef.h>

struct node {
    long value;
    struct node *next;
    const char *tag;
};

typedef struct node node_t;

static long list_sum(const node_t *head, long *count_out)
{
    long acc = 0;
    long count = 0;
    for (const node_t *cur = head; cur; cur = cur->next) {
        acc += cur->value * (count + 1);
        if (cur->tag)
            acc += cur->tag[0];
        count++;
    }
    if (count_out)
        *count_out = count;
    return acc;
}

long fx_list(long a, long b, long c)
{
    node_t nodes[6];
    long n = (a & 3) + 3;
    for (long i = 0; i < n; i++) {
        nodes[i].value = ((b >> (i * 4)) & 0xf) + i * 7 + (c & 3);
        nodes[i].next = (i + 1 < n) ? &nodes[i + 1] : (node_t *)0;
        nodes[i].tag = (i & 1) ? "odd" : "even";
    }
    long count = 0;
    long total = list_sum(&nodes[0], &count);
    return total + count * 1000;
}

static void swap_values(long *x, long *y)
{
    long tmp = *x;
    *x = *y;
    *y = tmp;
}

long fx_pointer_math(long a, long b, long c)
{
    long data[10];
    for (int i = 0; i < 10; i++)
        data[i] = ((a >> i) & 31) + i * 3 - (b & 7);
    long *begin = &data[0];
    long *end = &data[10];
    long acc = 0;
    for (long *p = begin; p < end; p++)
        acc += *p * (long)(p - begin + 1);
    swap_values(&data[a & 7], &data[(b & 7) + 2]);
    acc += data[0] - data[9] + (c & 0xff);
    return acc;
}
