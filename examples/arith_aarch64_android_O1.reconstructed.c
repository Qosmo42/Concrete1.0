/* Reconstructed by BINORYX 0.1.0
 * input:  examples/arith_aarch64_android_O1.so
 * format: ELF, architecture: aarch64
 * functions: 3
 */

#include <stddef.h>
#include <stdint.h>

uint32_t add(uint64_t arg1, uint64_t arg2);
uint32_t calc(uint64_t arg1, uint64_t arg2);
uint32_t sum_to(uint64_t arg1);

uint32_t add(uint64_t arg1, uint64_t arg2)
{
    return (uint32_t)arg2 + (uint32_t)arg1;
}

uint32_t calc(uint64_t arg1, uint64_t arg2)
{
    return ((int32_t)((uint32_t)arg1 - (uint32_t)arg2) > 0 ? (uint32_t)arg2 * (uint32_t)arg1 : (uint32_t)arg1 - (uint32_t)arg2);
}

uint32_t sum_to(uint64_t arg1)
{
    return ((int32_t)(uint32_t)arg1 < 0 ? 0 : (uint32_t)(arg1 + ((arg1 * (uint64_t)((uint32_t)arg1 - 1)) >> 1)));
}

