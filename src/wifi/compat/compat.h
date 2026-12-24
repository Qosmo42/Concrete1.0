/* A small stand-in for the parts of the Linux kernel API that the rtw88 sources use, for a plain user program
 * (QNX 6.5, macOS). Written for this project; contains no kernel code. One big lock instead of the kernel's many:
 * the driver is only entered from one thread at a time. */
#ifndef NBT_COMPAT_H
#define NBT_COMPAT_H
#include <stdint.h>
#include <stddef.h>
#include <stdarg.h>
#include <string.h>
#include <stdio.h>
#include <stdlib.h>
#include <errno.h>
#include <limits.h>

typedef uint8_t u8, __u8; typedef uint16_t u16, __u16; typedef uint32_t u32, __u32; typedef uint64_t u64, __u64;
typedef int8_t s8; typedef int16_t s16; typedef int32_t s32; typedef int64_t s64;
typedef u16 __le16, __be16; typedef u32 __le32, __be32; typedef u64 __le64; typedef u32 gfp_t;
#ifndef __cplusplus
#include <stdbool.h>
#endif
/* both targets are little endian; the driver asks for __LITTLE_ENDIAN with #ifdef */
#ifndef __LITTLE_ENDIAN
#define __LITTLE_ENDIAN 1234
#endif
#define cpu_to_le16(x) ((u16)(x))
#define cpu_to_le32(x) ((u32)(x))
#define cpu_to_le64(x) ((u64)(x))
#define le16_to_cpu(x) ((u16)(x))
#define le32_to_cpu(x) ((u32)(x))
#define le64_to_cpu(x) ((u64)(x))
#define le16_to_cpup(p) (*(const u16 *)(p))
#define le32_to_cpup(p) (*(const u32 *)(p))
static inline void le16_add_cpu(__le16 *p, u16 v) { *p += v; }
static inline void le32_add_cpu(__le32 *p, u32 v) { *p += v; }
static inline u32 get_unaligned_le32(const void *p) { u32 v; memcpy(&v, p, 4); return v; }
static inline u16 get_unaligned_le16(const void *p) { u16 v; memcpy(&v, p, 2); return v; }

#define __nonstring
#define __packed __attribute__((packed))
#undef __aligned
#define __aligned(x) __attribute__((aligned(x)))
#define __maybe_unused __attribute__((unused))
#define __always_unused __attribute__((unused))
#define __must_check
#define __iomem
#define __force
#define __rcu
#define __init
#define __exit
#define fallthrough __attribute__((fallthrough))
#define likely(x) (x)
#define unlikely(x) (x)
#define noinline __attribute__((noinline))
#define EXPORT_SYMBOL(x) struct compat_export_dummy
#define MODULE_AUTHOR(x) struct compat_export_dummy
#define MODULE_DESCRIPTION(x) struct compat_export_dummy
#define MODULE_LICENSE(x) struct compat_export_dummy
#define MODULE_FIRMWARE(x) struct compat_export_dummy
#define MODULE_PARM_DESC(a, b) struct compat_export_dummy
#define MODULE_DEVICE_TABLE(a, b) struct compat_export_dummy
#define module_param_named(a, b, c, d) struct compat_export_dummy
#define THIS_MODULE NULL
#define IS_ENABLED(x) 0
#define BUILD_BUG_ON(c) _Static_assert(!(c), "BUILD_BUG_ON")
#define static_assert _Static_assert
#define WARN(c, ...) ({ bool c_ = !!(c); if (c_) compat_log("WARN", __VA_ARGS__); c_; })
#define WARN_ON(c) ({ bool c_ = !!(c); if (c_) compat_log("WARN", "%s:%d\n", __FILE__, __LINE__); c_; })
#define WARN_ON_ONCE(c) WARN_ON(c)
#define WARN_ONCE WARN
#define container_of(p, t, m) ((t *)((char *)(p) - offsetof(t, m)))
#define ARRAY_SIZE(a) (sizeof(a) / sizeof((a)[0]))
#define READ_ONCE(x) (*(volatile __typeof__(x) *)&(x))
#define WRITE_ONCE(x, v) (*(volatile __typeof__(x) *)&(x) = (v))
#define min(a, b) ({ __typeof__(a) a_ = (a); __typeof__(b) b_ = (b); a_ < b_ ? a_ : b_; })
#define max(a, b) ({ __typeof__(a) a_ = (a); __typeof__(b) b_ = (b); a_ > b_ ? a_ : b_; })
#define min_t(t, a, b) ({ t a_ = (a); t b_ = (b); a_ < b_ ? a_ : b_; })
#define max_t(t, a, b) ({ t a_ = (a); t b_ = (b); a_ > b_ ? a_ : b_; })
#define min3(a, b, c) min(min(a, b), c)
#define clamp(v, l, h) ({ __typeof__(v) v_ = (v); v_ < (l) ? (l) : v_ > (h) ? (h) : v_; })
#define clamp_t(t, v, l, h) ({ t v_ = (v); v_ < (t)(l) ? (t)(l) : v_ > (t)(h) ? (t)(h) : v_; })
#define swap(a, b) do { __typeof__(a) t_ = (a); (a) = (b); (b) = t_; } while (0)
#define abs(x) ({ __typeof__(x) x_ = (x); x_ < 0 ? -x_ : x_; })
#define DIV_ROUND_UP(n, d) (((n) + (d) - 1) / (d))
#define round_up(x, y) ((((x) - 1) | ((__typeof__(x))((y) - 1))) + 1)
#define ALIGN(x, a) (((x) + (a) - 1) & ~((__typeof__(x))(a) - 1))
#define PTR_ALIGN(p, a) ((__typeof__(p))(((uintptr_t)(p) + (a) - 1) & ~((uintptr_t)(a) - 1)))
#define IS_ALIGNED(x, a) (((x) & ((__typeof__(x))(a) - 1)) == 0)
#define U8_MAX 0xff
#define S8_MAX 127
#define S8_MIN (-128)
#define U16_MAX 0xffff
#define U32_MAX 0xffffffffu
#define upper_32_bits(x) ((u32)((u64)(x) >> 32))
#define lower_32_bits(x) ((u32)(x))
#ifndef ENOTSUPP
#define ENOTSUPP 524
#endif

