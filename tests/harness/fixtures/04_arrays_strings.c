/* Harness fixture: local/global arrays, char buffers, string walking. */
#include <stddef.h>

static const char k_banner[] = "binoryx-harness";
static const int k_table[8] = {9, 4, 7, 1, 8, 3, 6, 2};
char g_label[16] = "seed-label";
long g_table_copy[4] = {10, 20, 30, 40};

static long checksum(const char *text, size_t len)
{
    long acc = 0;
    for (size_t i = 0; i < len && text[i]; i++)
        acc = acc * 33 + (unsigned char)text[i];
    return acc & 0xffffff;
}

long fx_buffer(long a, long b, long c)
{
    char buffer[32];
    int values[12];
    long n = (a & 7) + 4;
    for (long i = 0; i < n; i++) {
        values[i] = (int)((b >> (i & 15)) & 0xff) + k_table[i & 7];
        buffer[i] = (char)('a' + ((values[i] + (int)c) % 26));
    }
    buffer[n] = '\0';
    long acc = checksum(buffer, sizeof(buffer));
    for (long i = 0; i < n; i++)
        acc += values[i] * (i + 2);
    return acc + checksum(k_banner, sizeof(k_banner)) % 1000;
}

long fx_globals(long a, long b, long c)
{
    /* Write-then-read only: deterministic across repeated calls. */
    g_label[0] = (char)('A' + (a & 25));
    g_label[1] = (char)('a' + (b & 25));
    g_table_copy[a & 3] = (b ^ c) & 0xfff;
    long acc = checksum(g_label, sizeof(g_label));
    for (int i = 0; i < 4; i++)
        acc += g_table_copy[i] * (i + 1);
    return acc & 0xffffff;
}
