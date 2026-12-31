/* Harness fixture: typedefs, enum, struct, named locals/params/globals. */
#include <stdint.h>
#include <stddef.h>

typedef int score_t;
typedef unsigned long mask_t;
typedef struct point point_t;

enum color { COLOR_RED = 1, COLOR_GREEN = 2, COLOR_BLUE = 4, COLOR_ALPHA = 8 };

struct point {
    int x;
    int y;
    enum color shade;
    score_t score;
};

static const int k_weights[4] = {3, 5, 7, 11};
long g_counter_seed = 12345;
static score_t g_best_score = -7;

static score_t point_score(const point_t *pt, mask_t mask)
{
    score_t total = pt->x * 3 + pt->y * 5 + pt->score;
    if (pt->shade & COLOR_ALPHA)
        total += 100;
    return (score_t)(total & (score_t)mask);
}

long fx_point(long a, long b, long c)
{
    struct point pt;
    enum color shade = (enum color)(1 << (a & 3));
    pt.x = (int)(a & 0x3ff) - 200;
    pt.y = (int)(b & 0x3ff) - 100;
    pt.shade = shade;
    pt.score = (score_t)(c & 0xff);
    mask_t mask = (mask_t)(0xffffffu ^ (unsigned)(b & 0xff));
    return point_score(&pt, mask) + k_weights[a & 3] + g_best_score;
}

long fx_mixed_widths(long a, long b, long c)
{
    int8_t small = (int8_t)a;
    uint16_t medium = (uint16_t)b;
    int32_t wide = (int32_t)c;
    uint64_t huge = (uint64_t)(a * 2654435761u);
    char letter = (char)('A' + (a & 25));
    unsigned char byte = (unsigned char)(b >> 3);
    short delta = (short)(c - a);
    size_t count = (size_t)((a & 15) + 1);
    long acc = small + medium + wide + (long)(huge >> 40) + letter + byte + delta;
    acc += (long)count * g_counter_seed % 97;
    return acc;
}