void compat_log(const char *level, const char *fmt, ...);
struct device { void *d; };
#define dev_err(d, ...) compat_log("err", __VA_ARGS__)
#define dev_warn(d, ...) compat_log("warn", __VA_ARGS__)
#define dev_info(d, ...) compat_log("info", __VA_ARGS__)
#define dev_dbg(d, ...) do { } while (0)
#define KERN_INFO ""
#define KERN_DEBUG ""
#define DUMP_PREFIX_OFFSET 0
#define print_hex_dump(...) do { } while (0)
#define print_hex_dump_bytes(...) do { } while (0)
#define net_ratelimit() 0

/* ---- bits */
#undef BIT
#define BIT(n) (1UL << (n))
#define BIT_ULL(n) (1ULL << (n))
#define GENMASK(h, l) ((~0U >> (31 - (h))) & (~0U << (l)))
#define GENMASK_ULL(h, l) ((~0ULL >> (63 - (h))) & (~0ULL << (l)))
#define __ffs(x) ((unsigned)__builtin_ctzl(x))
#define ffs(x) __builtin_ffs(x)
#define __fls(x) (31u - (unsigned)__builtin_clz(x))
#define ilog2(x) (31 - __builtin_clz(x))
#define fls(x) ((x) ? 32 - __builtin_clz(x) : 0)
#define hweight8(x) __builtin_popcount((u8)(x))
#define hweight16(x) __builtin_popcount((u16)(x))
#define hweight32(x) __builtin_popcount((u32)(x))
#define hweight_long(x) __builtin_popcountl(x)
#define BITS_PER_LONG ((int)(8 * sizeof(long)))
#define BITS_PER_BYTE 8
#define BITS_PER_TYPE(t) (sizeof(t) * 8)
#define BITS_TO_LONGS(n) (((n) + BITS_PER_LONG - 1) / BITS_PER_LONG)
#define DECLARE_BITMAP(name, n) unsigned long name[BITS_TO_LONGS(n)]
static inline void set_bit(int n, unsigned long *p) { p[n / BITS_PER_LONG] |= 1UL << (n % BITS_PER_LONG); }
static inline void clear_bit(int n, unsigned long *p) { p[n / BITS_PER_LONG] &= ~(1UL << (n % BITS_PER_LONG)); }
static inline bool test_bit(int n, const unsigned long *p) { return p[n / BITS_PER_LONG] >> (n % BITS_PER_LONG) & 1; }
static inline bool test_and_set_bit(int n, unsigned long *p) { bool o = test_bit(n, p); set_bit(n, p); return o; }
static inline bool test_and_clear_bit(int n, unsigned long *p) { bool o = test_bit(n, p); clear_bit(n, p); return o; }
#define __set_bit set_bit
#define __clear_bit clear_bit
static inline unsigned long find_next_bit(const unsigned long *p, unsigned long n, unsigned long i)
{ for (; i < n && !test_bit((int)i, p); ++i) ; return i; }
static inline unsigned long find_next_zero_bit(const unsigned long *p, unsigned long n, unsigned long i)
{ for (; i < n && test_bit((int)i, p); ++i) ; return i; }
#define find_first_bit(p, n) find_next_bit(p, n, 0)
#define find_first_zero_bit(p, n) find_next_zero_bit(p, n, 0)
#define for_each_set_bit(b, p, n) for ((b) = find_first_bit(p, n); (b) < (n); (b) = find_next_bit(p, n, (b) + 1))
static inline void bitmap_zero(unsigned long *p, unsigned n) { memset(p, 0, BITS_TO_LONGS(n) * sizeof(long)); }

