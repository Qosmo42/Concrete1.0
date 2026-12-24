/* Runtime half of compat/compat.h. */
#include <time.h>
#include <unistd.h>
#include "compat.h"
u64 compat_ms(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return (u64)t.tv_sec * 1000 + (u64)(t.tv_nsec / 1000000); }
void compat_us(unsigned us) { if (us >= 50) usleep(us); }   /* a register access over USB takes longer than less */
void compat_log(const char *level, const char *fmt, ...)
{
    char b[512];
    int n = snprintf(b, sizeof(b), "[%s] ", level), k;
    va_list a;
    va_start(a, fmt);
    k = vsnprintf(b + n, sizeof(b) - (size_t)n - 1, fmt, a);
    va_end(a);
    n = k < 0 ? n : n + k < (int)sizeof(b) - 2 ? n + k : (int)sizeof(b) - 2;
    if (b[n - 1] != '\n') b[n++] = '\n';
    if (write(2, b, (unsigned)n) < 0) return;
}
static struct work_struct *g_work;
void compat_cancel(struct work_struct *w)
{
    struct work_struct **p;
    for (p = &g_work; *p; p = &(*p)->next)
        if (*p == w) { *p = w->next; break; }
    w->pending = false;
}
void compat_queue(struct work_struct *w, unsigned long delay)
{
    if (w->pending) return;
    w->pending = true; w->due = compat_ms() + delay; w->next = g_work; g_work = w;
}
void compat_run_work(void)
{
    u64 now = compat_ms();
    struct work_struct *w;
    for (;;) {
        for (w = g_work; w && w->due > now; w = w->next) ;
        if (!w) return;
        compat_cancel(w);
        w->func(w);
    }
}
void compat_timer_fn(struct work_struct *w) { struct timer_list *t = container_of(w, struct timer_list, work); t->fn(t); }
struct sk_buff *dev_alloc_skb(unsigned n)
{
    struct sk_buff *s = calloc(1, sizeof(*s));
    if (!s) return NULL;
    s->size = n + 128;
    s->head = malloc(s->size);
    if (!s->head) { free(s); return NULL; }
    s->data = s->head + 64;
    return s;
}
void compat_free_skb(struct sk_buff *s) { if (s) { free(s->head); free(s); } }
int request_firmware_nowait(void *module, bool uevent, const char *name, struct device *d, gfp_t f, void *context,
                            void (*cont)(const struct firmware *fw, void *context))
{
    const char *dir = getenv("NBTWIFI_FW");
    char path[512];
    struct firmware *fw = calloc(1, sizeof(*fw));
    u8 *b = malloc(65536);
    FILE *h;
    const char *base = strrchr(name, '/');
    (void)module; (void)uevent; (void)d; (void)f;
    snprintf(path, sizeof(path), "%s/%s", dir ? dir : ".", base ? base + 1 : name);
    h = fopen(path, "rb");
    if (!h) { compat_log("err", "no firmware file %s", path); cont(NULL, context); return 0; }
    fw->size = fread(b, 1, 65536, h);
    fw->data = b;
    fclose(h);
    cont(fw, context);
    return 0;
}
