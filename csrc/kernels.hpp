#pragma once

#include <cuda_runtime_api.h>
#include <cstdint>

namespace can::gpu {

// The host precomputes these FP32 square roots once from the exported alpha table.
struct DdimCoefficients {
    float signal;
    float noise;
    float prev_signal;
    float prev_noise;
};

// All data pointers refer to device storage. Each function enqueues exactly one
// kernel on stream and returns its launch status; it does not synchronize.
cudaError_t noise(float* x, std::uint64_t seed, std::uint64_t call, cudaStream_t stream);

cudaError_t fuse_condition(const float* image256, const float* pos6, const float* quat8,
                           const float* grip4, const float* scale9, const float* offset9,
                           float* cond274, cudaStream_t stream);

cudaError_t ddim(float* x, const float* eps, DdimCoefficients coeff,
                 float* debug_eps160, float* debug_prev160, cudaStream_t stream);

// Separate current and next buffers for the ten-step ping-pong loop. A device
// flag enables validation writes on the exact same graph used for production.
cudaError_t ddim_step(const float* current, float* next, const float* eps,
                      DdimCoefficients coeff, const int* record, float* debug_eps,
                      float* debug_prev, cudaStream_t stream);

cudaError_t postprocess(const float* x, const float* scale10, const float* offset10,
                        float* full160, float* action80, float* commands56,
                        cudaStream_t stream);

}  // namespace can::gpu
