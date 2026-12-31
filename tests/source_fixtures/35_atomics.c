/*
 * BINORYX source fixture 35: atomics and __sync builtins.
 *
 * Legacy __sync builtins, which lower to lock-prefixed read-modify-write
 * sequences on x86-64 and LL/SC or LSE sequences on AArch64. Each exported
 * function touches one module-private counter, so the harness's per-module
 * state stays independent and the sequence of calls is identical for the
 * original and the reconstruction.
 */

static int counter;
static int flag;
static unsigned wide_counter;

int fx_atomic_add(int a)
{
    return __sync_fetch_and_add(&counter, a & 7);
}

int fx_atomic_sub(int a)
{
    return __sync_fetch_and_sub(&counter, a & 15);
}

int fx_atomic_add_return(int a)
{
    return __sync_add_and_fetch(&counter, a & 3);
}

int fx_atomic_or(int a)
{
    return __sync_fetch_and_or(&counter, a & 0xFF);
}

int fx_atomic_xor(int a)
{
    return __sync_fetch_and_xor(&counter, a & 0x0F);
}

int fx_atomic_and(int a)
{
    return __sync_fetch_and_and(&counter, ~(a & 0x0F));
}

/* Compare-and-swap loop: increments the counter until the swap succeeds. */
int fx_atomic_cas(int a)
{
    int expected = counter;
    int spins = 0;

    while (spins < 4) {
        int desired = expected + (a & 3);

        if (__sync_bool_compare_and_swap(&counter, expected, desired))
            return desired;
        expected = counter;
        spins++;
    }
    return expected;
}

int fx_atomic_val_cas(int a)
{
    int old = counter;

    return __sync_val_compare_and_swap(&counter, old, old ^ (a & 0x1F));
}

/* Test-and-set lock pair, always released before returning. */
int fx_atomic_lock(int a)
{
    int prior;

    while (__sync_lock_test_and_set(&flag, 1) != 0) {
        /* spin: the lock is never held across a call, so this exits at once */
        break;
    }
    prior = flag;
    __sync_lock_release(&flag);
    return prior + (a & 1);
}

int fx_atomic_fence(int a)
{
    __sync_synchronize();
    counter += a & 1;
    __sync_synchronize();
    return counter;
}

unsigned fx_atomic_wide(unsigned a)
{
    return __sync_fetch_and_add(&wide_counter, a & 0xFFFFu);
}

int fx_atomic_nand(int a)
{
    return __sync_fetch_and_nand(&counter, a & 0x03);
}
