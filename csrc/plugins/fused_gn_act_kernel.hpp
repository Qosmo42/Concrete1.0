#pragma once

#include <cuda_runtime_api.h>

// Inputs and output are FP16. Mode 0 is Mish. Modes 1 and 2
// apply FiLM or add the residual after Mish, respectively. hwc selects [L,C];
// the default is [C,L]. Affine and FiLM parameters are flat [C].
extern "C" int can_fused_gn(const void* x, const void* gamma, const void* beta,
                           const void* extra1, const void* extra2, void* out,
                           int channels, int length, int mode, int hwc,
                           float eps, cudaStream_t stream);
