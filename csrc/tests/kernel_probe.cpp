// Test bridge for kernels in the actual CMake archive. All allocations and
// synchronous transfers in this file belong to the isolated test harness.
#include "kernels.hpp"
#include <cuda_runtime_api.h>
#include <cstdint>

#define CHECK(call) do { const auto status = (call); if (status != cudaSuccess) return status; } while (false)

struct Scratch {
    float x[160], eps[160], scale[10], offset[10], full[160], action[80], commands[56];
};

extern "C" cudaError_t probe_create(Scratch** p) {
    return cudaMalloc(reinterpret_cast<void**>(p), sizeof(Scratch));
}

extern "C" cudaError_t probe_free(Scratch* p) {
    return cudaFree(p);
}

extern "C" cudaError_t probe_noise(Scratch* p, std::uint64_t seed, std::uint64_t call, float* out) {
    CHECK(can::gpu::noise(p->x, seed, call, nullptr));
    return cudaMemcpy(out, p->x, sizeof(p->x), cudaMemcpyDeviceToHost);
}

extern "C" cudaError_t probe_ddim(Scratch* p, const float* x, const float* eps,
                                  const float* coeff, float* out) {
    CHECK(cudaMemcpy(p->x, x, sizeof(p->x), cudaMemcpyHostToDevice));
    CHECK(cudaMemcpy(p->eps, eps, sizeof(p->eps), cudaMemcpyHostToDevice));
    CHECK(can::gpu::ddim(p->x, p->eps, {coeff[0], coeff[1], coeff[2], coeff[3]}, nullptr, nullptr, nullptr));
    return cudaMemcpy(out, p->x, sizeof(p->x), cudaMemcpyDeviceToHost);
}

extern "C" cudaError_t probe_post(Scratch* p, const float* x, const float* scale,
                                  const float* offset, float* out) {
    CHECK(cudaMemcpy(p->x, x, sizeof(p->x), cudaMemcpyHostToDevice));
    CHECK(cudaMemcpy(p->scale, scale, sizeof(p->scale), cudaMemcpyHostToDevice));
    CHECK(cudaMemcpy(p->offset, offset, sizeof(p->offset), cudaMemcpyHostToDevice));
    CHECK(can::gpu::postprocess(p->x, p->scale, p->offset, p->full, p->action, p->commands, nullptr));
    return cudaMemcpy(out, p->commands, sizeof(p->commands), cudaMemcpyDeviceToHost);
}