/* ---- bit fields */
#define COMPAT_SHIFT(m) (__builtin_ctzll((unsigned long long)(m)))
#define FIELD_GET(m, v) ((__typeof__(m))(((v) & (m)) >> COMPAT_SHIFT(m)))
#define FIELD_PREP(m, v) (((__typeof__(m))(v) << COMPAT_SHIFT(m)) & (m))
#define COMPAT_FIELDS(t, b) \
static inline b t##_get_bits(t v, b m) { return (b)((v & m) >> COMPAT_SHIFT(m)); } \
static inline t t##_encode_bits(b v, b m) { return (t)(((b)(v << COMPAT_SHIFT(m))) & m); } \
static inline t t##_replace_bits(t o, b v, b m) { return (t)((o & ~m) | t##_encode_bits(v, m)); } \
static inline void t##p_replace_bits(t *p, b v, b m) { *p = t##_replace_bits(*p, v, m); }
COMPAT_FIELDS(u8, u8) COMPAT_FIELDS(u16, u16) COMPAT_FIELDS(u32, u32)
#define le16_get_bits u16_get_bits
#define le16_encode_bits u16_encode_bits
#define le16p_replace_bits u16p_replace_bits
#define le16_replace_bits u16_replace_bits
#define le32_get_bits u32_get_bits
#define le32_encode_bits u32_encode_bits
#define le32p_replace_bits u32p_replace_bits
#define le32_replace_bits u32_replace_bits

/* ---- time: jiffies are milliseconds */
#define HZ 1000
u64 compat_ms(void);
void compat_us(unsigned us);
#define jiffies ((unsigned long)compat_ms())
#define msecs_to_jiffies(x) ((unsigned long)(x))
#define jiffies_to_msecs(x) ((unsigned)(x))
#define round_jiffies_relative(x) (x)
#define time_after(a, b) ((long)((b) - (a)) < 0)
#define time_is_before_jiffies(a) time_after(jiffies, a)
#define udelay(x) compat_us(x)
#define ndelay(x) compat_us(1)
#define mdelay(x) compat_us((x) * 1000u)
#define msleep(x) compat_us((x) * 1000u)
#define usleep_range(a, b) compat_us(a)
#define fsleep(a) compat_us(a)
#define cond_resched() do { } while (0)
#define in_interrupt() 0
#define might_sleep() do { } while (0)
typedef s64 ktime_t;
#define read_poll_timeout(op, val, cond, sleep_us, timeout_us, before, ...) ({ \
    u64 end_ = compat_ms() + (timeout_us) / 1000 + 2; int rc_ = 0; \
    if (before) compat_us(sleep_us); \
    for (;;) { (val) = op(__VA_ARGS__); if (cond) break; \
        if ((timeout_us) && compat_ms() > end_) { (val) = op(__VA_ARGS__); rc_ = (cond) ? 0 : -ETIMEDOUT; break; } \
        compat_us(sleep_us); } rc_; })
#define read_poll_timeout_atomic read_poll_timeout

