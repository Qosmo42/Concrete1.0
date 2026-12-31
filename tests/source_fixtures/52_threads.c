/*
 * BINORYX source fixture 52: basic pthreads and thread-local storage.
 *
 * Thread creation with a start-routine whose address is taken, join with a
 * return value, pthread_once, and __thread / _Thread_local variables. All
 * threads are joined before returning and every result is a deterministic
 * function of the argument and the (identical) call history.
 */

/* -nostdlib hides the libc headers, so declare the ABI directly. */
typedef unsigned long pthread_t;
typedef int pthread_once_t;
#define PTHREAD_ONCE_INIT 0
int pthread_create(pthread_t *th, const void *attr,
                   void *(*start)(void *), void *arg);
int pthread_join(pthread_t th, void **ret);
int pthread_once(pthread_once_t *ctl, void (*init)(void));

static int shared_sum;
static int once_count;
static pthread_once_t once_ctl = PTHREAD_ONCE_INIT;
static __thread int tls_counter;
static _Thread_local int tls_other;

static void *worker_add(void *arg)
{
    long v = (long)arg;

    __sync_fetch_and_add(&shared_sum, (int)v);
    return (void *)(v * 3 + 1);
}

int fx_thread_join(int a)
{
    pthread_t th;
    void *ret = 0;
    long v = (long)((unsigned)a & 63u);

    if (pthread_create(&th, 0, worker_add, (void *)v) != 0)
        return -1;
    pthread_join(th, &ret);
    return (int)(long)ret * 1000 + shared_sum;
}

int fx_thread_two(int a)
{
    pthread_t t1, t2;
    void *r1 = 0;
    void *r2 = 0;
    long v = (long)((unsigned)a & 31u);

    if (pthread_create(&t1, 0, worker_add, (void *)v) != 0)
        return -1;
    if (pthread_create(&t2, 0, worker_add, (void *)(v + 2)) != 0)
        return -2;
    pthread_join(t1, &r1);
    pthread_join(t2, &r2);
    return (int)((long)r1 + (long)r2) * 100 + shared_sum;
}

static void do_once_init(void)
{
    once_count++;
    shared_sum += 1000;
}

int fx_thread_once(int a)
{
    pthread_once(&once_ctl, do_once_init);
    return once_count * 100000 + (a & 0xFF);
}

int fx_tls_counter(int a)
{
    tls_counter += (a & 7) + 1;
    return tls_counter;
}

int fx_tls_other(int a)
{
    tls_other = tls_other * 3 + (a & 0xF);
    return tls_other;
}

struct job {
    int base;
    int result;
};

static void *worker_job(void *arg)
{
    struct job *j = (struct job *)arg;
    int i;
    int acc = 0;

    for (i = 0; i < 16; i++)
        acc += j->base + i;
    j->result = acc;
    return arg;
}

int fx_thread_job_struct(int a)
{
    pthread_t th;
    struct job j;
    void *ret = 0;

    j.base = a & 0xFF;
    j.result = -1;
    if (pthread_create(&th, 0, worker_job, &j) != 0)
        return -1;
    pthread_join(th, &ret);
    return j.result + (ret == (void *)&j ? 777000 : 0);
}
