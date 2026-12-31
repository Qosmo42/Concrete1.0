/* Reconstructed by BINORYX 0.1.0
 * input:  examples/arith_x86_64_O0.so
 * format: ELF, architecture: x86-64
 * functions: 3
 */

#include <stddef.h>
#include <stdint.h>

uint32_t add(uint64_t arg1, uint64_t arg2);
uint32_t calc(uint64_t arg1, uint64_t arg2);
uint32_t sum_to(uint64_t arg1);

uint32_t add(uint64_t arg1, uint64_t arg2)
{
    return (uint32_t)arg1 + (uint32_t)arg2;
}

uint32_t calc(uint64_t arg1, uint64_t arg2)
{
    uint32_t local_3;

    if ((int32_t)(uint32_t)arg1 <= (int32_t)(uint32_t)arg2) {
        local_3 = (uint32_t)arg1 - (uint32_t)arg2;
    } else {
        local_3 = (uint32_t)arg1 * (uint32_t)arg2;
    }
    return local_3;
}

uint32_t sum_to(uint64_t arg1)
{
    uint32_t local_2;
    uint32_t local_3;

    local_2 = 0;
    local_3 = 0;
    while ((int32_t)local_3 <= (int32_t)(uint32_t)arg1) {
        local_2 = local_3 + local_2;
        local_3 = local_3 + 1;
    }
    return local_3 + local_2;
}