/* ---- memory */
#define GFP_KERNEL 0u
#define GFP_ATOMIC 0u
#define kmalloc(n, f) malloc(n)
#define kzalloc(n, f) calloc(1, n)
#define kcalloc(c, n, f) calloc(c, n)
#define kmalloc_array(c, n, f) malloc((c) * (n))
#define kfree(p) free((void *)(p))
#define vmalloc(n) malloc(n)
#define vzalloc(n) calloc(1, n)
#define vfree(p) free(p)
static inline void *kmemdup(const void *s, size_t n, gfp_t f) { void *p = malloc(n); (void)f; if (p) memcpy(p, s, n); return p; }
#define struct_size(p, m, n) (sizeof(*(p)) + sizeof((p)->m[0]) * (n))

/* ---- locks: one thread */
typedef struct { int d; } spinlock_t; struct mutex { int d; }; typedef struct { int d; } wait_queue_head_t;
typedef struct { int v; } atomic_t;
#define atomic_read(a) ((a)->v)
#define atomic_set(a, x) ((a)->v = (x))
#define atomic_inc(a) (++(a)->v)
#define atomic_dec(a) (--(a)->v)
#define atomic_inc_return(a) (++(a)->v)
#define atomic_dec_return(a) (--(a)->v)
#define spin_lock_init(l) ((void)(l))
#define spin_lock(l) ((void)(l))
#define spin_unlock(l) ((void)(l))
#define spin_lock_bh spin_lock
#define spin_unlock_bh spin_unlock
#define spin_lock_irqsave(l, f) ((void)(l), (void)(f = 0))
#define spin_unlock_irqrestore(l, f) ((void)(l), (void)(f))
#define mutex_init(l) ((void)(l))
#define mutex_lock(l) ((void)(l))
#define mutex_unlock(l) ((void)(l))
#define lockdep_assert_held(l) ((void)(l))
#define rcu_read_lock() do { } while (0)
#define rcu_read_unlock() do { } while (0)
#define rcu_dereference(p) (p)
#define rcu_dereference_protected(p, c) (p)
#define rcu_access_pointer(p) (p)
#define local_bh_disable() do { } while (0)
#define local_bh_enable() do { } while (0)
#define init_waitqueue_head(w) ((void)(w))
#define wake_up(w) ((void)(w))
#define wait_event_timeout(w, c, t) ((c) ? 1 : 0)
struct completion { int done; };
#define init_completion(c) ((c)->done = 0)
#define reinit_completion(c) ((c)->done = 0)
#define complete(c) ((c)->done = 1)
#define complete_all(c) ((c)->done = 1)
#define wait_for_completion(c) ((void)(c))
#define wait_for_completion_timeout(c, t) ((c)->done)

/* ---- lists */
struct list_head { struct list_head *next, *prev; };
static inline void INIT_LIST_HEAD(struct list_head *h) { h->next = h->prev = h; }
static inline bool list_empty(const struct list_head *h) { return h->next == h; }
static inline void list_add(struct list_head *n, struct list_head *h) { n->next = h->next; n->prev = h; h->next->prev = n; h->next = n; }
static inline void list_add_tail(struct list_head *n, struct list_head *h) { n->prev = h->prev; n->next = h; h->prev->next = n; h->prev = n; }
static inline void list_del(struct list_head *n) { n->prev->next = n->next; n->next->prev = n->prev; }
static inline void list_del_init(struct list_head *n) { list_del(n); INIT_LIST_HEAD(n); }
#define list_entry(p, t, m) container_of(p, t, m)
#define list_first_entry(h, t, m) list_entry((h)->next, t, m)
#define list_first_entry_or_null(h, t, m) (list_empty(h) ? NULL : list_first_entry(h, t, m))
#define list_next_entry(p, m) list_entry((p)->m.next, __typeof__(*(p)), m)
#define list_for_each_entry(p, h, m) \
    for (p = list_first_entry(h, __typeof__(*p), m); &p->m != (h); p = list_next_entry(p, m))
#define list_for_each_entry_safe(p, n, h, m) \
    for (p = list_first_entry(h, __typeof__(*p), m), n = list_next_entry(p, m); &p->m != (h); p = n, n = list_next_entry(n, m))

