/*
 * BINORYX source fixture 51: C11 <stdatomic.h> atomics.
 *
 * _Atomic objects, explicit memory orders, atomic_flag, exchange and
 * compare-exchange (weak and strong) loops, and a 64-bit atomic. Every
 * exported function touches module-private state in a fixed call sequence,
 * so original and reconstruction observe identical histories.
 */

#include <stdatomic.h>

static _Atomic int counter;
static _Atomic unsigned ucounter;
static _Atomic unsigned long wide_counter;
static atomic_flag spin = ATOMIC_FLAG_INIT;
static _Atomic int published;
static _Atomic int payload;

int fx_c11_fetch_add(int a)
{
    return atomic_fetch_add_explicit(&counter, a & 7, memory_order_relaxed);
}

int fx_c11_fetch_sub(int a)
{
    return atomic_fetch_sub(&counter, a & 15);
}

int fx_c11_exchange(int a)
{
    int old = atomic_exchange_explicit(&counter, a & 0x3FF, memory_order_acq_rel);

    return old * 3 + atomic_load(&counter);
}

int fx_c11_cas_weak(int a)
{
    int expected = atomic_load(&counter);
    int spins = 0;

    while (spins < 8) {
        int desired = expected + (a & 3) + 1;

        if (atomic_compare_exchange_weak_explicit(&counter, &expected, desired,
                                                  memory_order_acq_rel,
                                                  memory_order_acquire))
            return desired;
        spins++;
    }
    return expected - 1000;
}

int fx_c11_cas_strong(int a)
{
    int expected = atomic_load_explicit(&counter, memory_order_acquire);
    int desired = expected ^ (a & 0x1F);

    if (atomic_compare_exchange_strong(&counter, &expected, desired))
        return desired + 5000;
    return expected;
}

int fx_c11_flag(int a)
{
    int was = atomic_flag_test_and_set_explicit(&spin, memory_order_acquire);

    counter += a & 1;
    atomic_flag_clear_explicit(&spin, memory_order_release);
    return was * 100 + atomic_load(&counter);
}

int fx_c11_publish(int a)
{
    /* release-store / acquire-load pairing, single threaded here */
    payload = a & 0xFFFF;
    atomic_store_explicit(&published, 1, memory_order_release);
    if (atomic_load_explicit(&published, memory_order_acquire))
        return atomic_load_explicit(&payload, memory_order_relaxed) + (a & 3);
    return -1;
}

int fx_c11_fence(int a)
{
    atomic_thread_fence(memory_order_seq_cst);
    counter += a & 3;
    atomic_signal_fence(memory_order_acq_rel);
    return atomic_load(&counter);
}

unsigned fx_c11_unsigned_ops(unsigned a)
{
    unsigned old = atomic_fetch_or(&ucounter, a & 0xFFu);

    atomic_fetch_and(&ucounter, ~((a >> 4) & 0xFu));
    atomic_fetch_xor(&ucounter, a & 0x3u);
    return old ^ atomic_load(&ucounter);
}

long fx_c11_wide(int a)
{
    unsigned long old = atomic_fetch_add(&wide_counter, (unsigned long)(a & 0xFFFF));

    return (long)(old + atomic_load(&wide_counter));
}