/* ---- deferred work: run by compat_run_work() from the main loop */
struct work_struct { void (*func)(struct work_struct *); u64 due; bool pending; struct work_struct *next; };
struct delayed_work { struct work_struct work; };
struct timer_list { struct work_struct work; void (*fn)(struct timer_list *); };
struct workqueue_struct { int d; };
struct tasklet_struct { int d; };
#define INIT_WORK(w, f) ((w)->func = (f), (w)->pending = false)
#define INIT_DELAYED_WORK(w, f) INIT_WORK(&(w)->work, f)
#define to_delayed_work(w) container_of(w, struct delayed_work, work)
void compat_queue(struct work_struct *w, unsigned long delay);
void compat_cancel(struct work_struct *w);
void compat_run_work(void);
#define schedule_work(w) compat_queue(w, 0)
#define queue_work(q, w) ((void)(q), compat_queue(w, 0))
#define queue_delayed_work(q, w, d) ((void)(q), compat_queue(&(w)->work, d))
#define cancel_work_sync(w) compat_cancel(w)
#define cancel_delayed_work_sync(w) compat_cancel(&(w)->work)
#define cancel_delayed_work(w) compat_cancel(&(w)->work)
#define flush_work(w) ((void)(w))
void compat_timer_fn(struct work_struct *w);
#define timer_setup(t, f, x) ((t)->fn = (f), INIT_WORK(&(t)->work, compat_timer_fn))
#define mod_timer(t, at) compat_queue(&(t)->work, (at) - jiffies)
#define del_timer_sync(t) compat_cancel(&(t)->work)
#define timer_delete_sync(t) compat_cancel(&(t)->work)
#define timer_shutdown_sync(t) compat_cancel(&(t)->work)
#define from_timer(v, t, m) container_of(t, __typeof__(*(v)), m)
#define WQ_UNBOUND 0
#define WQ_HIGHPRI 0
#define WQ_BH 0
static inline struct workqueue_struct *alloc_workqueue(const char *n, int f, int m) { static struct workqueue_struct q; (void)n; (void)f; (void)m; return &q; }
#define create_singlethread_workqueue(n) alloc_workqueue(n, 0, 0)
#define destroy_workqueue(q) ((void)(q))
#define flush_workqueue(q) ((void)(q))

/* ---- packets */
struct sk_buff { struct sk_buff *next, *prev; unsigned char *head, *data; unsigned len, size; u16 queue_mapping; __be16 protocol; u8 priority; char cb[64] __aligned(8); };
struct sk_buff_head { struct sk_buff *next, *prev; unsigned qlen; spinlock_t lock; };
struct sk_buff *dev_alloc_skb(unsigned n);
#define alloc_skb(n, f) dev_alloc_skb(n)
#define netdev_alloc_skb(d, n) dev_alloc_skb(n)
#define __netdev_alloc_skb(d, n, f) dev_alloc_skb(n)
void compat_free_skb(struct sk_buff *s);
#define dev_kfree_skb(s) compat_free_skb(s)
#define dev_kfree_skb_any(s) compat_free_skb(s)
#define dev_kfree_skb_irq(s) compat_free_skb(s)
#define kfree_skb(s) compat_free_skb(s)
#define consume_skb(s) compat_free_skb(s)
static inline void skb_reserve(struct sk_buff *s, unsigned n) { s->data += n; }
static inline void *skb_put(struct sk_buff *s, unsigned n) { unsigned char *p = s->data + s->len; s->len += n; return p; }
static inline void *skb_put_zero(struct sk_buff *s, unsigned n) { return memset(skb_put(s, n), 0, n); }
static inline void *skb_put_data(struct sk_buff *s, const void *d, unsigned n) { return memcpy(skb_put(s, n), d, n); }
static inline void *skb_push(struct sk_buff *s, unsigned n) { s->data -= n; s->len += n; return s->data; }
static inline void *skb_pull(struct sk_buff *s, unsigned n) { s->data += n; s->len -= n; return s->data; }
static inline void skb_trim(struct sk_buff *s, unsigned n) { if (s->len > n) s->len = n; }
static inline unsigned skb_headroom(const struct sk_buff *s) { return (unsigned)(s->data - s->head); }
static inline unsigned skb_tailroom(const struct sk_buff *s) { return s->size - skb_headroom(s) - s->len; }
static inline u16 skb_get_queue_mapping(const struct sk_buff *s) { return s->queue_mapping; }
static inline void skb_queue_head_init(struct sk_buff_head *q) { q->next = q->prev = (struct sk_buff *)q; q->qlen = 0; }
static inline bool skb_queue_empty(const struct sk_buff_head *q) { return q->qlen == 0; }
static inline unsigned skb_queue_len(const struct sk_buff_head *q) { return q->qlen; }
static inline void skb_queue_tail(struct sk_buff_head *q, struct sk_buff *s)
{ s->next = (struct sk_buff *)q; s->prev = q->prev; q->prev->next = s; q->prev = s; q->qlen++; }
static inline void skb_unlink(struct sk_buff *s, struct sk_buff_head *q) { s->prev->next = s->next; s->next->prev = s->prev; q->qlen--; }
static inline struct sk_buff *skb_dequeue(struct sk_buff_head *q) { struct sk_buff *s = q->qlen ? q->next : NULL; if (s) skb_unlink(s, q); return s; }
static inline void skb_queue_purge(struct sk_buff_head *q) { struct sk_buff *s; while ((s = skb_dequeue(q))) compat_free_skb(s); }
#define __skb_queue_tail skb_queue_tail
#define __skb_dequeue skb_dequeue
#define __skb_unlink skb_unlink
#define skb_queue_walk(q, s) for (s = (q)->next; s != (struct sk_buff *)(q); s = s->next)
#define skb_queue_walk_safe(q, s, t) for (s = (q)->next, t = s->next; s != (struct sk_buff *)(q); s = t, t = s->next)

/* ---- exponentially weighted moving average */
#define DECLARE_EWMA(name, prec, rcp) \
struct ewma_##name { unsigned long internal; }; \
static inline void ewma_##name##_init(struct ewma_##name *e) { e->internal = 0; } \
static inline unsigned long ewma_##name##_read(const struct ewma_##name *e) { return e->internal >> (prec); } \
static inline void ewma_##name##_add(struct ewma_##name *e, unsigned long v) \
{ e->internal = e->internal ? (e->internal * ((rcp) - 1) + (v << (prec))) / (rcp) : v << (prec); }

#define __le16_to_cpu le16_to_cpu
#define __le32_to_cpu le32_to_cpu
#define cpu_to_be16(x) ((u16)__builtin_bswap16((u16)(x)))
#define u64_encode_bits(v, m) (((u64)(v) << COMPAT_SHIFT(m)) & (m))
#define le64_get_bits(v, m) (((u64)(v) & (m)) >> COMPAT_SHIFT(m))
#define offsetofend(t, m) (offsetof(t, m) + sizeof(((t *)0)->m))
#define max3(a, b, c) max(max(a, b), c)
#define abs_diff(a, b) ({ __typeof__(a) x1_ = (a); __typeof__(b) x2_ = (b); x1_ > x2_ ? x1_ - x2_ : x2_ - x1_; })
#define mutex_destroy(m) ((void)(m))
#define pr_err_once(...) compat_log("err", __VA_ARGS__)
static inline struct sk_buff *skb_copy(const struct sk_buff *s, gfp_t f)
{ struct sk_buff *n = dev_alloc_skb(s->size); (void)f; if (n) { skb_reserve(n, skb_headroom(s)); skb_put_data(n, s->data, s->len); memcpy(n->cb, s->cb, sizeof(n->cb)); } return n; }
#define get_random_mask_addr(o, a, m) ((void)(a), (void)(m), eth_random_addr(o))
#define dev_coredumpv(d, p, n, g) vfree(p)
#define bcd2bin(x) ((((unsigned)(x) & 0xffu) & 15u) + (((unsigned)(x) & 0xffu) >> 4) * 10u)
#define bin2bcd(x) ((((x) / 10) << 4) + (x) % 10)
struct firmware { size_t size; const u8 *data; };
static inline void release_firmware(const struct firmware *f) { (void)f; }
#define div_u64(a, b) ((u64)(a) / (b))
#define do_div(a, b) ({ u32 r_ = (u32)((a) % (b)); (a) /= (b); r_; })
#define get_random_bytes(p, n) do { unsigned i_; for (i_ = 0; i_ < (n); ++i_) ((u8 *)(p))[i_] = (u8)rand(); } while (0)
enum usb_device_speed { USB_SPEED_UNKNOWN, USB_SPEED_LOW, USB_SPEED_FULL, USB_SPEED_HIGH, USB_SPEED_WIRELESS, USB_SPEED_SUPER };
struct usb_device { enum usb_device_speed speed; };
struct usb_interface; struct usb_device_id { int d; }; struct urb;
struct led_classdev { int d; };
enum led_brightness { LED_OFF, LED_ON, LED_FULL = 255 };
int request_firmware_nowait(void *module, bool uevent, const char *name, struct device *d, gfp_t f, void *context,
                            void (*cont)(const struct firmware *fw, void *context));
struct seq_file;
#endif
